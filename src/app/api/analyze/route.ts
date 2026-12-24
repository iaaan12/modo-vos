import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import {
  AnalysisRequestSchema,
  WritingStyleRulesSchema,
} from "@/lib/domain";
import { analyzeScreenshotWithProviders } from "@/lib/ai-provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

class RateLimitError extends Error {
  constructor(
    message: string,
    public readonly retryAfter: number,
  ) {
    super(message);
  }
}

async function enforceRateLimit(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
) {
  const { data, error } = await supabase.rpc("claim_analysis_slot");

  if (error) throw error;
  if (data === "minute") {
    throw new RateLimitError(
      "Llegaste al límite por minuto. Esperá un momento.",
      60,
    );
  }

  if (data === "day") {
    throw new RateLimitError(
      "Llegaste al límite diario de análisis.",
      60 * 60,
    );
  }

  if (data !== "ok") {
    throw new Error("La base no pudo reservar el análisis.");
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  let stage = "parse";

  try {
    const input = AnalysisRequestSchema.parse(await request.json());
    console.info("[api/analyze] started", {
      requestId,
      mode: input.mode,
      style: input.style,
    });

    stage = "authenticate";
    const { supabase, user } = await requireUser();
    stage = "rate_limit";
    await enforceRateLimit(supabase);

    stage = "profile";
    const { data: profileRow, error: profileError } = await supabase
      .from("writing_profiles")
      .select("version, style_rules")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError) throw profileError;

    const parsedProfile = profileRow
      ? WritingStyleRulesSchema.safeParse(profileRow.style_rules)
      : null;
    stage = "ai";
    const generated = await analyzeScreenshotWithProviders({
      imageDataUrl: input.imageDataUrl,
      mode: input.mode,
      style: input.style,
      goal: input.goal,
      profile: parsedProfile?.success ? parsedProfile.data : null,
    }, { signal: request.signal });

    console.info("[api/analyze] generation completed", {
      requestId,
      model: generated.model,
      durationMs: Date.now() - startedAt,
    });

    stage = "save";
    const { data, error } = await supabase
      .from("analyses")
      .insert({
        user_id: user.id,
        mode: input.mode,
        style: input.style,
        goal: input.goal || null,
        situation: generated.data.situation,
        alternatives: generated.data.alternatives,
        model: generated.model,
        profile_version: profileRow?.version ?? null,
      })
      .select(
        "id, mode, style, goal, situation, alternatives, model, profile_version, created_at",
      )
      .single();

    if (error) throw error;
    console.info("[api/analyze] completed", {
      requestId,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json({ analysis: data });
  } catch (error) {
    console.error("[api/analyze] failed", {
      requestId,
      stage,
      durationMs: Date.now() - startedAt,
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : "Unknown error",
    });
    if (error instanceof RateLimitError) {
      return NextResponse.json(
        { error: error.message },
        {
          status: 429,
          headers: { "Retry-After": String(error.retryAfter) },
        },
      );
    }
    return apiError(error);
  }
}
