import { parseBookImageLine } from "@writer/contracts/renderer";
import { countNonWhitespaceCharacters } from "./boundedTextHistory";

/** Keep the shared history counter literal; only document totals omit images. */
export function countDocumentCharacters(content: string): number {
  if (!content.includes("![")) {
    return /\s/u.test(content)
      ? countNonWhitespaceCharacters(content)
      : content.length;
  }
  let count = 0;
  for (const line of content.split(/\r?\n/u)) {
    if (!parseBookImageLine(line)) count += countNonWhitespaceCharacters(line);
  }
  return count;
}
