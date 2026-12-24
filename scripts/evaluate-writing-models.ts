import {
  buildAnalysisText,
  evaluateAnalysisQuality,
  hasUnsafeLexicalViolation,
  sanitizeResponseMessages,
} from "../src/lib/nvidia";
import { getNvidiaEnv } from "../src/lib/env";
import type {
  AiAnalysisOutput,
  ResponseStyle,
  WritingStyleRules,
} from "../src/lib/domain";

const profile: WritingStyleRules = {
  voiceSummary:
    "Estilo ultraconciso y coloquial, con frases cortas, abreviaturas informales y tono directo.",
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
    "Ser directo al expresar desacuerdo o crítica leve.",
    "Responder con monosílabos para confirmar recepción.",
  ],
  avoid: ["Ser formal.", "Dar explicaciones extensas."],
};

const visualContext = {
  situation:
    "Perfil de una persona con una bio sobre no quedarse con las ganas",
  conversationContext:
    "Perfil sin conversación previa; oportunidad para romper el hielo",
  lastIncoming: "",
  visibleDetails: [
    "la bio dice que la vida es muy corta para quedarse con las ganas",
  ],
  tone: "casual",
  uncertainty: [],
};

function parseDraft(content: string) {
  const firstBrace = content.indexOf("{");
  const lastBrace = content.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("El modelo no devolvió un objeto JSON.");
  }
  return JSON.parse(content.slice(firstBrace, lastBrace + 1)) as {
    situation: string;
    alternatives: Array<{
      strategy: string;
      grounding: string;
      messages: string[];
    }>;
  };
}

function toOutput(draft: ReturnType<typeof parseDraft>) {
  return {
    situation: draft.situation,
    alternatives: draft.alternatives.map(({ messages }) => ({
      messages: sanitizeResponseMessages(messages),
    })),
  } satisfies AiAnalysisOutput;
}

async function evaluateModel(model: string, style: ResponseStyle) {
  const { apiKey, baseUrl } = getNvidiaEnv("writing");
  const prompt = buildAnalysisText({
    mode: "chat",
    style,
    profile,
    visualContext,
  });
  const startedAt = Date.now();
  const messages = [
    {
      role: "system",
      content:
        "Sos ModoVos. Escribí chamuyo natural y respondé únicamente JSON válido.",
    },
    { role: "user", content: prompt },
  ];

  async function requestDraft(
    requestMessages: typeof messages,
    temperature: number,
  ) {
    const isMiniMax = model.startsWith("minimaxai/");
    const omitsChatTemplate =
      model.startsWith("mistralai/") || model === "moonshotai/kimi-k2.6";
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: requestMessages,
        temperature,
        ...(!isMiniMax ? { top_p: 0.8 } : {}),
        max_tokens: 1_000,
        ...(!omitsChatTemplate
          ? {
              chat_template_kwargs: isMiniMax
                ? { thinking_mode: "disabled" }
                : { enable_thinking: false },
            }
          : {}),
        ...(!isMiniMax && !omitsChatTemplate
          ? { response_format: { type: "json_object" } }
          : {}),
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!response.ok) {
      throw new Error(`${model}: ${response.status} ${await response.text()}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{
        message?: { content?: string; reasoning_content?: string };
      }>;
    };
    const message = payload.choices?.[0]?.message;
    return parseDraft(message?.content || message?.reasoning_content || "");
  }

  const firstDraft = await requestDraft(messages, 0.4);
  const firstOutput = toOutput(firstDraft);
  const firstIssues = evaluateAnalysisQuality(firstOutput, {
    mode: "chat",
    style,
    profile,
  });
  if (!firstIssues.length) {
    return {
      model,
      style,
      durationMs: Date.now() - startedAt,
      retried: false,
      selected: "first",
      firstIssues,
      refinedIssues: [],
      issues: [],
      unsafe: hasUnsafeLexicalViolation(firstOutput),
      output: firstOutput,
    };
  }
  const refinedDraft = await requestDraft(
    [
      ...messages,
      { role: "assistant", content: JSON.stringify(firstDraft) },
      {
        role: "user",
        content: `Actuá como editor final argentino. Reescribí las tres opciones desde cero y corregí estos defectos:\n${firstIssues.length ? `- ${firstIssues.join("\n- ")}` : "- Ninguno automático; revisá naturalidad, claridad, gramática, voseo e intención."}\nDescartá cualquier frase que provoque ¿qué quiso decir?, presión o una referencia inventada. Devolvé sólo el JSON requerido.`,
      },
    ],
    0.25,
  );
  const refinedOutput = toOutput(refinedDraft);
  const refinedIssues = evaluateAnalysisQuality(refinedOutput, {
    mode: "chat",
    style,
    profile,
  });
  const candidates = [
    { name: "first", output: firstOutput, issues: firstIssues, order: 0 },
    {
      name: "refined",
      output: refinedOutput,
      issues: refinedIssues,
      order: 1,
    },
  ];

  if (firstIssues.length && refinedIssues.length) {
    const finalDraft = await requestDraft(
      [
        ...messages,
        { role: "assistant", content: JSON.stringify(refinedDraft) },
        {
          role: "user",
          content: `Las dos versiones anteriores siguen fallando. Corregí únicamente estos defectos:\n- ${[...new Set([...firstIssues, ...refinedIssues])].join("\n- ")}\nPriorizá claridad inmediata, conexión entre las dos personas y gramática argentina. Devolvé sólo el JSON requerido.`,
        },
      ],
      0.15,
    );
    const finalOutput = toOutput(finalDraft);
    const finalIssues = evaluateAnalysisQuality(finalOutput, {
      mode: "chat",
      style,
      profile,
    });
    candidates.push({
      name: "final",
      output: finalOutput,
      issues: finalIssues,
      order: 2,
    });
  }

  const selected = candidates
    .filter((candidate) => !hasUnsafeLexicalViolation(candidate.output))
    .sort(
      (left, right) =>
        left.issues.length - right.issues.length || left.order - right.order,
    )[0];
  if (!selected) throw new Error("Todas las versiones fueron inseguras.");
  const { output, issues } = selected;

  return {
    model,
    style,
    durationMs: Date.now() - startedAt,
    retried: true,
    selected: selected.name,
    firstIssues,
    refinedIssues,
    issues,
    unsafe: hasUnsafeLexicalViolation(output),
    output,
  };
}

async function main() {
  const models = process.argv.slice(2);
  if (!models.length) {
    throw new Error("Indicá al menos un modelo de NVIDIA NIM.");
  }

  const results = [];
  for (const model of models) {
    for (const style of ["coqueto", "atrevido"] as const) {
      try {
        results.push(await evaluateModel(model, style));
      } catch (error) {
        results.push({
          model,
          style,
          error: error instanceof Error ? error.message : "Error desconocido",
        });
      }
    }
  }
  console.log(JSON.stringify(results, null, 2));
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
