import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthenticationError } from "@/lib/auth";
import { NvidiaError } from "@/lib/nvidia";
import { AiProviderError } from "@/lib/ai-provider";

export function apiError(error: unknown) {
  if (error instanceof AuthenticationError) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Hay datos inválidos en la solicitud.",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  if (error instanceof NvidiaError) {
    console.error("NVIDIA API error", {
      name: error.name,
      status: error.status,
      message: error.message,
    });
    const status = [400, 422, 429].includes(error.status)
      ? error.status
      : 502;
    return NextResponse.json(
      {
        error:
          status === 429
            ? "NVIDIA está recibiendo demasiadas solicitudes. Probá de nuevo en un minuto."
            : status === 400 || status === 422
              ? error.message
              : "La IA no pudo completar el análisis. Probá nuevamente.",
      },
      { status },
    );
  }

  if (error instanceof AiProviderError) {
    const status = [400, 422, 429].includes(error.status)
      ? error.status
      : 502;
    return NextResponse.json(
      {
        error:
          status === 400 || status === 422
            ? error.message
            : "La IA no pudo completar el análisis. Probá nuevamente.",
      },
      { status },
    );
  }

  console.error("Unhandled API error", error);
  return NextResponse.json(
    { error: "Ocurrió un error inesperado. Probá de nuevo." },
    { status: 500 },
  );
}
