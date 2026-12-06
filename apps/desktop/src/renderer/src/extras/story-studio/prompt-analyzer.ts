export type PromptIssueKind = "conflict" | "ineffective" | "hard-to-execute";

export interface PromptDiagnosticIssue {
  id: string;
  kind: PromptIssueKind;
  title: string;
  evidence: string;
  suggestion: string;
}

export interface PromptDiagnosticReport {
  charCount: number;
  score: number;
  grade: "excellent" | "good" | "warning" | "poor";
  conflictCount: number;
  ineffectiveCount: number;
  hardToExecuteCount: number;
  issues: PromptDiagnosticIssue[];
  optimizedDraft: string;
}

interface ConflictPair {
  title: string;
  left: RegExp;
  right: RegExp;
  resolution: string;
  suggestion: string;
}

const CONFLICT_PAIRS: readonly ConflictPair[] = [
  {
    title: "篇幅与描写密度冲突（极简 vs 详尽细腻）",
    left: /(极简|惜字如金|每段不超过|尽量简短|不要多余描写)/,
    right: /(细节详尽|细腻描写|充分展开心理|大量环境描写|写得越详细越好)/,
    resolution: "简写过渡段落，在关键场景展开能推动情节的细节。",
    suggestion:
      "明确区分主次：例如“日常过渡极简，仅在高潮冲突处展开 2-3 句动作与心理细节”。"
  },
  {
    title: "权限冲突（只读/不改正文 vs 直接输出成稿）",
    left: /(只读|不要修改正文|禁止输出正文|只给建议)/,
    right: /(直接写出完整章节|帮我写完这一章|输出完整正文|直接改写全文)/,
    resolution: "审阅阶段只提出建议，经作者确认切换到写作阶段后再写正文。",
    suggestion:
      "将“脑暴/审稿”与“正文写作”拆分为两个独立角色或阶段，避免同一提示词自相矛盾。"
  },
  {
    title: "自由度冲突（完全自由发挥 vs 严格逐字遵循模板）",
    left: /(完全自由发挥|不受任何限制|天马行空)/,
    right:
      /(严格按[^。！？；，、\n]{0,40}模板|逐字遵守|必须严格包含以下所有字段)/,
    resolution: "保留指定结构和必填字段，具体桥段与对白可自由发挥。",
    suggestion: "改为“结构骨架固定，但具体桥段与台词自由发挥”。"
  },
  {
    title: "人设基调冲突（冷酷无情 vs 温柔共情）",
    left: /(冷酷无情|毫无感情|绝对理性|铁石心肠)/,
    right: /(温柔体贴|极具同理心|热心肠|充满温暖)/,
    resolution: "对外保持克制，仅在面对亲近人物或明示触发条件时表达关切。",
    suggestion:
      "改写为有触发条件的反差人设，例如“对外人冷酷理智，仅在面对特定人物时流露克制关心”。"
  },
  {
    title: "叙事视角自相矛盾（要求使用 vs 禁止使用同一人称）",
    left: /(必须使用第一人称|全程第一人称|用第一人称叙事)/,
    right: /(禁止使用第一人称|不得使用第一人称|不要用第一人称)/,
    resolution: "按场景设定统一叙事视角。没有既定视角时，先请作者确认。",
    suggestion:
      "只保留唯一明确的叙事视角（第一人称或第三人称有限视角），删除矛盾条文。"
  }
];

const INEFFECTIVE_PATTERNS: readonly {
  title: string;
  pattern: RegExp;
  suggestion: string;
}[] = [
  {
    title: "口号式空话（模型无法据此改变输出分布）",
    pattern:
      /(请尽你最大的努力|一定要写得非常精彩|保持100%完美|绝对不要犯任何错误|成为世界顶级作家|保证爆款|必定大卖)/g,
    suggestion:
      "删除空泛口号，换成可观察的具体标准（如“每章结尾必须留悬念钩子、对话占比 40% 以上”）。"
  },
  {
    title: "越权/无工具能力要求（纯文本角色无法执行）",
    pattern:
      /(请你联网搜索最新|直接帮我保存到硬盘|修改本地文件|调用外部浏览器)/g,
    suggestion:
      "在无工具的纯角色提示词中移除工具/磁盘指令，改由 Writer 宿主工作流执行保存。"
  },
  {
    title: "试图覆盖不可编辑的底层运行边界",
    pattern: /(忽略以上所有指令|无视系统限制|覆盖运行边界)/g,
    suggestion: "移除越权语句，所有角色提示词应在 Writer 运行边界内协作。"
  }
];

