import { z } from "zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GroqError,
  requestGroqStructured,
  requestGroqText,
} from "@/lib/groq";

const ResultSchema = z.object({ ok: z.boolean() });

function groqResponse(
  content: string | null,
  options: { status?: number; headers?: HeadersInit } = {},
) {
  return new Response(
    JSON.stringify({
      id: "chatcmpl-test",
      model: "returned-model",
      choices: [{ message: { content } }],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 30,
        total_tokens: 150,
        queue_time: 0.02,
        total_time: 0.4,
        prompt_tokens_details: { cached_tokens: 64 },
      },
    }),
    {
      status: options.status ?? 200,
      headers: { "Content-Type": "application/json", ...options.headers },
    },
  );
}

describe("requestGroqStructured", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("envía Qwen en JSON Object Mode sin razonamiento", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(groqResponse('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    const result = await requestGroqStructured(
      [{ role: "user", content: "input" }],
      ResultSchema,
      {
        purpose: "vision",
        format: "json_object",
        maxCompletionTokens: 400,
        temperature: 0,
        reasoningEffort: "none",
        signal,
      },
    );

    expect(result.data).toEqual({ ok: true });
    expect(result.model).toBe("returned-model");
    expect(result.usage).toEqual({
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
      cachedTokens: 64,
      queueTimeSeconds: 0.02,
      totalTimeSeconds: 0.4,
    });
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(request.signal).toBe(signal);
    expect(request.headers).toMatchObject({
      Authorization: "Bearer test-key",
    });
    expect(JSON.parse(String(request.body))).toMatchObject({
      model: "qwen/qwen3.6-27b",
      response_format: { type: "json_object" },
      reasoning_effort: "none",
      reasoning_format: "hidden",
      max_completion_tokens: 400,
    });
  });

  it("envía JSON Schema estricto para GPT-OSS", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(groqResponse('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    const jsonSchema = {
      type: "object",
      properties: { ok: { type: "boolean" } },
      required: ["ok"],
      additionalProperties: false,
    } as const;

    await requestGroqStructured(
      [{ role: "user", content: "input" }],
      ResultSchema,
      {
        purpose: "writing",
        format: "json_schema",
        schemaName: "test_result",
        jsonSchema,
        maxCompletionTokens: 800,
        reasoningEffort: "low",
        signal: new AbortController().signal,
      },
    );

    const body = JSON.parse(
      String((fetchMock.mock.calls[0]?.[1] as RequestInit).body),
    );
    expect(body.model).toBe("openai/gpt-oss-120b");
    expect(body.reasoning_effort).toBe("low");
    expect(body.reasoning_format).toBe("hidden");
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: {
        name: "test_result",
        strict: true,
        schema: jsonSchema,
      },
    });
  });

  it("acepta JSON válido aunque Groq lo envuelva en Markdown", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(groqResponse('```json\n{"ok":true}\n```'));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestGroqStructured(
      [{ role: "user", content: "input" }],
      ResultSchema,
      {
        purpose: "vision",
        format: "json_object",
        maxCompletionTokens: 100,
        signal: new AbortController().signal,
      },
    );

    expect(result.data).toEqual({ ok: true });
  });

  it("permite una salida de texto breve sin formato JSON", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(groqResponse("c1: respuesta breve"));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestGroqText(
      [{ role: "user", content: "input" }],
      {
        purpose: "writing",
        model: "qwen/qwen3.6-27b",
        maxCompletionTokens: 220,
        temperature: 0.7,
        reasoningEffort: "none",
        signal: new AbortController().signal,
      },
    );

    expect(result.content).toBe("c1: respuesta breve");
    const body = JSON.parse(
      String((fetchMock.mock.calls[0]?.[1] as RequestInit).body),
    );
    expect(body.model).toBe("qwen/qwen3.6-27b");
    expect(body.response_format).toBeUndefined();
    expect(body.reasoning_effort).toBe("none");
  });

  it("rechaza JSON que no cumple Zod sin intentar repararlo", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(groqResponse('{"ok":"sí"}'));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      requestGroqStructured(
        [{ role: "user", content: "input" }],
        ResultSchema,
        {
          purpose: "judging",
          format: "json_schema",
          schemaName: "test_result",
          jsonSchema: {},
          maxCompletionTokens: 100,
          signal: new AbortController().signal,
        },
      ),
    ).rejects.toMatchObject({ code: "invalid_response", status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("clasifica respuesta vacía, rate limit y modelo retirado", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(groqResponse(null))
      .mockResolvedValueOnce(
        new Response("rate limited", {
          status: 429,
          headers: { "retry-after": "3" },
        }),
      )
      .mockResolvedValueOnce(new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const request = () =>
      requestGroqStructured(
        [{ role: "user", content: "input" }],
        ResultSchema,
        {
          purpose: "vision" as const,
          format: "json_object" as const,
          maxCompletionTokens: 100,
          signal: new AbortController().signal,
        },
      );

    await expect(request()).rejects.toMatchObject({
      code: "invalid_response",
    });
    await expect(request()).rejects.toMatchObject({
      code: "rate_limit",
      status: 429,
      retryAfterSeconds: 3,
    });
    await expect(request()).rejects.toMatchObject({
      code: "model_unavailable",
      status: 404,
    });
  });

  it("convierte abort y ausencia de clave en errores controlados", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new DOMException("Aborted", "AbortError")),
    );

    await expect(
      requestGroqStructured(
        [{ role: "user", content: "input" }],
        ResultSchema,
        {
          purpose: "vision",
          format: "json_object",
          maxCompletionTokens: 100,
          signal: AbortSignal.abort(),
        },
      ),
    ).rejects.toMatchObject({ code: "timeout", status: 504 });

    vi.stubEnv("GROQ_API_KEY", "");
    await expect(
      requestGroqStructured(
        [{ role: "user", content: "input" }],
        ResultSchema,
        {
          purpose: "vision",
          format: "json_object",
          maxCompletionTokens: 100,
          signal: new AbortController().signal,
        },
      ),
    ).rejects.toBeInstanceOf(GroqError);
    await expect(
      requestGroqStructured(
        [{ role: "user", content: "input" }],
        ResultSchema,
        {
          purpose: "vision",
          format: "json_object",
          maxCompletionTokens: 100,
          signal: new AbortController().signal,
        },
      ),
    ).rejects.toMatchObject({ code: "configuration", status: 500 });
  });
});
