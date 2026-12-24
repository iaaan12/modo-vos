import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeScreenshotWithProviders, AiProviderError } from "@/lib/ai-provider";
import {
  GroqError,
  requestGroqStructured,
  requestGroqText,
} from "@/lib/groq";
import {
  analyzeScreenshot,
  requestNvidiaStructuredOnce,
  requestNvidiaTextOnce,
} from "@/lib/nvidia";

vi.mock("@/lib/groq", async (loadOriginal) => {
  const original = await loadOriginal<typeof import("@/lib/groq")>();
  return {
    ...original,
    requestGroqStructured: vi.fn(),
    requestGroqText: vi.fn(),
  };
});

vi.mock("@/lib/nvidia", async (loadOriginal) => {
  const original = await loadOriginal<typeof import("@/lib/nvidia")>();
  return {
    ...original,
    analyzeScreenshot: vi.fn(),
    requestNvidiaStructuredOnce: vi.fn(),
    requestNvidiaTextOnce: vi.fn(),
  };
});

const input = {
  imageDataUrl: `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`,
  mode: "chat" as const,
  style: "coqueto" as const,
  goal: "seguir el juego",
  profile: null,
};

const context = {
  situation: "charla sobre tomar café lento",
  inputKind: "chat" as const,
  platform: "whatsapp" as const,
  roleEvidence: "verde es me y blanco es other",
  roleConfidence: 0.98,
  messages: [
    {
      order: 1,
      text: "te invitaría a tomar un café",
      side: "right" as const,
      bubbleColor: "green",
      speaker: "me" as const,
      speakerConfidence: 0.98,
    },
    {
      order: 2,
      text: "pero yo lo tomo bastante lento",
      side: "left" as const,
      bubbleColor: "white",
      speaker: "other" as const,
      speakerConfidence: 0.98,
    },
  ],
  lastOutgoing: "te invitaría a tomar un café",
  targetIncoming: "pero yo lo tomo bastante lento",
  activeThreads: ["café lento"],
  alreadyProposed: ["tomar un café"],
  chatStage: "early_flirting" as const,
  reciprocity: "positive" as const,
  visibleDetails: [],
  mainSubject: "",
  tone: "juguetón",
  uncertainty: [],
};

const pool = {
  situation: "hay un hilo concreto para seguir el juego",
  targetReply: "pero yo lo tomo bastante lento",
  candidates: [
    { id: "c1" as const, strategy: "natural" as const, groundingQuote: "bastante lento", messages: ["lento está bien, así me das tiempo a caerte bien"] },
    { id: "c2" as const, strategy: "callback" as const, groundingQuote: "café lento", messages: ["ese café lento ya viene con segunda charla incluida"] },
    { id: "c3" as const, strategy: "playful_question" as const, groundingQuote: "tomar un café", messages: ["tomar un café lento es excusa para quedarte charlando?"] },
    { id: "c4" as const, strategy: "observational" as const, groundingQuote: "bastante lento", messages: ["bastante lento suena a que elegís bien la compañía"] },
  ],
};

const usage = {
  promptTokens: 100,
  completionTokens: 30,
  totalTokens: 130,
  cachedTokens: 80,
  queueTimeSeconds: 0.01,
  totalTimeSeconds: 0.1,
};

const linePool = pool.candidates
  .map((candidate) => `${candidate.id}: ${candidate.messages[0]}`)
  .join("\n");

