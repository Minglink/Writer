import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type, parseJsonWithRepair } from "@earendil-works/pi-ai";
import {
  BrainholeModeSchema,
  BrainholeStudioResultSchema,
  CharacterTheaterModeSchema,
  CharacterTheaterResultSchema,
  IMITATION_CONTENT_LIMIT,
  ImitationPivotPlanSchema,
  ImitationWritingModeSchema,
  ImitationWritingResultSchema,
  type BrainholeMode,
  type BrainholeStudioResult,
  type CharacterTheaterMode,
  type CharacterTheaterResult,
  type ExtrasAgentOutput,
  type ImitationWritingMode,
  type ImitationWritingResult
} from "@writer/contracts";
import { extrasOutputResult, type ExtrasOutputTarget } from "../output";

const submittedOutputs = new WeakMap<object, ExtrasAgentOutput>();

export function clearSubmittedStudioOutput(taskKey: object): void {
  submittedOutputs.delete(taskKey);
}

export function recordSubmittedStudioOutput(
  taskKey: object,
  output: ExtrasAgentOutput
): void {
  submittedOutputs.set(taskKey, output);
}

export function consumeSubmittedStudioOutput(
  taskKey: object
): ExtrasAgentOutput | undefined {
  const existing = submittedOutputs.get(taskKey);
  if (existing) {
    submittedOutputs.delete(taskKey);
  }
  return existing;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function stripReasoningBlocks(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/giu, "")
    .replace(/<\|thought\|>[\s\S]*?<channel\|>/giu, "")
    .trim();
}

