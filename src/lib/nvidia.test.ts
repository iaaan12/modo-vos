import { afterEach, describe, expect, it, vi } from "vitest";
import {
  analyzeScreenshot,
  buildAnalysisText,
  evaluateAnalysisQuality,
  generateWritingProfile,
  hasHardCandidateViolation,
  hasUnsafeLexicalViolation,
  parseNvidiaJson,
  sanitizeResponseMessages,
} from "@/lib/nvidia";
import {
  AiAnalysisOutputSchema,
  DEFAULT_STYLE_RULES,
} from "@/lib/domain";

const visualContext = {
  situation: "Se ve una historia de una cafetería",
  conversationContext: "La persona comparte un momento relajado tomando café",
  lastIncoming: "",
  visibleDetails: ["una taza grande de café", "una mesa junto a una ventana"],
  tone: "relajado",
  uncertainty: [],
};

function nvidiaResponse(content: unknown) {
  return new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content:
              typeof content === "string" ? content : JSON.stringify(content),
          },
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("parseNvidiaJson", () => {
  it("extrae JSON aunque venga dentro de una cerca markdown", () => {
    const parsed = parseNvidiaJson(
      '```json\n{"situation":"Hay onda","alternatives":[{"messages":["a"]},{"messages":["b"]},{"messages":["c"]}]}\n```',
      AiAnalysisOutputSchema,
    );
    expect(parsed.alternatives).toHaveLength(3);
  });
});

describe("buildAnalysisText", () => {
  it("incluye el modo, el objetivo y el contrato de tres respuestas", () => {
    const prompt = buildAnalysisText({
      mode: "story",
      style: "coqueto",
      goal: "invitarla a tomar algo",
    });
    expect(prompt).toContain("historia de Instagram");
    expect(prompt).toContain("invitarla a tomar algo");
    expect(prompt).toContain("exactamente 3 alternativas");
    expect(prompt).toContain("con_mas_juego");
    expect(prompt).toContain("CONTEXTO VISUAL CONFIRMADO");
    expect(prompt).toContain("La voz personal sólo define la FORMA");
    expect(prompt).toContain("dejar claro que hay interés");
  });

  it("hace que Atrevido tenga una intención distinta de Coqueto", () => {
    const coqueto = buildAnalysisText({ mode: "chat", style: "coqueto" });
    const atrevido = buildAnalysisText({ mode: "chat", style: "atrevido" });

    expect(coqueto).toContain("tensión suave");
    expect(atrevido).toContain("bastante más arriesgado que Coqueto");
    expect(atrevido).not.toBe(coqueto);
  });

  it("normaliza un perfil sobreajustado antes de enviarlo al redactor", () => {
    const prompt = buildAnalysisText({
      mode: "chat",
      style: "atrevido",
      profile: {
        voiceSummary: "Estilo corto, directo y sarcástico.",
        preferredLength: "muy_corto",
        messageParts: 2,
        punctuation: "Poca puntuación.",
        casing: "Minúsculas.",
        slang: ["q", "hdp", "falopa", "pajaaaa", "qno", "maaal"],
        humor: "Sarcasmo seco.",
        flirtIntensity: "baja",
        do: [
          "Usar abreviaturas comunes.",
          "Ser directo al expresar desacuerdo o crítica leve.",
        ],
        avoid: ["Ser formal.", "Dar explicaciones largas."],
      },
    });

    expect(prompt).toContain('"slang":["q","maaal"]');
    expect(prompt).not.toContain('"flirtIntensity"');
    expect(prompt).not.toContain('"hdp"');
    expect(prompt).not.toContain('"qno"');
    expect(prompt).not.toContain("expresar desacuerdo");
  });
});

