export interface ImitationOverlapMatch {
  /** Normalized overlapping text (without whitespace/punctuation). */
  normalized: string;
  /** Exact slice in the generated text. */
  generatedExcerpt: string;
  /** Inclusive start offset in the raw generated text. */
  generatedStart: number;
  /** Exclusive end offset in the raw generated text. */
  generatedEnd: number;
  /** Exact slice in the reference text. */
  referenceExcerpt: string;
  /** Inclusive start offset in the raw reference text. */
  referenceStart: number;
  /** Exclusive end offset in the raw reference text. */
  referenceEnd: number;
  /** Number of normalized characters in this overlap. */
  length: number;
}

export interface ImitationOverlapReport {
  passed: boolean;
  minChars: number;
  overlapCount: number;
  maxOverlapLength: number;
  overlapRatio: number;
  matches: ImitationOverlapMatch[];
}

interface NormalizedText {
  text: string;
  /** Maps each index in `text` to its UTF-16 offset in the raw string. */
  toRaw: number[];
}

const IGNORED_CHAR_RE = /[\s\p{P}\p{S}]/u;

function normalizeForOverlap(raw: string): NormalizedText {
  const chars: string[] = [];
  const toRaw: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (IGNORED_CHAR_RE.test(ch)) continue;
    chars.push(ch.toLowerCase());
    toRaw.push(i);
  }
  return { text: chars.join(""), toRaw };
}

function indexReference(text: string, minChars: number): Map<string, number[]> {
  const index = new Map<string, number[]>();
  const limit = text.length - minChars;
  for (let i = 0; i <= limit; i += 1) {
    const gram = text.slice(i, i + minChars);
    const list = index.get(gram);
    if (list) {
      if (list.length < 16) list.push(i);
    } else {
      index.set(gram, [i]);
    }
  }
  return index;
}

export function createImitationOverlapScanner(
  referenceText: string,
  options: { minChars?: number; maxMatches?: number } = {}
): (generatedText: string) => ImitationOverlapReport {
  const minChars = Math.max(3, Math.floor(options.minChars ?? 7));
  const maxMatches = Math.max(1, Math.floor(options.maxMatches ?? 200));
  const ref = normalizeForOverlap(referenceText);
  let index: Map<string, number[]> | undefined;

  return (generatedText) => {
    const gen = normalizeForOverlap(generatedText);
    if (ref.text.length < minChars || gen.text.length < minChars) {
      return {
        passed: true,
        minChars,
        overlapCount: 0,
        maxOverlapLength: 0,
        overlapRatio: 0,
        matches: []
      };
    }

    const matches: ImitationOverlapMatch[] = [];
    let maxOverlapLength = 0;
    let coveredChars = 0;
    let cursor = 0;
    const genLimit = gen.text.length - minChars;
    index ??= indexReference(ref.text, minChars);
    while (cursor <= genLimit && matches.length < maxMatches) {
      const gram = gen.text.slice(cursor, cursor + minChars);
      const positions = index.get(gram);
      if (!positions) {
        cursor += 1;
        continue;
      }

      let bestLen = minChars;
      let bestRefStart = positions[0]!;
      for (const refPos of positions) {
        const limit = Math.min(
          gen.text.length - cursor,
          ref.text.length - refPos
        );
        // Positions are in ascending order, so later candidates cannot beat this bound.
        if (limit <= bestLen) break;
        let len = minChars;
        while (
          len < limit &&
          gen.text[cursor + len] === ref.text[refPos + len]
        ) {
          len += 1;
        }
        if (len > bestLen) {
          bestLen = len;
          bestRefStart = refPos;
        }
      }

      const genRawStart = gen.toRaw[cursor]!;
      const genRawEnd = gen.toRaw[cursor + bestLen - 1]! + 1;
      const refRawStart = ref.toRaw[bestRefStart]!;
      const refRawEnd = ref.toRaw[bestRefStart + bestLen - 1]! + 1;

      matches.push({
        normalized: gen.text.slice(cursor, cursor + bestLen),
        generatedExcerpt: generatedText.slice(genRawStart, genRawEnd),
        generatedStart: genRawStart,
        generatedEnd: genRawEnd,
        referenceExcerpt: referenceText.slice(refRawStart, refRawEnd),
        referenceStart: refRawStart,
        referenceEnd: refRawEnd,
        length: bestLen
      });

      if (bestLen > maxOverlapLength) maxOverlapLength = bestLen;
      coveredChars += bestLen;
      cursor += bestLen;
    }

    return {
      passed: matches.length === 0,
      minChars,
      overlapCount: matches.length,
      maxOverlapLength,
      overlapRatio:
        gen.text.length > 0
          ? Number((coveredChars / gen.text.length).toFixed(4))
          : 0,
      matches
    };
  };
}

export function scanImitationOverlap(
  referenceText: string,
  generatedText: string,
  options: { minChars?: number; maxMatches?: number } = {}
): ImitationOverlapReport {
  return createImitationOverlapScanner(referenceText, options)(generatedText);
}
