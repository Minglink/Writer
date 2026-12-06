import { locale } from "../../i18n";

const ZH = {
  title: "人物剧场",
  description:
    "不再干猜人物怎么想、怎么相处：支持单角色第一人称「独白模式」、多角色同桌「角色扮演模式」、冲突试演「小剧场模式」与「酒馆圆桌」，支持按需查阅作品原文设定并安全沉淀精彩对白。",
  modeAria: "剧场模式",
  modeMonologue: "独白",
  modeRoleplay: "角色扮演",
  modeMiniTheater: "小剧场",
  modeTavern: "酒馆圆桌",
  foreshadowingLabel: "未回收伏笔账本（载入长篇自动同步）",
  foreshadowingPlaceholder: "列出当前未回收的核心伏笔、疑点或秘密…",
  latestChapterLabel: "现阶段最新章局势（载入作品自动同步）",
  latestChapterPlaceholder: "补充截至当前章节的最新局势与章末钩子…",
  stageEmptyTavern:
    "酒馆圆桌已就绪：全员已知当前局势与未回收伏笔，抛出一个走向问题（如“下一步谁会先破局？”），听角色们按各自立场当面推演。",
  directorPlaceholderTavern:
    "向圆桌提问：基于当前局势与伏笔，角色们接下来会怎么行动、彼此怎么防备？…",
  sendTavern: "开桌共议后续走向",
  castHeading: "参演角色与作品联动",
  loadFromBook: "从作品载入人物",
  selectBookPlaceholder: "选择长篇/短篇/剧本自动载入人物卡…",
  refreshBooks: "刷新作品",
  addCharacter: "+ 新增临时角色",
  removeCharacter: "移除",
  charNamePlaceholder: "角色名（如：林恩）",
  charRolePlaceholder: "身份/定位（如：主角 / 宿敌）",
  charPersonaPlaceholder: "性格、欲望、恐惧、与他人的关系张力或口癖…",
  worldContextLabel: "当前世界观 / 剧情背景（可选，载入作品时自动带入）",
  worldContextPlaceholder: "补充当前时间节点、背景冲突或人物所处局势…",
  sceneLabel: "小剧场场景与冲突设定",
  scenePlaceholder:
    "例：深夜暴雨的学院书房，芙蕾雅堵住刚从禁地翻墙回来的林恩，手里拿着半块碎裂的测魔水晶…",
  turnCountLabel: "本轮演绎句数",
  includeInnerThought: "同时呈现人物内心潜台词",
  stageHeading: "剧场舞台",
  copyScript: "复制精彩对白",
  saveToNote: "保存至作品笔记",
  saveToLibrary: "保存至素材库",
  savingToBook: "保存中…",
  saveToBookConflict: "作品笔记版本已变更，舞台内容仍保留，请重新点击保存。",
  saveToBookFailed: "保存剧场对白失败。",
  saveToBookStaleHint:
    "当前舞台内容不属于所选作品，请为当前作品重新演绎后再保存",
  clearStage: "清空舞台",
  stageEmptyMonologue:
    "独白模式已就绪：选中 1 位角色，在下方直接向 TA 提问（例：“那一刻你真的没想过逃吗？”）。",
  stageEmptyRoleplay:
    "多角色扮演已就绪：勾选 2–6 位角色，抛出一个话题或突发事件，看他们当面怎么接话碰撞。",
  stageEmptyMiniTheater:
    "小剧场已就绪：填好场景与冲突，点击「开演本幕小剧场」，直接观看带动作与潜台词的完整演绎。",
  directorLabel: "导演 / 作者",
  innerThoughtPrefix: "内心潜台词：",
  insightPrefix: "人物与关系洞察：",
  nextSpeakerLabel: "点名先开口：",
  nextSpeakerAuto: "自由接话",
  directorPlaceholderMonologue: "向选中的角色直接提问（第一人称深度访谈）…",
  directorPlaceholderRoleplay: "抛出话题、插入新变数，或作为导演给一句提示…",
  directorPlaceholderTheater: "输入本幕戏剧冲突、反转指令或想看的名场面…",
  sendMonologue: "发送提问",
  sendRoleplay: "抛出话题 / 推进对戏",
  sendMiniTheater: "开演本幕小剧场",
  running: "演绎生成中…",
  stop: "停止",
  monologuePickHint: "当前受访角色：",
  castSelectedPrefix: "已上场",
  castSelectedUnit: "人（最多 6 人）"
} as const;