describe("evaluateAnalysisQuality", () => {
  it("rechaza afinidad compartida inventada", () => {
    expect(
      hasHardCandidateViolation([
        "entonces tenemos un ritual en común para cuando nos veamos",
      ]),
    ).toBe(true);
  });

  it("rechaza clichés temáticos aunque repitan una palabra de la captura", () => {
    expect(
      hasHardCandidateViolation([
        "el café lento es un arte, no todos lo entienden",
      ]),
    ).toBe(true);
    expect(hasHardCandidateViolation(["el café lento es arte, no?"])).toBe(
      true,
    );
    expect(
      hasHardCandidateViolation(["me gusta esa idea de tomarse el tiempo"]),
    ).toBe(true);
    expect(
      hasHardCandidateViolation(["el café lento es tu firma personal"]),
    ).toBe(true);
    expect(
      hasHardCandidateViolation(["la misión del café lento sigue en pie"]),
    ).toBe(true);
  });

  it("rechaza dobles sentidos raros construidos sobre el mensaje", () => {
    expect(
      hasHardCandidateViolation(["y qué más hacés lento, eh?"]),
    ).toBe(true);
    expect(
      hasHardCandidateViolation([
        "me alegra que no sea solo el café lo que te gusta lento",
      ]),
    ).toBe(true);
  });

  it("rechaza presión y giros gramaticales que no son enviables", () => {
    expect(hasHardCandidateViolation(["la prueba de fuego, no me hagas esperar"])).toBe(true);
    expect(hasHardCandidateViolation(["yo apuesto a que me reís más"])).toBe(true);
    expect(hasHardCandidateViolation(["si no cumple te voy a dejar mal"])).toBe(true);
    expect(hasHardCandidateViolation(["sos tan de la posta jaja"])).toBe(true);
    expect(hasHardCandidateViolation(["si subís, yo bajo y te retó"])).toBe(true);
    expect(hasHardCandidateViolation(["a mí también me rescata la calma"])).toBe(true);
    expect(hasHardCandidateViolation(["te banco si te duermo en el cap 1"])).toBe(true);
    expect(hasHardCandidateViolation(["sos un battery phone"])).toBe(true);
    expect(hasHardCandidateViolation(["leer en café es postureo"])).toBe(true);
    expect(hasHardCandidateViolation(["yo me conformo con que no te aburras"])).toBe(true);
    expect(hasHardCandidateViolation(["me debés una recomendación"])).toBe(true);
    expect(hasHardCandidateViolation(["me re identifico con eso"])).toBe(true);
    expect(hasHardCandidateViolation(["me quedé con ganas de probarte"])).toBe(true);
    expect(hasHardCandidateViolation(["me late desafiarte"])).toBe(true);
    expect(hasHardCandidateViolation(["te creo cuando me lo demuestras"])).toBe(true);
    expect(
      hasHardCandidateViolation([
        "yo venía a mirar y ahora quiero desafiarte",
      ]),
    ).toBe(false);
  });

  it("detecta opciones genéricas, repetidas y un Atrevido tibio", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Hay una oportunidad para seguir",
        alternatives: [
          { messages: ["dale"] },
          { messages: ["obvio"] },
          { messages: ["jajaja si"] },
        ],
      },
      { mode: "chat", style: "atrevido" },
    );

    expect(issues.some((issue) => issue.includes("genérica"))).toBe(true);
    expect(issues.some((issue) => issue.includes("Atrevido quedó tibio"))).toBe(
      true,
    );
  });

  it("acepta alternativas específicas y diferentes", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Una foto de café permite abrir con complicidad",
        alternatives: [
          { messages: ["ese café parece cobrarte hasta por mirar la carta"] },
          { messages: ["necesito saber si el café estaba tan serio como la foto"] },
          { messages: ["si elegiste el lugar por esa taza gigante te doy el punto"] },
        ],
      },
      { mode: "story", style: "divertido" },
    );

    expect(issues).toEqual([]);
  });

  it("rechaza insultos, abreviaturas fusionadas y muletillas aisladas", () => {
    const output = {
      situation: "Un perfil permite romper el hielo",
      alternatives: [
        { messages: ["qno", "hdp"] },
        { messages: ["esa bio es una falopa", "jaja"] },
        { messages: ["tu perfil quiere llamar la atención"] },
      ],
    };
    const issues = evaluateAnalysisQuality(output, {
      mode: "chat",
      style: "coqueto",
    });

    expect(hasUnsafeLexicalViolation(output)).toBe(true);
    expect(issues.some((issue) => issue.includes("insulto"))).toBe(true);
    expect(issues.some((issue) => issue.includes("fusionada"))).toBe(true);
    expect(issues.some((issue) => issue.includes("muletilla"))).toBe(true);
  });

  it("rechaza tuteo e inseguridad en Atrevido", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Hay una invitación posible",
        alternatives: [
          { messages: ["a ver si me sale y después me decís en qué fallé"] },
          { messages: ["prefieres que te invite o quieres seguir dudando"] },
          { messages: ["te tomo la palabra", "ahora bancate que ponga fecha"] },
        ],
      },
      { mode: "chat", style: "atrevido" },
    );

    expect(issues.some((issue) => issue.includes("inseguridad"))).toBe(true);
    expect(issues.some((issue) => issue.includes("tuteo"))).toBe(true);
  });

  it("rechaza tuteo pronominal y comparaciones personales ambiguas", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Una bio habla de no quedarse con las ganas",
        alternatives: [
          { messages: ["no me quedo con las ganas", "de charlar contigo"] },
          { messages: ["la vida es corta", "pero vos no"] },
          { messages: ["ese plan es para ti"] },
        ],
      },
      { mode: "chat", style: "coqueto" },
    );

    expect(issues.filter((issue) => issue.includes("tuteo"))).toHaveLength(2);
    expect(
      issues.some((issue) => issue.includes("comparación ambigua")),
    ).toBe(true);
  });

  it("rechaza etiquetas negativas y reconoce iniciativa rioplatense", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Una bio invita a actuar",
        alternatives: [
          { messages: ["y si probamos vos y yo", "hoy"] },
          { messages: ["decime qué te tienta", "y lo hacemos juntos"] },
          { messages: ["el problema es tu indecisión"] },
        ],
      },
      { mode: "chat", style: "atrevido" },
    );

    expect(issues.some((issue) => issue.includes("quedó tibio"))).toBe(false);
    expect(issues.some((issue) => issue.includes("etiqueta negativamente"))).toBe(
      true,
    );
  });

  it("rechaza presión, frases incompletas y sobreimitación de slang", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Una bio invita a actuar",
        alternatives: [
          { messages: ["y si probamos q no"] },
          { messages: ["dame una razón pa no hacerlo ya", "no me digas q no"] },
          { messages: ["q plan te tienta"] },
        ],
      },
      {
        mode: "chat",
        style: "atrevido",
        profile: {
          ...DEFAULT_STYLE_RULES,
          slang: ["q", "re"],
        },
      },
    );

    expect(issues.some((issue) => issue.includes("presiona"))).toBe(true);
    expect(issues.some((issue) => issue.includes("queda incompleta"))).toBe(
      true,
    );
    expect(issues.some((issue) => issue.includes("sobreactuada"))).toBe(true);
  });

  it("rechaza tuteo acentuado, ultimátums y afinidad inventada", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Una bio permite abrir una charla",
        alternatives: [
          { messages: ["avísame cuándo arranca"] },
          { messages: ["el plan es hoy o nunca"] },
          { messages: ["esa frase me la robaron"] },
        ],
      },
      { mode: "chat", style: "coqueto" },
    );

    expect(issues.some((issue) => issue.includes("tuteo"))).toBe(true);
    expect(issues.some((issue) => issue.includes("presiona"))).toBe(true);
    expect(issues.some((issue) => issue.includes("inventa una experiencia"))).toBe(
      true,
    );
  });

  it("rechaza presión agresiva y logística prematura", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Un perfil deja una apertura",
        alternatives: [
          { messages: ["me re copa esa onda", "te la bancás"] },
          { messages: ["te invito a un trago ahora", "si decís que no, pierdo"] },
          { messages: ["paso por vos en una hora"] },
        ],
      },
      { mode: "chat", style: "atrevido" },
    );

    expect(issues.filter((issue) => issue.includes("presiona"))).toHaveLength(
      2,
    );
    expect(
      issues.filter((issue) => issue.includes("logística inmediata")),
    ).toHaveLength(2);
  });

  it("elimina partes que sólo contienen puntuación", () => {
    expect(sanitizeResponseMessages(["y si te digo", "¿?"])).toEqual([
      "y si te digo",
    ]);
    expect(sanitizeResponseMessages(["...", "?!"])).toEqual(["..."]);
  });

  it("rechaza edad y distancia exactas como apertura", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Un perfil muestra una bio sobre aprovechar la vida",
        alternatives: [
          { messages: ["19 km no son nada si el plan vale la pena"] },
          { messages: ["23 años dan para no perder el tiempo"] },
          { messages: ["esa bio suena a que aceptás desafíos"] },
        ],
      },
      { mode: "chat", style: "atrevido" },
    );

    expect(
      issues.filter((issue) => issue.includes("edad o distancia")),
    ).toHaveLength(2);
  });

  it("respeta el largo y la cantidad de partes del perfil", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Una bio permite abrir con humor",
        alternatives: [
          { messages: ["esa bio viene con desafío", "me sirve"] },
          {
            messages: [
              "esa frase me dejó pensando demasiado en todas las posibilidades que podrían pasar después",
            ],
          },
          { messages: ["esa bio pide una buena respuesta"] },
        ],
      },
      {
        mode: "chat",
        style: "divertido",
        profile: {
          ...DEFAULT_STYLE_RULES,
          preferredLength: "muy_corto",
          messageParts: 1,
        },
      },
    );

    expect(issues.some((issue) => issue.includes("tiene 2 partes"))).toBe(
      true,
    );
    expect(issues.some((issue) => issue.includes("demasiado larga"))).toBe(
      true,
    );
  });

  it("rechaza una referencia de género inventada para quien responde", () => {
    const issues = evaluateAnalysisQuality(
      {
        situation: "Una bio permite romper el hielo",
        alternatives: [
          { messages: ["yo que pensé que era la única"] },
          { messages: ["esa bio me dejó con curiosidad"] },
          { messages: ["habrá que comprobar esa teoría"] },
        ],
      },
      { mode: "chat", style: "divertido" },
    );

    expect(issues.some((issue) => issue.includes("referencia de género"))).toBe(
      true,
    );
  });
});

