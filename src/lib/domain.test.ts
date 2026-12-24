import { describe, expect, it } from "vitest";
import {
  AiAnalysisOutputSchema,
  AnalysisRequestSchema,
} from "@/lib/domain";

describe("AiAnalysisOutputSchema", () => {
  const alternative = { messages: ["hola", "cómo va?"] };

  it("exige exactamente tres alternativas", () => {
    expect(
      AiAnalysisOutputSchema.safeParse({
        situation: "La charla está abierta.",
        alternatives: [alternative, alternative, alternative],
      }).success,
    ).toBe(true);

    expect(
      AiAnalysisOutputSchema.safeParse({
        situation: "La charla está abierta.",
        alternatives: [alternative, alternative],
      }).success,
    ).toBe(false);
  });

  it("limita cada alternativa a uno, dos o tres mensajes", () => {
    expect(
      AiAnalysisOutputSchema.safeParse({
        situation: "La charla está abierta.",
        alternatives: [
          { messages: ["1", "2", "3", "4"] },
          alternative,
          alternative,
        ],
      }).success,
    ).toBe(false);
  });
});

describe("AnalysisRequestSchema", () => {
  it("acepta una captura codificada y objetivo opcional", () => {
    expect(
      AnalysisRequestSchema.safeParse({
        mode: "chat",
        style: "divertido",
        imageDataUrl: "data:image/jpeg;base64,ZmFrZQ==",
      }).success,
    ).toBe(true);
  });
});