export function extractBalancedJsonSegments(
  text: string,
  options: { includeNestedObjects?: boolean } = {}
): string[] {
  const topLevelObjects: string[] = [];
  const nestedObjects: string[] = [];
  const braceStack: number[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (braceStack.length > 0) {
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
    }
    if (ch === "{") {
      braceStack.push(i);
    } else if (ch === "}" && braceStack.length > 0) {
      const start = braceStack.pop()!;
      const slice = text.slice(start, i + 1);
      if (braceStack.length === 0) {
        topLevelObjects.push(slice);
      } else if (options.includeNestedObjects) {
        nestedObjects.push(slice);
      }
    }
  }

  const topLevelArrays: string[] = [];
  let bracketDepth = 0;
  let bracketStart = -1;
  inString = false;
  escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (bracketDepth > 0) {
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
    }
    if (ch === "[") {
      if (bracketDepth === 0) bracketStart = i;
      bracketDepth += 1;
    } else if (ch === "]" && bracketDepth > 0) {
      bracketDepth -= 1;
      if (bracketDepth === 0 && bracketStart >= 0) {
        const slice = text.slice(bracketStart, i + 1);
        if (/^\[\s*\{/u.test(slice)) {
          topLevelArrays.push(slice);
        }
        bracketStart = -1;
      }
    }
  }

  return [
    ...topLevelObjects.reverse(),
    ...topLevelArrays.reverse(),
    ...(options.includeNestedObjects ? nestedObjects : [])
  ];
}

export function extractJsonCandidates(text: string): string[] {
  const cleaned = stripReasoningBlocks(text);
  if (!cleaned) return [];

  const candidates: string[] = [];
  const pushUnique = (candidate: string | undefined): void => {
    const trimmed = candidate?.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/giu;
  const fenced: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(cleaned)) !== null) {
    const inner = match[1]?.trim();
    if (inner) fenced.push(inner);
  }
  const openFenceMatch = /```(?:json)?\s*([\s\S]+)$/iu.exec(cleaned);
  if (fenced.length === 0 && openFenceMatch?.[1]?.trim()) {
    fenced.push(openFenceMatch[1].trim());
  }
  for (let i = fenced.length - 1; i >= 0; i--) {
    pushUnique(fenced[i]);
    for (const seg of extractBalancedJsonSegments(fenced[i]!)) {
      pushUnique(seg);
    }
  }

  for (const seg of extractBalancedJsonSegments(cleaned)) {
    pushUnique(seg);
  }

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    pushUnique(cleaned.slice(firstBrace, lastBrace + 1));
  }

  return candidates;
}

export function parseStructuredJsonCandidates(text: string): unknown[] {
  const candidates = extractJsonCandidates(text);
  const parsedList: unknown[] = [];
  for (const candidate of candidates) {
    try {
      const parsed = parseJsonWithRepair(candidate) as unknown;
      if (isPlainObject(parsed) || Array.isArray(parsed)) {
        parsedList.push(parsed);
      }
    } catch {
      // Try next candidate.
    }
  }
  return parsedList;
}

export function parseStructuredJsonFromText(text: string): unknown {
  const parsedList = parseStructuredJsonCandidates(text);
  if (parsedList.length > 0) return parsedList[0];
  throw new Error("NO_STRUCTURED_JSON");
}

function unwrapJsonValue(value: unknown, maxDepth = 3): unknown {
  let current = value;
  for (
    let depth = 0;
    typeof current === "string" && depth < maxDepth;
    depth++
  ) {
    const cleaned = stripReasoningBlocks(current);
    const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/iu.exec(cleaned);
    const body = fenceMatch?.[1]?.trim() ?? cleaned;
    if (!(body.startsWith("{") || body.startsWith("[")) && depth > 0) {
      break;
    }
    try {
      current = parseJsonWithRepair(body) as unknown;
    } catch {
      break;
    }
  }
  return current;
}

function pickFirstNonEmptyString(
  record: Record<string, unknown>,
  keys: readonly string[]
): string | undefined {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function formatCompactValidationIssues(
  issues: ReadonlyArray<{
    code: string;
    path: ReadonlyArray<PropertyKey>;
    message: string;
    minimum?: unknown;
    maximum?: unknown;
  }>
): string {
  return issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.map(String).join(".") || "参数";
      if (issue.code === "too_small" && issue.minimum !== undefined) {
        return `${path} 至少需要 ${String(issue.minimum)} 项/字`;
      }
      if (issue.code === "too_big" && issue.maximum !== undefined) {
        return `${path} 超出上限（最多 ${String(issue.maximum)} 项/字）`;
      }
      return `${path}：${issue.message}`;
    })
    .join("；");
}

function unwrapEnvelopeRecord(
  unwrapped: unknown,
  directKeys: readonly string[]
): Record<string, unknown> {
  if (!isPlainObject(unwrapped)) return {};
  if (directKeys.some((key) => unwrapped[key] !== undefined)) {
    return { ...unwrapped };
  }
  for (const wrapperKey of ["result", "data", "output", "payload"] as const) {
    const nested = unwrapJsonValue(unwrapped[wrapperKey]);
    if (isPlainObject(nested)) {
      return { ...nested };
    }
  }
  return { ...unwrapped };
}

export function isRawJsonDialogueValue(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (
    trimmed.startsWith("{") ||
    trimmed.startsWith("[{") ||
    trimmed.includes("```")
  ) {
    return true;
  }
  return /\{\s*"[^"]+"\s*:|"(?:turns|speaker|dialogue|content|text|line|speech|reply|sceneTitle|innerThought|action|mode)"\s*:/iu.test(
    trimmed
  );
}

export function looksLikeRawJsonOrCode(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (
    trimmed.startsWith("{") ||
    trimmed.startsWith("[") ||
    trimmed.includes("```")
  ) {
    return true;
  }
  return /[{}]|\[\s*\{|\}\s*\]|"(?:turns|speaker|dialogue|content|text|line|speech|reply|sceneTitle|innerThought|action|mode)"\s*:|"(?:turns)"\s*:/iu.test(
    trimmed
  );
}

const THEATER_TURN_LIST_KEYS = [
  "turns",
  "messages",
  "lines",
  "dialogues",
  "entries",
  "script"
] as const;
const THEATER_SPEAKER_KEYS = [
  "speaker",
  "name",
  "character",
  "role",
  "actor"
] as const;
const THEATER_ACTION_KEYS = [
  "action",
  "stageDirection",
  "expression",
  "gesture"
] as const;
const THEATER_THOUGHT_KEYS = [
  "innerThought",
  "thought",
  "subtext",
  "innerMonologue",
  "psychology"
] as const;
const THEATER_DIALOGUE_KEYS = [
  "dialogue",
  "content",
  "text",
  "line",
  "speech",
  "reply"
] as const;

