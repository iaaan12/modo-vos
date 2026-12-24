import { z } from "zod";
import {
  CompactConversationContextSchema,
  hasUnsupportedCompactTopic,
  selectCompactAlternatives,
  type CompactCandidatePool,
  type CompactConversationContext,
} from "../src/lib/conversation-pipeline";
import type {
  Mode,
  ResponseStyle,
  WritingStyleRules,
} from "../src/lib/domain";
import {
  NvidiaError,
  hasHardCandidateViolation,
  requestNvidiaStructuredOnce,
  requestNvidiaTextOnce,
} from "../src/lib/nvidia";
import {
  GroqError,
  requestGroqStructured,
  requestGroqText,
  type GroqUsage,
} from "../src/lib/groq";
import {
  CompactWritingWireSchema,
  HYBRID_TOKEN_LIMITS,
  buildCompactMinimaxWritingMessages,
  buildCompactWritingMessages,
  applyCompactWritingVoice,
  expandCompactWritingWire,
  parseCompactMinimaxPool,
} from "../src/lib/hybrid-prompts";

type EvaluationCase = {
  id: string;
  mode: Mode;
  style: ResponseStyle;
  goal: string;
  context: CompactConversationContext;
};

const chatContext = (input: {
  id: string;
  style: ResponseStyle;
  outgoing: string;
  incoming: string;
  goal: string;
  stage?: CompactConversationContext["chatStage"];
  reciprocity?: CompactConversationContext["reciprocity"];
}): EvaluationCase => ({
  id: input.id,
  mode: "chat",
  style: input.style,
  goal: input.goal,
  context: CompactConversationContextSchema.parse({
    situation: "chat breve con un hilo concreto para continuar",
    inputKind: "chat",
    platform: "whatsapp",
    roleEvidence: "verde/derecha es me; blanco/izquierda es other",
    roleConfidence: 0.99,
    messages: [
      {
        order: 1,
        text: input.outgoing,
        side: "right",
        bubbleColor: "green",
        speaker: "me",
        speakerConfidence: 0.99,
      },
      {
        order: 2,
        text: input.incoming,
        side: "left",
        bubbleColor: "white",
        speaker: "other",
        speakerConfidence: 0.99,
      },
    ],
    lastOutgoing: input.outgoing,
    targetIncoming: input.incoming,
    activeThreads: [input.incoming],
    alreadyProposed: [input.outgoing],
    chatStage: input.stage ?? "early_flirting",
    reciprocity: input.reciprocity ?? "positive",
    visibleDetails: [],
    mainSubject: "",
    tone: "casual",
    uncertainty: [],
  }),
});

const storyContext = (input: {
  id: string;
  style: ResponseStyle;
  subject: string;
  details: string[];
  goal: string;
}): EvaluationCase => ({
  id: input.id,
  mode: "story",
  style: input.style,
  goal: input.goal,
  context: CompactConversationContextSchema.parse({
    situation: "historia de Instagram con detalles visibles para abrir charla",
    inputKind: "story",
    platform: "instagram",
    roleEvidence: "no aplica: es una historia",
    roleConfidence: 1,
    messages: [],
    lastOutgoing: "",
    targetIncoming: "",
    activeThreads: [],
    alreadyProposed: [],
    chatStage: "opener",
    reciprocity: "unknown",
    visibleDetails: input.details.slice(0, 3).map((text, index) => ({
      text,
      salience: index === 0 ? "primary" : "secondary",
      source: index === 0 ? "subject" : "object",
    })),
    mainSubject: input.subject,
    tone: "casual",
    uncertainty: [],
  }),
});

