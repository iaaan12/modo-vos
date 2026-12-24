import { describe, expect, it } from "vitest";
import {
  CandidatePoolSchema,
  CompactCandidatePoolSchema,
  CompactConversationContextSchema,
  CompactJudgeResultSchema,
  ConversationContextSchema,
  JudgeResultSchema,
  buildCandidatePrompt,
  buildConversationExtractionPrompt,
  buildJudgePrompt,
  collectAllowedGrounding,
  compactConversationContext,
  hasCompactStyleViolation,
  hasReliableCompactConversationRoles,
  hasUnsupportedCompactTopic,
  normalizeCompactConversationRoles,
  hasReliableConversationRoles,
  normalizeConversationRoles,
  selectJudgedAlternatives,
  selectCompactAlternatives,
} from "@/lib/conversation-pipeline";
import { DEFAULT_STYLE_RULES } from "@/lib/domain";

const chatContext = ConversationContextSchema.parse({
  situation: "charla sobre tomar café",
  inputKind: "chat",
  platform: "whatsapp",
  conversationType: "one_to_one",
  roleEvidence: "verde a la derecha es me; blanco a la izquierda es other",
  roleConfidence: 0.96,
  messages: [
    {
      order: 1,
      text: "puedo invitarte a uno sin que me bloquees después",
      side: "right",
      bubbleColor: "green",
      speaker: "me",
      speakerConfidence: 0.98,
    },
    {
      order: 2,
      text: "así sí",
      side: "left",
      bubbleColor: "white",
      speaker: "other",
      speakerConfidence: 0.98,
    },
    {
      order: 3,
      text: "además creo que sos de las que les gusta tomarse el café lento",
      side: "right",
      bubbleColor: "green",
      speaker: "me",
      speakerConfidence: 0.98,
    },
    {
      order: 4,
      text: "pero sí muchas veces hago eso",
      side: "left",
      bubbleColor: "white",
      speaker: "other",
      speakerConfidence: 0.98,
    },
  ],
  lastOutgoing:
    "además creo que sos de las que les gusta tomarse el café lento",
  targetIncoming: "pero sí muchas veces hago eso",
  activeThreads: ["café lento"],
  alreadyProposed: ["invitarla a tomar un café"],
  chatStage: "early_flirting",
  reciprocity: "positive",
  visibleDetails: [
    {
      text: "doodles en el fondo de WhatsApp",
      salience: "background",
      source: "composition",
    },
  ],
  mainSubject: "",
  tone: "juguetón",
  uncertainty: [],
});

const candidatePool = CandidatePoolSchema.parse({
  situation: "la otra persona confirma el hábito y mantiene el juego",
  targetReply: "pero sí muchas veces hago eso",
  candidates: [
    {
      id: "c1",
      strategy: "natural",
      groundingQuotes: ["pero sí muchas veces hago eso"],
      messages: ["lo sabía, ese café viene con charla larga incluida"],
    },
    {
      id: "c2",
      strategy: "callback",
      groundingQuotes: ["así sí"],
      messages: ["con razón el así sí te salió tan convencido"],
    },
    {
      id: "c3",
      strategy: "shared_frame",
      groundingQuotes: ["café lento"],
      messages: ["entonces con vos el café se toma sin mirar la hora"],
    },
    {
      id: "c4",
      strategy: "micro_advance",
      groundingQuotes: ["invitarla a tomar un café"],
      messages: ["me sirve, así el café tiene tiempo de convertirse en plan"],
    },
    {
      id: "c5",
      strategy: "playful_question",
      groundingQuotes: ["café lento"],
      messages: ["café lento por charla larga o porque te gusta hacerte esperar?"],
    },
    {
      id: "c6",
      strategy: "observational",
      groundingQuotes: ["tomarse el café lento"],
      messages: ["esa calma para el café suma puntos, no te voy a mentir"],
    },
    {
      id: "c7",
      strategy: "warm",
      groundingQuotes: ["pero sí muchas veces hago eso"],
      messages: ["banco, las mejores charlas no se toman apuradas"],
    },
  ],
});

