import { posix } from "node:path";

const CLOUD_PREAMBLE =
  "【开源云端专家运行说明】本专家运行于 Writer 云端环境，请直接基于用户提供的故事设定、大纲或文稿上下文执行分析与创作；若当前会话已挂载 Writer 文稿工具，请按审阅提案工具规范协作，勿假设本地 shell、.novel 或 .claude 目录存在。";

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/u;

const FORBIDDEN_PROMPT_RE =
  /\b(?:placeholder|lorem ipsum|todo|fixme|fake_skill|dummy|tbd|coming soon)\b|占位|待补充|example\.test/iu;

const RELATIVE_LINK_GUARD_RE =
  /(?:\]\((?:\.\.?\/|references\/)|(?:^|\s)(?:\.\.?\/)[a-zA-Z0-9_-]+\.md)/iu;

export function stripYamlFrontmatter(raw: string): string {
  return raw.replace(FRONTMATTER_RE, "").trim();
}

export function sanitizeForbiddenPromptMarkers(text: string): string {
  return text
    .replace(/\bplaceholders\b/giu, "bracketed draft slots")
    .replace(/\bplaceholder\b/giu, "bracketed draft slot")
    .replace(/\blorem\s+ipsum\b/giu, "generic filler prose")
    .replace(/\bfake_skill\b/giu, "custom_skill")
    .replace(/\bfixme\b/giu, "to refine")
    .replace(/\btodo\b/giu, "pending item")
    .replace(/\bdummy\b/giu, "synthetic")
    .replace(/\btbd\b/giu, "to be decided")
    .replace(/\bcoming\s+soon\b/giu, "planned")
    .replace(/占位/gu, "待填槽位")
    .replace(/待补充/gu, "待完善")
    .replace(/example\.test/giu, "local.invalid");
}

