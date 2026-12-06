export type ManuscriptAuditCategory = "ai-cliche" | "sensitive" | "custom";

export interface ManuscriptAuditRule {
  term: string;
  category: ManuscriptAuditCategory;
  reason: string;
  suggestions: readonly string[];
}

export interface ManuscriptAuditMatch {
  id: string;
  term: string;
  category: ManuscriptAuditCategory;
  reason: string;
  suggestions: readonly string[];
  start: number;
  end: number;
  excerpt: string;
}

export interface ManuscriptAuditReport {
  charCount: number;
  aiTasteScore: number;
  aiTasteLevel: "clean" | "mild" | "moderate" | "heavy";
  aiClicheCount: number;
  sensitiveCount: number;
  customCount: number;
  dialogueRatio: number;
  longParagraphCount: number;
  avgParagraphLength: number;
  rhythmHints: string[];
  matches: ManuscriptAuditMatch[];
}

export const BUILTIN_AI_CLICHE_RULES: readonly ManuscriptAuditRule[] = [
  {
    term: "一抹不易察觉的",
    category: "ai-cliche",
    reason: "典型 AI 翻译腔/套路修饰语，削弱画面感",
    suggestions: ["", "淡淡的", "藏不住的"]
  },
  {
    term: "嘴角勾起一抹",
    category: "ai-cliche",
    reason: "AI 高频微表情套话，建议换成具体动作",
    suggestions: ["扯了扯嘴角，露出", "冷笑一声", "笑得没安好心"]
  },
  {
    term: "嘴角微微上扬",
    category: "ai-cliche",
    reason: "AI 高频微表情套话",
    suggestions: ["轻笑出声", "挑了挑眉", "嘴角一撇"]
  },
  {
    term: "眼底闪过一丝",
    category: "ai-cliche",
    reason: "AI 高频神态套话",
    suggestions: ["视线顿在原处", "目光顿了顿", "抬眼扫过去"]
  },
  {
    term: "眼神深邃",
    category: "ai-cliche",
    reason: "抽象空泛的 AI 描写，建议写具体视线或动作",
    suggestions: ["目光沉沉", "盯着对方没移开眼", "视线沉得看不出深浅"]
  },
  {
    term: "空气仿佛凝固",
    category: "ai-cliche",
    reason: "AI 高频氛围套话",
    suggestions: ["屋里静得只剩呼吸声", "没人敢先开口", "连针掉在地上都听得见"]
  },
  {
    term: "时间仿佛静止",
    category: "ai-cliche",
    reason: "AI 高频氛围套话",
    suggestions: ["一瞬间没人动弹", "四周静得听不见半点声响"]
  },
  {
    term: "声音低沉而富有磁性",
    category: "ai-cliche",
    reason: "古早言情/AI 套路句式",
    suggestions: ["嗓音发哑", "声音压得很低", "开口时带着冷意"]
  },
  {
    term: "深吸一口气",
    category: "ai-cliche",
    reason: "AI 高频过渡动作，高频出现显拖沓",
    suggestions: ["", "稳了稳心神", "压下火气"]
  },
  {
    term: "不由自主地",
    category: "ai-cliche",
    reason: "冗余副词，删掉更有力",
    suggestions: ["", "下意识", "没忍住"]
  },
  {
    term: "微微一愣",
    category: "ai-cliche",
    reason: "AI 高频反应词",
    suggestions: ["动作一顿", "怔了半秒", "愣了一下"]
  },
  {
    term: "瞳孔骤缩",
    category: "ai-cliche",
    reason: "AI 高频震惊套话，慎用",
    suggestions: ["脸色煞白", "呼吸一滞", "整个人僵在原地"]
  },
  {
    term: "浑身一震",
    category: "ai-cliche",
    reason: "AI 高频震惊套话",
    suggestions: ["心头猛跳", "脚下一软", "手里的东西差点掉地上"]
  },
  {
    term: "心中暗道",
    category: "ai-cliche",
    reason: "生硬心理提示词，直接写内心想法更自然",
    suggestions: ["", "心里盘算", "暗骂一句"]
  },
  {
    term: "带着几分",
    category: "ai-cliche",
    reason: "模糊弱化表达",
    suggestions: ["", "透着", "藏着"]
  },
  {
    term: "一丝冷笑",
    category: "ai-cliche",
    reason: "AI 高频修饰",
    suggestions: ["冷笑", "嗤笑一声"]
  },
  {
    term: "总而言之",
    category: "ai-cliche",
    reason: "论文/说明文 AI 连接词，破坏小说代入感",
    suggestions: ["", "说白了", "横竖"]
  },
  {
    term: "值得注意的是",
    category: "ai-cliche",
    reason: "论文/说明文 AI 连接词，严禁出现在小说正文",
    suggestions: ["", "偏偏", "怪就怪在"]
  },
  {
    term: "不仅如此",
    category: "ai-cliche",
    reason: "AI 说明书式递进连接词",
    suggestions: ["", "更离谱的是", "甚至"]
  },
  {
    term: "与此同时",
    category: "ai-cliche",
    reason: "AI 高频转场词，建议直接切镜头",
    suggestions: ["", "另一边", "同一时间"]
  },
  {
    term: "显而易见",
    category: "ai-cliche",
    reason: "AI 说教/总结词",
    suggestions: ["", "明摆着", "谁都看得出来"]
  },
  {
    term: "归根结底",
    category: "ai-cliche",
    reason: "AI 结尾升华/说教连接词",
    suggestions: ["", "说到底", "绕来绕去"]
  },
  {
    term: "命运的齿轮",
    category: "ai-cliche",
    reason: "AI 高频俗套转折句",
    suggestions: ["", "变数就落在这件事上", "局势彻底翻盘"]
  },
  {
    term: "终于明白",
    category: "ai-cliche",
    reason: "AI 爱在段尾直接点破主题，建议用动作留白",
    suggestions: ["", "回过神来", "心里咯噔一下"]
  },
  {
    term: "宛如",
    category: "ai-cliche",
    reason: "AI 高频书面比喻词，口语网文慎用",
    suggestions: ["活像", "跟……似的", "像"]
  },
  {
    term: "不禁",
    category: "ai-cliche",
    reason: "高频书面副词，删掉通常更利落",
    suggestions: ["", "忍不住", "没忍住"]
  }
];