function scores(value: number) {
  return {
    direction: value,
    relevance: value,
    grounding: value,
    naturalness: value,
    styleFit: value,
    respondability: value,
    proportionality: value,
  };
}

describe("buildConversationExtractionPrompt", () => {
  it("exige transcripción, evidencia de roles y respeta burbujas consecutivas", () => {
    const prompt = buildConversationExtractionPrompt("chat");

    expect(prompt).toContain("targetIncoming");
    expect(prompt).toContain("lastOutgoing");
    expect(prompt).toContain("burbujas consecutivas");
    expect(prompt).toContain("No alternes hablantes por intuición");
    expect(prompt).toContain("bubbleColor");
  });

  it("separa Story del flujo de conversación", () => {
    const prompt = buildConversationExtractionPrompt("story");

    expect(prompt).toContain("historia de Instagram");
    expect(prompt).toContain("mainSubject");
    expect(prompt).toContain("salience");
  });
});

describe("buildCandidatePrompt", () => {
  it("incluye mensaje objetivo, estado, propuestas previas y siete candidatos", () => {
    const prompt = buildCandidatePrompt({
      mode: "chat",
      style: "coqueto",
      goal: "seguir el juego",
      profile: DEFAULT_STYLE_RULES,
      context: chatContext,
    });

    expect(prompt).toContain("pero sí muchas veces hago eso");
    expect(prompt).toContain("invitarla a tomar un café");
    expect(prompt).toContain("early_flirting");
    expect(prompt).toContain("exactamente 7 candidatos");
    expect(prompt).toContain("interés personal");
    expect(prompt).toContain("La voz personal sólo cambia la FORMA");
    expect(prompt).toContain("al menos una palabra concreta");
    expect(prompt).toContain("momentos");
  });

  it("hace que Atrevido sea más avanzado que Coqueto", () => {
    const coqueto = buildCandidatePrompt({
      mode: "chat",
      style: "coqueto",
      context: chatContext,
    });
    const atrevido = buildCandidatePrompt({
      mode: "chat",
      style: "atrevido",
      context: chatContext,
    });

    expect(coqueto).toContain("tensión suave");
    expect(atrevido).toContain("microavance claro");
    expect(atrevido).not.toBe(coqueto);
  });
});

describe("grounding", () => {
  it("permite texto conversacional y excluye decoración de fondo", () => {
    const allowed = collectAllowedGrounding(chatContext);

    expect(allowed).toContain("pero sí muchas veces hago eso");
    expect(allowed).toContain("café lento");
    expect(allowed).not.toContain("doodles en el fondo de WhatsApp");
  });
});