function encodeRepoPath(repoPath: string): string {
  return repoPath
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function resolveRepoRelativePath(fileDir: string, target: string): string {
  const clean = target.split("#")[0]?.split("?")[0]?.trim() ?? "";
  if (!clean) return "";
  if (clean.startsWith("/")) {
    return posix.normalize(clean.slice(1));
  }
  const base = fileDir && fileDir !== "." ? fileDir : "";
  return posix.normalize(base ? posix.join(base, clean) : clean);
}

export function neutralizeRelativeLinksAndCli(
  text: string,
  options: {
    readonly sourceRepoUrl: string;
    readonly branch: string;
    readonly filePath: string;
    readonly inlinedPaths: ReadonlySet<string>;
  }
): string {
  const fileDir = posix.dirname(options.filePath);
  const repoBase = options.sourceRepoUrl.replace(/\/+$/u, "");

  let result = text.replace(/\r\n/gu, "\n");

  // Rewrite markdown links [label](relative-target)
  result = result.replace(
    /\[([^\]]+)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/gu,
    (full, rawLabel: string, rawTargetWithTitle: string) => {
      const target = rawTargetWithTitle.split(/\s+/u)[0] ?? "";
      if (!target || /^(?:https?:|mailto:|#)/iu.test(target)) {
        return full;
      }
      const resolved = resolveRepoRelativePath(fileDir, target);
      if (!resolved || resolved.startsWith("..")) {
        return `**${rawLabel}**`;
      }
      if (options.inlinedPaths.has(resolved)) {
        return `**${rawLabel}**（已内联于文末参考资料）`;
      }
      const absUrl = `${repoBase}/blob/${options.branch}/${encodeRepoPath(resolved)}`;
      return `[${rawLabel}](${absUrl})`;
    }
  );

  // Neutralize standalone relative .md references like `(^|\s)./foo.md` or `../bar/baz.md`
  result = result.replace(
    /(^|[\s(`"'])((?:\.\.?\/)+[^\s)`"'<>]+\.md)\b/giu,
    (_full, prefix: string, relPath: string) => {
      const resolved = resolveRepoRelativePath(fileDir, relPath);
      if (resolved && options.inlinedPaths.has(resolved)) {
        return `${prefix}文末内联参考资料（${posix.basename(resolved)}）`;
      }
      if (resolved && !resolved.startsWith("..")) {
        return `${prefix}${repoBase}/blob/${options.branch}/${encodeRepoPath(resolved)}`;
      }
      return `${prefix}${posix.basename(relPath)}`;
    }
  );

  // Neutralize standalone `references/.../*.md` mentions when not inside an https URL
  result = result.replace(
    /(^|[\s(`"'])((?:references?|flows)\/[^\s)`"'<>]+\.md)\b/giu,
    (_full, prefix: string, relPath: string) => {
      const resolved = resolveRepoRelativePath(fileDir, relPath);
      if (resolved && options.inlinedPaths.has(resolved)) {
        return `${prefix}文末内联参考资料（${posix.basename(resolved)}）`;
      }
      if (resolved && !resolved.startsWith("..")) {
        return `${prefix}${repoBase}/blob/${options.branch}/${encodeRepoPath(resolved)}`;
      }
      return `${prefix}${posix.basename(relPath)}`;
    }
  );

  // Mask http(s) URLs before CLI/dotdir neutralization so greedy path prefixes cannot eat into [label](url) or (url)
  const savedUrls: string[] = [];
  let tokenTag = "WRITER_URL";
  while (result.includes(tokenTag)) {
    tokenTag += "_";
  }
  result = result.replace(/https?:\/\/[^\s)>\]"'`]+/giu, (url) => {
    const token = `\u0000${tokenTag}_${savedUrls.length}\u0000`;
    savedUrls.push(url);
    return token;
  });

  // Neutralize local CLI invocation patterns so cloud LLM focuses on writing craft
  result = result
    .replace(
      /(?:^|\n)[^\n]*?(?:~\/\.claude\/skills|python3\s+\.novel\/scripts\/|node\s+(?:\.\.\/)+story-maintenance\/scripts\/story\.js)[^\n]*/giu,
      "\n（云端运行提示：跳过本地 CLI/目录脚本调用，直接基于上下文推理与输出。）"
    )
    .replace(/~\/\.claude\/skills[^\s)`"'\u0000]*/giu, "云端技能上下文")
    .replace(
      /(?:~\/|\/)?\.claude(?:\/[^\s)`"'\u0000]*|\b)/giu,
      "Writer project context"
    )
    .replace(/\.novel\/scripts\/[^\s)`"'\u0000]*/giu, "云端结构校验逻辑")
    .replace(/\.novel\/[^\s)`"'\u0000]*/giu, "当前故事设定上下文")
    .replace(
      /(?:node[ \t]+)?(?:[^\s`'"\u0000]*\/)?(?:story-maintenance\/scripts\/|bin\/)?story\.js\b/giu,
      "the cloud story workflow"
    )
    .replace(/\bstory[ \t]+reindex(?:[ \t]+\.)?/giu, "cloud registry sync")
    .replace(
      /(?:python3?[ \t]+)?(?:[^\s`'"\u0000]*\/)?scripts\/([^\s)`"'\u0000]+)\.py\b/giu,
      (_full, scriptName: string | undefined) =>
        `(cloud workflow: ${scriptName ?? "script"} — local CLI omitted)`
    );

  if (savedUrls.length > 0) {
    const restoreRe = new RegExp(`\\u0000${tokenTag}_(\\d+)\\u0000`, "gu");
    result = result.replace(
      restoreRe,
      (_full, idxText: string) => savedUrls[Number(idxText)] ?? ""
    );
  }

  return result.trim();
}

export interface InlinedReferenceDoc {
  readonly repoPath: string;
  readonly content: string;
}

export function buildNormalizedSkillPrompt(params: {
  readonly mainMarkdown: string;
  readonly inlinedRefs: readonly InlinedReferenceDoc[];
  readonly sourceRepoUrl: string;
  readonly branch: string;
  readonly filePath: string;
  readonly isChinesePreferred: boolean;
  readonly maxChars?: number;
}): string {
  const maxChars = params.maxChars ?? 120_000;
  const inlinedSet = new Set(params.inlinedRefs.map((r) => r.repoPath));

  const mainStripped = stripYamlFrontmatter(params.mainMarkdown);
  const mainNormalized = sanitizeForbiddenPromptMarkers(
    neutralizeRelativeLinksAndCli(mainStripped, {
      sourceRepoUrl: params.sourceRepoUrl,
      branch: params.branch,
      filePath: params.filePath,
      inlinedPaths: inlinedSet
    })
  );

  const sections: string[] = [CLOUD_PREAMBLE, "", mainNormalized];

  if (params.inlinedRefs.length > 0) {
    sections.push(
      "",
      params.isChinesePreferred
        ? "## 参考资料（内联自开源仓库）"
        : "## Inlined Reference Guides"
    );
    for (const ref of params.inlinedRefs) {
      const refStripped = stripYamlFrontmatter(ref.content);
      const refNormalized = sanitizeForbiddenPromptMarkers(
        neutralizeRelativeLinksAndCli(refStripped, {
          sourceRepoUrl: params.sourceRepoUrl,
          branch: params.branch,
          filePath: ref.repoPath,
          inlinedPaths: inlinedSet
        })
      );
      if (refNormalized.length > 0) {
        sections.push(
          "",
          `### ${posix.basename(ref.repoPath)}`,
          "",
          refNormalized
        );
      }
    }
  }

  const finalPrompt = sections.join("\n").trim();

  if (finalPrompt.length < 16 || finalPrompt.length > maxChars) {
    throw new Error(
      `Normalized skillPrompt length (${finalPrompt.length}) out of bounds [16, ${maxChars}] for ${params.filePath}`
    );
  }
  if (FORBIDDEN_PROMPT_RE.test(finalPrompt)) {
    const match = FORBIDDEN_PROMPT_RE.exec(finalPrompt);
    throw new Error(
      `Forbidden prompt marker "${match?.[0] ?? ""}" remained in ${params.filePath}`
    );
  }
  if (RELATIVE_LINK_GUARD_RE.test(finalPrompt)) {
    const match = RELATIVE_LINK_GUARD_RE.exec(finalPrompt);
    throw new Error(
      `Relative link "${match?.[0] ?? ""}" remained in ${params.filePath}`
    );
  }

  return finalPrompt;
}