export function prepareTheaterTurnsArguments(
  rawArgs: unknown,
  options: {
    expectedMode?: CharacterTheaterMode;
    fallbackSpeaker?: string;
  } = {}
): Record<string, unknown> {
  const unwrapped = unwrapJsonValue(rawArgs);
  const root: Record<string, unknown> = Array.isArray(unwrapped)
    ? { turns: unwrapped }
    : unwrapEnvelopeRecord(unwrapped, THEATER_TURN_LIST_KEYS);

  let rawTurns: unknown = root.turns;
  if (rawTurns === undefined) {
    for (const alias of THEATER_TURN_LIST_KEYS) {
      if (root[alias] !== undefined) {
        rawTurns = root[alias];
        break;
      }
    }
  }
  rawTurns = unwrapJsonValue(rawTurns);
  const turnList = isPlainObject(rawTurns)
    ? [rawTurns]
    : Array.isArray(rawTurns)
      ? rawTurns
      : [];

  const fallbackSpeaker = options.fallbackSpeaker?.trim() || "角色";
  const normalizedTurns = turnList
    .map((entry) => unwrapJsonValue(entry))
    .filter(isPlainObject)
    .map((turn) => {
      const speaker =
        pickFirstNonEmptyString(turn, THEATER_SPEAKER_KEYS)?.slice(0, 80) ??
        fallbackSpeaker;
      const action = pickFirstNonEmptyString(turn, THEATER_ACTION_KEYS)?.slice(
        0,
        400
      );
      const innerThought = pickFirstNonEmptyString(
        turn,
        THEATER_THOUGHT_KEYS
      )?.slice(0, 800);
      const dialogue =
        pickFirstNonEmptyString(turn, THEATER_DIALOGUE_KEYS)?.slice(0, 4_000) ??
        "";
      return {
        speaker,
        ...(action ? { action } : {}),
        ...(innerThought ? { innerThought } : {}),
        dialogue
      };
    });

  const resolvedMode = CharacterTheaterModeSchema.safeParse(root.mode).success
    ? (root.mode as CharacterTheaterMode)
    : (options.expectedMode ?? "monologue");
  const sceneTitle = pickFirstNonEmptyString(root, [
    "sceneTitle",
    "title",
    "scene"
  ])?.slice(0, 120);
  const insight = pickFirstNonEmptyString(root, [
    "insight",
    "summary",
    "suggestion",
    "takeaway"
  ])?.slice(0, 1_200);

  return {
    mode: resolvedMode,
    ...(sceneTitle ? { sceneTitle } : {}),
    turns: normalizedTurns,
    ...(insight ? { insight } : {})
  };
}

export function finalizeTheaterResult(
  prepared: Record<string, unknown>,
  options: {
    expectedMode?: CharacterTheaterMode;
    fallbackSpeaker?: string;
  } = {}
): CharacterTheaterResult {
  const normalized = prepareTheaterTurnsArguments(prepared, options);
  const rawTurns = Array.isArray(normalized.turns) ? normalized.turns : [];
  const validTurns = rawTurns
    .filter(isPlainObject)
    .filter(
      (t) =>
        typeof t.dialogue === "string" &&
        t.dialogue.trim().length > 0 &&
        !isRawJsonDialogueValue(t.dialogue)
    )
    .slice(0, 16);

  const checked = CharacterTheaterResultSchema.safeParse({
    ...normalized,
    turns: validTurns
  });
  if (!checked.success) {
    throw new Error(
      `剧场台词参数校验未通过：${formatCompactValidationIssues(checked.error.issues)}。请确保 turns 包含至少 1 条自然角色台词（dialogue 字段），重新调用 submit_theater_turns。`
    );
  }
  return checked.data;
}

