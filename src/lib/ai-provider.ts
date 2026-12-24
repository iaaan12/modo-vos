import {
  AiAnalysisOutputSchema,
  type Mode,
  type ResponseStyle,
  type WritingStyleRules,
} from "@/lib/domain";
import { getGroqEnv } from "@/lib/env";
import {
  CompactConversationContextSchema,
  hasReliableCompactConversationRoles,
  hasUnsupportedCompactTopic,
  normalizeCompactConversationRoles,
  selectCompactAlternatives,
  type CompactConversationContext,
} from "@/lib/conversation-pipeline";
import {
  HYBRID_TOKEN_LIMITS,
  buildCompactMinimaxWritingMessages,
  buildCompactVisionMessages,
  applyCompactWritingVoice,
  parseCompactMinimaxPool,
} from "@/lib/hybrid-prompts";
import {
  GroqError,
  requestGroqStructured,
  requestGroqText,
  type GroqUsage,
} from "@/lib/groq";
import {
  NvidiaError,
  analyzeScreenshot,
  hasHardCandidateViolation,
  hasUnsafeLexicalViolation,
  requestNvidiaStructuredOnce,
  requestNvidiaTextOnce,
  sanitizeResponseMessages,
  validateNvidiaImageDataUrl,
} from "@/lib/nvidia";

const GLOBAL_DEADLINE_MS = 72_000;
const VISION_GROQ_TIMEOUT_MS = 6_000;
const GROQ_WRITING_TIMEOUT_MS = 5_000;
const NVIDIA_STAGE_TIMEOUT_MS = 30_000;
const MINIMAX_WRITING_TIMEOUT_MS = 60_000;
const MIN_STAGE_BUDGET_MS = 250;
const DEFAULT_NVIDIA_HYBRID_VISION_MODEL =
  "meta/llama-3.2-11b-vision-instruct";

type AnalysisInput = {
  imageDataUrl: string;
  mode: Mode;
  style: ResponseStyle;
  goal?: string;
  profile?: WritingStyleRules | null;
};

type PipelineOptions = {
  deadlineMs?: number;
  signal?: AbortSignal;
};

type StageMetric = {
  stage: string;
  provider: "groq" | "nvidia";
  model: string;
  durationMs: number;
  usage?: GroqUsage;
};

export class AiProviderError extends Error {
  constructor(
    message: string,
    public readonly status = 502,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}

function stageSignal(
  deadlineAt: number,
  maxDurationMs: number,
  externalSignal?: AbortSignal,
  minimumBudgetMs = MIN_STAGE_BUDGET_MS,
) {
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs < minimumBudgetMs) {
    throw new AiProviderError("La ruta de IA agotó su tiempo total.", 504);
  }
  const timeout = AbortSignal.timeout(Math.min(maxDurationMs, remainingMs));
  return externalSignal ? AbortSignal.any([externalSignal, timeout]) : timeout;
}

function providerReason(error: unknown) {
  if (error instanceof GroqError) return error.code;
  if (error instanceof NvidiaError) return `nvidia_${error.status}`;
  if (error instanceof Error) return error.name;
  return "unknown";
}

function logFallback(stage: "vision" | "writing", error: unknown) {
  console.warn("[ai/hybrid] provider fallback", {
    stage,
    reason: providerReason(error),
  });
}