const CASES: EvaluationCase[] = [
  chatContext({
    id: "chat-divertido-siesta",
    style: "divertido",
    outgoing: "qué hiciste hoy?",
    incoming: "me dormí una siesta de cuatro horas",
    goal: "seguir con humor sin burlarse",
  }),
  chatContext({
    id: "chat-coqueto-cocina",
    style: "coqueto",
    outgoing: "esa pasta la hiciste vos?",
    incoming: "igual yo cocino bastante bien",
    goal: "mostrar interés y darle pie a seguir",
  }),
  chatContext({
    id: "chat-atrevido-persona",
    style: "atrevido",
    outgoing: "me estás dando demasiada confianza",
    incoming: "a ver si sos tan gracioso en persona",
    goal: "subir la tensión con seguridad, sin apurar un encuentro",
  }),
  chatContext({
    id: "chat-romantico-tranquilo",
    style: "romantico",
    outgoing: "sos más de salir o plan tranqui?",
    incoming: "me gustan los planes tranquilos",
    goal: "responder cálido sin sonar intenso",
  }),
  chatContext({
    id: "chat-salvavidas-serie",
    style: "salvavidas",
    outgoing: "arranqué esa serie que me dijiste",
    incoming: "jajaja mal",
    goal: "destrabar la charla sin reclamar",
    stage: "repair",
    reciprocity: "neutral",
  }),
  storyContext({
    id: "story-divertido-perro",
    style: "divertido",
    subject: "un perro pequeño con piloto amarillo",
    details: [
      "perro con piloto amarillo bajo la lluvia",
      "el perro mira serio a cámara",
    ],
    goal: "abrir con una observación graciosa",
  }),
  storyContext({
    id: "story-coqueto-libro",
    style: "coqueto",
    subject: "una persona leyendo en una cafetería",
    details: [
      "libro abierto junto a una taza de café",
      "luz cálida de cafetería",
    ],
    goal: "coquetear desde el detalle sin elogio genérico",
  }),
  storyContext({
    id: "story-atrevido-escalada",
    style: "atrevido",
    subject: "una persona en un muro de escalada",
    details: [
      "persona llegando a la parte alta del muro",
      "presas de escalada de varios colores",
    ],
    goal: "mostrar iniciativa con un desafío liviano",
  }),
  storyContext({
    id: "story-romantico-piano",
    style: "romantico",
    subject: "unas manos tocando el piano",
    details: [
      "manos tocando teclas de piano",
      "partitura escrita a mano",
    ],
    goal: "mostrar atención y calidez sin frase de postal",
  }),
  storyContext({
    id: "story-salvavidas-lluvia",
    style: "salvavidas",
    subject: "una ventana con lluvia y una taza de té",
    details: [
      "gotas de lluvia en la ventana",
      "taza de té junto al vidrio",
    ],
    goal: "abrir una conversación fácil de responder",
  }),
];

const QA_SHORT_VOICE: WritingStyleRules = {
  voiceSummary:
    "Estilo ultraconciso, coloquial y directo, con complicidad y frases cortas.",
  preferredLength: "muy_corto",
  messageParts: 2,
  punctuation: "Sin signos de apertura ni cierre formal.",
  casing: "Minúsculas predominantes.",
  slang: ["q", "re", "nose", "jaja"],
  humor: "Humor seco y exageración breve cuando nace del contexto.",
  flirtIntensity: "baja",
  do: ["Ir al grano.", "Usar abreviaturas comunes con moderación."],
  avoid: ["Oraciones largas.", "Emojis y puntuación formal."],
};

const ScoreSchema = z.object({
  relevance: z.number().int().min(0).max(4),
  naturalness: z.number().int().min(0).max(4),
  style: z.number().int().min(0).max(4),
  sendability: z.number().int().min(0).max(4),
  grounding: z.number().int().min(0).max(4),
  groundingError: z.boolean(),
});

const BlindReviewSchema = z.object({
  a: ScoreSchema,
  b: ScoreSchema,
});