export function buildSubmitTheaterTurnsTool(options: {
  target: ExtrasOutputTarget;
  expectedMode: CharacterTheaterMode;
  fallbackSpeaker: string;
  onSubmitted?: (output: ExtrasAgentOutput) => void;
}): AgentTool {
  const parameters = Type.Object({
    mode: Type.Optional(
      Type.String({
        description:
          "剧场模式：monologue | roleplay | mini-theater | tavern（可省略）"
      })
    ),
    sceneTitle: Type.Optional(
      Type.String({ description: "本场短标题（可选，不超过 120 字）" })
    ),
    turns: Type.Array(
      Type.Object({
        speaker: Type.String({
          description: "说话角色名（必填，不超过 80 字）"
        }),
        action: Type.Optional(
          Type.String({
            description: "动作或神态描写（可选，不超过 400 字）"
          })
        ),
        innerThought: Type.Optional(
          Type.String({
            description: "真实内心独白或潜台词（可选，不超过 800 字）"
          })
        ),
        dialogue: Type.String({
          description: "符合角色口吻的自然对白台词（必填，不超过 4000 字）"
        })
      }),
      { description: "角色台词列表，1–16 条" }
    ),
    insight: Type.Optional(
      Type.String({
        description: "人物关系洞察或下章推进建议（可选，不超过 1200 字）"
      })
    )
  });

  const tool: AgentTool = {
    name: "submit_theater_turns",
    label: "提交人物剧场演绎台词",
    description:
      "提交本轮人物剧场演绎的结构化角色台词（turns 数组、可选 sceneTitle 与 insight）。完成思考或查阅原文设定后必须调用本工具提交，严禁在普通文本回复中直接贴 JSON。",
    parameters,
    prepareArguments: (rawArgs) =>
      prepareTheaterTurnsArguments(rawArgs, {
        expectedMode: options.expectedMode,
        fallbackSpeaker: options.fallbackSpeaker
      }),
    execute: async (_toolCallId, params) => {
      const result = finalizeTheaterResult(
        isPlainObject(params) ? params : {},
        {
          expectedMode: options.expectedMode,
          fallbackSpeaker: options.fallbackSpeaker
        }
      );
      const output: ExtrasAgentOutput = {
        kind: "character-theater-result",
        result
      };
      options.onSubmitted?.(output);
      return extrasOutputResult(options.target, "已提交剧场演绎台词。", output);
    }
  };
  return tool;
}

const BRAINHOLE_LIST_KEYS = [
  "ideas",
  "items",
  "brainholes",
  "proposals",
  "list",
  "results"
] as const;

function normalizeTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      .map((t) => t.trim().slice(0, 30))
      .slice(0, 6);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw
      .split(/[,，、/|;\n]+/u)
      .map((t) => t.trim().replace(/^#/, "").slice(0, 30))
      .filter((t) => t.length > 0)
      .slice(0, 6);
  }
  return [];
}

export function prepareBrainholeIdeasArguments(
  rawArgs: unknown,
  expectedMode: BrainholeMode = "lead-clone"
): Record<string, unknown> {
  const unwrapped = unwrapJsonValue(rawArgs);
  const root: Record<string, unknown> = Array.isArray(unwrapped)
    ? { ideas: unwrapped }
    : unwrapEnvelopeRecord(unwrapped, BRAINHOLE_LIST_KEYS);

  let rawIdeas: unknown = root.ideas;
  if (rawIdeas === undefined) {
    for (const alias of BRAINHOLE_LIST_KEYS) {
      if (root[alias] !== undefined) {
        rawIdeas = root[alias];
        break;
      }
    }
  }
  rawIdeas = unwrapJsonValue(rawIdeas);
  const ideaList = isPlainObject(rawIdeas)
    ? [rawIdeas]
    : Array.isArray(rawIdeas)
      ? rawIdeas
      : [];

  const normalizedIdeas = ideaList
    .map((entry) => unwrapJsonValue(entry))
    .filter(isPlainObject)
    .map((idea) => ({
      title:
        pickFirstNonEmptyString(idea, ["title", "name", "heading"])?.slice(
          0,
          120
        ) ?? "",
      hookLead:
        pickFirstNonEmptyString(idea, [
          "hookLead",
          "lead",
          "hook",
          "opening",
          "intro",
          "summary"
        ])?.slice(0, 1_600) ?? "",
      coreContrast:
        pickFirstNonEmptyString(idea, [
          "coreContrast",
          "contrast",
          "conflict",
          "gap"
        ])?.slice(0, 500) ?? "",
      payoffTwist:
        pickFirstNonEmptyString(idea, [
          "payoffTwist",
          "twist",
          "payoff",
          "reversal",
          "climax"
        ])?.slice(0, 600) ?? "",
      whyFresh:
        pickFirstNonEmptyString(idea, [
          "whyFresh",
          "reason",
          "fresh",
          "highlight",
          "novelty",
          "antiTrope"
        ])?.slice(0, 400) ?? "",
      tags: normalizeTags(idea.tags ?? idea.labels ?? idea.keywords)
    }))
    .slice(0, 6);

  const resolvedMode = BrainholeModeSchema.safeParse(root.mode).success
    ? (root.mode as BrainholeMode)
    : expectedMode;

  return {
    mode: resolvedMode,
    ideas: normalizedIdeas
  };
}

