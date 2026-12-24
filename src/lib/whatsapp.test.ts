import { describe, expect, it } from "vitest";
import {
  buildStylePayload,
  parseWhatsappExport,
} from "@/lib/whatsapp";

const exportText = Array.from({ length: 14 }, (_, index) => {
  const minute = String(index).padStart(2, "0");
  const author = index % 3 === 0 ? "Otra persona" : "Ian";
  return `[16/07/2026, 10:${minute}:00] ${author}: ${
    author === "Ian" ? `jaja q onda ${index}` : `mensaje ${index}`
  }`;
}).join("\n");

describe("parseWhatsappExport", () => {
  it("detecta participantes en el formato entre corchetes", () => {
    const parsed = parseWhatsappExport(exportText);
    expect(parsed.participants.map((person) => person.name)).toEqual([
      "Ian",
      "Otra persona",
    ]);
    expect(parsed.messages).toHaveLength(14);
  });

  it("acepta el formato Android con guion", () => {
    const parsed = parseWhatsappExport(
      "16/07/2026, 9:01 - Ian: hola\n16/07/2026, 9:02 - Sol: holaa",
    );
    expect(parsed.participants).toHaveLength(2);
    expect(parsed.messages[0].text).toBe("hola");
  });

  it("solo construye muestras del participante elegido", () => {
    const many = Array.from({ length: 18 }, (_, index) =>
      `[16/07/2026, 11:${String(index).padStart(2, "0")}:00] Ian: q onda ${index}`,
    ).join("\n");
    const parsed = parseWhatsappExport(
      `${many}\n[16/07/2026, 12:00:00] Sol: contenido privado ajeno`,
    );
    const payload = buildStylePayload(parsed, "Ian");

    expect(payload.metrics.totalMessages).toBe(18);
    expect(payload.samples).not.toContain("contenido privado ajeno");
    expect(payload.samples.every((sample) => sample.startsWith("q onda"))).toBe(
      true,
    );
  });

  it("rechaza exportaciones con pocas muestras propias", () => {
    const parsed = parseWhatsappExport(exportText);
    expect(() => buildStylePayload(parsed, "Ian")).toThrow(
      "al menos 12 mensajes",
    );
  });
});
