const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_GROQ_VISION_MODEL = "qwen/qwen3.6-27b";
const DEFAULT_GROQ_WRITING_MODEL = "openai/gpt-oss-120b";
const DEFAULT_GROQ_JUDGE_MODEL = "openai/gpt-oss-20b";
const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_NVIDIA_MODEL = "nvidia/nemotron-nano-12b-v2-vl";

export type NvidiaPurpose = "analysis" | "profile" | "writing" | "judging";

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  return { url, anonKey };
}

export function isGroqPipelineEnabled() {
  return process.env.GROQ_PIPELINE_ENABLED === "1";
}

export function getGroqEnv() {
  const apiKey = process.env.GROQ_API_KEY || undefined;
  const baseUrl = (
    process.env.GROQ_BASE_URL || DEFAULT_GROQ_BASE_URL
  ).replace(/\/$/, "");
  const visionModel =
    process.env.GROQ_VISION_MODEL || DEFAULT_GROQ_VISION_MODEL;
  const writingModel =
    process.env.GROQ_WRITING_MODEL || DEFAULT_GROQ_WRITING_MODEL;
  const judgeModel =
    process.env.GROQ_JUDGE_MODEL || DEFAULT_GROQ_JUDGE_MODEL;
  const pipelineRequested = isGroqPipelineEnabled();

  if (pipelineRequested && !apiKey) {
    throw new Error("Falta GROQ_API_KEY.");
  }

  return {
    enabled: Boolean(
      pipelineRequested &&
        apiKey &&
        visionModel &&
        writingModel &&
        judgeModel,
    ),
    apiKey,
    baseUrl,
    visionModel,
    writingModel,
    judgeModel,
  };
}

export function getNvidiaEnv(purpose?: NvidiaPurpose) {
  const apiKey = process.env.NVIDIA_API_KEY;

  if (!apiKey) {
    throw new Error("Falta NVIDIA_API_KEY.");
  }

  const defaultModel = process.env.NVIDIA_MODEL || DEFAULT_NVIDIA_MODEL;
  const model =
    purpose === "analysis"
      ? process.env.NVIDIA_ANALYSIS_MODEL || defaultModel
      : purpose === "profile"
        ? process.env.NVIDIA_PROFILE_MODEL || defaultModel
        : purpose === "writing"
          ? process.env.NVIDIA_WRITING_MODEL ||
            process.env.NVIDIA_PROFILE_MODEL ||
            defaultModel
          : purpose === "judging"
            ? process.env.NVIDIA_JUDGE_MODEL || defaultModel
          : defaultModel;
  const fallbackModel =
    purpose === "analysis"
      ? process.env.NVIDIA_ANALYSIS_FALLBACK_MODEL || defaultModel
      : purpose === "writing"
        ? process.env.NVIDIA_WRITING_FALLBACK_MODEL ||
          process.env.NVIDIA_ANALYSIS_MODEL ||
          defaultModel
        : purpose === "judging"
          ? process.env.NVIDIA_JUDGE_FALLBACK_MODEL ||
            process.env.NVIDIA_ANALYSIS_MODEL ||
            process.env.NVIDIA_WRITING_FALLBACK_MODEL ||
            defaultModel
        : undefined;

  return {
    apiKey,
    baseUrl: (
      process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL
    ).replace(/\/$/, ""),
    model,
    fallbackModel: fallbackModel === model ? undefined : fallbackModel,
  };
}

export function getSiteUrl(requestOrigin?: string) {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }

  if (requestOrigin) {
    return requestOrigin;
  }

  return "http://localhost:3000";
}
