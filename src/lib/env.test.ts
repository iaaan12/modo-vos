import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getGroqEnv,
  getNvidiaEnv,
  isGroqPipelineEnabled,
} from "@/lib/env";

describe("getGroqEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("usa defaults server-side", () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubEnv("GROQ_PIPELINE_ENABLED", "1");

    expect(getGroqEnv()).toEqual({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://api.groq.com/openai/v1",
      visionModel: "qwen/qwen3.6-27b",
      writingModel: "openai/gpt-oss-120b",
      judgeModel: "openai/gpt-oss-20b",
    });

  });

  it("activa el pipeline sólo con el flag exacto", () => {
    for (const value of [undefined, "", "0", "true", "01", " 1 "]) {
      if (value === undefined) {
        vi.unstubAllEnvs();
      } else {
        vi.stubEnv("GROQ_PIPELINE_ENABLED", value);
      }
      expect(isGroqPipelineEnabled()).toBe(false);
    }

    vi.stubEnv("GROQ_PIPELINE_ENABLED", "1");
    expect(isGroqPipelineEnabled()).toBe(true);
  });

  it("permite overrides de URL y modelos", () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    vi.stubEnv("GROQ_BASE_URL", "https://groq.example.test/v1/");
    vi.stubEnv("GROQ_VISION_MODEL", "vision-override");
    vi.stubEnv("GROQ_WRITING_MODEL", "writing-override");
    vi.stubEnv("GROQ_JUDGE_MODEL", "judge-override");
    vi.stubEnv("GROQ_PIPELINE_ENABLED", "1");

    expect(getGroqEnv()).toEqual({
      enabled: true,
      apiKey: "test-key",
      baseUrl: "https://groq.example.test/v1",
      visionModel: "vision-override",
      writingModel: "writing-override",
      judgeModel: "judge-override",
    });
  });

  it("exige GROQ_API_KEY cuando se lee la configuración", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GROQ_PIPELINE_ENABLED", "1");

    expect(() => getGroqEnv()).toThrowError("Falta GROQ_API_KEY.");
  });

  it("no rompe el pipeline NVIDIA si Groq está desactivado", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GROQ_PIPELINE_ENABLED", "0");
    vi.stubEnv("NVIDIA_API_KEY", "nvidia-test-key");

    expect(isGroqPipelineEnabled()).toBe(false);
    expect(getGroqEnv()).toMatchObject({ enabled: false, apiKey: undefined });
    expect(getNvidiaEnv().apiKey).toBe("nvidia-test-key");
  });

  it("ignora cualquier alias NEXT_PUBLIC_* de Groq", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GROQ_PIPELINE_ENABLED", "1");
    vi.stubEnv("NEXT_PUBLIC_GROQ_API_KEY", "public-key-must-not-be-used");
    vi.stubEnv("NEXT_PUBLIC_GROQ_VISION_MODEL", "public-vision-model");
    vi.stubEnv("NEXT_PUBLIC_GROQ_WRITING_MODEL", "public-writing-model");
    vi.stubEnv("NEXT_PUBLIC_GROQ_JUDGE_MODEL", "public-judge-model");

    expect(() => getGroqEnv()).toThrowError("Falta GROQ_API_KEY.");
  });

  it("no documenta variables NEXT_PUBLIC_GROQ", () => {
    const envExample = readFileSync(
      resolve(process.cwd(), ".env.example"),
      "utf8",
    );
    expect(envExample).not.toMatch(/^NEXT_PUBLIC_GROQ_/m);
  });
});

describe("getNvidiaEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("usa un modelo visual activo cuando no hay overrides de NVIDIA", () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "");
    vi.stubEnv("NVIDIA_ANALYSIS_MODEL", "");
    vi.stubEnv("NVIDIA_ANALYSIS_FALLBACK_MODEL", "");

    expect(getNvidiaEnv("analysis")).toMatchObject({
      model: "nvidia/nemotron-nano-12b-v2-vl",
      fallbackModel: undefined,
    });
  });

  it("no recomienda modelos NVIDIA retirados en el entorno de ejemplo", () => {
    const envExample = readFileSync(
      resolve(process.cwd(), ".env.example"),
      "utf8",
    );

    expect(envExample).not.toContain("qwen/qwen3.5-122b-a10b");
    expect(envExample).not.toContain("qwen/qwen3.5-397b-a17b");
  });

  it("permite modelos separados para análisis, perfil, redacción y juez", () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "modelo-base");
    vi.stubEnv("NVIDIA_ANALYSIS_MODEL", "minimaxai/minimax-m3");
    vi.stubEnv("NVIDIA_ANALYSIS_FALLBACK_MODEL", "modelo-visual-reserva");
    vi.stubEnv("NVIDIA_PROFILE_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv("NVIDIA_WRITING_MODEL", "qwen/qwen3.5-397b-a17b");
    vi.stubEnv("NVIDIA_WRITING_FALLBACK_MODEL", "modelo-redaccion-reserva");
    vi.stubEnv("NVIDIA_JUDGE_MODEL", "modelo-juez");
    vi.stubEnv("NVIDIA_JUDGE_FALLBACK_MODEL", "modelo-juez-reserva");

    expect(getNvidiaEnv("analysis").model).toBe("minimaxai/minimax-m3");
    expect(getNvidiaEnv("profile").model).toBe(
      "qwen/qwen3.5-122b-a10b",
    );
    expect(getNvidiaEnv("writing").model).toBe(
      "qwen/qwen3.5-397b-a17b",
    );
    expect(getNvidiaEnv("analysis").fallbackModel).toBe(
      "modelo-visual-reserva",
    );
    expect(getNvidiaEnv("writing").fallbackModel).toBe(
      "modelo-redaccion-reserva",
    );
    expect(getNvidiaEnv("judging").model).toBe("modelo-juez");
    expect(getNvidiaEnv("judging").fallbackModel).toBe(
      "modelo-juez-reserva",
    );
    expect(getNvidiaEnv().model).toBe("modelo-base");
  });

  it("usa el modelo de perfil para redactar si no hay uno específico", () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "modelo-base");
    vi.stubEnv("NVIDIA_PROFILE_MODEL", "qwen/qwen3.5-122b-a10b");

    expect(getNvidiaEnv("writing").model).toBe(
      "qwen/qwen3.5-122b-a10b",
    );
    expect(getNvidiaEnv("writing").fallbackModel).toBe("modelo-base");
  });
});