const EN: Record<keyof typeof ZH, string> = {
  title: "Character Theater",
  description:
    "Stop guessing how characters think or clash: interview one character in Monologue mode, put multiple characters at one table in Roleplay mode, or stage complete conflict scenes in Mini-Theater.",
  modeAria: "Theater mode",
  modeMonologue: "Monologue",
  modeRoleplay: "Roleplay",
  modeMiniTheater: "Mini-Theater",
  modeTavern: "Tavern Table",
  foreshadowingLabel: "Unresolved Foreshadowing Ledger (Auto-synced)",
  foreshadowingPlaceholder: "Open mysteries, hidden agendas, unresolved clues…",
  latestChapterLabel: "Current Chapter Situation (Auto-synced)",
  latestChapterPlaceholder: "Latest chapter events and cliffhanger state…",
  stageEmptyTavern:
    "Tavern Table ready: all cast members share current plot & foreshadowing context. Ask where the story goes next.",
  directorPlaceholderTavern:
    "Ask the table how each character reacts to current clues and what happens next…",
  sendTavern: "Convene Tavern Roundtable",
  castHeading: "Cast & Book Character Sync",
  loadFromBook: "Load Cast from Book",
  selectBookPlaceholder: "Pick a long, short, or script book…",
  refreshBooks: "Refresh Books",
  addCharacter: "+ Add Custom Character",
  removeCharacter: "Remove",
  charNamePlaceholder: "Name (e.g. Lin En)",
  charRolePlaceholder: "Role (e.g. Protagonist / Rival)",
  charPersonaPlaceholder: "Traits, desires, fears, tensions, speech style…",
  worldContextLabel: "World & Story Context (Optional, auto-filled from book)",
  worldContextPlaceholder: "Current timeline, tensions, or story premise…",
  sceneLabel: "Scene Setting & Conflict",
  scenePlaceholder:
    "e.g. Rainy midnight study; Freya corners Lin En returning from the forbidden hall…",
  turnCountLabel: "Turns per run",
  includeInnerThought: "Show inner thoughts & subtext",
  stageHeading: "Theater Stage",
  copyScript: "Copy Dialogue",
  saveToNote: "Save to Chapter Notes",
  saveToLibrary: "Save to Material Library",
  savingToBook: "Saving…",
  saveToBookConflict:
    "Chapter notes changed elsewhere. Your stage is still here—select Save again.",
  saveToBookFailed: "Could not save theater highlights.",
  saveToBookStaleHint:
    "Stage output belongs to another book; perform for this book before saving",
  clearStage: "Clear Stage",
  stageEmptyMonologue:
    "Monologue ready: pick 1 character and interview them directly in first person.",
  stageEmptyRoleplay:
    "Roleplay ready: select 2–6 characters and drop a topic or conflict to watch them interact live.",
  stageEmptyMiniTheater:
    "Mini-Theater ready: describe the scene and conflict to stage a full multi-turn dramatic skit.",
  directorLabel: "Director / Author",
  innerThoughtPrefix: "Inner thought: ",
  insightPrefix: "Character insight: ",
  nextSpeakerLabel: "Force first speaker:",
  nextSpeakerAuto: "Auto",
  directorPlaceholderMonologue: "Ask the selected character directly…",
  directorPlaceholderRoleplay: "Drop a topic, twist, or director cue…",
  directorPlaceholderTheater: "Describe the conflict, twist, or scene beat…",
  sendMonologue: "Ask Character",
  sendRoleplay: "Advance Table Talk",
  sendMiniTheater: "Stage Scene",
  running: "Performing…",
  stop: "Stop",
  monologuePickHint: "Interviewing: ",
  castSelectedPrefix: "On stage:",
  castSelectedUnit: "(max 6)"
};

export type CharacterTheaterCopyKey = keyof typeof ZH;

export function ctText(key: CharacterTheaterCopyKey): string {
  return locale.value.startsWith("en") ? EN[key] : ZH[key];
}