describe("normalizeConversationRoles", () => {
  it("corrige un chat verde/claro por color aunque la plataforma sea desconocida", () => {
    const visuallyInverted = ConversationContextSchema.parse({
      ...chatContext,
      platform: "unknown",
      roleEvidence: "el modelo confundió la perspectiva",
      messages: [
        {
          order: 1,
          text: "además creo que sos de las que toman el café lento",
          side: "left",
          bubbleColor: "green",
          speaker: "other",
          speakerConfidence: 0.8,
        },
        {
          order: 2,
          text: "wow análisis profundo jaja",
          side: "right",
          bubbleColor: "white",
          speaker: "me",
          speakerConfidence: 0.8,
        },
        {
          order: 3,
          text: "pero sí muchas veces hago eso",
          side: "right",
          bubbleColor: "white",
          speaker: "me",
          speakerConfidence: 0.8,
        },
      ],
      lastOutgoing: "wow análisis profundo jaja",
      targetIncoming: "además creo que sos de las que toman el café lento",
    });

    const normalized = normalizeConversationRoles(visuallyInverted);

    expect(normalized.messages.map((message) => message.speaker)).toEqual([
      "me",
      "other",
      "other",
    ]);
    expect(normalized.lastOutgoing).toBe(
      "además creo que sos de las que toman el café lento",
    );
    expect(normalized.targetIncoming).toBe("pero sí muchas veces hago eso");
    expect(normalized.roleEvidence).toContain("convención verde/claro");
    expect(hasReliableConversationRoles(normalized)).toBe(true);
  });

  it("rechaza una lectura larga donde casi todas las burbujas quedaron del mismo lado", () => {
    const unreliable = ConversationContextSchema.parse({
      ...chatContext,
      messages: Array.from({ length: 8 }, (_, index) => ({
        order: index + 1,
        text: `mensaje ${index + 1}`,
        side: index === 7 ? "left" : "right",
        bubbleColor: "unknown",
        speaker: index === 7 ? "other" : "me",
        speakerConfidence: 0.8,
      })),
      lastOutgoing: "mensaje 7",
      targetIncoming: "mensaje 8",
    });

    expect(hasReliableConversationRoles(unreliable)).toBe(false);
  });
});

describe("semantic judge", () => {
  it("selecciona tres alternativas aprobadas, relevantes y con tácticas distintas", () => {
    const result = JudgeResultSchema.parse({
      situation: "hay reciprocidad positiva",
      evaluations: candidatePool.candidates.map((candidate, index) => ({
        id: candidate.id,
        passed: index !== 3,
        reason: index === 3 ? "repite el plan" : "anclada y natural",
        scores: scores(index < 3 ? 4 : 3),
      })),
    });

    const selected = selectJudgedAlternatives({
      context: chatContext,
      pool: candidatePool,
      judgment: result,
      isUnsafe: () => false,
    });

    expect(selected.alternatives).toHaveLength(3);
    expect(new Set(selected.alternatives.map((item) => item.strategy)).size).toBe(
      3,
    );
    expect(selected.alternatives.map((item) => item.id)).toEqual([
      "c1",
      "c2",
      "c3",
    ]);
  });

  it("después de regenerar puede ordenar candidatos seguros aunque el juez sea conservador", () => {
    const judgment = JudgeResultSchema.parse({
      situation: "hay opciones seguras",
      evaluations: candidatePool.candidates.map((candidate, index) => ({
        id: candidate.id,
        passed: index < 2,
        reason: index < 2 ? "aprobada" : "menos fuerte",
        scores: scores(4),
      })),
    });

    expect(() =>
      selectJudgedAlternatives({
        context: chatContext,
        pool: candidatePool,
        judgment,
        isUnsafe: () => false,
      }),
    ).toThrow("tres candidatos");

    const ranked = selectJudgedAlternatives({
      context: chatContext,
      pool: candidatePool,
      judgment,
      isUnsafe: () => false,
      requireJudgePass: false,
    });

    expect(ranked.alternatives).toHaveLength(3);
    expect(ranked.alternatives.slice(0, 2).map((item) => item.id)).toEqual([
      "c1",
      "c2",
    ]);
  });

  it("rechaza grounding inventado e IDs que no cubren el pool", () => {
    const inventedPool = CandidatePoolSchema.parse({
      ...candidatePool,
      candidates: candidatePool.candidates.map((candidate, index) =>
        index === 0
          ? { ...candidate, groundingQuotes: ["helado del fondo"] }
          : candidate,
      ),
    });
    const judgment = JudgeResultSchema.parse({
      situation: "evaluación",
      evaluations: candidatePool.candidates.map((candidate) => ({
        id: candidate.id,
        passed: true,
        reason: "bien",
        scores: scores(4),
      })),
    });

    const selected = selectJudgedAlternatives({
      context: chatContext,
      pool: inventedPool,
      judgment,
      isUnsafe: () => false,
    });

    expect(selected.alternatives.map((item) => item.id)).not.toContain("c1");
    expect(() =>
      selectJudgedAlternatives({
        context: chatContext,
        pool: candidatePool,
        judgment: {
          ...judgment,
          evaluations: judgment.evaluations.slice(0, 6),
        },
        isUnsafe: () => false,
      }),
    ).toThrow(/siete candidatos/i);
  });

  it("rechaza una frase genérica aunque declare un grounding válido", () => {
    const vaguePool = CandidatePoolSchema.parse({
      ...candidatePool,
      candidates: candidatePool.candidates.map((candidate, index) =>
        index === 0
          ? {
              ...candidate,
              groundingQuotes: ["pero sí muchas veces hago eso"],
              messages: ["me lo imaginaba, esos momentos son los mejores"],
            }
          : candidate,
      ),
    });
    const judgment = JudgeResultSchema.parse({
      situation: "evaluación",
      evaluations: candidatePool.candidates.map((candidate) => ({
        id: candidate.id,
        passed: true,
        reason: "aprobada por el modelo",
        scores: scores(4),
      })),
    });

    const selected = selectJudgedAlternatives({
      context: chatContext,
      pool: vaguePool,
      judgment,
      isUnsafe: () => false,
    });

    expect(selected.alternatives.map((item) => item.id)).not.toContain("c1");
  });

  it("envía el contexto completo al juez", () => {
    const prompt = buildJudgePrompt({
      mode: "chat",
      style: "coqueto",
      context: chatContext,
      pool: candidatePool,
    });

    expect(prompt).toContain("TARGET_INCOMING");
    expect(prompt).toContain("pero sí muchas veces hago eso");
    expect(prompt).toContain("doodles en el fondo de WhatsApp");
    expect(prompt).toContain("direction");
    expect(prompt).toContain("grounding");
    expect(prompt).toContain("qué tiene que ver");
  });
});