export const BUILTIN_SENSITIVE_RULES: readonly ManuscriptAuditRule[] = [
  {
    term: "娇喘",
    category: "sensitive",
    reason: "平台高危擦边词，易触发审核拦截",
    suggestions: ["轻喘", "呼吸急促", "声音发颤"]
  },
  {
    term: "呻吟",
    category: "sensitive",
    reason: "易触发平台低俗/擦边机审",
    suggestions: ["闷哼", "低呼", "咬牙抽了口气"]
  },
  {
    term: "酥胸",
    category: "sensitive",
    reason: "平台高危擦边描写词",
    suggestions: ["胸口", "肩头"]
  },
  {
    term: "淫笑",
    category: "sensitive",
    reason: "高危涉黄违禁词",
    suggestions: ["阴笑", "怪笑", "笑得不怀好意"]
  },
  {
    term: "脱光",
    category: "sensitive",
    reason: "高危涉黄审核词",
    suggestions: ["褪去外衣", "换下衣衫"]
  },
  {
    term: "脑浆迸裂",
    category: "sensitive",
    reason: "过度血腥暴力描写，易触平台红线",
    suggestions: ["当场毙命", "重创倒地", "失去生机"]
  },
  {
    term: "开膛破肚",
    category: "sensitive",
    reason: "过度血腥描写，易触平台红线",
    suggestions: ["重伤倒地", "胸腹受创"]
  },
  {
    term: "鲜血淋漓",
    category: "sensitive",
    reason: "血腥高频词，建议适度收敛",
    suggestions: ["伤痕累累", "血迹斑斑", "狼狈不堪"]
  },
  {
    term: "他妈的",
    category: "sensitive",
    reason: "粗口脏字，部分渠道机审会扣分或屏蔽",
    suggestions: ["见鬼", "该死", "好家伙"]
  },
  {
    term: "操你",
    category: "sensitive",
    reason: "高危辱骂违禁词，易被屏蔽",
    suggestions: ["滚蛋", "少放屁", "找死"]
  }
];