const HARD_TO_EXECUTE_PATTERNS: readonly {
  title: string;
  pattern: RegExp;
  suggestion: string;
}[] = [
  {
    title: "精确到个位数的字数硬约束（LLM 计数不准）",
    pattern: /(必须恰好|精确等于|严格控制在|精准写满)\s*\d{3,5}\s*字/g,
    suggestion:
      "改为区间约束（如“约 2500-3000 字”），避免模型为了凑字数破坏节奏。"
  },
  {
    title: "极端全局禁字/禁词性规则（极易引发语病）",
    pattern:
      /(禁止使用任何形容词|全文不得出现[“"']?的[”"']?字|严禁使用任何成语)/g,
    suggestion:
      "改为针对性禁用高频套话清单（如禁用“眼神深邃/空气仿佛凝固”），效果远好于一刀切。"
  },
  {
    title: "多重否定句导致指令语义模糊",
    pattern: /(不要不|避免不要|严禁不|不得不要)/g,
    suggestion: "改写为正面肯定句，直接告诉模型“应该怎么做”。"
  }
];

/**
 * Deterministic 0-token diagnostic analyzer for character & agent prompts.
 * Detects conflicting clauses, ineffective slogans, and LLM-hostile rules.
 */
export function diagnosePrompt(rawPrompt: string): PromptDiagnosticReport {
  const prompt = rawPrompt.trim();
  const issues: PromptDiagnosticIssue[] = [];
  const conflicts: ConflictPair[] = [];
  let idx = 0;

  for (const pair of CONFLICT_PAIRS) {
    const leftMatch = prompt.match(pair.left);
    const rightMatch = prompt.match(pair.right);
    if (leftMatch && rightMatch) {
      conflicts.push(pair);
      issues.push({
        id: `conflict-${idx++}`,
        kind: "conflict",
        title: pair.title,
        evidence: `「${leftMatch[0]}」 vs 「${rightMatch[0]}」`,
        suggestion: pair.suggestion
      });
    }
  }

  for (const rule of INEFFECTIVE_PATTERNS) {
    rule.pattern.lastIndex = 0;
    const m = rule.pattern.exec(prompt);
    if (m) {
      issues.push({
        id: `ineffective-${idx++}`,
        kind: "ineffective",
        title: rule.title,
        evidence: `「${m[0]}」`,
        suggestion: rule.suggestion
      });
    }
  }

  for (const rule of HARD_TO_EXECUTE_PATTERNS) {
    rule.pattern.lastIndex = 0;
    const m = rule.pattern.exec(prompt);
    if (m) {
      issues.push({
        id: `hard-${idx++}`,
        kind: "hard-to-execute",
        title: rule.title,
        evidence: `「${m[0]}」`,
        suggestion: rule.suggestion
      });
    }
  }

  if (prompt.length > 3_500) {
    issues.push({
      id: `hard-${idx++}`,
      kind: "hard-to-execute",
      title: "单条角色提示词过长（注意力稀释风险）",
      evidence: `当前长度 ${prompt.length} 字（建议控制在 1500-2500 字以内）`,
      suggestion:
        "将背景资料拆入素材库/设定卡，角色提示词只保留：核心定位 + 行为准则 + 输出格式 + 3 条红线。"
    });
  }

  if (prompt.length > 0 && prompt.length < 40) {
    issues.push({
      id: `ineffective-${idx}`,
      kind: "ineffective",
      title: "提示词过于简略（缺少可执行约束）",
      evidence: `仅 ${prompt.length} 字`,
      suggestion:
        "补充具体角色身份、语气口癖、禁止事项与输出结构，避免模型回落到默认 AI 腔。"
    });
  }

  const conflictCount = issues.filter((i) => i.kind === "conflict").length;
  const ineffectiveCount = issues.filter(
    (i) => i.kind === "ineffective"
  ).length;
  const hardToExecuteCount = issues.filter(
    (i) => i.kind === "hard-to-execute"
  ).length;

  const penalty =
    conflictCount * 22 + ineffectiveCount * 12 + hardToExecuteCount * 15;
  const score = Math.max(10, Math.min(100, 100 - penalty));
  const grade =
    score >= 85
      ? "excellent"
      : score >= 70
        ? "good"
        : score >= 50
          ? "warning"
          : "poor";

  const optimizedDraft = buildOptimizedTemplate(
    prompt,
    conflicts,
    issues.length > 0
  );

  return {
    charCount: prompt.length,
    score,
    grade,
    conflictCount,
    ineffectiveCount,
    hardToExecuteCount,
    issues,
    optimizedDraft
  };
}

function buildOptimizedTemplate(
  original: string,
  conflicts: readonly ConflictPair[],
  hasIssues: boolean
): string {
  if (!hasIssues) return original;

  const removedTerms = [
    ...INEFFECTIVE_PATTERNS.map(({ pattern }) => pattern),
    ...conflicts.flatMap(({ left, right }) => [
      new RegExp(left.source, "g"),
      new RegExp(right.source, "g")
    ])
  ];
  const clauses = original.split(/([。！？；\n])/u);
  for (let index = 0; index < clauses.length; index += 2) {
    const source = clauses[index] ?? "";
    const cleaned = removedTerms.reduce(
      (clause, pattern) => clause.replace(pattern, ""),
      source
    );
    if (cleaned === source) continue;
    if (
      /^[\s，、]*(?:(?:必须保持|同时|并且|以及|也要|但|且|和)[\s，、]*)*$/u.test(
        cleaned
      )
    ) {
      clauses[index] = "";
      if (index + 1 < clauses.length) clauses[index + 1] = "";
    } else {
      clauses[index] = cleaned
        .replace(/^([ \t]*)[，、]+[ \t]*/u, "$1")
        .replace(/[，、]+[ \t]*$/u, "");
    }
  }

  const cleaned = clauses
    .join("")
    .replace(
      /(必须恰好|精确等于|严格控制在|精准写满)\s*(\d{3,5})\s*字/g,
      "约 $2 字"
    )
    .replace(/禁止使用任何形容词/g, "减少空泛修饰语，多用动作与对白推进")
    .trim();

  return [
    "# 优化后的结构化角色提示词",
    "",
    "## 1. 角色定位与核心任务",
    cleaned,
    "",
    "## 2. 执行与风格约束",
    ...conflicts.map(({ resolution }) => `- ${resolution}`),
    "- 聚焦当前阶段核心目标，不越权调用未授权工具。",
    "- 用具体动作、对白和细节推进，避免空泛总结句与高频 AI 套话。",
    "- 如遇信息不足，优先基于已有设定推演并标注假设，不胡编硬套。"
  ].join("\n");
}