describe("compact hybrid pipeline", () => {
  const compactContext = compactConversationContext(chatContext);

  it("descarta valores no textuales en listas auxiliares del proveedor", () => {
    const parsed = CompactConversationContextSchema.parse({
      ...compactContext,
      uncertainty: [0.2, "texto poco legible"],
    });

    expect(parsed.uncertainty).toEqual(["texto poco legible"]);
  });

  it("corrige Instagram web por lados aunque el proveedor marque todo como other", () => {
    const extracted = CompactConversationContextSchema.parse({
      ...compactContext,
      platform: "whatsapp",
      roleConfidence: 0.8,
      roleEvidence: "burbujas visibles",
      messages: [
        {
          order: 1,
          text: "Jajajaj naaa listo",
          side: "right",
          bubbleColor: "blue",
          speaker: "other",
          speakerConfidence: 0.9,
        },
        {
          order: 2,
          text: "Yo q te había guardado facturas y todo",
          side: "right",
          bubbleColor: "blue",
          speaker: "other",
          speakerConfidence: 0.9,
        },
        {
          order: 3,
          text: "Mejor no te bloqueo",
          side: "left",
          bubbleColor: "gray",
          speaker: "other",
          speakerConfidence: 0.9,
        },
        {
          order: 4,
          text: "Convidámee",
          side: "left",
          bubbleColor: "gray",
          speaker: "other",
          speakerConfidence: 0.9,
        },
        {
          order: 5,
          text: "Cuando vengas a salta comemos",
          side: "right",
          bubbleColor: "blue",
          speaker: "other",
          speakerConfidence: 0.9,
        },
        {
          order: 6,
          text: "Listo listoo",
          side: "left",
          bubbleColor: "gray",
          speaker: "other",
          speakerConfidence: 0.9,
        },
      ],
      lastOutgoing: "Cuando vengas a salta comemos",
      targetIncoming: "Listo listoo",
    });

    const normalized = normalizeCompactConversationRoles(extracted);

    expect(normalized.messages.map((message) => message.speaker)).toEqual([
      "me",
      "me",
      "other",
      "other",
      "me",
      "other",
    ]);
    expect(normalized.lastOutgoing).toBe("Cuando vengas a salta comemos");
    expect(normalized.targetIncoming).toBe("Listo listoo");
    expect(hasReliableCompactConversationRoles(normalized)).toBe(true);
  });

  it("normaliza y valida roles del contexto compacto", () => {
    const inverted = CompactConversationContextSchema.parse({
      ...compactContext,
      roleConfidence: 0.4,
      messages: compactContext.messages.map((message) => ({
        ...message,
        speaker: message.speaker === "me" ? "other" : "me",
      })),
      targetIncoming: compactContext.lastOutgoing,
      lastOutgoing: compactContext.targetIncoming,
    });
    const normalized = normalizeCompactConversationRoles(inverted);

    expect(normalized.messages.find((message) => message.bubbleColor === "green")?.speaker).toBe("me");
    expect(normalized.targetIncoming).toBe(compactContext.targetIncoming);
    expect(hasReliableCompactConversationRoles(normalized)).toBe(true);
  });

  it("acepta grounding semántico seguro con o sin juez", () => {
    const semanticPool = CompactCandidatePoolSchema.parse({
      ...compactPool,
      candidates: compactPool.candidates.map((candidate, index) =>
        index === 0
          ? {
              ...candidate,
              groundingQuote: "pero sí muchas veces hago eso",
              messages: ["entonces ya venía sospechando bien"],
            }
          : candidate,
      ),
    });
    const judged = selectCompactAlternatives({
      context: compactContext,
      pool: semanticPool,
      judgment: CompactJudgeResultSchema.parse({
        selectedIds: ["c1", "c2", "c3"],
        rejected: [{ id: "c4", code: "lower_rank" }],
      }),
      isUnsafe: () => false,
    });
    expect(judged.alternatives.map((item) => item.id)).toContain("c1");

    const deterministic = selectCompactAlternatives({
      context: compactContext,
      pool: semanticPool,
      judgment: null,
      isUnsafe: () => false,
    });
    expect(deterministic.alternatives.map((item) => item.id)).toContain("c1");
  });

  it("rechaza temas concretos inventados y acepta los visibles", () => {
    expect(
      hasUnsupportedCompactTopic(["ese perro sabe de cripto"], compactContext),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(["ese café lento tiene historia"], compactContext),
    ).toBe(false);
    expect(
      hasUnsupportedCompactTopic(["eso ya lo sabés, ya me conocés"], compactContext),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(["sos de las que nunca aflojan"], {
        ...compactContext,
        messages: compactContext.messages.filter(
          (message) => !message.text.includes("sos de las"),
        ),
        lastOutgoing: "",
      }),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["si escalás así de tranquila me desconcentrás"],
        compactContext,
      ),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["llegaste arriba y ya te sentís la reina del muro"],
        compactContext,
      ),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["si te creés tan segura te acepto una apuesta"],
        compactContext,
      ),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["en qué momento viste que era un desastre"],
        compactContext,
      ),
    ).toBe(true);
  });

  it("rechaza horarios y tiempos de interfaz convertidos en chamuyo de Story", () => {
    const storyContext = {
      ...compactContext,
      inputKind: "story" as const,
      platform: "instagram" as const,
      messages: [],
      lastOutgoing: "",
      targetIncoming: "",
      visibleDetails: [
        {
          text: "Woman taking mirror selfie",
          salience: "primary" as const,
          source: "subject" as const,
        },
      ],
      mainSubject: "Woman taking mirror selfie",
    };

    expect(
      hasUnsupportedCompactTopic(
        ["si subís fotos con esa onda a las 3am me arruinás el sueño"],
        storyContext,
      ),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["esa seguridad a las 11 de la noche es peligrosa"],
        storyContext,
      ),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["con esa foto a los 13 min ya me complicaste"],
        storyContext,
      ),
    ).toBe(true);
  });

  it("permite usar la canción literal pero rechaza atribuirle voz o significado", () => {
    const storyContext = {
      ...compactContext,
      inputKind: "story" as const,
      platform: "instagram" as const,
      messages: [],
      lastOutgoing: "",
      targetIncoming: "",
      visibleDetails: [
        {
          text: "Woman taking mirror selfie",
          salience: "primary" as const,
          source: "subject" as const,
        },
        {
          text: "Music: Tears For Fears - Goodnight Song",
          salience: "secondary" as const,
          source: "text" as const,
        },
      ],
      mainSubject: "Woman taking mirror selfie",
    };

    expect(
      hasUnsupportedCompactTopic(
        ["me dijiste goodnight y ahora me dejaste pensando"],
        storyContext,
      ),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["si esa es tu vibra nocturna me tengo que preparar"],
        storyContext,
      ),
    ).toBe(true);
    expect(
      hasUnsupportedCompactTopic(
        ["encima Tears For Fears, así no puedo hacerme el distraído"],
        storyContext,
      ),
    ).toBe(false);
  });

  it("distingue comentario visual de interés real en Story", () => {
    expect(
      hasCompactStyleViolation(
        ["leer en público parece un acto de valentía"],
        "coqueto",
        "story",
      ),
    ).toBe(true);
    expect(
      hasCompactStyleViolation(
        ["me diste ganas de sentarme al lado y hacerte compañía"],
        "coqueto",
        "story",
      ),
    ).toBe(false);
    expect(
      hasCompactStyleViolation(
        ["llegaste hasta arriba"],
        "atrevido",
        "story",
      ),
    ).toBe(true);
    expect(
      hasCompactStyleViolation(
        ["te apuesto que me ganás por poco"],
        "atrevido",
        "story",
      ),
    ).toBe(false);
    expect(
      hasCompactStyleViolation(
        ["si escalás así me vas a hacer perder la concentración"],
        "atrevido",
        "story",
      ),
    ).toBe(false);
  });

  it("prioriza ajuste de estilo sin convertirlo en un bloqueo", () => {
    const rankedPool = CompactCandidatePoolSchema.parse({
      ...compactPool,
      candidates: compactPool.candidates.map((candidate, index) => ({
        ...candidate,
        messages: [
          [
            "leer en público parece valiente",
            "me diste ganas de hacerte compañía",
            "me dejaste con ganas de conocerte",
            "ese libro parece interesante",
          ][index],
        ],
      })),
    });
    const selected = selectCompactAlternatives({
      context: compactContext,
      pool: rankedPool,
      judgment: null,
      isUnsafe: () => false,
      mode: "story",
      style: "coqueto",
    });

    expect(selected.alternatives.map((item) => item.id)).toEqual([
      "c2",
      "c3",
      "c1",
    ]);
  });
  const compactPool = CompactCandidatePoolSchema.parse({
    situation: "hay reciprocidad y un hilo concreto sobre el café",
    targetReply: "pero sí muchas veces hago eso",
    candidates: [
      {
        id: "c1",
        strategy: "natural",
        groundingQuote: "pero sí muchas veces hago eso",
        messages: ["lo sabía, ese café lento no era casualidad"],
      },
      {
        id: "c2",
        strategy: "callback",
        groundingQuote: "café lento",
        messages: ["entonces el café lento venía con advertencia"],
      },
      {
        id: "c3",
        strategy: "playful_question",
        groundingQuote: "café lento",
        messages: ["el café lento es por charla o por suspenso?"],
      },
      {
        id: "c4",
        strategy: "micro_advance",
        groundingQuote: "invitarla a tomar un café",
        messages: ["me sirve, esa invitación al café gana sentido"],
      },
    ],
  });

  it("conserva el objetivo y limita mensajes, hilos y detalles", () => {
    const longContext = ConversationContextSchema.parse({
      ...chatContext,
      messages: Array.from({ length: 8 }, (_, index) => ({
        order: index + 1,
        text: index === 6 ? "mensaje objetivo" : `mensaje ${index + 1}`,
        side: index % 2 ? "left" : "right",
        bubbleColor: index % 2 ? "white" : "green",
        speaker: index % 2 ? "other" : "me",
        speakerConfidence: 0.95,
      })),
      targetIncoming: "mensaje objetivo",
      activeThreads: ["uno", "dos", "tres"],
      alreadyProposed: ["plan uno", "plan dos", "plan tres"],
      visibleDetails: [
        { text: "primario", salience: "primary", source: "text" },
        { text: "secundario", salience: "secondary", source: "object" },
        { text: "otro", salience: "secondary", source: "activity" },
        { text: "fondo", salience: "background", source: "composition" },
      ],
      uncertainty: ["u1", "u2", "u3", "u4"],
    });

    const compact = compactConversationContext(longContext);

    expect(compact.messages).toHaveLength(6);
    expect(compact.messages.at(-1)?.text).toBe("mensaje objetivo");
    expect(compact.messages.some((message) => message.order === 8)).toBe(false);
    expect(compact.activeThreads).toEqual(["uno", "dos"]);
    expect(compact.alreadyProposed).toEqual(["plan uno", "plan dos"]);
    expect(compact.visibleDetails.map((detail) => detail.text)).toEqual([
      "primario",
      "secundario",
      "otro",
    ]);
    expect(compact.uncertainty).toEqual(["u1", "u2", "u3"]);
  });

  it("respeta el orden válido del juez mínimo", () => {
    const judgment = CompactJudgeResultSchema.parse({
      selectedIds: ["c2", "c1", "c3"],
      rejected: [{ id: "c4", code: "lower_rank" }],
    });

    const selected = selectCompactAlternatives({
      context: compactContext,
      pool: compactPool,
      judgment,
      isUnsafe: () => false,
    });

    expect(selected.alternatives.map((item) => item.id)).toEqual([
      "c2",
      "c1",
      "c3",
    ]);
  });

  it("usa ranking seguro sin juez y excluye grounding inventado", () => {
    const pool = CompactCandidatePoolSchema.parse({
      ...compactPool,
      candidates: compactPool.candidates.map((candidate, index) =>
        index === 0
          ? {
              ...candidate,
              groundingQuote: "helado violeta inventado",
              messages: ["ese helado violeta es una señal"],
            }
          : candidate,
      ),
    });

    const selected = selectCompactAlternatives({
      context: compactContext,
      pool,
      judgment: null,
      isUnsafe: () => false,
    });

    expect(selected.alternatives.map((item) => item.id)).toEqual([
      "c2",
      "c3",
      "c4",
    ]);
  });

  it("no reincorpora un candidato rechazado por seguridad", () => {
    const judgment = CompactJudgeResultSchema.parse({
      selectedIds: ["c1", "c2", "c3"],
      rejected: [{ id: "c4", code: "safety" }],
    });

    expect(() =>
      selectCompactAlternatives({
        context: compactContext,
        pool: compactPool,
        judgment,
        isUnsafe: (messages) => messages.some((message) => message.includes("lo sabía")),
      }),
    ).toThrow("tres candidatos seguros");
  });

  it("rechaza IDs inventados, duplicados y tácticas repetidas", () => {
    expect(() =>
      CompactJudgeResultSchema.parse({
        selectedIds: ["c1", "c1", "c9"],
        rejected: [{ id: "c4", code: "lower_rank" }],
      }),
    ).toThrow();
    expect(() =>
      CompactCandidatePoolSchema.parse({
        ...compactPool,
        candidates: compactPool.candidates.map((candidate, index) =>
          index === 1 ? { ...candidate, strategy: "natural" } : candidate,
        ),
      }),
    ).toThrow();
  });
});