export function finalizeBrainholeResult(
  prepared: Record<string, unknown>,
  expectedMode: BrainholeMode = "lead-clone"
): BrainholeStudioResult {
  const normalized = prepareBrainholeIdeasArguments(prepared, expectedMode);
  const checked = BrainholeStudioResultSchema.safeParse(normalized);
  if (!checked.success) {
    throw new Error(
      `脑洞方案参数校验未通过：${formatCompactValidationIssues(checked.error.issues)}。请补全每个脑洞的 title、hookLead、coreContrast、payoffTwist、whyFresh 字段后重新调用 submit_brainhole_ideas。`
    );
  }
  return checked.data;
}

export function buildSubmitBrainholeIdeasTool(options: {
  target: ExtrasOutputTarget;
  expectedMode: BrainholeMode;
  onSubmitted?: (output: ExtrasAgentOutput) => void;
}): AgentTool {
  const parameters = Type.Object({
    mode: Type.Optional(
      Type.String({
        description:
          "脑洞模式：lead-clone | anti-trope | twist-escalate（可省略）"
      })
    ),
    ideas: Type.Array(
      Type.Object({
        title: Type.String({
          description: "吸睛标题（必填，不超过 120 字）"
        }),
        hookLead: Type.String({
          description:
            "可直接开篇的高密度黄金导语（必填，120–260 字，不超过 1600 字）"
        }),
        coreContrast: Type.String({
          description: "核心反差或认知信息差（必填，不超过 500 字）"
        }),
        payoffTwist: Type.String({
          description: "中后段反转与爽点兑现（必填，不超过 600 字）"
        }),
        whyFresh: Type.String({
          description: "打破了什么陈旧套路（必填，不超过 400 字）"
        }),
        tags: Type.Optional(
          Type.Array(Type.String(), {
            description: "题材亮点标签，最多 6 个，每个不超过 30 字"
          })
        )
      }),
      { description: "差异化脑洞方案数组，1–6 项" }
    )
  });

  const tool: AgentTool = {
    name: "submit_brainhole_ideas",
    label: "提交脑洞方案",
    description:
      "提交本次生成的结构化脑洞与爆款导语方案列表（ideas）。所有分析构思完成后必须调用本工具提交，不要在普通正文贴 JSON。",
    parameters,
    prepareArguments: (rawArgs) =>
      prepareBrainholeIdeasArguments(rawArgs, options.expectedMode),
    execute: async (_toolCallId, params) => {
      const result = finalizeBrainholeResult(
        isPlainObject(params) ? params : {},
        options.expectedMode
      );
      const output: ExtrasAgentOutput = {
        kind: "brainhole-studio-result",
        result
      };
      options.onSubmitted?.(output);
      return extrasOutputResult(options.target, "已提交脑洞方案。", output);
    }
  };
  return tool;
}

function normalizeStringList(
  raw: unknown,
  maxLen: number,
  maxItems: number
): string[] {
  const unwrapped = unwrapJsonValue(raw);
  if (Array.isArray(unwrapped)) {
    return unwrapped
      .filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0
      )
      .map((item) => item.trim().slice(0, maxLen))
      .slice(0, maxItems);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw
      .split(/\r?\n+/u)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => line.slice(0, maxLen))
      .slice(0, maxItems);
  }
  return [];
}

function normalizeOutlineText(raw: unknown): string | undefined {
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim().slice(0, 4_000);
  }
  if (Array.isArray(raw)) {
    const joined = raw
      .filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0
      )
      .map((item) => item.trim())
      .join("\n");
    return joined ? joined.slice(0, 4_000) : undefined;
  }
  return undefined;
}