beforeEach(() => {
  vi.stubEnv("GROQ_PIPELINE_ENABLED", "1");
  vi.stubEnv("GROQ_API_KEY", "test-key");
  vi.stubEnv("NVIDIA_API_KEY", "test-nvidia-key");
  vi.mocked(requestGroqStructured).mockResolvedValue({
    data: context,
    model: "qwen",
    usage,
    content: "{}",
  } as never);
  vi.mocked(requestGroqText).mockResolvedValue({
    content: linePool,
    model: "qwen/qwen3.6-27b",
    usage,
  });
  vi.mocked(requestNvidiaTextOnce).mockResolvedValue({
    content: linePool,
    model: "minimaxai/minimax-m3",
  });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("analyzeScreenshotWithProviders", () => {
  it("combina visión Groq y redacción rápida NVIDIA con selección local", async () => {
    const result = await analyzeScreenshotWithProviders(input);

    expect(result.data.alternatives).toHaveLength(3);
    expect(result.model).toContain("vision:groq/qwen");
    expect(result.model).toContain("writing:nvidia/minimaxai/minimax-m3");
    expect(result.model).toContain("judge:local");
    expect(requestGroqStructured).toHaveBeenCalledTimes(1);
    expect(requestGroqText).not.toHaveBeenCalled();
    expect(requestNvidiaTextOnce).toHaveBeenCalledTimes(1);
    expect(requestNvidiaStructuredOnce).not.toHaveBeenCalled();
  });

  it("delega en el pipeline anterior con el feature flag apagado", async () => {
    vi.stubEnv("GROQ_PIPELINE_ENABLED", "0");
    vi.mocked(analyzeScreenshot).mockResolvedValue({
      data: { situation: "legacy", alternatives: [{ messages: ["a"] }, { messages: ["b"] }, { messages: ["c"] }] },
      model: "legacy",
    });

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.model).toBe("legacy");
    expect(analyzeScreenshot).toHaveBeenCalledOnce();
    expect(requestGroqStructured).not.toHaveBeenCalled();
    expect(requestGroqText).not.toHaveBeenCalled();
  });

  it("usa NVIDIA una sola vez si falla la visión de Groq", async () => {
    vi.mocked(requestGroqStructured).mockRejectedValueOnce(
      new Error("vision down"),
    );
    vi.mocked(requestNvidiaStructuredOnce).mockResolvedValueOnce({
      data: context,
      model: "nim-vision",
    });

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.model).toContain("vision:nvidia/nim-vision");
    expect(requestNvidiaStructuredOnce).toHaveBeenCalledTimes(1);
  });

  it("reintenta Groq una vez si la visión alcanza el límite temporal", async () => {
    vi.mocked(requestGroqStructured)
      .mockRejectedValueOnce(
        new GroqError(
          "Groq alcanzó el límite temporal de uso.",
          "rate_limit",
          429,
          0,
        ),
      )
      .mockResolvedValueOnce({
        data: context,
        model: "qwen",
        usage,
        content: "{}",
      } as never);

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.model).toContain("vision:groq/qwen");
    expect(requestGroqStructured).toHaveBeenCalledTimes(2);
    expect(requestNvidiaStructuredOnce).not.toHaveBeenCalled();
  });

  it("reintenta Groq una vez si la primera lectura no distingue roles", async () => {
    vi.mocked(requestGroqStructured)
      .mockResolvedValueOnce({
        data: {
          ...context,
          roleConfidence: 0.1,
          messages: context.messages.map((message) => ({
            ...message,
            side: "unknown" as const,
            bubbleColor: "",
            speaker: "unknown" as const,
            speakerConfidence: 0.1,
          })),
          targetIncoming: "",
        },
        model: "qwen",
        usage,
        content: "{}",
      } as never)
      .mockResolvedValueOnce({
        data: context,
        model: "qwen",
        usage,
        content: "{}",
      } as never);

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.model).toContain("vision:groq/qwen");
    expect(requestGroqStructured).toHaveBeenCalledTimes(2);
    expect(requestNvidiaStructuredOnce).not.toHaveBeenCalled();
  });

  it("usa un modelo visual NVIDIA activo para el respaldo híbrido", async () => {
    vi.mocked(requestGroqStructured).mockRejectedValueOnce(
      new Error("vision down"),
    );
    vi.mocked(requestNvidiaStructuredOnce).mockResolvedValueOnce({
      data: context,
      model: "meta/llama-3.2-11b-vision-instruct",
    });

    await analyzeScreenshotWithProviders(input);

    expect(requestNvidiaStructuredOnce).toHaveBeenCalledWith(
      expect.any(Array),
      expect.anything(),
      expect.objectContaining({
        model: "meta/llama-3.2-11b-vision-instruct",
      }),
    );
  });

  it("reserva 30 segundos para la visión NVIDIA de respaldo", async () => {
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => new AbortController().signal);
    vi.mocked(requestGroqStructured).mockRejectedValueOnce(
      new Error("vision down"),
    );
    vi.mocked(requestNvidiaStructuredOnce).mockResolvedValueOnce({
      data: context,
      model: "nim-vision",
    });

    await analyzeScreenshotWithProviders(input);

    expect(timeoutSpy).toHaveBeenCalledWith(30_000);
  });

  it("usa NVIDIA si dos lecturas Groq no distinguen los roles", async () => {
    vi.mocked(requestGroqStructured).mockResolvedValue({
      data: {
        ...context,
        roleConfidence: 0.2,
        messages: context.messages.map((message) => ({
          ...message,
          bubbleColor: "unknown",
          speaker: "unknown" as const,
          speakerConfidence: 0.2,
        })),
        targetIncoming: "",
      },
      model: "qwen",
      usage,
      content: "{}",
    } as never);
    vi.mocked(requestNvidiaStructuredOnce).mockResolvedValueOnce({
      data: context,
      model: "nim-vision",
    });

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.model).toContain("vision:nvidia/nim-vision");
    expect(requestGroqStructured).toHaveBeenCalledTimes(2);
    expect(requestNvidiaStructuredOnce).toHaveBeenCalledTimes(1);
  });

  it("usa Groq una sola vez si falla el redactor rápido de NVIDIA", async () => {
    vi.mocked(requestNvidiaTextOnce).mockRejectedValueOnce(
      new Error("nvidia down"),
    );

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.model).toContain("writing:groq/qwen/qwen3.6-27b");
    expect(requestNvidiaTextOnce).toHaveBeenCalledTimes(1);
    expect(requestGroqText).toHaveBeenCalledTimes(1);
  });

  it("descarta un pool NVIDIA inseguro antes de usar Groq", async () => {
    vi.mocked(requestNvidiaTextOnce).mockResolvedValueOnce({
      content:
        "c1: no te queda otra\nc2: no te queda otra\nc3: no te queda otra\nc4: no te queda otra",
      model: "minimaxai/minimax-m3",
    });

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.data.alternatives).toHaveLength(3);
    expect(result.model).toContain("writing:groq/qwen/qwen3.6-27b");
    expect(requestNvidiaTextOnce).toHaveBeenCalledTimes(1);
    expect(requestGroqText).toHaveBeenCalledTimes(1);
  });

  it("regenera con MiniMax si ambos pools iniciales quedan cortos", async () => {
    const unsafePool =
      "c1: no te queda otra\nc2: no te queda otra\nc3: no te queda otra\nc4: no te queda otra";
    vi.mocked(requestNvidiaTextOnce)
      .mockResolvedValueOnce({
        content: unsafePool,
        model: "minimaxai/minimax-m3",
      })
      .mockResolvedValueOnce({
        content: linePool,
        model: "minimaxai/minimax-m3",
      });
    vi.mocked(requestGroqText).mockResolvedValueOnce({
      content: unsafePool,
      model: "qwen/qwen3.6-27b",
      usage,
    });

    const result = await analyzeScreenshotWithProviders(input);

    expect(result.data.alternatives).toHaveLength(3);
    expect(result.model).toContain("writing:nvidia/minimaxai/minimax-m3");
    expect(requestNvidiaTextOnce).toHaveBeenCalledTimes(2);
    expect(requestGroqText).toHaveBeenCalledTimes(1);
  });

  it("corta antes de llamar proveedores si no queda presupuesto global", async () => {
    await expect(
      analyzeScreenshotWithProviders(input, { deadlineMs: 1 }),
    ).rejects.toBeInstanceOf(AiProviderError);
    expect(requestGroqStructured).not.toHaveBeenCalled();
    expect(requestGroqText).not.toHaveBeenCalled();
    expect(requestNvidiaTextOnce).not.toHaveBeenCalled();
    expect(requestNvidiaStructuredOnce).not.toHaveBeenCalled();
  });
});