const BLIND_REVIEW_JSON_SCHEMA = {
  type: "object",
  properties: {
    a: {
      type: "object",
      properties: {
        relevance: { type: "integer", minimum: 0, maximum: 4 },
        naturalness: { type: "integer", minimum: 0, maximum: 4 },
        style: { type: "integer", minimum: 0, maximum: 4 },
        sendability: { type: "integer", minimum: 0, maximum: 4 },
        grounding: { type: "integer", minimum: 0, maximum: 4 },
        groundingError: { type: "boolean" },
      },
      required: ["relevance", "naturalness", "style", "sendability", "grounding", "groundingError"],
      additionalProperties: false,
    },
    b: {
      type: "object",
      properties: {
        relevance: { type: "integer", minimum: 0, maximum: 4 },
        naturalness: { type: "integer", minimum: 0, maximum: 4 },
        style: { type: "integer", minimum: 0, maximum: 4 },
        sendability: { type: "integer", minimum: 0, maximum: 4 },
        grounding: { type: "integer", minimum: 0, maximum: 4 },
        groundingError: { type: "boolean" },
      },
      required: ["relevance", "naturalness", "style", "sendability", "grounding", "groundingError"],
      additionalProperties: false,
    },
  },
  required: ["a", "b"],
  additionalProperties: false,
} as const;

function sumUsage(...items: GroqUsage[]) {
  return items.reduce(
    (total, usage) => ({
      promptTokens: total.promptTokens + usage.promptTokens,
      completionTokens: total.completionTokens + usage.completionTokens,
      totalTokens: total.totalTokens + usage.totalTokens,
      cachedTokens: total.cachedTokens + usage.cachedTokens,
      queueTimeSeconds: total.queueTimeSeconds + usage.queueTimeSeconds,
      totalTimeSeconds: total.totalTimeSeconds + usage.totalTimeSeconds,
    }),
    {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      cachedTokens: 0,
      queueTimeSeconds: 0,
      totalTimeSeconds: 0,
    },
  );
}

