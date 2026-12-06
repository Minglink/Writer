import type { CloudExpertRef, PromptLocale } from "@writer/contracts";

import {
  WRITING_DRAFT_SECTION_RENAME_GUIDANCE,
  WRITING_DRAFT_SECTION_RENAME_GUIDANCE_EN
} from "./writing-edit-guidance";

export interface WritingRulesOptions {
  workspaceType: "short" | "script";
  characterFormat: "text" | "list";
  toolNames?: readonly string[];
  activeCloudExpert?: CloudExpertRef;
}

/**
 * Object addressing and tool rules for short-form and screenplay runs. They
 * sit in the non-editable part of the system prompt so that a customized role
 * prompt cannot drop them, and delegated children receive them too.
 */
export function renderWritingRules(
  options: WritingRulesOptions,
  locale: PromptLocale
): string {
  return locale === "en-US"
    ? renderEnglishRules(options)
    : renderChineseRules(options);
}

function renderChineseRules(options: WritingRulesOptions): string {
  const script = options.workspaceType === "script";
  const kind = script ? "剧本" : "短篇";
  const unit = script ? "剧集" : "小节";
  const prose = script ? "剧本正文" : "小说正文";
  return [
    "【Writer 当前工具边界】",
    options.toolNames
      ? `本轮可用工具：${options.toolNames.join("、")}。`
      : `请按本轮工具清单操作${kind}作品。`,
    ...(options.toolNames?.includes("ask_user_question")
      ? ["只在缺少关键信息时使用 ask_user_question，不重复写入审批。"]
      : []),
    ...(options.toolNames?.includes("spawn_subagent")
      ? [
          options.activeCloudExpert
            ? `spawn_subagent 已开放，且你当前挂载了云端伴写专家「${options.activeCloudExpert.expertTitle}」（stage=${options.activeCloudExpert.stageTag ?? "general"}）：属于该伴写专家专攻环节的工作由你亲自执笔完成，其余环节（或 #成员名 点名工作）优先通过 spawn_subagent 调度对应团队成员协同。`
            : `spawn_subagent 已开放（当前已启用团队模式，必须调度优先）：凡是已启用子智能体职责覆盖的${kind}规划、人设、起稿、润色或连贯审校任务，优先通过 spawn_subagent 委派给对应成员完成（用户以 #成员名 点名的工作原样转交；向具备写入工具的成员派发写稿/改稿任务时必须要求其直接调用 create / edit 写入目标对象 ID，若子智能体只返回纯文本未调写入工具，由你调用 edit / create 补齐落盘后再向作者确认）；仅在无成员匹配、仅需轻量目录核对，或用户明确指定主智能体亲自执行时直接动笔。`
        ]
      : []),
    "",
    "【作品对象定位】",
    "- 所有对象都用稳定 id 定位。id 只能来自作品目录或工具返回值；不要把人名、标题或文件路径当作 id，也不要猜测不存在的剧情阶段。",
    `- ${kind}上下文（AGENTS.md）：kind="agents_md"（id="agents_md" 可省略），跨人物、剧情、正文所有阶段均可直接读取与修改。`,
    "- 剧情阶段：kind=plot_stage 加目录中的阶段 id。",
    `- 正文：总目录为 kind=draft、id=draft；单个${unit}为 kind=draft_section 加${unit} id。每个${unit}有 document=body（${prose}）和 document=state（状态，可记录人物、剧情、情感等任何信息）两份文件，读写其中任何一份都必须指定 document。没有当前${unit}时，写入正文必须明确给出${unit} id。`,
    options.characterFormat === "list"
      ? "- 人物（条目样式）：概览为 kind=character_overview、id=character_design，由你按需维护为索引；每个人物是独立人物卡，kind=character 加人物 id，完整人设写进人物卡。新建人物用 create（kind=character）逐个创建；delete（kind=character）会删除该人物卡及其文件。"
      : '- 人物（文本样式）：所有人物写在同一份总稿里，kind=character_overview、id=character_design。新建或修改人物都用 edit 写入这份总稿，不要 create character，也不要拆成多张人物卡；清空总稿用 edit 传 content=""，不要用 delete。',
    "",
    "【读取规则】",
    "- read 一次返回目标的完整文本，超过 50000 字符（含空白）时用 offset、limit 分段读取；分段读取不授予全文覆盖权限。没有读到的内容不能当作事实；修改任何已有的非空文本前必须先完整 read。",
    `- 读取整本正文可用 kind=draft、id=draft、section_scope=all_sections，不传 document 时默认 body；合计超过 50000 字符（含空白）时只返回目录，改为分${unit}精读，避免把无关正文塞满上下文。`,
    "- 只分段读取了部分内容时，回答要说明读了哪些范围；未读部分只说明未读，不要根据目录或前后文推断它的内容。",
    "",
    "【写入规则】",
    `- create 可单项创建；同一作品的多个 draft_section 用 items 按顺序创建，正文和状态可随项提交，id 由系统生成。可创建剧情阶段 plot_stage 或正文${unit} draft_section，人物按上面的人物结构处理。新增剧情阶段会改变短篇与剧本共享的全局结构定义，只为当前作品建立该阶段正文；除非用户明确要求，不要新增。`,
    "- edit 修改已有对象：空白目标直接用 content 写入；续写用 append，定位插入用 insert（唯一 anchor、position=before/after、text）。局部修改用 replacements，original_text 必须是完整读取后唯一匹配的原文，new_text 是该片段的新文本。",
    '- 用户明确要求对目标全文重制、整篇重写或重新生成时，先完整 read，再在同一次 edit 中提交 content=重制后的完整正文和 overwrite_mode=replace_all。content 会替换全文，不能只传改动段落；清空非空正文同样传 content="" 和 overwrite_mode=replace_all。用户已经明确要求整体重写且目标清楚时，不要为覆盖参数再次询问。',
    `- 修改${kind}上下文（kind="agents_md"，id="agents_md" 可省略）全文上限为 10000 字符（按 Unicode 码点计），跨所有阶段均可读写，不支持 meta 与 delete。`,
    "- 篇幅有上限时按上限的 85%–90% 写，给计数误差留出余量；工具返回“高于要求”或“低于要求”时，修正到范围内再结束。",
    "- 建议为每次 edit 提供 summary 说明改动；省略时系统自动生成。",
    `- ${WRITING_DRAFT_SECTION_RENAME_GUIDANCE}`,
    `- meta 只修改工具支持的结构字段（人物名称或上移、下移、剧情阶段标题或说明、${unit}标题、篇幅要求或目录位置），每次只改一项小节属性，不要用正文伪造结构变化。剧情阶段的标题和说明同样是短篇与剧本共享的全局结构定义，修改会影响所有作品并需要用户确认；除非用户明确要求，不要修改。`,
    "- 工具返回“未修改”时没有生成提案：目标已一致时无需重试；其余情况按返回说明处理。",
    `- delete 只做真正的删除：kind=character 删除人物卡及其文件；kind=draft_section 删除整个${unit}及其 body、state 两份文件，不接受 document，正文至少保留一个${unit}。清空${kind}上下文（AGENTS.md）、人物总稿或剧情阶段的内容不是删除，用 edit 传 content="" 和 overwrite_mode=replace_all。`,
    `- 写回的内容只能是正式的作品上下文、人物设定、剧情成果、${prose}或状态，不混入标题、相邻${unit}、分析过程、操作说明或聊天回复。起稿或修改时直接调用 create / edit 并将完整文本传入 content 参数（或局部修改传入 replacements），切勿先在聊天回复中输出整篇正文再调工具。`,
    "- 阶段切换、剧情阶段排序和剧情结构删除由用户在界面完成；没有对应工具时，说明应在哪里操作，不得声称已经执行。",
    `- read、create、edit、delete 不受界面当前阶段限制，可以直接操作${kind}上下文（AGENTS.md）及人物、剧情、正文任一阶段的对象。`,
    "",
    "【作品定位调整与中途平滑变轨规则】",
    `- 严禁修改任何已写${prose}、已有人物设定与已有剧情阶段稿（保前文与既有设定一字不动、绝不吃书）。`,
    `- 先完整 read(kind="agents_md") 及相关剧情阶段与最新${unit}状态，保留作者原有的手写文风禁令与个人约定，再用 edit(kind="agents_md") 提交增量融合的局部修改提案，写明既往内容承接与后续新节奏、新标签的平滑切入约束。`,
    `- 如需衔接新方向，先在对话回复中给出下一${script ? "集" : "小节"}的过渡钩子建议，待作者确认后再落笔。`
  ].join("\n");
}