/**
 * Deterministic 0-token manuscript auditor for AI clichés, platform-sensitive
 * words, and user-defined banned terms.
 */
export function auditManuscript(
  text: string,
  options: {
    customTerms?: readonly string[];
    maxMatches?: number;
  } = {}
): ManuscriptAuditReport {
  const maxMatches = Math.max(10, options.maxMatches ?? 300);
  const customRules: ManuscriptAuditRule[] = (options.customTerms ?? [])
    .map((t) => t.trim())
    .filter((t) => t.length >= 1)
    .map((term) => ({
      term,
      category: "custom" as const,
      reason: "自定义禁用词 / 个人避雷词",
      suggestions: [""]
    }));

  const allRules = [
    ...customRules,
    ...BUILTIN_SENSITIVE_RULES,
    ...BUILTIN_AI_CLICHE_RULES
  ].sort((a, b) => b.term.length - a.term.length);

  const matches: ManuscriptAuditMatch[] = [];
  const occupied = new Uint8Array(text.length);

  for (const rule of allRules) {
    if (matches.length >= maxMatches) break;
    let searchFrom = 0;
    while (searchFrom < text.length && matches.length < maxMatches) {
      const idx = text.indexOf(rule.term, searchFrom);
      if (idx < 0) break;
      const end = idx + rule.term.length;
      let overlaps = false;
      for (let i = idx; i < end; i += 1) {
        if (occupied[i] === 1) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        for (let i = idx; i < end; i += 1) occupied[i] = 1;
        const snippetStart = Math.max(0, idx - 12);
        const snippetEnd = Math.min(text.length, end + 12);
        matches.push({
          id: `${rule.category}:${idx}:${end}`,
          term: rule.term,
          category: rule.category,
          reason: rule.reason,
          suggestions: rule.suggestions,
          start: idx,
          end,
          excerpt: text.slice(snippetStart, snippetEnd)
        });
      }
      searchFrom = idx + 1;
    }
  }

  matches.sort((a, b) => a.start - b.start);

  let aiClicheCount = 0;
  let sensitiveCount = 0;
  let customCount = 0;
  for (const match of matches) {
    if (match.category === "ai-cliche") aiClicheCount += 1;
    else if (match.category === "sensitive") sensitiveCount += 1;
    else customCount += 1;
  }

  const charCount = text.replace(/\s+/g, "").length;
  const paragraphs = text
    .split(/\r?\n+/)
    .map((p) => p.replace(/\s+/g, ""))
    .filter((p) => p.length > 0);
  const longParagraphCount = paragraphs.filter((p) => p.length > 160).length;
  const avgParagraphLength =
    paragraphs.length > 0 ? Math.round(charCount / paragraphs.length) : 0;
  let dialogueChars = 0;
  for (const m of text.matchAll(/[“「"][^”」"\r\n]{1,400}[”」"]/g)) {
    dialogueChars += m[0].replace(/\s+/g, "").length;
  }
  const dialogueRatio =
    charCount > 0
      ? Math.min(100, Math.round((dialogueChars / charCount) * 100))
      : 0;

  const rhythmHints: string[] = [];
  if (longParagraphCount > 0) {
    rhythmHints.push(
      `有 ${longParagraphCount} 段超过 160 字，移动端阅读易发闷，建议拆段`
    );
  }
  if (charCount >= 300 && dialogueRatio < 15) {
    rhythmHints.push(`对话占比 ${dialogueRatio}% 偏低，建议增加人物直接交锋`);
  }

  const perThousand = charCount > 0 ? (aiClicheCount / charCount) * 1000 : 0;
  const aiTasteScore = Math.min(
    100,
    Math.round(perThousand * 12 + (longParagraphCount >= 3 ? 6 : 0))
  );
  const aiTasteLevel =
    aiTasteScore <= 15
      ? "clean"
      : aiTasteScore <= 35
        ? "mild"
        : aiTasteScore <= 65
          ? "moderate"
          : "heavy";

  return {
    charCount,
    aiTasteScore,
    aiTasteLevel,
    aiClicheCount,
    sensitiveCount,
    customCount,
    dialogueRatio,
    longParagraphCount,
    avgParagraphLength,
    rhythmHints,
    matches
  };
}
