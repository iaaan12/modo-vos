import { z } from "zod";

export const ModeSchema = z.enum(["chat", "story"]);
export type Mode = z.infer<typeof ModeSchema>;

export const ResponseStyleSchema = z.enum([
  "divertido",
  "coqueto",
  "atrevido",
  "romantico",
  "salvavidas",
]);
export type ResponseStyle = z.infer<typeof ResponseStyleSchema>;

export const RESPONSE_STYLES: ReadonlyArray<{
  id: ResponseStyle;
  label: string;
  description: string;
  emoji: string;
}> = [
  {
    id: "divertido",
    label: "Divertido",
    description: "Observación y remate con gracia",
    emoji: "😎",
  },
  {
    id: "coqueto",
    label: "Coqueto",
    description: "Interés sutil, pero con intención",
    emoji: "😘",
  },
  {
    id: "atrevido",
    label: "Atrevido",
    description: "Va al frente y sube la tensión",
    emoji: "🔥",
  },
  {
    id: "romantico",
    label: "Romántico",
    description: "Cálido, específico y sincero",
    emoji: "😍",
  },
  {
    id: "salvavidas",
    label: "Salvavidas",
    description: "Destraba sin quedar pesado",
    emoji: "🛟",
  },
] as const;

export const StyleMetricsSchema = z.object({
  totalMessages: z.number().int().min(1).max(100_000),
  medianWords: z.number().min(0).max(500),
  medianCharacters: z.number().min(0).max(5_000),
  averageBurstSize: z.number().min(1).max(100),
  questionRate: z.number().min(0).max(1),
  exclamationRate: z.number().min(0).max(1),
  finalPunctuationRate: z.number().min(0).max(1),
  uppercaseRate: z.number().min(0).max(1),
  emojiRate: z.number().min(0).max(1),
  commonShortenings: z.array(z.string().min(1).max(24)).max(12),
});
export type StyleMetrics = z.infer<typeof StyleMetricsSchema>;

export const WritingStyleRulesSchema = z.object({
  voiceSummary: z.string().min(10).max(500),
  preferredLength: z.enum(["muy_corto", "corto", "medio"]),
  messageParts: z.number().int().min(1).max(3),
  punctuation: z.string().min(3).max(180),
  casing: z.string().min(3).max(180),
  slang: z.array(z.string().min(1).max(60)).max(10),
  humor: z.string().min(3).max(180),
  flirtIntensity: z.enum(["baja", "media", "alta"]),
  do: z.array(z.string().min(1).max(140)).min(2).max(8),
  avoid: z.array(z.string().min(1).max(140)).min(2).max(8),
});
export type WritingStyleRules = z.infer<typeof WritingStyleRulesSchema>;

export const ProfileRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  metrics: StyleMetricsSchema,
  samples: z
    .array(z.string().trim().min(1).max(500))
    .min(12)
    .max(80),
});

export const ResponseAlternativeSchema = z.object({
  messages: z
    .array(z.string().trim().min(1).max(240))
    .min(1)
    .max(3),
});
export type ResponseAlternative = z.infer<typeof ResponseAlternativeSchema>;

export const AiAnalysisOutputSchema = z.object({
  situation: z.string().trim().min(3).max(300),
  alternatives: z.array(ResponseAlternativeSchema).length(3),
});
export type AiAnalysisOutput = z.infer<typeof AiAnalysisOutputSchema>;

export const AnalysisRequestSchema = z.object({
  mode: ModeSchema,
  style: ResponseStyleSchema,
  goal: z.string().trim().max(300).optional().default(""),
  imageDataUrl: z
    .string()
    .max(240_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,/),
});

export const StoredAnalysisSchema = z.object({
  id: z.string().uuid(),
  mode: ModeSchema,
  style: ResponseStyleSchema,
  goal: z.string().nullable(),
  situation: z.string(),
  alternatives: z.array(ResponseAlternativeSchema).length(3),
  model: z.string(),
  profile_version: z.number().int().nullable(),
  created_at: z.string(),
});
export type StoredAnalysis = z.infer<typeof StoredAnalysisSchema>;

export const DEFAULT_STYLE_RULES: WritingStyleRules = {
  voiceSummary:
    "Español rioplatense casual, directo y natural; respuestas breves que suenan humanas.",
  preferredLength: "corto",
  messageParts: 2,
  punctuation: "Puntuación liviana y sin cierre formal innecesario.",
  casing: "Minúsculas naturales; mayúsculas solo para énfasis o risa.",
  slang: ["vos", "q", "jaja"],
  humor: "Humor espontáneo y pequeñas cargadas sin humillar.",
  flirtIntensity: "media",
  do: [
    "usar voseo argentino",
    "mantener las respuestas breves",
    "sonar relajado y seguro",
  ],
  avoid: [
    "frases solemnes o demasiado pulidas",
    "abusar de emojis",
    "sonar insistente o manipulador",
  ],
};