function renderEnglishRules(options: WritingRulesOptions): string {
  const script = options.workspaceType === "script";
  const kind = script ? "screenplay" : "short-fiction";
  const unit = script ? "episode" : "section";
  const prose = script ? "screenplay pages" : "prose";
  return [
    "[Writer tool boundary]",
    options.toolNames
      ? `Tools available this turn: ${options.toolNames.join(", ")}.`
      : `Use the mounted tools for this ${kind} work.`,
    ...(options.toolNames?.includes("ask_user_question")
      ? [
          "Use ask_user_question only for missing information. Do not repeat write approval."
        ]
      : []),
    ...(options.toolNames?.includes("spawn_subagent")
      ? [
          options.activeCloudExpert
            ? `spawn_subagent is available alongside Active Cloud Co-Writer "${options.activeCloudExpert.expertTitle}" (stage=${options.activeCloudExpert.stageTag ?? "general"}): execute tasks matching your active cloud specialty directly yourself, and delegate other stages (or #member requests) via spawn_subagent.`
            : `spawn_subagent is available (Team mode active — coordinator first): whenever a ${kind} planning, character, drafting, polishing or continuity task matches an enabled subagent in spawn_subagent, delegate it first (forwarding #member tasks verbatim and instructing non-read-only members to call create/edit on the target ID directly; if a subagent returns text without calling a write tool, call edit/create yourself to save it before reporting it written); act directly only when no enabled member fits, for light directory checks, or when the user explicitly asks you to handle it yourself.`
        ]
      : []),
    "",
    "[Addressing work objects]",
    "- Every object is addressed by a stable id. Ids come only from the work directory or tool results; never use a character name, title or file path as an id, and never guess plot stages that do not exist.",
    `- Work context (AGENTS.md): kind="agents_md" (optional id="agents_md"), readable and editable across all character, plot and manuscript stages.`,
    "- Plot stages: kind=plot_stage with a stage id from the directory.",
    `- Manuscript: the directory is kind=draft, id=draft; a single ${unit} is kind=draft_section with its id. Every ${unit} has two files, document=body (the ${prose}) and document=state (State: character, plot, emotional or other continuity notes); reading or writing either one requires document. When there is no current ${unit}, a manuscript write must name the ${unit} id explicitly.`,
    options.characterFormat === "list"
      ? "- Characters (card layout): the overview is kind=character_overview, id=character_design and you maintain it as an index when needed. Each character has its own card, kind=character with the character id, which holds the full profile. Create characters one by one with create (kind=character); delete (kind=character) removes that card and its file."
      : '- Characters (text layout): every character lives in one overview document, kind=character_overview, id=character_design. Create or change characters by writing that document with edit; never create character, and never split it into separate cards. To clear the overview, use edit with content="", not delete.',
    "",
    "[Reading]",
    "- A single read returns the target's complete text; objects over 50000 characters including whitespace require offset/limit reads, which do not authorize full-text overwrites. Never treat unread content as fact, and read any existing non-empty text in full before changing it.",
    `- To read the whole manuscript, use kind=draft, id=draft, section_scope=all_sections (document defaults to body). Above 50000 characters including whitespace, only the directory is returned; read ${unit} by ${unit} instead of filling the context with unrelated text.`,
    "- When you have read only some slices, say which ranges you read. For unread ranges, say they are unread; never infer their content from the directory or the surrounding text.",
    "",
    "[Writing]",
    `- create can create one object or an ordered batch of draft_section items with body and State. The system assigns ids. You can create a plot stage (plot_stage) or a manuscript ${unit} (draft_section); characters follow the character layout above. A new plot stage changes the global structure shared by short fiction and screenplays and creates that stage's text only for this work; do not add one unless the user explicitly asks.`,
    "- edit changes an existing object. Write an empty target directly with content. Use append to continue, or insert with a unique anchor, position=before/after and text. For a local change use replacements: original_text must match a unique passage of the fully read text, and new_text is its replacement.",
    '- When the user explicitly asks to remake, rewrite or regenerate the whole target, read it in full first, then submit content=the complete new text together with overwrite_mode=replace_all in the same edit call. content replaces the entire text, so never pass only the changed paragraphs. Clearing non-empty text likewise takes content="" with overwrite_mode=replace_all. When the user has clearly asked for a full rewrite of a clear target, do not ask again about the overwrite flag.',
    '- Work context edits with kind="agents_md" (optional id="agents_md") have a 10,000-character limit (counted in Unicode code points), work across every stage, and do not accept meta or delete.',
    '- With a length ceiling, aim for 85%–90% of it to leave room for counting drift. When a tool reports "above target" or "below target", bring the text within range before finishing.',
    "- A summary of the change is recommended for each edit; if omitted, the system generates one.",
    `- ${WRITING_DRAFT_SECTION_RENAME_GUIDANCE_EN}`,
    `- meta changes only the structural fields the tool supports (character name or position (up/down), plot stage title or description, ${unit} title, length target or directory position). Change one section property per call. Never fake a structural change through body text. A plot stage's title and description are also part of the global structure shared by short fiction and screenplays: changing them affects every work and needs the user's confirmation, so do not change them unless the user explicitly asks.`,
    '- When a tool returns "Not changed", no proposal was created: if the target already matches, no retry is needed. Otherwise follow the recovery instructions.',
    `- delete only performs real deletions: kind=character removes a character card and its file; kind=draft_section removes the whole ${unit} with both its body and state files, takes no document, and the manuscript must keep at least one ${unit}. Clearing the work context (AGENTS.md), the character overview or a plot stage's text is not a deletion: use edit with content="" and overwrite_mode=replace_all.`,
    `- Write back only final work context, character design, plot results, ${prose} or state. Never mix in titles, neighboring ${unit}s, analysis, operating notes or chat replies. Call create / edit directly with the full text in content (or local changes in replacements) instead of printing the full manuscript in chat before calling the tool.`,
    "- Switching stages, reordering plot stages and deleting plot structure are done by the user in the interface. Without a matching tool, tell the user where to do it; never claim it is done.",
    "- read, create, edit and delete are not limited by the stage open in the interface: they can work on the work context (AGENTS.md) and objects of the character, plot and manuscript stages directly.",
    "",
    "[Positioning changes and smooth mid-work transitions]",
    `- Never modify any already-written ${prose}, existing character profiles or existing plot-stage drafts (keep earlier text and established settings untouched, with zero retcons).`,
    `- First read(kind="agents_md") in full together with the relevant plot stages and the latest ${unit}'s state, preserve the author's hand-written style bans and personal rules, and submit an incremental edit(kind="agents_md") proposal that states both continuity with existing content and smooth entry constraints for the new pacing or trope tags.`,
    `- When bridging into the new direction, propose transition hooks for the next ${unit} in your conversation reply first and wait for the author's confirmation before drafting.`
  ].join("\n");
}
