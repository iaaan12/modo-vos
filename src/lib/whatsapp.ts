import {
  StyleMetricsSchema,
  type StyleMetrics,
} from "@/lib/domain";

export type ParsedMessage = {
  author: string;
  text: string;
  timestamp: number | null;
};

export type ParsedWhatsappExport = {
  participants: Array<{ name: string; messages: number }>;
  messages: ParsedMessage[];
};

const BRACKET_FORMAT =
  /^\[(\d{1,2}\/\d{1,2}\/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s*m\.?)?)\]\s*(?:-\s*)?([^:]+):\s?(.*)$/i;
const DASH_FORMAT =
  /^(\d{1,2}\/\d{1,2}\/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?\s*m\.?)?)\s*-\s*([^:]+):\s?(.*)$/i;

const OMITTED_MEDIA =
  /^(?:<)?(?:multimedia|imagen|video|audio|sticker|gif|documento|archivo|contacto|ubicación|image|media|photo|file|document|video|audio|sticker)\s+(?:omitid[oa]|omitted)(?:>)?$/i;

function normalizeLine(line: string) {
  return line
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\u202f/g, " ")
    .trimEnd();
}

function parseTimestamp(datePart: string, timePart: string) {
  const [day, month, rawYear] = datePart.split("/").map(Number);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  const normalizedTime = timePart.toLowerCase().replace(/\./g, "");
  const isPm = normalizedTime.includes("pm");
  const isAm = normalizedTime.includes("am");
  const [rawHour, minute, second = 0] = normalizedTime
    .replace(/[ap]m/g, "")
    .trim()
    .split(":")
    .map(Number);
  let hour = rawHour;
  if (isPm && hour < 12) hour += 12;
  if (isAm && hour === 12) hour = 0;
  const value = new Date(year, month - 1, day, hour, minute, second).getTime();
  return Number.isNaN(value) ? null : value;
}

export function parseWhatsappExport(raw: string): ParsedWhatsappExport {
  const messages: ParsedMessage[] = [];

  for (const rawLine of raw.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = normalizeLine(rawLine);
    const match = line.match(BRACKET_FORMAT) ?? line.match(DASH_FORMAT);

    if (match) {
      const [, datePart, timePart, rawAuthor, text] = match;
      messages.push({
        author: rawAuthor.trim(),
        text: text.trim(),
        timestamp: parseTimestamp(datePart, timePart),
      });
      continue;
    }

    const previous = messages.at(-1);
    if (previous && line.trim()) {
      previous.text = `${previous.text}\n${line.trim()}`.trim();
    }
  }

  const counts = new Map<string, number>();
  for (const message of messages) {
    counts.set(message.author, (counts.get(message.author) ?? 0) + 1);
  }

  const participants = [...counts.entries()]
    .map(([name, messageCount]) => ({ name, messages: messageCount }))
    .sort((a, b) => b.messages - a.messages);

  return { participants, messages };
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function sanitizeSample(text: string) {
  return text
    .replace(/https?:\/\/\S+/gi, "[link]")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d\s()-]{7,}\d/g, "[número]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

function evenlySample(values: string[], limit: number) {
  if (values.length <= limit) return values;
  const step = (values.length - 1) / (limit - 1);
  return Array.from({ length: limit }, (_, index) => {
    return values[Math.round(index * step)];
  });
}

function calculateBurstAverage(messages: ParsedMessage[]) {
  if (!messages.length) return 1;
  const burstSizes: number[] = [];
  let currentSize = 1;

  for (let index = 1; index < messages.length; index += 1) {
    const previous = messages[index - 1];
    const current = messages[index];
    const gap =
      previous.timestamp !== null && current.timestamp !== null
        ? current.timestamp - previous.timestamp
        : Number.POSITIVE_INFINITY;

    if (gap >= 0 && gap <= 2 * 60 * 1000) {
      currentSize += 1;
    } else {
      burstSizes.push(currentSize);
      currentSize = 1;
    }
  }

  burstSizes.push(currentSize);
  return (
    burstSizes.reduce((sum, value) => sum + value, 0) / burstSizes.length
  );
}

function commonShortenings(texts: string[]) {
  const ignored = new Set([
    "a",
    "al",
    "con",
    "de",
    "el",
    "en",
    "es",
    "la",
    "las",
    "lo",
    "los",
    "me",
    "mi",
    "no",
    "o",
    "para",
    "por",
    "se",
    "si",
    "te",
    "un",
    "una",
    "vos",
    "y",
    "ya",
  ]);
  const counts = new Map<string, number>();

  for (const text of texts) {
    for (const rawToken of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
      if (
        rawToken.length <= 5 &&
        !ignored.has(rawToken) &&
        !/^(ja|jaja|jajaja|si|no)$/.test(rawToken)
      ) {
        counts.set(rawToken, (counts.get(rawToken) ?? 0) + 1);
      }
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([token]) => token);
}

export function buildStylePayload(
  parsed: ParsedWhatsappExport,
  ownName: string,
): {
  displayName: string;
  metrics: StyleMetrics;
  samples: string[];
} {
  const ownMessages = parsed.messages.filter(
    (message) => message.author === ownName,
  );
  const usable = ownMessages.filter(
    (message) =>
      message.text.length > 0 &&
      !OMITTED_MEDIA.test(message.text) &&
      !/^https?:\/\/\S+$/i.test(message.text),
  );

  if (usable.length < 12) {
    throw new Error(
      "Necesitamos al menos 12 mensajes tuyos de texto para aprender el estilo.",
    );
  }

  const texts = usable.map((message) => message.text);
  const ratios = (predicate: (text: string) => boolean) =>
    texts.filter(predicate).length / texts.length;
  const words = texts.map(
    (text) => text.trim().split(/\s+/).filter(Boolean).length,
  );

  const metrics = StyleMetricsSchema.parse({
    totalMessages: usable.length,
    medianWords: median(words),
    medianCharacters: median(texts.map((text) => text.length)),
    averageBurstSize: Number(calculateBurstAverage(usable).toFixed(2)),
    questionRate: ratios((text) => text.includes("?")),
    exclamationRate: ratios((text) => text.includes("!")),
    finalPunctuationRate: ratios((text) => /[.!?]$/.test(text.trim())),
    uppercaseRate: ratios((text) => {
      const letters = text.replace(/[^\p{L}]/gu, "");
      return letters.length >= 3 && letters === letters.toUpperCase();
    }),
    emojiRate: ratios((text) =>
      /\p{Extended_Pictographic}/u.test(text),
    ),
    commonShortenings: commonShortenings(texts),
  });

  const sanitized = texts
    .map(sanitizeSample)
    .filter((sample) => sample.length > 0);

  return {
    displayName: ownName,
    metrics,
    samples: evenlySample(sanitized, 80),
  };
}