describe("analyzeScreenshot", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("usa transcripción, pool de siete y juez semántico en el pipeline nuevo", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv(
      "NVIDIA_ANALYSIS_MODEL",
      "mistralai/mistral-small-4-119b-2603",
    );
    vi.stubEnv("NVIDIA_ANALYSIS_FALLBACK_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv("NVIDIA_WRITING_MODEL", "qwen/qwen3.5-397b-a17b");
    vi.stubEnv(
      "NVIDIA_WRITING_FALLBACK_MODEL",
      "mistralai/mistral-medium-3.5-128b",
    );
    vi.stubEnv(
      "NVIDIA_JUDGE_MODEL",
      "mistralai/mistral-medium-3.5-128b",
    );
    const context = {
      situation: "charla sobre tomar café",
      inputKind: "chat",
      platform: "whatsapp",
      conversationType: "one_to_one",
      roleEvidence: "verde es me y blanco other",
      roleConfidence: 0.95,
      messages: [
        {
          order: 1,
          text: "te puedo invitar uno",
          side: "right",
          bubbleColor: "green",
          speaker: "me",
          speakerConfidence: 0.98,
        },
        {
          order: 2,
          text: "pero sí muchas veces hago eso",
          side: "left",
          bubbleColor: "white",
          speaker: "other",
          speakerConfidence: 0.98,
        },
      ],
      lastOutgoing: "te puedo invitar uno",
      targetIncoming: "pero sí muchas veces hago eso",
      activeThreads: ["café lento"],
      alreadyProposed: ["invitar un café"],
      chatStage: "early_flirting",
      reciprocity: "positive",
      visibleDetails: [
        {
          text: "doodles del fondo",
          salience: "background",
          source: "composition",
        },
      ],
      mainSubject: "",
      tone: "juguetón",
      uncertainty: [],
    };
    const strategies = [
      "natural",
      "callback",
      "shared_frame",
      "playful_question",
      "micro_advance",
      "observational",
      "warm",
    ];
    const pool = {
      situation: "ella confirma el hábito",
      targetReply: "pero sí muchas veces hago eso",
      candidates: strategies.map((strategy, index) => ({
        id: `c${index + 1}`,
        strategy,
        groundingQuotes: [index === 1 ? "invitar un café" : "café lento"],
        messages: [`te mando respuesta específica ${index + 1} sobre el café lento`],
      })),
    };
    const score = (value: number) => ({
      direction: value,
      relevance: value,
      grounding: value,
      naturalness: value,
      styleFit: value,
      respondability: value,
      proportionality: value,
    });
    const judgment = {
      situation: "hay reciprocidad positiva para seguir el juego",
      evaluations: pool.candidates.map((candidate, index) => ({
        id: candidate.id,
        passed: index < 3,
        reason: index < 3 ? "relevante y natural" : "menos fuerte",
        scores: score(index < 3 ? 4 : 2),
      })),
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(nvidiaResponse(context))
      .mockResolvedValueOnce(nvidiaResponse(pool))
      .mockResolvedValueOnce(nvidiaResponse(judgment));
    vi.stubGlobal("fetch", fetchMock);
    const imageDataUrl = `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`;

    const result = await analyzeScreenshot({
      imageDataUrl,
      mode: "chat",
      style: "coqueto",
      profile: null,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.data.alternatives).toEqual([
      { messages: ["te mando respuesta específica 1 sobre el café lento"] },
      { messages: ["te mando respuesta específica 2 sobre el café lento"] },
      { messages: ["te mando respuesta específica 3 sobre el café lento"] },
    ]);
    expect(result.model).toBe(
      "vision:mistralai/mistral-small-4-119b-2603 | writing:qwen/qwen3.5-397b-a17b | judge:mistralai/mistral-medium-3.5-128b",
    );

    const visualRequest = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as { messages: Array<{ content: unknown }> };
    expect(visualRequest.messages[1]?.content).toEqual([
      {
        type: "text",
        text: expect.stringContaining("No alternes hablantes por intuición"),
      },
      { type: "image_url", image_url: { url: imageDataUrl } },
    ]);

    const writingRequest = JSON.parse(
      String(fetchMock.mock.calls[1]?.[1]?.body),
    ) as {
      model: string;
      response_format?: unknown;
      messages: Array<{ content: unknown }>;
    };
    expect(writingRequest.model).toBe("qwen/qwen3.5-397b-a17b");
    expect(writingRequest.response_format).toEqual({ type: "json_object" });
    expect(writingRequest.messages[1]?.content).toEqual(
      expect.stringContaining("exactamente 7 candidatos"),
    );
    expect(writingRequest.messages[1]?.content).toEqual(
      expect.stringContaining("pero sí muchas veces hago eso"),
    );

    const judgeRequest = JSON.parse(
      String(fetchMock.mock.calls[2]?.[1]?.body),
    ) as { model: string; messages: Array<{ content: unknown }> };
    expect(judgeRequest.model).toBe(
      "mistralai/mistral-medium-3.5-128b",
    );
    expect(judgeRequest.messages[1]?.content).toEqual(
      expect.stringContaining("TARGET_INCOMING"),
    );
    expect(JSON.stringify(judgeRequest.messages)).not.toContain(imageDataUrl);
  });

  it("detiene el pipeline si el redactor responde otro mensaje", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv("NVIDIA_WRITING_MODEL", "qwen/qwen3.5-397b-a17b");
    const context = {
      situation: "chat legible",
      inputKind: "chat",
      platform: "whatsapp",
      conversationType: "one_to_one",
      roleEvidence: "burbujas",
      roleConfidence: 0.9,
      messages: [
        {
          order: 1,
          text: "mensaje correcto",
          side: "left",
          bubbleColor: "white",
          speaker: "other",
          speakerConfidence: 0.9,
        },
      ],
      lastOutgoing: "",
      targetIncoming: "mensaje correcto",
      activeThreads: ["mensaje correcto"],
      alreadyProposed: [],
      chatStage: "early",
      reciprocity: "neutral",
      visibleDetails: [],
      mainSubject: "",
      tone: "neutral",
      uncertainty: [],
    };
    const pool = {
      situation: "respuesta desviada",
      targetReply: "otro mensaje",
      candidates: Array.from({ length: 7 }, (_, index) => ({
        id: `c${index + 1}`,
        strategy: "natural",
        groundingQuotes: ["mensaje correcto"],
        messages: [`respuesta ${index + 1}`],
      })),
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(nvidiaResponse(context))
      .mockResolvedValueOnce(nvidiaResponse(pool));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      analyzeScreenshot({
        imageDataUrl: `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`,
        mode: "chat",
        style: "coqueto",
        profile: null,
      }),
    ).rejects.toMatchObject({ name: "NvidiaError" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("regenera una vez cuando el primer pool no supera los filtros", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    const context = {
      situation: "charla sobre café",
      inputKind: "chat",
      platform: "whatsapp",
      conversationType: "one_to_one",
      roleEvidence: "verde me, blanco other",
      roleConfidence: 0.98,
      messages: [
        {
          order: 1,
          text: "me encanta el café lento",
          side: "left",
          bubbleColor: "white",
          speaker: "other",
          speakerConfidence: 0.98,
        },
      ],
      lastOutgoing: "",
      targetIncoming: "me encanta el café lento",
      activeThreads: ["café lento"],
      alreadyProposed: [],
      chatStage: "early_flirting",
      reciprocity: "positive",
      visibleDetails: [],
      mainSubject: "",
      tone: "juguetón",
      uncertainty: [],
    };
    const strategies = [
      "natural",
      "callback",
      "shared_frame",
      "playful_question",
      "micro_advance",
      "observational",
      "warm",
    ];
    const badPool = {
      situation: "pool con clichés",
      targetReply: "me encanta el café lento",
      candidates: strategies.map((strategy, index) => ({
        id: `c${index + 1}`,
        strategy,
        groundingQuotes: ["me encanta el café lento"],
        messages: ["el café lento es arte"],
      })),
    };
    const repairedMessages = [
      "ese café lento te queda bastante bien",
      "con ese café lento me vas convenciendo",
      "un café lento con vos suena bastante bien",
      "ese café lento viene con charla larga?",
      "entonces mi café lento va sin apuro",
      "esa defensa del café lento te delató",
      "me gusta esa calma con el café lento",
    ];
    const repairedPool = {
      situation: "pool específico",
      targetReply: "me encanta el café lento",
      candidates: strategies.map((strategy, index) => ({
        id: `c${index + 1}`,
        strategy,
        groundingQuotes: ["me encanta el café lento"],
        messages: [repairedMessages[index]],
      })),
    };
    const makeJudgment = (passed: boolean) => ({
      situation: "evaluación",
      evaluations: strategies.map((_, index) => ({
        id: `c${index + 1}`,
        passed: passed && index < 5,
        reason: passed ? "específica y enviable" : "cliché vacío",
        scores: {
          direction: passed ? 4 : 2,
          relevance: passed ? 4 : 2,
          grounding: passed ? 4 : 2,
          naturalness: passed ? 4 : 2,
          styleFit: passed ? 4 : 2,
          respondability: passed ? 4 : 2,
          proportionality: passed ? 4 : 2,
        },
      })),
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(nvidiaResponse(context))
      .mockResolvedValueOnce(nvidiaResponse(badPool))
      .mockResolvedValueOnce(nvidiaResponse(makeJudgment(false)))
      .mockResolvedValueOnce(nvidiaResponse(repairedPool))
      .mockResolvedValueOnce(nvidiaResponse(makeJudgment(true)));
    vi.stubGlobal("fetch", fetchMock);

    const result = await analyzeScreenshot({
      imageDataUrl: `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`,
      mode: "chat",
      style: "coqueto",
      profile: null,
    });

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.data.alternatives).toHaveLength(3);
    const repairRequest = JSON.parse(
      String(fetchMock.mock.calls[3]?.[1]?.body),
    ) as { messages: Array<{ content: unknown }> };
    expect(repairRequest.messages.at(-1)?.content).toEqual(
      expect.stringContaining("no superó el control semántico"),
    );
  });

  it("envía la captura inline como contenido visual estructurado", async () => {
    vi.stubEnv("NVIDIA_PIPELINE_LEGACY", "1");
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv(
      "NVIDIA_ANALYSIS_MODEL",
      "mistralai/mistral-small-4-119b-2603",
    );
    vi.stubEnv("NVIDIA_PROFILE_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv(
      "NVIDIA_WRITING_MODEL",
      "mistralai/mistral-medium-3.5-128b",
    );
    const draft = {
      situation: "Se ve un café",
      alternatives: [
        {
          strategy: "natural",
          grounding: "una taza de café",
          messages: ["ese café parece cobrarte hasta por mirar la carta"],
        },
        {
          strategy: "creativa",
          grounding: "la estética seria del lugar",
          messages: ["necesito saber si el café estaba tan serio como la foto"],
        },
        {
          strategy: "con_mas_juego",
          grounding: "una taza grande",
          messages: ["si elegiste el lugar por esa taza gigante te doy el punto"],
        },
      ],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        nvidiaResponse({
          ...visualContext,
          lastIncoming: null,
          uncertainty: "No hay una conversación visible",
        }),
      )
      .mockResolvedValueOnce(nvidiaResponse(draft))
      .mockResolvedValueOnce(nvidiaResponse(draft));
    vi.stubGlobal("fetch", fetchMock);
    const imageDataUrl = `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`;

    await analyzeScreenshot({
      imageDataUrl,
      mode: "story",
      style: "divertido",
      profile: null,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const visualRequest = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body),
    ) as {
      model: string;
      top_p?: number;
      response_format?: unknown;
      chat_template_kwargs?: Record<string, unknown>;
      messages: Array<{ content: unknown }>;
    };
    expect(visualRequest.model).toBe(
      "mistralai/mistral-small-4-119b-2603",
    );
    expect(visualRequest).not.toHaveProperty("chat_template_kwargs");
    expect(visualRequest.top_p).toBe(0.8);
    expect(visualRequest).not.toHaveProperty("response_format");
    expect(visualRequest.messages[1]?.content).toEqual([
      { type: "text", text: expect.stringContaining("historia de Instagram") },
      { type: "image_url", image_url: { url: imageDataUrl } },
    ]);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).not.toHaveProperty(
      "NVCF-INPUT-ASSET-REFERENCES",
    );

    const writingRequest = JSON.parse(
      String(fetchMock.mock.calls[1]?.[1]?.body),
    ) as {
      model: string;
      messages: Array<{ content: unknown }>;
    };
    expect(writingRequest.model).toBe(
      "mistralai/mistral-medium-3.5-128b",
    );
    expect(writingRequest).not.toHaveProperty("chat_template_kwargs");
    expect(writingRequest).not.toHaveProperty("response_format");
    expect(writingRequest.messages[1]?.content).toEqual(
      expect.stringContaining("una taza grande de café"),
    );
    expect(JSON.stringify(writingRequest.messages)).not.toContain(
      imageDataUrl,
    );
  });

  it("usa un timeout acotado para visión y otro para redacción", async () => {
    vi.stubEnv("NVIDIA_PIPELINE_LEGACY", "1");
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv(
      "NVIDIA_ANALYSIS_MODEL",
      "mistralai/mistral-small-4-119b-2603",
    );
    vi.stubEnv("NVIDIA_PROFILE_MODEL", "qwen/qwen3.5-122b-a10b");
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(new AbortController().signal);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(nvidiaResponse(visualContext))
        .mockResolvedValueOnce(
          nvidiaResponse({
            situation: "Se ve un café",
            alternatives: [
              {
                strategy: "natural",
                grounding: "una taza",
                messages: ["esa taza viene con diploma de barista"],
              },
              {
                strategy: "creativa",
                grounding: "el café oscuro",
                messages: [
                  "ese café tiene pinta de despertarte hasta las decisiones pendientes",
                ],
              },
              {
                strategy: "con_mas_juego",
                grounding: "la mesa del café",
                messages: ["si elegiste esa mesa te doy el punto por estrategia"],
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          nvidiaResponse({
            situation: "Se ve un café",
            alternatives: [
              {
                strategy: "natural",
                grounding: "una taza",
                messages: ["esa taza viene con diploma de barista"],
              },
              {
                strategy: "creativa",
                grounding: "el café oscuro",
                messages: [
                  "ese café tiene pinta de despertarte hasta las decisiones pendientes",
                ],
              },
              {
                strategy: "con_mas_juego",
                grounding: "la mesa del café",
                messages: ["si elegiste esa mesa te doy el punto por estrategia"],
              },
            ],
          }),
        ),
    );

    await analyzeScreenshot({
      imageDataUrl: `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`,
      mode: "story",
      style: "divertido",
      profile: null,
    });

    expect(timeoutSpy).toHaveBeenCalledWith(90_000);
    expect(timeoutSpy).toHaveBeenCalledWith(75_000);
  });

  it("cambia al modelo visual de reserva si el principal no responde", async () => {
    vi.stubEnv("NVIDIA_PIPELINE_LEGACY", "1");
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv(
      "NVIDIA_ANALYSIS_MODEL",
      "mistralai/mistral-small-4-119b-2603",
    );
    vi.stubEnv("NVIDIA_PROFILE_MODEL", "qwen/qwen3.5-122b-a10b");
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("timed out"), { name: "TimeoutError" }),
      )
      .mockResolvedValueOnce(nvidiaResponse(visualContext))
      .mockResolvedValueOnce(
        nvidiaResponse({
          situation: "Se ve un café",
          alternatives: [
            {
              strategy: "natural",
              grounding: "una taza",
              messages: ["esa taza viene con diploma de barista"],
            },
            {
              strategy: "creativa",
              grounding: "el café oscuro",
              messages: [
                "ese café tiene pinta de despertarte hasta las decisiones pendientes",
              ],
            },
            {
              strategy: "con_mas_juego",
              grounding: "la mesa del café",
              messages: ["si elegiste esa mesa te doy el punto por estrategia"],
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        nvidiaResponse({
          situation: "Se ve un café",
          alternatives: [
            {
              strategy: "natural",
              grounding: "una taza",
              messages: ["esa taza viene con diploma de barista"],
            },
            {
              strategy: "creativa",
              grounding: "el café oscuro",
              messages: [
                "ese café tiene pinta de despertarte hasta las decisiones pendientes",
              ],
            },
            {
              strategy: "con_mas_juego",
              grounding: "la mesa del café",
              messages: ["si elegiste esa mesa te doy el punto por estrategia"],
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await analyzeScreenshot({
      imageDataUrl: `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`,
      mode: "story",
      style: "divertido",
      profile: null,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const models = fetchMock.mock.calls.map((call) =>
      JSON.parse(String(call[1]?.body)).model,
    );
    expect(models).toEqual([
      "mistralai/mistral-small-4-119b-2603",
      "qwen/qwen3.5-122b-a10b",
      "qwen/qwen3.5-122b-a10b",
    ]);
  });

  it("regenera una vez cuando las respuestas son genéricas", async () => {
    vi.stubEnv("NVIDIA_PIPELINE_LEGACY", "1");
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv(
      "NVIDIA_ANALYSIS_MODEL",
      "mistralai/mistral-small-4-119b-2603",
    );
    vi.stubEnv("NVIDIA_PROFILE_MODEL", "qwen/qwen3.5-122b-a10b");
    const firstDraft = {
      situation: "Hay onda",
      alternatives: [
        { strategy: "natural", grounding: "la charla", messages: ["dale"] },
        { strategy: "creativa", grounding: "la charla", messages: ["obvio"] },
        {
          strategy: "con_mas_juego",
          grounding: "la charla",
          messages: ["jajaja si"],
        },
      ],
    };
    const improvedDraft = {
      situation: "La otra persona deja abierta una invitación",
      alternatives: [
        {
          strategy: "natural",
          grounding: "la propuesta abierta",
          messages: ["si lo decís así me dan ganas de comprobarlo"],
        },
        {
          strategy: "creativa",
          grounding: "la risa cómplice",
          messages: ["vos seguí tirando ideas que yo elijo cuándo nos vemos"],
        },
        {
          strategy: "con_mas_juego",
          grounding: "la invitación implícita",
          messages: ["te tomo la palabra", "ahora bancate que ponga fecha"],
        },
      ],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        nvidiaResponse({
          ...visualContext,
          situation: "La otra persona deja abierta una invitación",
          lastIncoming: "cuando quieras comprobamos si es verdad",
        }),
      )
      .mockResolvedValueOnce(
        nvidiaResponse(firstDraft),
      )
      .mockResolvedValueOnce(
        nvidiaResponse(improvedDraft),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await analyzeScreenshot({
      imageDataUrl: `data:image/png;base64,${Buffer.from("tiny").toString("base64")}`,
      mode: "chat",
      style: "atrevido",
      profile: null,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.data.alternatives[2]?.messages).toEqual([
      "te tomo la palabra",
      "ahora bancate que ponga fecha",
    ]);
    const retryRequest = JSON.parse(
      String(fetchMock.mock.calls[2]?.[1]?.body),
    ) as { messages: Array<{ content: unknown }> };
    expect(retryRequest.messages.at(-1)?.content).toContain(
      "editor final argentino",
    );
    expect(retryRequest.messages.at(-1)?.content).toContain(
      "es genérica y no hace avanzar",
    );
  });

  it("rechaza una imagen que supera el límite inline", async () => {
    const imageDataUrl = `data:image/png;base64,${Buffer.alloc(170_001).toString("base64")}`;

    await expect(
      analyzeScreenshot({
        imageDataUrl,
        mode: "story",
        style: "divertido",
        profile: null,
      }),
    ).rejects.toMatchObject({ name: "NvidiaError", status: 400 });
  });
});

describe("generateWritingProfile", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("convierte un timeout del proveedor en un error controlado", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "test-key");
    vi.stubEnv("NVIDIA_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubEnv("NVIDIA_PROFILE_MODEL", "qwen/qwen3.5-122b-a10b");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(
        Object.assign(new Error("timed out"), { name: "TimeoutError" }),
      ),
    );

    await expect(
      generateWritingProfile({
        displayName: "Ian",
        metrics: {
          totalMessages: 12,
          medianWords: 4,
          medianCharacters: 18,
          averageBurstSize: 2,
          questionRate: 0.1,
          exclamationRate: 0.1,
          finalPunctuationRate: 0.2,
          uppercaseRate: 0,
          emojiRate: 0.1,
          commonShortenings: [],
        },
        samples: Array.from({ length: 12 }, (_, index) =>
          `mensaje de prueba ${index}`,
        ),
      }),
    ).rejects.toMatchObject({ name: "NvidiaError", status: 504 });
  });
});
