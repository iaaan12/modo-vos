import type { WritingStyleRules } from "@/lib/domain";

export type GenerationWritingVoice = Omit<
  WritingStyleRules,
  "flirtIntensity"
>;

const RISKY_SLANG_PATTERN =
  /^(?:hdp|falopa|paj+a+|pelotud[oa]s?|bolud[oa]s?|put[oa]s?|garch\w*|cog(?:er|e|es|emos|en|iendo|id[oa]s?)|concha|pija|teta|culo|forr[oa]s?|zorr[oa]s?)$/i;

const FUSED_SHORTENING_PATTERN =
  /^q(?:no|si|onda|tal|bien|mal|lind[oa]|copad[oa])$/i;

const CONTENT_RULE_PATTERN =
  /(?:desacuerdo|cr[ií]tica|criticar|monos[ií]lab|confirmar recepci[oó]n|insult|humill|agresiv|sarcasmo por obligaci[oó]n|descansar a|usar jerga|risas? escritas)/i;

const REQUIRED_AVOID_RULES = [
  "no insertar jerga, risas ni muletillas sólo para imitar el perfil",
  "no usar insultos, vulgaridad ni cargadas agresivas como apertura",
  "no cambiar la intención del modo elegido por hábitos del chat de origen",
];

function unique(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function isSafeSlangMarker(value: string) {
  const normalized = value.trim().toLowerCase();
  return Boolean(
    normalized &&
      !RISKY_SLANG_PATTERN.test(normalized) &&
      !FUSED_SHORTENING_PATTERN.test(normalized),
  );
}

export function prepareWritingVoice(
  profile: WritingStyleRules,
): GenerationWritingVoice {
  const slang = unique(profile.slang.filter(isSafeSlangMarker)).slice(0, 6);
  const doRules = profile.do
    .filter((rule) => !CONTENT_RULE_PATTERN.test(rule))
    .slice(0, 6);

  return {
    voiceSummary: `${profile.voiceSummary} Conservá estos rasgos sólo en la forma; no copies muletillas por obligación.`,
    preferredLength: profile.preferredLength,
    messageParts: profile.messageParts,
    punctuation: profile.punctuation,
    casing: profile.casing,
    slang,
    humor: `${profile.humor} Usalo sólo cuando nazca del contexto y sin insultar ni humillar.`,
    do: [...doRules],
    avoid: unique([...REQUIRED_AVOID_RULES, ...profile.avoid]).slice(0, 8),
  };
}