async function generateHybrid(evaluation: EvaluationCase) {
  const startedAt = Date.now();
  const groqUsages: GroqUsage[] = [];
  let pool: CompactCandidatePool;
  let writerModel: string;
  try {
    if (process.env.QA_SKIP_NVIDIA === "1") {
      throw new Error("NVIDIA omitido por QA_SKIP_NVIDIA.");
    }
    const writer = await requestNvidiaTextOnce(
      buildCompactMinimaxWritingMessages({
        mode: evaluation.mode,
        style: evaluation.style,
        goal: evaluation.goal,
        context: evaluation.context,
        profile: QA_SHORT_VOICE,
      }),
      {
        purpose: "writing",
        model: "minimaxai/minimax-m3",
        temperature: 0.7,
        maxTokens: 220,
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (process.env.QA_DEBUG_OUTPUT === "1") {
      console.error(`[qa:hybrid] salida MiniMax ${evaluation.id}:\n${writer.content}`);
    }
    pool = parseCompactMinimaxPool(writer.content, evaluation.context);
    if (
      pool.candidates.filter(
        (candidate) =>
          !hasHardCandidateViolation(candidate.messages) &&
          !hasUnsupportedCompactTopic(candidate.messages, evaluation.context),
      ).length < 3
    ) {
      throw new Error("MiniMax no superó el filtro local.");
    }
    writerModel = writer.model;
  } catch (error) {
    console.error(
      `[qa:hybrid] MiniMax omitido en ${evaluation.id}: ${error instanceof Error ? error.message : "error"}`,
    );
    const groqWriterModel =
      process.env.QA_GROQ_WRITING_MODEL ||
      process.env.GROQ_FAST_WRITING_MODEL ||
      "qwen/qwen3.6-27b";
    const writer = await requestGroqText(
      buildCompactMinimaxWritingMessages({
        mode: evaluation.mode,
        style: evaluation.style,
        goal: evaluation.goal,
        context: evaluation.context,
        profile: QA_SHORT_VOICE,
      }),
      {
        purpose: "writing",
        model: groqWriterModel,
        maxCompletionTokens: groqWriterModel.startsWith("openai/")
          ? 1_200
          : 220,
        temperature: 0.45,
        reasoningEffort: groqWriterModel.startsWith("openai/")
          ? "low"
          : groqWriterModel.startsWith("qwen/")
            ? "none"
            : undefined,
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (process.env.QA_DEBUG_OUTPUT === "1") {
      console.error(`[qa:hybrid] salida Groq ${evaluation.id}:\n${writer.content}`);
    }
    pool = parseCompactMinimaxPool(writer.content, evaluation.context);
    writerModel = writer.model;
    groqUsages.push(writer.usage);
  }
  const selected = selectCompactAlternatives({
    context: evaluation.context,
    pool,
    judgment: null,
    isUnsafe: hasHardCandidateViolation,
    mode: evaluation.mode,
    style: evaluation.style,
  });
  return {
    messages: selected.alternatives.map((item) =>
      applyCompactWritingVoice(item.messages[0] ?? "", QA_SHORT_VOICE),
    ),
    durationMs: Date.now() - startedAt,
    usage: sumUsage(...groqUsages),
    models: [writerModel, "local-selection"],
  };
}

async function generateNvidiaBaseline(evaluation: EvaluationCase) {
  const startedAt = Date.now();
  const writer = await requestNvidiaStructuredOnce(
    buildCompactWritingMessages({
      mode: evaluation.mode,
      style: evaluation.style,
      goal: evaluation.goal,
      context: evaluation.context,
      profile: QA_SHORT_VOICE,
    }),
    CompactWritingWireSchema,
    {
      purpose: "writing",
      temperature: 0.65,
      maxTokens: HYBRID_TOKEN_LIMITS.writingMaxCompletionTokens,
      signal: AbortSignal.timeout(180_000),
    },
  );
  const selected = selectCompactAlternatives({
    context: evaluation.context,
    pool: expandCompactWritingWire(writer.data),
    judgment: null,
    isUnsafe: hasHardCandidateViolation,
  });
  return {
    messages: selected.alternatives.map((item) => item.messages[0]),
    durationMs: Date.now() - startedAt,
    model: writer.model,
  };
}

async function reviewBlind(
  evaluation: EvaluationCase,
  a: string[],
  b: string[],
) {
  return requestGroqStructured(
    [
      {
        role: "system",
        content:
          "Evaluá dos sets anónimos de respuestas de chamuyo argentino. No redactes. Puntúa 0..4: relevancia al objetivo, naturalidad, ajuste al estilo pedido, facilidad real de enviar/contestar y anclaje al contexto. groundingError=true si inventa un hecho, reciprocidad, intención o detalle. No favorezcas frases más largas. Sólo JSON.",
      },
      {
        role: "user",
        content: JSON.stringify({
          mode: evaluation.mode,
          style: evaluation.style,
          goal: evaluation.goal,
          context: {
            messages: evaluation.context.messages.map(({ speaker, text }) => ({ speaker, text })),
            target: evaluation.context.targetIncoming,
            subject: evaluation.context.mainSubject,
            details: evaluation.context.visibleDetails.map((item) => item.text),
          },
          a,
          b,
        }),
      },
    ],
    BlindReviewSchema,
    {
      purpose: "judging",
      format: "json_schema",
      schemaName: "qa_blind_review",
      jsonSchema: BLIND_REVIEW_JSON_SCHEMA,
      maxCompletionTokens: 320,
      temperature: 0,
      reasoningEffort: "low",
      signal: AbortSignal.timeout(12_000),
    },
  );
}

function scoreTotal(score: z.infer<typeof ScoreSchema>) {
  return score.relevance + score.naturalness + score.style + score.sendability + score.grounding;
}

function percentile95(values: number[]) {
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.max(0, Math.ceil(ordered.length * 0.95) - 1)] ?? 0;
}

type EvaluationResult = {
  id: string;
  mode: Mode;
  style: ResponseStyle;
  hybrid: Awaited<ReturnType<typeof generateHybrid>>;
  baseline: Awaited<ReturnType<typeof generateNvidiaBaseline>>;
  blindOrder: { a: "hybrid" | "baseline"; b: "hybrid" | "baseline" };
  scores: {
    hybrid: z.infer<typeof ScoreSchema>;
    baseline: z.infer<typeof ScoreSchema>;
  };
  outcome: "win" | "tie" | "loss";
};

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  callback: (item: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await callback(items[index] as T, index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function withQaRateLimit<T>(label: string, operation: () => Promise<T>) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!(error instanceof GroqError) || error.code !== "rate_limit") {
        throw error;
      }
      const waitMs = Math.min(
        60_000,
        Math.max(8_000, (error.retryAfterSeconds ?? 30) * 1_000),
      );
      console.error(`[qa:hybrid] límite Groq en ${label}; espera ${waitMs}ms`);
      await wait(waitMs);
    }
  }
  throw new Error(`Groq siguió limitado durante ${label}.`);
}

async function withNvidiaQaRateLimit<T>(
  label: string,
  operation: () => Promise<T>,
) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!(error instanceof NvidiaError) || error.status !== 429) throw error;
      console.error(`[qa:hybrid] límite NVIDIA en ${label}; espera 15000ms`);
      await wait(15_000);
    }
  }
  throw new Error(`NVIDIA siguió limitado durante ${label}.`);
}

