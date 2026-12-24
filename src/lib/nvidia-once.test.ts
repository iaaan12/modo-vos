import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  NvidiaError,
  requestNvidiaTextOnce,
  requestNvidiaStructuredOnce,
} from "@/lib/nvidia";

const ResultSchema = z.object({ ok: z.literal(true) });
const messages = [
  { role: "system" as const, content: "Sólo JSON." },
  { role: "user" as const, content: "Respondé." },
];

function response(content: string) {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("requestNvidiaStructuredOnce", () => {
  it("hace una sola llamada y devuelve JSON validado", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_WRITING_MODEL", "writer-primary");
    vi.stubEnv("NVIDIA_WRITING_FALLBACK_MODEL", "writer-fallback");
    const fetchMock = vi.fn().mockResolvedValue(response('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    const result = await requestNvidiaStructuredOnce(
      messages,
      ResultSchema,
      {
        temperature: 0.4,
        maxTokens: 80,
        purpose: "writing",
        signal,
      },
    );

    expect(result).toEqual({ data: { ok: true }, model: "writer-primary" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(signal);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      model: "writer-primary",
      max_tokens: 80,
      response_format: { type: "json_object" },
    });
  });

  it("no repara ni cambia de modelo cuando el JSON es inválido", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_WRITING_MODEL", "writer-primary");
    vi.stubEnv("NVIDIA_WRITING_FALLBACK_MODEL", "writer-fallback");
    const fetchMock = vi.fn().mockResolvedValue(response("sin json"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      requestNvidiaStructuredOnce(messages, ResultSchema, {
        temperature: 0.4,
        maxTokens: 80,
        purpose: "writing",
        signal: new AbortController().signal,
      }),
    ).rejects.toEqual(
      expect.objectContaining<NvidiaError>({
        name: "NvidiaError",
        message: "NVIDIA respondió fuera del contrato estructurado.",
        status: 502,
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("respeta el modelo explícito sin activar reservas", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_ANALYSIS_MODEL", "vision-primary");
    const fetchMock = vi.fn().mockResolvedValue(response('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestNvidiaStructuredOnce(
      messages,
      ResultSchema,
      {
        temperature: 0.1,
        maxTokens: 60,
        purpose: "analysis",
        model: "vision-explicit",
        signal: new AbortController().signal,
      },
    );

    expect(result.model).toBe("vision-explicit");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).model).toBe(
      "vision-explicit",
    );
  });

  it("permite una única salida de texto sin modo JSON", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(response("c1: hola"));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestNvidiaTextOnce(messages, {
      temperature: 0.6,
      maxTokens: 120,
      purpose: "writing",
      model: "minimaxai/minimax-m3",
      signal: new AbortController().signal,
    });

    expect(result).toEqual({
      content: "c1: hola",
      model: "minimaxai/minimax-m3",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).not.toHaveProperty(
      "response_format",
    );
  });
});
