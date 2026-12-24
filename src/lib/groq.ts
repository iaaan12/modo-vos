import { z } from "zod";
import { getGroqEnv } from "@/lib/env";

export type GroqPurpose = "vision" | "writing" | "judging";
export type GroqMessage = {
  role: "system" | "user" | "assistant";
  content:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      >;
};

export type GroqUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedTokens: number;
  queueTimeSeconds: number;
  totalTimeSeconds: number;
};

export type GroqErrorCode =
  | "configuration"
  | "timeout"
  | "network"
  | "rate_limit"
  | "model_unavailable"
  | "provider_error"
  | "invalid_response";

export class GroqError extends Error {
  constructor(
    message: string,
    public readonly code: GroqErrorCode,
    public readonly status = 502,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GroqError";
  }
}

type GroqResponse = {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    queue_time?: number;
    total_time?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
};

type JsonObjectOptions = {
  format: "json_object";
};

type JsonSchemaOptions = {
  format: "json_schema";
  schemaName: string;
  jsonSchema: Record<string, unknown>;
};

type BaseRequestOptions = {
  purpose: GroqPurpose;
  maxCompletionTokens: number;
  signal: AbortSignal;
  temperature?: number;
  reasoningEffort?: "none" | "default" | "low" | "medium" | "high";
  model?: string;
};

type RequestOptions = (JsonObjectOptions | JsonSchemaOptions) &
  BaseRequestOptions;

export type GroqTextOptions = BaseRequestOptions;

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function extractUsage(payload: GroqResponse): GroqUsage {
  const usage = payload.usage;
  return {
    promptTokens: finiteNumber(usage?.prompt_tokens),
    completionTokens: finiteNumber(usage?.completion_tokens),
    totalTokens: finiteNumber(usage?.total_tokens),
    cachedTokens: finiteNumber(usage?.prompt_tokens_details?.cached_tokens),
    queueTimeSeconds: finiteNumber(usage?.queue_time),
    totalTimeSeconds: finiteNumber(usage?.total_time),
  };
}

function extractContent(payload: GroqResponse) {
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string" && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const text = content
      .map((part) => part.text ?? "")
      .join("")
      .trim();
    if (text) return text;
  }
  throw new GroqError(
    "Groq respondió sin contenido utilizable.",
    "invalid_response",
  );
}

function parseJsonCandidate(content: string) {
  const withoutFence = content
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(withoutFence) as unknown;
  } catch {
    const firstBrace = withoutFence.indexOf("{");
    const lastBrace = withoutFence.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1)) as unknown;
    }
    throw new Error("No se encontró un objeto JSON.");
  }
}

function retryAfterSeconds(value: string | null) {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1_000));
}

function configuredModel(purpose: GroqPurpose, optionsModel?: string) {
  let env: ReturnType<typeof getGroqEnv>;
  try {
    env = getGroqEnv();
  } catch {
    throw new GroqError("Falta GROQ_API_KEY.", "configuration", 500);
  }
  if (!env.apiKey) {
    throw new GroqError("Falta GROQ_API_KEY.", "configuration", 500);
  }
  const model =
    optionsModel ||
    (purpose === "vision"
      ? env.visionModel
      : purpose === "writing"
        ? env.writingModel
        : env.judgeModel);
  return { ...env, model };
}

async function requestGroqCompletion(
  messages: GroqMessage[],
  options: BaseRequestOptions,
  responseFormat?: Record<string, unknown>,
) {
  const { apiKey, baseUrl, model } = configuredModel(
    options.purpose,
    options.model,
  );
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages,
        ...(responseFormat ? { response_format: responseFormat } : {}),
        max_completion_tokens: options.maxCompletionTokens,
        ...(options.temperature == null
          ? {}
          : { temperature: options.temperature }),
        ...(options.reasoningEffort
          ? {
              reasoning_effort: options.reasoningEffort,
              reasoning_format: "hidden",
            }
          : {}),
      }),
      cache: "no-store",
      signal: options.signal,
    });
  } catch (error) {
    const aborted =
      options.signal.aborted ||
      (error instanceof Error &&
        (error.name === "AbortError" || error.name === "TimeoutError"));
    throw new GroqError(
      aborted
        ? "Groq agotó el tiempo de respuesta."
        : "No se pudo contactar a Groq.",
      aborted ? "timeout" : "network",
      aborted ? 504 : 502,
    );
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new GroqError(
        "Groq alcanzó el límite temporal de uso.",
        "rate_limit",
        429,
        retryAfterSeconds(response.headers.get("retry-after")),
      );
    }
    if (response.status === 404) {
      throw new GroqError(
        "El modelo configurado de Groq no está disponible.",
        "model_unavailable",
        404,
      );
    }
    throw new GroqError(
      `Groq rechazó la solicitud (${response.status}).`,
      "provider_error",
      response.status,
    );
  }

  let payload: GroqResponse;
  try {
    payload = (await response.json()) as GroqResponse;
  } catch {
    throw new GroqError(
      "Groq devolvió una respuesta que no es JSON.",
      "invalid_response",
    );
  }

  return {
    content: extractContent(payload),
    model: payload.model || model,
    usage: extractUsage(payload),
  };
}

export async function requestGroqStructured<T>(
  messages: GroqMessage[],
  schema: z.ZodType<T>,
  options: RequestOptions,
) {
  const responseFormat =
    options.format === "json_object"
      ? { type: "json_object" as const }
      : {
          type: "json_schema" as const,
          json_schema: {
            name: options.schemaName,
            strict: true,
            schema: options.jsonSchema,
          },
        };
  const result = await requestGroqCompletion(
    messages,
    options,
    responseFormat,
  );

  let data: T;
  try {
    data = schema.parse(parseJsonCandidate(result.content));
  } catch {
    throw new GroqError(
      "Groq no respetó el contrato estructurado.",
      "invalid_response",
    );
  }

  return { ...result, data };
}

export function requestGroqText(
  messages: GroqMessage[],
  options: GroqTextOptions,
) {
  return requestGroqCompletion(messages, options);
}