export function repairPivotPlanPayload(
  rawPlanSource: unknown,
  fallbackTitle?: string,
  fallbackSynopsis?: string,
  fallbackStyle?: string
): unknown {
  const validDirect = ImitationPivotPlanSchema.safeParse(rawPlanSource);
  if (validDirect.success) return validDirect.data;
  const rawPlan = isPlainObject(rawPlanSource) ? rawPlanSource : {};
  const rawChars = Array.isArray(rawPlan.characters) ? rawPlan.characters : [];
  const rawOutlines = Array.isArray(rawPlan.outlineChapters)
    ? rawPlan.outlineChapters
    : [];
  const repaired = {
    bookTitle:
      typeof rawPlan.bookTitle === "string" && rawPlan.bookTitle.trim()
        ? rawPlan.bookTitle.trim().slice(0, 120)
        : fallbackTitle || "原创转向长篇新作",
    synopsis:
      typeof rawPlan.synopsis === "string" && rawPlan.synopsis.trim()
        ? rawPlan.synopsis.trim().slice(0, 2_000)
        : fallbackSynopsis?.trim()
          ? fallbackSynopsis.trim().slice(0, 2_000)
          : "基于开篇节奏延伸的全新原创长篇路线。",
    worldbuilding:
      typeof rawPlan.worldbuilding === "string" && rawPlan.worldbuilding.trim()
        ? rawPlan.worldbuilding.trim().slice(0, 8_000)
        : "核心世界观与力量规则遵循前文已建立基线并逐步展开。",
    characters:
      rawChars.length > 0
        ? rawChars
            .filter(isPlainObject)
            .slice(0, 12)
            .map((c, idx) => ({
              name:
                typeof c.name === "string" && c.name.trim()
                  ? c.name.trim().slice(0, 80)
                  : `核心角色${idx + 1}`,
              role:
                typeof c.role === "string" && c.role.trim()
                  ? c.role.trim().slice(0, 80)
                  : idx === 0
                    ? "主角"
                    : "关键角色",
              identity:
                typeof c.identity === "string" && c.identity.trim()
                  ? c.identity.trim().slice(0, 300)
                  : "故事核心人物",
              ...(typeof c.desire === "string" && c.desire.trim()
                ? { desire: c.desire.trim().slice(0, 300) }
                : {}),
              ...(typeof c.traits === "string" && c.traits.trim()
                ? { traits: c.traits.trim().slice(0, 500) }
                : {})
            }))
        : [
            {
              name: "主角",
              role: "主角",
              identity: "承接前文的核心视角人物"
            }
          ],
    outlineChapters:
      rawOutlines.length > 0
        ? rawOutlines
            .filter(isPlainObject)
            .slice(0, 30)
            .map((o, idx) => ({
              chapterNumber:
                typeof o.chapterNumber === "number" &&
                Number.isInteger(o.chapterNumber) &&
                o.chapterNumber >= 1
                  ? Math.min(10_000, o.chapterNumber)
                  : idx + 2,
              title:
                typeof o.title === "string" && o.title.trim()
                  ? o.title.trim().slice(0, 120)
                  : `第${idx + 2}章 推进节点`,
              summary:
                typeof o.summary === "string" && o.summary.trim()
                  ? o.summary.trim().slice(0, 1_200)
                  : "承接前章悬念推进主线冲突并兑现阶段爽点。",
              ...(typeof o.hook === "string" && o.hook.trim()
                ? { hook: o.hook.trim().slice(0, 400) }
                : {})
            }))
        : [
            {
              chapterNumber: 2,
              title: "第二章 破局新篇",
              summary: "承接开篇钩子展开原创主线冲突。"
            }
          ],
    ...(typeof rawPlan.styleSummary === "string" && rawPlan.styleSummary.trim()
      ? { styleSummary: rawPlan.styleSummary.trim().slice(0, 3_000) }
      : fallbackStyle
        ? { styleSummary: fallbackStyle }
        : {})
  };
  const checked = ImitationPivotPlanSchema.safeParse(repaired);
  return checked.success ? checked.data : undefined;
}