async function main() {
  const requestedLimit = Number(process.env.QA_CASE_LIMIT || CASES.length);
  const requestedId = process.env.QA_CASE_ID?.trim();
  const cases = requestedId
    ? CASES.filter((item) => item.id === requestedId)
    : CASES.slice(
        0,
        Number.isFinite(requestedLimit) && requestedLimit > 0
          ? Math.min(CASES.length, Math.floor(requestedLimit))
          : CASES.length,
      );
  if (!cases.length) throw new Error("QA_CASE_ID no coincide con un caso.");
  if (process.argv.includes("--baseline-smoke")) {
    const baseline = await generateNvidiaBaseline(cases[0] as EvaluationCase);
    console.log(JSON.stringify(baseline, null, 2));
    return;
  }
  if (process.argv.includes("--baseline-only")) {
    const baselines = await mapWithConcurrency(
      cases,
      1,
      async (evaluation, index) => {
        console.error(
          `[qa:hybrid] NVIDIA ${index + 1}/${cases.length} ${evaluation.id}`,
        );
        return withNvidiaQaRateLimit(evaluation.id, () =>
          generateNvidiaBaseline(evaluation),
        );
      },
    );
    console.log(
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          p95DurationMs: percentile95(
            baselines.map((item) => item.durationMs),
          ),
          results: cases.map((evaluation, index) => ({
            id: evaluation.id,
            mode: evaluation.mode,
            style: evaluation.style,
            ...baselines[index],
          })),
        },
        null,
        2,
      ),
    );
    return;
  }
  const hybridResults: Array<
    Awaited<ReturnType<typeof generateHybrid>>
  > = [];
  for (const [index, evaluation] of cases.entries()) {
    console.error(`[qa:hybrid] Groq ${index + 1}/${cases.length} ${evaluation.id}`);
    hybridResults.push(
      await withQaRateLimit(evaluation.id, () => generateHybrid(evaluation)),
    );
    if (index < cases.length - 1) await wait(10_000);
  }
  if (process.argv.includes("--hybrid-only")) {
    const maxFallbackGroqTokens = Math.max(
      ...hybridResults.map((item) => item.usage.totalTokens),
    );
    const estimatedMaxGroqTokensPerRequest =
      2_600 + maxFallbackGroqTokens;
    const p95DurationMs = percentile95(
      hybridResults.map((item) => item.durationMs),
    );
    const fallbackCount = hybridResults.filter(
      (item) => item.models[0] !== "minimaxai/minimax-m3",
    ).length;
    const passed =
      hybridResults.length === cases.length &&
      hybridResults.every((item) => item.messages.length === 3) &&
      estimatedMaxGroqTokensPerRequest <= 4_000 &&
      p95DurationMs < 65_000;
    console.log(
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          summary: {
            passed,
            fallbackCount,
            maxFallbackGroqTokens,
            estimatedMaxGroqTokensPerRequest,
            p95DurationMs,
          },
          results: cases.map((evaluation, index) => ({
            id: evaluation.id,
            mode: evaluation.mode,
            style: evaluation.style,
            ...hybridResults[index],
          })),
        },
        null,
        2,
      ),
    );
    if (!passed) process.exitCode = 1;
    return;
  }
  const baselineResults = await mapWithConcurrency(
    cases,
    1,
    async (evaluation, index) => {
      console.error(`[qa:hybrid] NVIDIA ${index + 1}/${cases.length} ${evaluation.id}`);
      return withNvidiaQaRateLimit(evaluation.id, () =>
        generateNvidiaBaseline(evaluation),
      );
    },
  );
  const results: EvaluationResult[] = [];
  for (const [index, evaluation] of cases.entries()) {
    console.error(`[qa:hybrid] revisión ${index + 1}/${cases.length} ${evaluation.id}`);
    const hybrid = hybridResults[index] as Awaited<ReturnType<typeof generateHybrid>>;
    const baseline = baselineResults[index] as Awaited<ReturnType<typeof generateNvidiaBaseline>>;
    const hybridIsA = index % 2 === 0;
    const review = await withQaRateLimit(
      `revisión ${evaluation.id}`,
      () =>
        reviewBlind(
          evaluation,
          hybridIsA ? hybrid.messages : baseline.messages,
          hybridIsA ? baseline.messages : hybrid.messages,
        ),
    );
    const hybridScore = hybridIsA ? review.data.a : review.data.b;
    const baselineScore = hybridIsA ? review.data.b : review.data.a;
    const hybridTotal = scoreTotal(hybridScore);
    const baselineTotal = scoreTotal(baselineScore);
    results.push({
      id: evaluation.id,
      mode: evaluation.mode,
      style: evaluation.style,
      hybrid,
      baseline,
      blindOrder: hybridIsA ? { a: "hybrid", b: "baseline" } : { a: "baseline", b: "hybrid" },
      scores: { hybrid: hybridScore, baseline: baselineScore },
      outcome: hybridTotal > baselineTotal ? "win" : hybridTotal === baselineTotal ? "tie" : "loss",
    });
  }

  const dimensions = ["relevance", "naturalness", "style", "sendability", "grounding"] as const;
  const averages = Object.fromEntries(
    dimensions.map((dimension) => [
      dimension,
      {
        hybrid: results.reduce((sum, item) => sum + item.scores.hybrid[dimension], 0) / results.length,
        baseline: results.reduce((sum, item) => sum + item.scores.baseline[dimension], 0) / results.length,
      },
    ]),
  );
  const wins = results.filter((item) => item.outcome === "win").length;
  const ties = results.filter((item) => item.outcome === "tie").length;
  const losses = results.filter((item) => item.outcome === "loss").length;
  const hybridGroundingErrors = results.filter((item) => item.scores.hybrid.groundingError).length;
  const maxTokens = Math.max(...results.map((item) => item.hybrid.usage.totalTokens));
  const p95DurationMs = percentile95(results.map((item) => item.hybrid.durationMs));
  const dimensionsPreserved = dimensions.every(
    (dimension) => averages[dimension].hybrid >= averages[dimension].baseline,
  );
  const passed =
    wins + ties >= 8 &&
    dimensionsPreserved &&
    hybridGroundingErrors === 0 &&
    maxTokens <= 3_000 &&
    p95DurationMs < 35_000;
  const report = {
    generatedAt: new Date().toISOString(),
    comparison: "Groq compacto vs NVIDIA compacto sobre el mismo contexto confirmado",
    summary: {
      passed,
      wins,
      ties,
      losses,
      hybridGroundingErrors,
      dimensionsPreserved,
      averages,
      maxTokens,
      p95DurationMs,
    },
    results,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!passed) process.exitCode = 1;
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
