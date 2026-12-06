import MarkdownIt from "markdown-it";

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true
});

export function renderSafeMarkdown(source: string): string {
  return md.render(source || "");
}

export interface ImportedSkillDraft {
  readonly title?: string;
  readonly tagline?: string;
  readonly skillPrompt: string;
}

export function parseImportedSkillMarkdown(
  fileName: string,
  rawText: string
): ImportedSkillDraft {
  const normalized = rawText.replace(/\r\n?/gu, "\n").trim();
  const baseName = fileName
    .replace(/\.(md|markdown|txt)$/iu, "")
    .replace(/^skill$/iu, "")
    .trim();

  const fmMatch = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/u.exec(normalized);
  if (fmMatch) {
    const frontmatter = fmMatch[1] ?? "";
    const body = (fmMatch[2] ?? "").trim();
    const nameMatch = /^(?:name|title)\s*:\s*(.+)$/imu.exec(frontmatter);
    const descMatch = /^(?:description|summary|tagline)\s*:\s*(.+)$/imu.exec(
      frontmatter
    );
    const title = cleanYamlScalar(nameMatch?.[1]) || baseName;
    const tagline = cleanYamlScalar(descMatch?.[1]);
    return {
      ...(title ? { title: title.slice(0, 80) } : {}),
      ...(tagline ? { tagline: tagline.slice(0, 140) } : {}),
      skillPrompt: body || normalized
    };
  }

  const headingMatch = /^#\s+(.+)$/mu.exec(normalized);
  const headingTitle = headingMatch?.[1]?.trim() || baseName;
  return {
    ...(headingTitle ? { title: headingTitle.slice(0, 80) } : {}),
    skillPrompt: normalized
  };
}

function cleanYamlScalar(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^["']|["']$/gu, "")
    .trim();
}