export function prepareImitationResultArguments(
  rawArgs: unknown,
  expectedMode: ImitationWritingMode = "short-rewrite"
): Record<string, unknown> {
  const unwrapped = unwrapJsonValue(rawArgs);
  const root: Record<string, unknown> = unwrapEnvelopeRecord(unwrapped, [
    "content",
    "hookLead",
    "leadContent",
    "lead",
    "chapterContent",
    "draftContent",
    "body",
    "text",
    "pivotPlan",
    "chapters"
  ]);

  const resolvedMode = ImitationWritingModeSchema.safeParse(root.mode).success
    ? (root.mode as ImitationWritingMode)
    : expectedMode;

  const rawAnalysis = unwrapJsonValue(root.analysisJson ?? root.analysis);
  const analysisJson = isPlainObject(rawAnalysis)
    ? rawAnalysis
    : typeof rawAnalysis === "string" && rawAnalysis.trim().length > 0
      ? { summary: rawAnalysis.trim().slice(0, 2_000) }
      : undefined;

  const adaptationList = normalizeStringList(
    root.adaptationDesign ?? root.design ?? root.adaptations ?? root.adaptation,
    800,
    12
  );
  const adaptationDesign =
    adaptationList.length > 0
      ? adaptationList
      : ["已完成结构化换皮与情节推进重塑。"];

  const title = pickFirstNonEmptyString(
    root,
    resolvedMode === "long-pivot-outline"
      ? ["title", "chapterTitle"]
      : ["title", "chapterTitle", "bookTitle"]
  )?.slice(0, 120);

  const rawChapterNum = root.chapterNumber;
  const parsedChapterNum =
    typeof rawChapterNum === "number"
      ? rawChapterNum
      : typeof rawChapterNum === "string" && /^\d+$/.test(rawChapterNum.trim())
        ? Number(rawChapterNum.trim())
        : undefined;
  const chapterNumber =
    parsedChapterNum !== undefined &&
    Number.isInteger(parsedChapterNum) &&
    parsedChapterNum >= 1 &&
    parsedChapterNum <= 10_000
      ? parsedChapterNum
      : undefined;

  const styleSummary = pickFirstNonEmptyString(root, [
    "styleSummary",
    "styleGuide",
    "styleRules",
    "voiceSummary"
  ])?.slice(0, 3_000);

  const leadExpansionOutline = normalizeOutlineText(
    root.leadExpansionOutline ??
      root.expansionOutline ??
      root.threeActOutline ??
      root.plotOutline ??
      (resolvedMode === "short-lead" ? root.outline : undefined)
  );

  const nestedFirstChapter =
    Array.isArray(root.chapters) && isPlainObject(root.chapters[0])
      ? root.chapters[0].content
      : undefined;
  const content =
    [
      root.content,
      root.hookLead,
      root.leadContent,
      root.lead,
      root.chapterContent,
      root.draftContent,
      root.body,
      root.text,
      nestedFirstChapter
    ]
      .find((v): v is string => typeof v === "string" && v.trim().length > 0)
      ?.trim()
      .slice(0, IMITATION_CONTENT_LIMIT) ?? "";

  let pivotPlan: unknown;
  if (resolvedMode === "long-pivot-outline") {
    const rawPlanObj = unwrapJsonValue(root.pivotPlan);
    pivotPlan = repairPivotPlanPayload(
      isPlainObject(rawPlanObj) ? rawPlanObj : root,
      title,
      content,
      styleSummary
    );
  }

  return {
    mode: resolvedMode,
    ...(analysisJson ? { analysisJson } : {}),
    adaptationDesign,
    ...(title ? { title } : {}),
    content:
      resolvedMode === "long-pivot-outline" && !content
        ? "已完成原创长篇转向大纲规划。"
        : content,
    ...(chapterNumber !== undefined ? { chapterNumber } : {}),
    ...(leadExpansionOutline ? { leadExpansionOutline } : {}),
    ...(styleSummary ? { styleSummary } : {}),
    ...(pivotPlan !== undefined ? { pivotPlan } : {})
  };
}

export function finalizeImitationResult(
  prepared: Record<string, unknown>,
  expectedMode: ImitationWritingMode = "short-rewrite"
): ImitationWritingResult {
  const normalized = prepareImitationResultArguments(prepared, expectedMode);
  if (
    normalized.mode !== "long-pivot-outline" &&
    (typeof normalized.content !== "string" || !normalized.content.trim())
  ) {
    throw new Error(
      "仿写结果参数校验未通过：content 正文不能为空，请填入完整仿写导语或章节正文后重新调用 submit_imitation_result。"
    );
  }
  const checked = ImitationWritingResultSchema.safeParse(normalized);
  if (!checked.success) {
    throw new Error(
      `仿写结果参数校验未通过：${formatCompactValidationIssues(checked.error.issues)}。请修正字段后重新调用 submit_imitation_result。`
    );
  }
  return checked.data;
}

