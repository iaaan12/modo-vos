import { describe, expect, it } from "vitest";
import {
  COMPACT_JUDGE_JSON_SCHEMA,
  COMPACT_WRITING_JSON_SCHEMA,
  HYBRID_TOKEN_LIMITS,
  buildCompactJudgeMessages,
  buildCompactMinimaxWritingMessages,
  buildCompactVisionMessages,
  buildCompactWritingMessages,
  applyCompactWritingVoice,
  compactWritingVoice,
  parseCompactMinimaxPool,
} from "@/lib/hybrid-prompts";
import { CompactConversationContextSchema } from "@/lib/conversation-pipeline";
import { DEFAULT_STYLE_RULES } from "@/lib/domain";

const context = CompactConversationContextSchema.parse({
  situation: "charla sobre tomar café lento",
  inputKind: "chat",
  platform: "whatsapp",
  roleEvidence: "verde derecha es me; blanco izquierda es other",
  roleConfidence: 0.98,
  messages: [
    {
      order: 1,
      text: "te invitaría a tomar un café",
      side: "right",
      bubbleColor: "green",
      speaker: "me",
      speakerConfidence: 0.98,
    },
    {
      order: 2,
      text: "pero yo lo tomo bastante lento",
      side: "left",
      bubbleColor: "white",
      speaker: "other",
      speakerConfidence: 0.98,
    },
  ],
  lastOutgoing: "te invitaría a tomar un café",
  targetIncoming: "pero yo lo tomo bastante lento",
  activeThreads: ["café lento"],
  alreadyProposed: ["invitarla a tomar un café"],
  chatStage: "early_flirting",
  reciprocity: "positive",
  visibleDetails: [],
  mainSubject: "",
  tone: "juguetón",
  uncertainty: [],
});

