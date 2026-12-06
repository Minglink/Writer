const RE_MD_KEY_PREFIX =
  String.raw`^(?:[-*+]\s*|\d+[.、．]\s*|#{1,6}\s*)?[*_` +
  "`" +
  String.raw`]{0,3}`;
const RE_MD_COLON =
  String.raw`[*_` +
  "`" +
  String.raw`]{0,3}\s*[：:]\s*[*_` +
  "`" +
  String.raw`]{0,3}\s*`;

const RE_POV_GUARD_LINE = new RegExp(
  `${RE_MD_KEY_PREFIX}(?:视角|叙述视角|禁止透露|不能写破|知情边界|POV|Do not reveal|Must not spoil|Knowledge boundary)${RE_MD_COLON}`,
  "iu"
);
const RE_SECRET_EXTRACT = new RegExp(
  `${RE_MD_KEY_PREFIX}(?:禁止透露|不能写破|Do not reveal|Must not spoil)${RE_MD_COLON}(.+)$`,
  "iu"
);
const RE_EMPTY_SECRET_PLACEHOLDER =
  /^(?:无|暂无|本章无.*|无特殊.*|无额外.*|无隐藏.*|none|n\/a)$/iu;

export interface PovGuardExtraction {
  readonly hasPovGuard: boolean;
  readonly guardLines: readonly string[];
  readonly derivedSecretPhrases: readonly string[];
}

const RE_BANNED_PHRASE_EXTRACT = new RegExp(
  `${RE_MD_KEY_PREFIX}(?:禁止透露|不能写破|禁用词|严禁出现|禁止出现|Do not reveal|Must not spoil|Banned words?)${RE_MD_COLON}(.+)$`,
  "iu"
);
const RE_POV_VALUE_EXTRACT = new RegExp(
  `${RE_MD_KEY_PREFIX}(?:视角|叙述视角|POV)${RE_MD_COLON}(.+)$`,
  "iu"
);
const RE_INLINE_POV_DIAL = /(?:视角|POV)[：:]\s*([^｜|）)\n]+)/iu;
const RE_NEGATED_POV_CLAUSE =
  /(?:严禁|禁止|不得|不可|切勿|莫要|不要|忌用?|禁用?|避免|拒绝|不采用|不使用|不用)[^，。；！？,;!?\n）”】]{0,20}?(?:第一人称|第三人称|第二人称|first[- ]person|third[- ]person)|\b(?:no|not|never|avoid|forbid(?:den)?|without)\b[^,.;!?\n)]{0,24}?\b(?:first[- ]person|third[- ]person)\b/giu;
const RE_QUOTED_SECRET_TOKEN =
  /“([^”\r\n]{2,24})”|「([^」\r\n]{2,24})」|『([^』\r\n]{2,24})』|"([^"\r\n]{2,24})"/gu;
const RE_SECRET_INSTRUCTION_PREFIX =
  /^(?:严禁|禁止|不可|不得|切勿|不能|暂不|不要)(?:提前|直接|在正文中|向读者|过早)?(?:透露|揭晓|写破|点破|出现|提及|写出|暴露|点明|说明)\s*/u;
const RE_SECRET_INSTRUCTION_SUFFIX =
  /(?:的真实身份|的真实底细|的底细|的下落|的真相|字样|一事)$/u;

export interface BodyConstraintContext {
  readonly forbiddenPhrases?: readonly string[];
  readonly povMode?: "first" | "third";
  readonly strictClassicalRegister?: boolean;
  readonly isScreenplay?: boolean;
}

function detectPovModeFromLine(line: string): "first" | "third" | undefined {
  const cleaned = line.replace(RE_NEGATED_POV_CLAUSE, " ");
  const hasFirst = /第一人称|first[- ]person/iu.test(cleaned);
  const hasThird =
    /第三人称|双主角按章轮转视角|多视角群像|third[- ]person/iu.test(cleaned);
  if (hasFirst && !hasThird) return "first";
  if (hasThird && !hasFirst) return "third";
  return undefined;
}