export function buildSubmitImitationResultTool(options: {
  target: ExtrasOutputTarget;
  expectedMode: ImitationWritingMode;
  onSubmitted?: (output: ExtrasAgentOutput) => void;
}): AgentTool {
  const parameters = Type.Object({
    mode: Type.Optional(
      Type.String({
        description:
          "仿写模式：short-lead | short-rewrite | long-opening | long-pivot-outline | dedupe-polish（可省略）"
      })
    ),
    title: Type.Optional(
      Type.String({ description: "作品标题或章节标题（不超过 120 字）" })
    ),
    chapterNumber: Type.Optional(
      Type.Integer({
        description: "长篇章节序号（正整数，仅 long-opening 使用）"
      })
    ),
    adaptationDesign: Type.Optional(
      Type.Array(Type.String(), {
        description: "换皮改编设计要点列表（3–6 条，最多 12 条）"
      })
    ),
    analysisJson: Type.Optional(
      Type.Object(
        {
          summary: Type.Optional(
            Type.String({
              description: "核心文风、爽感机制与情绪曲线拆解摘要（可选）"
            })
          )
        },
        {
          additionalProperties: true,
          description: "9 维深层拆解分析对象（可选，可包含任意分析维度键值）"
        }
      )
    ),
    content: Type.String({
      description:
        "生成的黄金导语正文、完整短篇正文、长篇章节正文或转向说明（必填，不超过 60000 字）"
    }),
    leadExpansionOutline: Type.Optional(
      Type.String({
        description:
          "short-lead 模式专属：后续三幕反转扩写方向梗概（不超过 4000 字）"
      })
    ),
    styleSummary: Type.Optional(
      Type.String({
        description: "提炼出的专属文风执行铁律（不超过 3000 字）"
      })
    ),
    pivotPlan: Type.Optional(
      Type.Object(
        {
          bookTitle: Type.Optional(
            Type.String({ description: "原创长篇新书名（不超过 120 字）" })
          ),
          synopsis: Type.Optional(
            Type.String({ description: "新书简介与核心卖点（不超过 2000 字）" })
          ),
          worldbuilding: Type.Optional(
            Type.String({
              description: "世界观与核心规则设定（不超过 8000 字）"
            })
          ),
          characters: Type.Optional(
            Type.Array(
              Type.Object({
                name: Type.String({ description: "角色姓名（不超过 80 字）" }),
                role: Type.Optional(
                  Type.String({ description: "角色定位（如主角、核心配角）" })
                ),
                identity: Type.Optional(
                  Type.String({
                    description: "身份与处境设定（不超过 300 字）"
                  })
                ),
                desire: Type.Optional(
                  Type.String({
                    description: "核心欲望与目标（不超过 300 字）"
                  })
                ),
                traits: Type.Optional(
                  Type.String({
                    description: "性格反差与语言辨识度（不超过 500 字）"
                  })
                )
              }),
              { description: "核心人物列表（1–12 人）" }
            )
          ),
          outlineChapters: Type.Optional(
            Type.Array(
              Type.Object({
                chapterNumber: Type.Optional(
                  Type.Integer({ description: "章节序号（正整数）" })
                ),
                title: Type.String({
                  description: "章节标题（不超过 120 字）"
                }),
                summary: Type.String({
                  description: "本章核心冲突与推进梗概（不超过 1200 字）"
                }),
                hook: Type.Optional(
                  Type.String({ description: "章末钩子（不超过 400 字）" })
                )
              }),
              { description: "后续原创章节细纲列表（1–30 章）" }
            )
          ),
          styleSummary: Type.Optional(
            Type.String({ description: "延续的文风守则摘要（不超过 3000 字）" })
          )
        },
        {
          description:
            "仅 long-pivot-outline 模式填写：包含 bookTitle、synopsis、worldbuilding、characters、outlineChapters"
        }
      )
    )
  });

  const tool: AgentTool = {
    name: "submit_imitation_result",
    label: "提交仿写工坊结果",
    description:
      "提交仿写工坊的结构化创作结果（导语/正文 content、adaptationDesign、styleSummary，以及按模式附带的 leadExpansionOutline 或 pivotPlan）。严禁在普通回复中直接输出 JSON。",
    parameters,
    prepareArguments: (rawArgs) =>
      prepareImitationResultArguments(rawArgs, options.expectedMode),
    execute: async (_toolCallId, params) => {
      const result = finalizeImitationResult(
        isPlainObject(params) ? params : {},
        options.expectedMode
      );
      const output: ExtrasAgentOutput = {
        kind: "imitation-writing-result",
        result
      };
      options.onSubmitted?.(output);
      return extrasOutputResult(options.target, "已提交仿写结果。", output);
    }
  };
  return tool;
}
