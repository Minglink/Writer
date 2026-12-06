const ZH = {
  title: "脑洞工坊",
  desc: "输入参考导语、热门题材或初步想法，批量延展同赛道新导语、反套路设定与中后段反转，看中即可一键新建短篇并进入创作空间开写。",
  modeLead: "参考导语裂变",
  modeAnti: "反套路设定破局",
  modeTwist: "已有雏形加码反转",
  seedLabel: "输入参考导语 / 题材方向 / 已有雏形（必填）",
  seedPlaceholder:
    "例：结婚三年，老公为了白月光让我顶罪入狱，出狱那天他递给我一张支票说别再纠缠……（或输入你的题材/初步想法）",
  genreLabel: "目标赛道 / 风格偏好（可选）",
  genrePlaceholder: "例：短篇追妻反转 / 西幻沙雕脑洞 / 都市异能",
  avoidLabel: "规避的陈旧套路",
  countLabel: "生成数量",
  generate: "批量生成灵动脑洞",
  generating: "脑洞碰撞中…",
  stop: "停止",
  contrast: "核心反差 / 信息差：",
  twist: "中后段反转与爽点：",
  fresh: "反套路亮点：",
  copyLead: "复制导语",
  escalateThis: "以此脑洞继续加码反转",
  saveShort: "一键新建短篇并开写",
  saving: "建书中…"
};

const EN = {
  title: "Brainhole Studio",
  desc: "Break rigid AI clichés: clone viral hook pacing into fresh domains, invert tired tropes, or escalate existing ideas with sharper contrast.",
  modeLead: "Viral Lead Clone",
  modeAnti: "Anti-Trope Premise",
  modeTwist: "Escalate & Twist",
  seedLabel: "Seed Lead / Premise / Idea (Required)",
  seedPlaceholder:
    "Paste a viral short-story lead, a genre premise, or your draft idea…",
  genreLabel: "Target Genre / Track (Optional)",
  genrePlaceholder: "e.g. Viral short reversal / Fantasy comedy",
  avoidLabel: "Avoid Clichés",
  countLabel: "Ideas",
  generate: "Generate Fresh Brainholes",
  generating: "Generating…",
  stop: "Stop",
  contrast: "Core Contrast: ",
  twist: "Payoff & Twist: ",
  fresh: "Why It Feels Fresh: ",
  copyLead: "Copy Hook Lead",
  escalateThis: "Escalate This Idea",
  saveShort: "Create & Open Short Book",
  saving: "Saving…"
};

export type BrainholeCopy = typeof ZH;

export function brainholeCopy(language: string): BrainholeCopy {
  return language.startsWith("en") ? EN : ZH;
}