describe("hybrid prompts", () => {
  it("reserva salida suficiente para seis burbujas visuales", () => {
    expect(HYBRID_TOKEN_LIMITS.visionMaxCompletionTokens).toBeGreaterThanOrEqual(
      700,
    );
  });

  it("pide una extracción visual compacta y separa Chat de Story", () => {
    const chat = buildCompactVisionMessages({
      mode: "chat",
      imageDataUrl: "data:image/jpeg;base64,dGVzdA==",
    });
    const story = buildCompactVisionMessages({
      mode: "story",
      imageDataUrl: "data:image/jpeg;base64,dGVzdA==",
    });
    const chatText = JSON.stringify(chat[1]?.content);
    const storyText = JSON.stringify(story[1]?.content);

    expect(chatText).toContain("targetIncoming");
    expect(chatText).toContain("seis");
    expect(chatText).toContain("verde");
    expect(storyText).toContain("mainSubject");
    expect(storyText).toContain("detalles");
    expect(chatText).not.toBe(storyText);
  });

  it("mantiene cinco playbooks materialmente distintos", () => {
    const prompts = [
      "divertido",
      "coqueto",
      "atrevido",
      "romantico",
      "salvavidas",
    ].map((style) =>
      buildCompactWritingMessages({
        mode: "chat",
        style: style as
          | "divertido"
          | "coqueto"
          | "atrevido"
          | "romantico"
          | "salvavidas",
        context,
        profile: DEFAULT_STYLE_RULES,
      }),
    );
    const dynamic = prompts.map((messages) => String(messages[1]?.content));

    expect(new Set(dynamic).size).toBe(5);
    expect(dynamic[0]).toContain("giro");
    expect(dynamic[1]).toContain("complicidad");
    expect(dynamic[2]).toContain("iniciativa");
    expect(dynamic[3]).toContain("calidez");
    expect(dynamic[4]).toContain("destrabar");
    expect(new Set(prompts.map((messages) => messages[0]?.content)).size).toBe(1);
  });

  it("compacta la voz y limita todos los prompts", () => {
    const voice = compactWritingVoice({
      ...DEFAULT_STYLE_RULES,
      slang: ["re", "mal", "q", "ahre", "banco", "extra", "otra"],
    });
    const writing = buildCompactWritingMessages({
      mode: "chat",
      style: "coqueto",
      goal: "seguir el juego",
      context,
      profile: DEFAULT_STYLE_RULES,
    });
    const judge = buildCompactJudgeMessages({
      mode: "chat",
      style: "coqueto",
      context,
      candidates: [
        { id: "c1", strategy: "natural", groundingQuote: "café", messages: ["café lento eh"] },
        { id: "c2", strategy: "callback", groundingQuote: "café", messages: ["ese café pide charla"] },
        { id: "c3", strategy: "playful_question", groundingQuote: "café", messages: ["café lento o suspenso?"] },
        { id: "c4", strategy: "micro_advance", groundingQuote: "café", messages: ["ese café suma plan"] },
      ],
    });

    expect(voice.slang.length).toBeLessThanOrEqual(5);
    expect(String(writing[1]?.content).length).toBeLessThanOrEqual(
      HYBRID_TOKEN_LIMITS.writingPromptChars,
    );
    expect(String(judge[1]?.content).length).toBeLessThanOrEqual(
      HYBRID_TOKEN_LIMITS.judgePromptChars,
    );
  });

  it("usa esquemas estrictos cerrados y cuatro candidatos", () => {
    expect(COMPACT_WRITING_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(COMPACT_WRITING_JSON_SCHEMA.required).toEqual([
      "situation",
      "targetReply",
      "c1",
      "c2",
      "c3",
      "c4",
    ]);
    expect(COMPACT_WRITING_JSON_SCHEMA.properties.c1).toBeDefined();
    expect(COMPACT_WRITING_JSON_SCHEMA.properties.c4).toBeDefined();
    expect(COMPACT_JUDGE_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(COMPACT_JUDGE_JSON_SCHEMA.required).toEqual([
      "selected1",
      "selected2",
      "selected3",
      "rejectedId",
    ]);
  });

  it("no contiene instrucciones de reparación o regeneración", () => {
    const all = [
      ...buildCompactWritingMessages({
        mode: "chat",
        style: "atrevido",
        context,
        profile: DEFAULT_STYLE_RULES,
      }),
      ...buildCompactJudgeMessages({
        mode: "chat",
        style: "atrevido",
        context,
        candidates: [],
      }),
    ]
      .map((message) => JSON.stringify(message.content))
      .join(" ")
      .toLowerCase();

    expect(all).not.toMatch(/repar(ar|ación)|regener(ar|ación)|segundo intento/);
  });

  it("crea un contrato MiniMax de seis líneas sin JSON", () => {
    const messages = buildCompactMinimaxWritingMessages({
      mode: "chat",
      style: "coqueto",
      context,
      profile: DEFAULT_STYLE_RULES,
    });
    const system = String(messages[0]?.content);
    const prompt = String(messages[1]?.content);

    expect(system).toContain("c1: mensaje");
    expect(system).toContain("c6: mensaje");
    expect(system).toContain("Sin comillas");
    expect(prompt).toContain("Generá seis ángulos");
    expect(prompt).toContain("sólo las seis líneas");
  });

  it("no adjunta la captura al redactor de Story", () => {
    const imageDataUrl = "data:image/png;base64,dGVzdA==";
    const messages = buildCompactMinimaxWritingMessages({
      mode: "story",
      style: "divertido",
      context,
      imageDataUrl,
    });

    expect(typeof messages[1]?.content).toBe("string");
    expect(JSON.stringify(messages)).not.toContain(imageDataUrl);
  });

  it("trata la canción de Story como banda sonora, no como mensaje", () => {
    const storyContext = CompactConversationContextSchema.parse({
      ...context,
      inputKind: "story",
      platform: "instagram",
      messages: [],
      lastOutgoing: "",
      targetIncoming: "",
      visibleDetails: [
        {
          text: "Music: Tears For Fears - Goodnight Song",
          salience: "primary",
          source: "text",
        },
      ],
      mainSubject: "",
    });
    const messages = buildCompactWritingMessages({
      mode: "story",
      style: "coqueto",
      context: storyContext,
    });

    expect(String(messages[1]?.content)).toContain(
      "soundtrack es banda sonora opcional, no algo que OTHER dijo",
    );
  });

  it("separa la banda sonora de los detalles visuales sin eliminarla", () => {
    const messages = buildCompactWritingMessages({
      mode: "story",
      style: "coqueto",
      context: CompactConversationContextSchema.parse({
        ...context,
        inputKind: "story",
        platform: "instagram",
        messages: [],
        lastOutgoing: "",
        targetIncoming: "",
        visibleDetails: [
          {
            text: "Woman taking mirror selfie",
            salience: "primary",
            source: "subject",
          },
          {
            text: "Music: Tears For Fears - Goodnight Song",
            salience: "secondary",
            source: "text",
          },
        ],
        mainSubject: "Woman taking mirror selfie",
      }),
    });
    const prompt = String(messages[1]?.content);

    expect(prompt).toContain("Woman taking mirror selfie");
    expect(prompt).toContain(
      '"soundtrack":"Tears For Fears - Goodnight Song"',
    );
    expect(prompt).not.toContain(
      '"text":"Music: Tears For Fears - Goodnight Song"',
    );
    expect(prompt).toContain(
      "soundtrack es banda sonora opcional, no algo que OTHER dijo",
    );
  });

  it("ignora tiempo transcurrido y controles de la interfaz de Story", () => {
    const messages = buildCompactWritingMessages({
      mode: "story",
      style: "atrevido",
      context: CompactConversationContextSchema.parse({
        ...context,
        inputKind: "story",
        platform: "instagram",
        messages: [],
        lastOutgoing: "",
        targetIncoming: "",
        visibleDetails: [
          {
            text: "13 min",
            salience: "secondary",
            source: "text",
          },
        ],
        mainSubject: "Woman taking mirror selfie",
      }),
    });

    expect(String(messages[1]?.content)).toContain(
      "tiempo transcurrido y controles de la interfaz no son disparadores",
    );
  });

  it("aplica minúsculas y puntuación del perfil sin tocar el contenido", () => {
    const message = applyCompactWritingVoice("¿Jajá, Te copa?!", {
      ...DEFAULT_STYLE_RULES,
      punctuation: "Omitir signos de interrogación y exclamación.",
      casing: "Minúsculas predominantes.",
    });

    expect(message).toBe("jaja, Te copa");
  });

  it("convierte cuatro líneas MiniMax al pool compacto", () => {
    const pool = parseCompactMinimaxPool(
      "c1: una\nc2: dos\nc3: tres\nc4: cuatro",
      context,
    );

    expect(pool.candidates.map((candidate) => candidate.id)).toEqual([
      "c1",
      "c2",
      "c3",
      "c4",
    ]);
    expect(pool.candidates[0]?.groundingQuote).toBe(context.targetIncoming);
    expect(
      parseCompactMinimaxPool("una\ndos\ntres\ncuatro", context).candidates.map(
        (candidate) => candidate.messages[0],
      ),
    ).toEqual(["una", "dos", "tres", "cuatro"]);
    expect(
      parseCompactMinimaxPool(
        "uno\ndos\ntres\ncuatro\ncinco\nseis",
        context,
      ).candidates,
    ).toHaveLength(6);
    expect(() =>
      parseCompactMinimaxPool("c1: una\nc2: dos", context),
    ).toThrow("cuatro y seis líneas");
  });
});
