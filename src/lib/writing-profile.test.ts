import { describe, expect, it } from "vitest";
import type { WritingStyleRules } from "@/lib/domain";
import {
  isSafeSlangMarker,
  prepareWritingVoice,
} from "@/lib/writing-profile";

const overfittedProfile: WritingStyleRules = {
  voiceSummary:
    "Estilo ultraconciso y coloquial, con tono directo y a veces sarcástico.",
  preferredLength: "muy_corto",
  messageParts: 2,
  punctuation: "Omitir cierres formales.",
  casing: "Minúsculas predominantes.",
  slang: ["q", "hdp", "falopa", "pajaaaa", "maaal", "qno", "re"],
  humor: "Sarcasmo seco y risas escritas.",
  flirtIntensity: "baja",
  do: [
    "Usar abreviaturas comunes.",
    "Usar jerga local para denotar complicidad.",
    "Incluir risas escritas en contextos de broma.",
    "Ser directo al expresar desacuerdo o crítica leve.",
    "Responder con monosílabos para confirmar recepción.",
  ],
  avoid: [
    "Ser demasiado formal.",
    "Dar explicaciones extensas.",
    "Usar puntuación formal.",
    "Usar mayúsculas sostenidas.",
    "Usar emojis.",
    "Usar vocabulario académico.",
    "Mostrar emotividad excesiva.",
    "Escribir demasiado.",
  ],
};

describe("prepareWritingVoice", () => {
  it("preserva la forma y elimina jerga o reglas de contenido riesgosas", () => {
    const voice = prepareWritingVoice(overfittedProfile);

    expect(voice.preferredLength).toBe("muy_corto");
    expect(voice.messageParts).toBe(2);
    expect(voice.slang).toEqual(["q", "maaal", "re"]);
    expect(voice.do).toEqual(["Usar abreviaturas comunes."]);
    expect(voice).not.toHaveProperty("flirtIntensity");
    expect(voice.avoid.join(" ")).toContain("no insertar jerga");
  });

  it("no modifica el perfil persistido", () => {
    const before = structuredClone(overfittedProfile);

    prepareWritingVoice(overfittedProfile);

    expect(overfittedProfile).toEqual(before);
  });
});

describe("isSafeSlangMarker", () => {
  it.each(["hdp", "falopa", "pajaaaa", "qno", "pelotudo"])(
    "rechaza %s",
    (value) => {
      expect(isSafeSlangMarker(value)).toBe(false);
    },
  );

  it.each(["q", "jaja", "re", "maaal"])("acepta %s", (value) => {
    expect(isSafeSlangMarker(value)).toBe(true);
  });
});