function extractSecretPhrasesFromValue(rawValue: string): string[] {
  const results: string[] = [];
  const pushValid = (candidate: string) => {
    const cleaned = candidate
      .replace(
        /^[\s*_`。！？“”"'「」『』（）()]+|[\s*_`。！？“”"'「」『』（）()]+$/gu,
        ""
      )
      .trim();
    if (
      cleaned.length >= 2 &&
      cleaned.length <= 24 &&
      !RE_EMPTY_SECRET_PLACEHOLDER.test(cleaned) &&
      !/^(?:第一人称|第二人称|第三人称|叙述旁白)$/u.test(cleaned)
    ) {
      results.push(cleaned);
    }
  };

  RE_QUOTED_SECRET_TOKEN.lastIndex = 0;
  for (const m of rawValue.matchAll(RE_QUOTED_SECRET_TOKEN)) {
    const quoted = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    if (quoted) pushValid(quoted);
  }

  for (const part of rawValue.split(/[、，,；;｜|/]+/u)) {
    const outerCleaned = part
      .replace(
        /^[\s*_`。！？“”"'「」『』（）()]+|[\s*_`。！？“”"'「」『』（）()]+$/gu,
        ""
      )
      .trim();
    if (!outerCleaned || RE_EMPTY_SECRET_PLACEHOLDER.test(outerCleaned)) {
      continue;
    }
    const stripped = outerCleaned
      .replace(RE_SECRET_INSTRUCTION_PREFIX, "")
      .replace(RE_SECRET_INSTRUCTION_SUFFIX, "")
      .replace(/[“”"'「」『』]/gu, "")
      .trim();
    if (stripped) {
      pushValid(stripped);
    } else {
      pushValid(outerCleaned);
    }
  }

  return Array.from(new Set(results));
}

export function extractBodyConstraintContext(input: {
  cardContent?: string | undefined;
  agentsMd?: string | undefined;
  isScreenplay?: boolean | undefined;
}): BodyConstraintContext {
  const forbidden = new Set<string>();
  const card = input.cardContent ?? "";
  const agents = input.agentsMd ?? "";

  for (const phrase of extractPovGuardLinesFromCard(card)
    .derivedSecretPhrases) {
    forbidden.add(phrase);
  }

  let cardPov: "first" | "third" | undefined;
  for (const rawLine of card.split(/\r?\n/u)) {
    const trimmed = rawLine.trim();
    const povMatch = RE_POV_VALUE_EXTRACT.exec(trimmed);
    if (povMatch?.[1] && !cardPov) {
      cardPov = detectPovModeFromLine(povMatch[1]);
    }
  }

  let explicitAgentsPov: "first" | "third" | undefined;
  let fallbackAgentsPov: "first" | "third" | undefined;
  for (const rawLine of agents.split(/\r?\n/u)) {
    const trimmed = rawLine.trim();
    const banMatch = RE_BANNED_PHRASE_EXTRACT.exec(trimmed);
    if (banMatch?.[1]) {
      for (const phrase of extractSecretPhrasesFromValue(banMatch[1])) {
        forbidden.add(phrase);
      }
    }
    const povLineMatch = RE_POV_VALUE_EXTRACT.exec(trimmed);
    if (povLineMatch?.[1]) {
      const detected = detectPovModeFromLine(povLineMatch[1]);
      if (detected) explicitAgentsPov = detected;
      continue;
    }
    const inlineDialMatch = RE_INLINE_POV_DIAL.exec(trimmed);
    if (inlineDialMatch?.[1]) {
      const detected = detectPovModeFromLine(inlineDialMatch[1]);
      if (detected && !explicitAgentsPov) explicitAgentsPov = detected;
      continue;
    }
    if (!fallbackAgentsPov) {
      fallbackAgentsPov = detectPovModeFromLine(trimmed);
    }
  }
  const agentsPov = explicitAgentsPov ?? fallbackAgentsPov;

  const strictClassicalRegister =
    /古典\/仙侠语域|纯古风|传统武侠|古典仙侠/u.test(agents) &&
    !/科幻\/系统语域|都市\/商战语域|系统流|绑定系统|快穿|穿越到|身穿|魂穿|无限流|赛博/u.test(
      agents
    );

  const resolvedPov = input.isScreenplay ? undefined : (cardPov ?? agentsPov);

  return {
    ...(forbidden.size > 0 ? { forbiddenPhrases: [...forbidden] } : {}),
    ...(resolvedPov ? { povMode: resolvedPov } : {}),
    ...(strictClassicalRegister ? { strictClassicalRegister: true } : {}),
    ...(input.isScreenplay ? { isScreenplay: true } : {})
  };
}

export function extractPovGuardLinesFromCard(
  cardContent: string
): PovGuardExtraction {
  const guardLines: string[] = [];
  const derivedSecretSet = new Set<string>();

  for (const rawLine of (cardContent || "").split(/\r?\n/u)) {
    const trimmed = rawLine.trim();
    if (!RE_POV_GUARD_LINE.test(trimmed)) continue;
    guardLines.push(trimmed);
    const secMatch = RE_SECRET_EXTRACT.exec(trimmed);
    if (secMatch?.[1]) {
      for (const phrase of extractSecretPhrasesFromValue(secMatch[1])) {
        derivedSecretSet.add(phrase);
      }
    }
  }

  return {
    hasPovGuard: guardLines.length > 0,
    guardLines,
    derivedSecretPhrases: [...derivedSecretSet]
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

export interface PureBareSandboxAudit {
  readonly clean: boolean;
  readonly leakedTerms: readonly string[];
  readonly sanitizedInput: string;
}

export function verifyPureBareSandboxInput(
  sandboxInput: string,
  forbiddenTerms: readonly string[]
): PureBareSandboxAudit {
  const text = sandboxInput || "";
  const leakedTerms: string[] = [];
  let sanitized = text;
  const cleanedTerms = Array.from(
    new Set(forbiddenTerms.map((t) => t.trim()).filter(Boolean))
  ).sort((a, b) => b.length - a.length);

  for (const term of cleanedTerms) {
    const pat = new RegExp(escapeRegExp(term), "giu");
    if (pat.test(sanitized)) {
      leakedTerms.push(term);
      pat.lastIndex = 0;
      sanitized = sanitized.replace(pat, "【未知底牌】");
    } else {
      pat.lastIndex = 0;
      if (pat.test(text)) {
        leakedTerms.push(term);
      }
    }
  }

  return {
    clean: leakedTerms.length === 0,
    leakedTerms,
    sanitizedInput: sanitized
  };
}

export interface InvertedPyramidHandoffSections {
  readonly chapterNum: number | string;
  readonly immediateAnchor: string | readonly string[];
  readonly hardLedger: string | readonly string[];
  readonly mustResolve?: string | readonly string[];
}

export interface CompiledHandoffResult {
  readonly handoffMarkdown: string;
  readonly charCount: number;
  readonly withinBudget: boolean;
  readonly writer1200Safe: boolean;
  readonly trimmed: boolean;
  readonly injectedHazardCount: number;
}

function toBulletLines(val: string | readonly string[] | undefined): string[] {
  if (!val) return [];
  const raw = Array.isArray(val)
    ? val.map((item) => String(item).trim()).filter(Boolean)
    : String(val)
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter(Boolean);
  return raw.map((line) => (line.startsWith("-") ? line : `- ${line}`));
}

export function compileAndGuardHandoff(
  sections: InvertedPyramidHandoffSections,
  mustResolveHazards: readonly string[] = [],
  maxChars = 1_000
): CompiledHandoffResult {
  if (maxChars < 300) {
    throw new Error("maxChars must be >= 300 for inverted-pyramid handoff.");
  }

  const sec1 = toBulletLines(sections.immediateAnchor);
  const sec2 = toBulletLines(sections.hardLedger);
  const sec3NonMandatory = toBulletLines(sections.mustResolve);

  const mergedHazards: string[] = [];
  for (const hz of mustResolveHazards) {
    const clean = hz
      .trim()
      .replace(/^[-*\s]+/u, "")
      .trim();
    if (!clean) continue;
    const alreadyPresent =
      sec3NonMandatory.some((line) => line.includes(clean)) ||
      mergedHazards.some((line) => line.includes(clean));
    if (!alreadyPresent) {
      mergedHazards.push(`- [审稿必圆锁] ${clean}`);
    }
  }

  let sec3Final =
    mergedHazards.length > 0 || sec3NonMandatory.length > 0
      ? [...mergedHazards, ...sec3NonMandatory]
      : ["- 无额外跨章隐患，按细纲推进。"];

  const render = (s1: string[], s2: string[], s3: string[]): string =>
    [
      `## 第${sections.chapterNum}章置顶状态交接单`,
      "### 【1. 即时时空与动作接续锚点】",
      s1.length > 0 ? s1.join("\n") : "- 待承接",
      "### 【2. 核心状态与因果账本（Seed+Delta）】",
      s2.length > 0 ? s2.join("\n") : "- 无变更",
      "### 【3. 跨章必圆隐患与筹码锁】",
      s3.join("\n")
    ]
      .join("\n")
      .trim();

  let rendered = render(sec1, sec2, sec3Final);
  let trimmed = false;

  if (rendered.length > maxChars) {
    trimmed = true;
    const tail = [...sec3NonMandatory];
    while (rendered.length > maxChars && tail.length > 0) {
      tail.pop();
      const cur =
        mergedHazards.length > 0 || tail.length > 0
          ? [...mergedHazards, ...tail]
          : ["- 正常推进"];
      rendered = render(sec1, sec2, cur);
      sec3Final = cur;
    }
  }

  if (rendered.length > maxChars) {
    for (const targetList of [sec2, sec1]) {
      for (let i = targetList.length - 1; i >= 0; i -= 1) {
        if (rendered.length <= maxChars) break;
        if (targetList[i]!.length > 64) {
          targetList[i] = `${targetList[i]!.slice(0, 61)}…`;
          rendered = render(sec1, sec2, sec3Final);
        }
      }
    }
  }

  while (rendered.length > maxChars && sec2.length > 4) {
    sec2.pop();
    rendered = render(sec1, sec2, sec3Final);
  }

  while (rendered.length > maxChars && sec1.length > 2) {
    sec1.pop();
    rendered = render(sec1, sec2, sec3Final);
  }

  if (rendered.length > maxChars) {
    for (const capLen of [87, 60, 42]) {
      if (rendered.length <= maxChars) break;
      for (let i = 0; i < sec3Final.length; i += 1) {
        if (rendered.length <= maxChars) break;
        if (sec3Final[i]!.length > capLen + 3) {
          sec3Final[i] = `${sec3Final[i]!.slice(0, capLen)}…`;
          rendered = render(sec1, sec2, sec3Final);
        }
      }
    }
  }

  if (rendered.length > maxChars) {
    rendered = `${rendered.slice(0, maxChars - 1).trimEnd()}…`;
  }

  return {
    handoffMarkdown: rendered,
    charCount: rendered.length,
    withinBudget: rendered.length <= maxChars,
    writer1200Safe: rendered.length <= 1_200,
    trimmed,
    injectedHazardCount: mergedHazards.length
  };
}
