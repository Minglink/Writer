import { createHash } from "node:crypto";
import type {
  PublishCleanOptions,
  PublishPlatformAdapter,
  PublishWarningCode
} from "@writer/contracts";

const FULL_WIDTH_INDENT = "\u3000\u3000";

function stripInlineMarkdown(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/(^|[^\w*])\*([^*]+)\*(?=[^\w*]|$)/g, "$1$2")
    .replace(/(^|[^\w_])_([^_]+)_(?=[^\w_]|$)/g, "$1$2");
}

export function cleanChapterMarkdown(
  raw: string,
  options: PublishCleanOptions
): string {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const out: string[] = [];
  let inCodeFence = false;

  for (const originalLine of lines) {
    let line = originalLine;

    if (options.stripMarkdown) {
      if (/^\s*```/.test(line)) {
        inCodeFence = !inCodeFence;
        continue;
      }
      if (!inCodeFence) {
        if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
          continue;
        }
        line = line
          .replace(/^\s{0,3}#{1,6}\s+/, "")
          .replace(/^\s*>\s?/, "")
          .replace(/^\s*[-*+]\s+/, "")
          .replace(/^\s*\d+\.\s+/, "");
        line = stripInlineMarkdown(line);
      }
    }

    if (options.trimLines) {
      line = line.replace(/^[\t \u3000]+|[\t \u3000]+$/g, "");
    }

    if (line.length === 0) {
      if (options.collapseBlankLines) {
        if (out.length === 0 || out[out.length - 1] === "") {
          continue;
        }
      }
      out.push("");
      continue;
    }

    if (options.indentParagraphs) {
      const stripped = line.replace(/^[\t \u3000]+/, "");
      out.push(`${FULL_WIDTH_INDENT}${stripped}`);
    } else {
      out.push(line);
    }
  }

  while (out.length > 0 && out[out.length - 1] === "") {
    out.pop();
  }

  return out.join("\n");
}

export function countPublishWords(text: string): number {
  return text.replace(/[\s\u3000]+/g, "").length;
}

export function hasUnclosedChineseQuotes(text: string): boolean {
  let doubleDepth = 0;
  let cornerDepth = 0;
  for (const ch of text) {
    if (ch === "\u201c") {
      doubleDepth += 1;
    } else if (ch === "\u201d") {
      if (doubleDepth === 0) return true;
      doubleDepth -= 1;
    } else if (ch === "\u300c") {
      cornerDepth += 1;
    } else if (ch === "\u300d") {
      if (cornerDepth === 0) return true;
      cornerDepth -= 1;
    }
  }
  return doubleDepth !== 0 || cornerDepth !== 0;
}

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function evaluatePreflightWarnings(input: {
  title: string;
  cleanedBody: string;
  wordCount: number;
  adapter: Pick<PublishPlatformAdapter, "minWordCount" | "maxWordCount">;
  ledgerStatus: "unpublished" | "published" | "modified";
}): PublishWarningCode[] {
  const warnings: PublishWarningCode[] = [];
  if (input.title.trim().length === 0) {
    warnings.push("empty_title");
  }
  if (input.cleanedBody.trim().length === 0) {
    warnings.push("empty_body");
  } else {
    if (input.wordCount < input.adapter.minWordCount) {
      warnings.push("below_min_words");
    }
    if (input.wordCount > input.adapter.maxWordCount) {
      warnings.push("above_max_words");
    }
    if (hasUnclosedChineseQuotes(input.cleanedBody)) {
      warnings.push("unclosed_quotes");
    }
  }
  if (input.ledgerStatus === "published") {
    warnings.push("already_published");
  }
  return warnings;
}
