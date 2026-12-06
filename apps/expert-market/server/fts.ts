const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;

export function segmentForFtsIndex(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(CJK_CHAR_RE, " $& ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
}

export function buildFtsMatchQuery(userQuery: string): string | null {
  const cleaned = userQuery.trim();
  if (!cleaned) return null;

  // Split into contiguous CJK runs or ASCII word runs so Chinese substrings
  // become exact FTS5 phrase matches (`"黄 金 三 章"`) while English words
  // become prefix matches (`golden*`).
  const tokens = cleaned.match(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|[a-zA-Z0-9]+/gu
  );
  if (!tokens || tokens.length === 0) return null;

  const clauses = tokens.slice(0, 8).map((token) => {
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(token)) {
      const chars = Array.from(token).join(" ");
      return `"${chars}"`;
    }
    return `${token.toLowerCase()}*`;
  });

  return clauses.join(" AND ");
}