async function waitForRetry(milliseconds: number, signal?: AbortSignal) {
  if (milliseconds <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(resolve, milliseconds);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timeout);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

function logUsage(
  startedAt: number,
  metrics: StageMetric[],
  fallbackCount: number,
) {
  const totals = metrics.reduce(
    (current, item) => ({
      promptTokens: current.promptTokens + (item.usage?.promptTokens ?? 0),
      completionTokens:
        current.completionTokens + (item.usage?.completionTokens ?? 0),
      totalTokens: current.totalTokens + (item.usage?.totalTokens ?? 0),
      cachedTokens: current.cachedTokens + (item.usage?.cachedTokens ?? 0),
    }),
    { promptTokens: 0, completionTokens: 0, totalTokens: 0, cachedTokens: 0 },
  );
  console.info("[ai/hybrid] completed", {
    durationMs: Date.now() - startedAt,
    fallbackCount,
    stages: metrics.map((item) => ({
      stage: item.stage,
      provider: item.provider,
      model: item.model,
      durationMs: item.durationMs,
      totalTokens: item.usage?.totalTokens ?? 0,
      cachedTokens: item.usage?.cachedTokens ?? 0,
      providerTimeMs: Math.round((item.usage?.totalTimeSeconds ?? 0) * 1_000),
    })),
    ...totals,
  });
}

function normalizeReliableContext(data: CompactConversationContext) {
  const context = normalizeCompactConversationRoles(data);
  if (!hasReliableCompactConversationRoles(context)) {
    throw new AiProviderError(
      "La captura no permite distinguir de forma confiable quién escribió cada mensaje.",
      422,
    );
  }
  return context;
}

async function extractCompactContext(
  input: AnalysisInput,
  deadlineAt: number,
  options: PipelineOptions,
  metrics: StageMetric[],
) {
  const messages = buildCompactVisionMessages(input);
  const groqStartedAt = Date.now();
  const requestGroqVision = async () => {
    const result = await requestGroqStructured(
      messages,
      CompactConversationContextSchema,
      {
        purpose: "vision",
        format: "json_object",
        maxCompletionTokens: HYBRID_TOKEN_LIMITS.visionMaxCompletionTokens,
        temperature: 0.1,
        reasoningEffort: "none",
        signal: stageSignal(
          deadlineAt,
          VISION_GROQ_TIMEOUT_MS,
          options.signal,
        ),
      },
    );
    return {
      data: normalizeReliableContext(result.data),
      model: result.model,
      usage: result.usage,
    };
  };
  try {
    const result = await requestGroqVision();
    metrics.push({
      stage: "vision",
      provider: "groq",
      model: result.model,
      durationMs: Date.now() - groqStartedAt,
      usage: result.usage,
    });
    return {
      data: result.data,
      model: `groq/${result.model}`,
      fallback: false,
    };
  } catch (error) {
    const retryGroq =
      (error instanceof GroqError && error.code === "rate_limit") ||
      error instanceof AiProviderError;
    if (retryGroq) {
      const retryDelayMs = Math.min(
        error instanceof GroqError
          ? (error.retryAfterSeconds ?? 1) * 1_000
          : 0,
        12_000,
      );
      console.warn("[ai/hybrid] provider retry", {
        stage: "vision",
        provider: "groq",
        reason: providerReason(error),
        delayMs: retryDelayMs,
      });
      await waitForRetry(retryDelayMs, options.signal);
      try {
        const retryResult = await requestGroqVision();
        metrics.push({
          stage: "vision",
          provider: "groq",
          model: retryResult.model,
          durationMs: Date.now() - groqStartedAt,
          usage: retryResult.usage,
        });
        return {
          data: retryResult.data,
          model: `groq/${retryResult.model}`,
          fallback: false,
        };
      } catch (retryError) {
        logFallback("vision", retryError);
      }
    } else {
      logFallback("vision", error);
    }
    const nvidiaStartedAt = Date.now();
    const result = await requestNvidiaStructuredOnce(
      messages,
      CompactConversationContextSchema,
      {
        purpose: "analysis",
        model:
          process.env.NVIDIA_HYBRID_VISION_MODEL ||
          DEFAULT_NVIDIA_HYBRID_VISION_MODEL,
        temperature: 0.1,
        maxTokens: HYBRID_TOKEN_LIMITS.visionMaxCompletionTokens,
        signal: stageSignal(
          deadlineAt,
          NVIDIA_STAGE_TIMEOUT_MS,
          options.signal,
        ),
      },
    );
    const data = normalizeReliableContext(result.data);
    metrics.push({
      stage: "vision",
      provider: "nvidia",
      model: result.model,
      durationMs: Date.now() - nvidiaStartedAt,
    });
    return { data, model: `nvidia/${result.model}`, fallback: true };
  }
}

async function writeCompactPool(
  input: AnalysisInput,
  context: CompactConversationContext,
  deadlineAt: number,
  options: PipelineOptions,
  metrics: StageMetric[],
) {
  const messages = buildCompactMinimaxWritingMessages({
    ...input,
    context,
  });
  const nvidiaStartedAt = Date.now();
  try {
    const result = await requestNvidiaTextOnce(messages, {
      purpose: "writing",
      model:
        process.env.NVIDIA_HYBRID_WRITING_MODEL || "minimaxai/minimax-m3",
      temperature: 0.7,
      maxTokens: 220,
      signal: stageSignal(
        deadlineAt,
        MINIMAX_WRITING_TIMEOUT_MS,
        options.signal,
      ),
    });
    const data = parseCompactMinimaxPool(result.content, context);
    if (
      data.candidates.filter(
        (candidate) =>
          !hasHardCandidateViolation(candidate.messages) &&
          !hasUnsupportedCompactTopic(candidate.messages, context),
      ).length < 3
    ) {
      throw new AiProviderError(
        "NVIDIA no produjo tres candidatos que superen el filtro local.",
      );
    }
    metrics.push({
      stage: "writing",
      provider: "nvidia",
      model: result.model,
      durationMs: Date.now() - nvidiaStartedAt,
    });
    return {
      data,
      model: `nvidia/${result.model}`,
      fallback: false,
    };
  } catch (error) {
    logFallback("writing", error);
  }

  const groqStartedAt = Date.now();
  try {
    const result = await requestGroqText(messages, {
      purpose: "writing",
      model: process.env.GROQ_FAST_WRITING_MODEL || "qwen/qwen3.6-27b",
      temperature: 0.45,
      maxCompletionTokens: 220,
      reasoningEffort: "none",
      signal: stageSignal(
        deadlineAt,
        GROQ_WRITING_TIMEOUT_MS,
        options.signal,
      ),
    });
    const data = parseCompactMinimaxPool(result.content, context);
    if (
      data.candidates.filter(
        (candidate) =>
          !hasHardCandidateViolation(candidate.messages) &&
          !hasUnsupportedCompactTopic(candidate.messages, context),
      ).length < 3
    ) {
      throw new AiProviderError(
        "Groq no produjo tres candidatos que superen el filtro local.",
      );
    }
    metrics.push({
      stage: "writing",
      provider: "groq",
      model: result.model,
      durationMs: Date.now() - groqStartedAt,
      usage: result.usage,
    });
    return {
      data,
      model: `groq/${result.model}`,
      fallback: true,
    };
  } catch (error) {
    logFallback("writing", error);
  }

  const retryStartedAt = Date.now();
  const retryResult = await requestNvidiaTextOnce(
    [
      ...messages,
      {
        role: "user",
        content:
          "REINTENTO FINAL: devolvé seis opciones enviables y distintas, ancladas sólo al CONTEXT. No inventes temas, horarios, intenciones ni antecedentes.",
      },
    ],
    {
      purpose: "writing",
      model:
        process.env.NVIDIA_HYBRID_WRITING_MODEL || "minimaxai/minimax-m3",
      temperature: 0.5,
      maxTokens: 240,
      signal: stageSignal(
        deadlineAt,
        MINIMAX_WRITING_TIMEOUT_MS,
        options.signal,
      ),
    },
  );
  const retryData = parseCompactMinimaxPool(retryResult.content, context);
  if (
    retryData.candidates.filter(
      (candidate) =>
        !hasHardCandidateViolation(candidate.messages) &&
        !hasUnsupportedCompactTopic(candidate.messages, context),
    ).length < 3
  ) {
    throw new AiProviderError(
      "Los proveedores no produjeron tres candidatos que superen el filtro local.",
    );
  }
  metrics.push({
    stage: "writing",
    provider: "nvidia",
    model: retryResult.model,
    durationMs: Date.now() - retryStartedAt,
  });
  return {
    data: retryData,
    model: `nvidia/${retryResult.model}`,
    fallback: true,
  };
}

export async function analyzeScreenshotWithProviders(
  input: AnalysisInput,
  options: PipelineOptions = {},
) {
  let groqEnabled = false;
  try {
    groqEnabled = getGroqEnv().enabled;
  } catch (error) {
    console.warn("[ai/hybrid] disabled by invalid configuration", {
      reason: providerReason(error),
    });
  }
  if (!groqEnabled) return analyzeScreenshot(input);

  validateNvidiaImageDataUrl(input.imageDataUrl);
  const startedAt = Date.now();
  const deadlineAt = startedAt + (options.deadlineMs ?? GLOBAL_DEADLINE_MS);
  const metrics: StageMetric[] = [];
  let fallbackCount = 0;

  try {
    const visual = await extractCompactContext(
      input,
      deadlineAt,
      options,
      metrics,
    );
    fallbackCount += Number(visual.fallback);
    const context = visual.data;

    const writing = await writeCompactPool(
      input,
      context,
      deadlineAt,
      options,
      metrics,
    );
    fallbackCount += Number(writing.fallback);
    const selected = selectCompactAlternatives({
      context,
      pool: writing.data,
      judgment: null,
      isUnsafe: hasHardCandidateViolation,
      mode: input.mode,
      style: input.style,
    });
    const data = AiAnalysisOutputSchema.parse({
      situation: selected.situation,
      alternatives: selected.alternatives.map((alternative) => ({
        messages: sanitizeResponseMessages(alternative.messages).map(
          (message) =>
            applyCompactWritingVoice(message, input.profile ?? undefined),
        ),
      })),
    });
    if (hasUnsafeLexicalViolation(data)) {
      throw new AiProviderError(
        "La selección final no superó el control de seguridad.",
      );
    }

    logUsage(startedAt, metrics, fallbackCount);
    return {
      data,
      model: `vision:${visual.model} | writing:${writing.model} | judge:local`,
    };
  } catch (error) {
    if (error instanceof AiProviderError || error instanceof NvidiaError) {
      throw error;
    }
    throw new AiProviderError(
      error instanceof Error
        ? error.message
        : "La ruta híbrida no pudo completar el análisis.",
    );
  }
}
