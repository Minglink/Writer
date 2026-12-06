export interface SplitNovelChapterItem {
  order: number;
  title: string;
  volume?: string;
  content: string;
}

export interface SplitNovelTextResult {
  chapters: SplitNovelChapterItem[];
  preface?: string;
  emptyHeadingCount: number;
  foundHeadings: boolean;
}

const CN_NUM =
  "0-9０-９零一二两三四五六七八九十百千万廿卅〇○壹贰叁肆伍陆柒捌玖拾佰仟";
const CHAPTER_HEADING_RE = new RegExp(
  `^\\s*(?:#{1,4}\\s*)?(?:【|\\[)?\\s*(第[${CN_NUM}]+(?:章|回|节|篇|幕|话|集|折))\\s*(?:】|\\])?(?:[\\s:：._—-]*(.{1,80}))?\\s*$`,
  "u"
);
const VOLUME_HEADING_RE = new RegExp(
  `^\\s*(?:#{1,3}\\s*)?(?:【|\\[)?\\s*(第[${CN_NUM}]+(?:卷|部))\\s*(?:】|\\])?(?:[\\s:：._—-]*(.{1,80}))?\\s*$`,
  "u"
);
const SPECIAL_HEADING_RE =
  /^\s*(?:#{1,4}\s*)?((?:序章|楔子|引子|前言|后记|尾声|终章|大结局|番外(?:篇|章)?)(?:[\s:：._—-]+.{1,80})?)\s*$/u;
const ENGLISH_HEADING_RE =
  /^\s*(?:#{1,4}\s*)?(chapter\s+[0-9ivxlcdm]+)(?:[\s:：._—-]+(.{1,80}))?\s*$/iu;
const NUMERIC_HEADING_RE = /^\s*(\d{1,6})(?:[.、\s:：_—-]+(.{1,80}))?\s*$/u;
const TIMESTAMP_RE =
  /^\d{4}-\d{1,2}-\d{1,2}\s*\d{1,2}:\d{2}(?::\d{2})?\s*(?:发表|发布)?$/u;
const DECORATIVE_LINE_RE = /^(?:正文|目录|contents?|[-=_*—·]{3,})$/iu;

interface LineEntry {
  text: string;
  start: number;
  end: number;
}

interface RawHeading {
  blockStart: number;
  contentStart: number;
  title: string;
  volume?: string;
  confidence: "strong" | "titled_numeric" | "bare_numeric";
}

function normalizeNovelSourceText(raw: string): string {
  return raw
    .replace(/\uFEFF/gu, "")
    .replace(/\r\n?/gu, "\n")
    .replace(/[ \t]+\n/gu, "\n")
    .trim();
}

function joinHeadingParts(primary: string, secondary?: string): string {
  return [primary.trim(), secondary?.trim()].filter(Boolean).join(" ");
}

function isDecorativeOnly(text: string): boolean {
  const lines = normalizeNovelSourceText(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    lines.length > 0 && lines.every((line) => DECORATIVE_LINE_RE.test(line))
  );
}

export function splitNovelChapters(
  rawText: string,
  fallbackTitle = "全文"
): SplitNovelTextResult {
  const normalized = normalizeNovelSourceText(rawText);
  if (!normalized) {
    return {
      chapters: [],
      emptyHeadingCount: 0,
      foundHeadings: false
    };
  }

  const lines: LineEntry[] = [];
  let lineStart = 0;
  for (let idx = 0; idx <= normalized.length; idx += 1) {
    if (idx !== normalized.length && normalized[idx] !== "\n") continue;
    lines.push({
      text: normalized.slice(lineStart, idx),
      start: lineStart,
      end: idx
    });
    lineStart = idx + 1;
  }

  const rawHeadings: RawHeading[] = [];
  let currentVolume: string | undefined;
  let pendingVolumeStart: number | undefined;
  const lastEnd = lines.at(-1)?.end ?? 0;

  for (const line of lines) {
    const cleaned = line.text.trim();
    if (!cleaned || cleaned.length > 100) continue;
    const volMatch = VOLUME_HEADING_RE.exec(cleaned);
    if (volMatch) {
      currentVolume = joinHeadingParts(volMatch[1]!, volMatch[2]);
      pendingVolumeStart = line.start;
      continue;
    }
    const chMatch = CHAPTER_HEADING_RE.exec(cleaned);
    const spMatch = SPECIAL_HEADING_RE.exec(cleaned);
    const enMatch = ENGLISH_HEADING_RE.exec(cleaned);
    const numMatch = TIMESTAMP_RE.test(cleaned)
      ? null
      : NUMERIC_HEADING_RE.exec(cleaned);

    let title: string | undefined;
    let confidence: RawHeading["confidence"] = "strong";
    if (chMatch) {
      title = joinHeadingParts(chMatch[1]!, chMatch[2]);
    } else if (spMatch) {
      title = spMatch[1]!.trim();
    } else if (enMatch) {
      title = joinHeadingParts(enMatch[1]!, enMatch[2]);
    } else if (numMatch) {
      title = joinHeadingParts(numMatch[1]!, numMatch[2]);
      confidence = numMatch[2]?.trim() ? "titled_numeric" : "bare_numeric";
    }
    if (!title) continue;
    rawHeadings.push({
      blockStart: pendingVolumeStart ?? line.start,
      contentStart: line.end + (line.end < lastEnd ? 1 : 0),
      title,
      ...(currentVolume ? { volume: currentVolume } : {}),
      confidence
    });
    pendingVolumeStart = undefined;
  }

  const strongOrTitledCount = rawHeadings.filter(
    (h) => h.confidence !== "bare_numeric"
  ).length;
  const bareNumericCount = rawHeadings.length - strongOrTitledCount;
  const headings = rawHeadings.filter(
    (h) =>
      h.confidence !== "bare_numeric" ||
      (strongOrTitledCount === 0 && bareNumericCount >= 2)
  );

  if (headings.length === 0) {
    return {
      chapters: [{ order: 1, title: fallbackTitle, content: normalized }],
      emptyHeadingCount: 0,
      foundHeadings: false
    };
  }

  const chapters: SplitNovelChapterItem[] = [];
  const prefix = normalized.slice(0, headings[0]!.blockStart);
  const trimmedPrefix = normalizeNovelSourceText(prefix);
  const preface =
    trimmedPrefix && !isDecorativeOnly(trimmedPrefix)
      ? trimmedPrefix
      : undefined;

  let emptyHeadingCount = 0;
  for (let i = 0; i < headings.length; i += 1) {
    const heading = headings[i]!;
    const next = headings[i + 1];
    const end = next ? next.blockStart : normalized.length;
    const body = normalizeNovelSourceText(
      normalized.slice(heading.contentStart, end)
    );
    if (!body) {
      emptyHeadingCount += 1;
      continue;
    }
    chapters.push({
      order: chapters.length + 1,
      title: heading.title,
      ...(heading.volume ? { volume: heading.volume } : {}),
      content: body
    });
  }

  return {
    chapters,
    ...(preface ? { preface } : {}),
    emptyHeadingCount,
    foundHeadings: true
  };
}

/**
 * Builds a representative multi-stage sample from a full-length novel TXT so
 * Imitation Writing captures full-book structure, golden-three-chapter hooks,
 * and mid-book pacing within `maxChars` instead of blindly truncating at the top.
 */
export function buildNovelImitationSample(
  rawText: string,
  maxChars: number
): {
  sampleText: string;
  chapterCount: number;
  sampled: boolean;
} {
  const cleaned = normalizeNovelSourceText(rawText);
  if (cleaned.length <= maxChars) {
    const split = splitNovelChapters(cleaned);
    return {
      sampleText: cleaned,
      chapterCount: split.foundHeadings ? split.chapters.length : 1,
      sampled: false
    };
  }

  const split = splitNovelChapters(cleaned);
  if (!split.foundHeadings || split.chapters.length <= 3) {
    const headBudget = Math.floor(maxChars * 0.72);
    const midBudget = maxChars - headBudget - 40;
    const midStart = Math.floor(cleaned.length * 0.45);
    const combined = [
      cleaned.slice(0, headBudget),
      "……【中段文风与节奏采样】……",
      cleaned.slice(midStart, midStart + Math.max(0, midBudget))
    ]
      .join("\n\n")
      .slice(0, maxChars);
    return {
      sampleText: combined,
      chapterCount: split.chapters.length || 1,
      sampled: true
    };
  }

  const tocSample = split.chapters
    .slice(0, 30)
    .map((ch) => ch.title)
    .join(" / ");
  const tocHeader = `【全书章节结构脉络（共识别 ${split.chapters.length} 章，节选前 30 章目）】\n${tocSample}`;
  const remaining = Math.max(1_200, maxChars - tocHeader.length - 120);
  const openingBudget = Math.floor(remaining * 0.72);
  const midBudget = remaining - openingBudget;

  const openingParts: string[] = [];
  let usedOpening = 0;
  for (const ch of split.chapters.slice(0, 3)) {
    const block = `${ch.title}\n${ch.content}`;
    if (usedOpening >= openingBudget) break;
    const slice = block.slice(0, openingBudget - usedOpening);
    openingParts.push(slice);
    usedOpening += slice.length + 2;
  }

  const midIdx = Math.min(
    split.chapters.length - 1,
    Math.max(3, Math.floor(split.chapters.length * 0.4))
  );
  const midCh = split.chapters[midIdx]!;
  const midBlock = `${midCh.title}\n${midCh.content}`.slice(0, midBudget);

  const sampleText = [
    tocHeader,
    "【黄金开篇原味采样】\n" + openingParts.join("\n\n"),
    `【中段推进节奏采样（第 ${midIdx + 1} 章）】\n${midBlock}`
  ]
    .join("\n\n")
    .slice(0, maxChars);

  return {
    sampleText,
    chapterCount: split.chapters.length,
    sampled: true
  };
}
