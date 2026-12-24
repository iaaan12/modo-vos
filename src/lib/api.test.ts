import { describe, expect, it, vi } from "vitest";
import { apiError } from "@/lib/api";
import { NvidiaError } from "@/lib/nvidia";
import { AiProviderError } from "@/lib/ai-provider";

describe("apiError", () => {
  it("explica cuando la captura no tiene un objetivo visual legible", async () => {
    const response = apiError(
      new NvidiaError(
        "No se pudo identificar el último mensaje recibido en la captura.",
        422,
      ),
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      error: "No se pudo identificar el último mensaje recibido en la captura.",
    });
  });

  it("no expone detalles internos ante errores del proveedor", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = apiError(
      new NvidiaError("detalle privado del proveedor", 504),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "La IA no pudo completar el análisis. Probá nuevamente.",
    });
  });

  it("conserva errores accionables del análisis híbrido", async () => {
    const response = apiError(
      new AiProviderError("No se distinguen los roles del chat.", 422),
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      error: "No se distinguen los roles del chat.",
    });
  });

  it("oculta detalles internos del análisis híbrido", async () => {
    const response = apiError(
      new AiProviderError("detalle interno de Groq", 504),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "La IA no pudo completar el análisis. Probá nuevamente.",
    });
  });
});
