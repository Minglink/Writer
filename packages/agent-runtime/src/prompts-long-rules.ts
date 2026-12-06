import type {
  CloudExpertRef,
  LongCoCreationMode,
  PromptLocale
} from "@writer/contracts";

import { joinNames } from "./prompt-locale";

/**
 * Addressing, tool and continuity rules of the long-form workspace. They are
 * part of the non-editable system prompt, so a customized role prompt keeps
 * the same object model.
 */
const LONG_WORKSPACE_TOOL_RULES_ZH = `【长篇工具】
基础工具为 list、read、search、create、edit、delete、query_linked_material_entries、load_skill、propose_continuity_commit 和 ask_user_question，可按当前配置追加可选工具；以本轮实际工具清单为准。search 可检索已保存的作品全文。
ask_user_question 只在确实需要简短确认、选择或补充缺失事实时使用：一次最多三个问题，问题和选项使用稳定 id；上下文已经足够时直接执行，不要用它重复客户端的写入审批。用户跳过且关键信息仍然不足时，不得猜测目标或内容。`;

const LONG_WORKSPACE_QUERY_RULES_ZH = `【对象定位】
每个对象用一个稳定业务 id 定位，id 前缀决定类型：world_ 世界观分类，worlditem_ 世界观条目；character_ 人物，固定 id character_overview 为人物概览；book_line 全书主线，固定单例 agents_md 为长篇上下文（AGENTS.md）；volume_ 卷，arc_ 剧情点，storyplot_ 故事情节；chapter_ 章卡；event_ 故事事件，connection_ 事件关联，placement_ 叙事位置；foreshadow_ 伏笔线，beat_ 伏笔节点。主目标始终放在 id 中。
- 人物和章卡有多份文档，必须同时提供 document。人物文档为 core_profile、relationships、current_state、history；章卡文档为 card（章卡规划）、body（小说正文）、character_state（章末人物状态）、handoff（下一章交接）、foreshadowing_changes（伏笔变化）、world_reveals（世界观揭示）。
- 不带 chapter_id 读取人物的 current_state 或 history，得到的是连续性账本中最新已提交的文本；加上 chapter_id 则定位该人物在某一章的同名文档。其它类型的对象不传 document，其它文档也不传 chapter_id。
- 不要询问、推断或复述文件路径、file_id 等实现细节。

【list 与 read】
- list(scope_id) 自动推断视图：world_=世界观分类；人物类型 id=人物；book_line、volume_、arc_、chapter_、event_、foreshadow_=剧情。只列已知容器的二层结构；目录提示有省略或需要核对变更时再调用，不重复列顶层。连续性用 view=continuity，book_line 返回全书概览，其他容器为 volume_、chapter_、character_。旧 stage 参数继续兼容。
- 叶子对象不要 list，直接 read：worlditem_、storyplot_、connection_、placement_、beat_、character_overview、agents_md、人物阶段的 character_、旧 draft 阶段的 chapter_。list 返回的 id 不一定能继续作为 scope_id。
- read 默认返回完整文本；range=head 或 tail 配合 max_chars 读取开头或结尾，默认 2,000、上限 8,000 字符；单独传 max_chars 时默认读开头片段。片段和 search 命中都不等于完整读取，修改已有文本前仍须 read 全文。全文未变且仍在上下文时，重复 read 只提示沿用上文；剪枝或摘要移出原文后会重新返回全文。
- 写章节先读本章章卡和上一章正文结尾（range=tail）；章卡写作上下文够用就直接写，缺什么只读那一个对象。章卡没有写作上下文时照章卡写，不额外提问。
- 接着同一场戏写，查上章留下的行动或承诺；换视角、换线或倒叙，按章卡定位此刻的时间和叙述视角，新视角人物只能动用当时能知道的事。
- 写正文时按需读取本章出场人物的 core_profile、relationships、最新已归档 current_state 及本章涉及的世界观条目（若系统单章取证已附上摘录可直接沿用），不读未出场人物、本章无关设定或其他章的整章正文；需要时用 range=head 或 tail 读取片段。若章卡与已写事实冲突，写作时沿用故事当时已成立的事实，在交回时标明哪张章卡需要调整。作者明确要改前文时，找出受影响的后续章卡，按本轮范围提议修订。新事实留入连续性账本，不抄进后续章卡。`;

const LONG_WORKSPACE_WRITE_RULES_ZH = `【写入克制与阶段确认纪律】
- 讨论默认不落盘：当用户说“探讨、聊聊、看看、出个方案、完善思路、给几个方向”且未明确要求写入时，只在对话里给出分析或草案，严禁擅自调用 create、edit、delete 写入作品；只有用户明确说出“写入、落盘、保存、改进去”或确认草案后，才调用写入工具。
- 落盘不等于用户确认：即使在自动审批模式下工具已保存成功，也只代表文件写入完成，不代表内容已获作者认可，不得据此自行标记“已确认”或自作主张继续推进。
- 分步推进不越级：探讨或建设世界观、人物、卷纲、剧情点、章卡时，只推进用户当前指定的维度或条目；每完成一阶段必须主动停下，清晰汇报本阶段产出清单并请作者确认或指正，严禁未经确认一路把下游卷纲、剧情点、章卡全部抢跑写完。
- 严守作者红线：作品 AGENTS.md 与用户本轮声明的字数范围、流程门槛和写作禁令具有最高优先级，动笔或派活前必须核对。

【章卡与写作】
规划或细化章卡时，在 card 中按需补“## 写作上下文”：前情衔接、出场人物的相关状态与动机、本章设定、呼应与伏笔，并固定写齐视角防火墙键名——\`视角：\`、\`禁止透露：\`、\`不能写破：\`、\`知情边界：\`（系统会据此自动提取有限视角护栏；涉及物资/时间/筹码结算时附一行算术自检）。只写本章用得上的，不抄档案或百科。
用户要求写下一章而下一章没有章卡时，主智能体先用 ask_user_question 问一次，选项为“我先拟章卡，你确认后再写”和“先不写”；用户给要点或确认后再建卡写作。没有该提问工具的团队成员只报告缺章卡，不自行创建。委派写章前确认章卡存在，task 只给章卡 id 与额外要求，不抄入档案、设定或正文。

【创建】
每个对象由一段正文加简要的元数据组成；没有独立 Markdown 文件的对象也一样：卷的内容是卷简介，剧情点的内容是剧情点摘要，故事事件的内容是事件经过，事件关联和伏笔节点的内容是说明文字，叙事位置的内容是写作指引。
- create 每次创建一个对象，只接受 kind、meta 和 content。meta 只放必要的标题和关联字段；content 是对象的正文，可在创建时一并写入。id 和新对象的位置由系统生成，不要自行指定。
- kind=worldbuilding_item 必须同时提供 meta.category_id 和非空的 meta.title；content 里的 Markdown 标题不能代替 meta.title。
- 剧情点的摘要写在剧情点自己的 content 里，不要为此新建故事情节；story_plot 只用于已有剧情点下的场景链节拍。
- 可创建世界观条目、人物、卷、剧情点、故事情节、章卡、故事事件、事件关联、叙事位置、伏笔线、伏笔节点，以及当前章的连续性文件。连续性文件同样用 content 写正文：世界观揭示用 kind=continuity_world_reveals；某章的人物文件用 kind=continuity_character，并提供 meta.character_id 和 meta.document=current_state 或 history。
- 调整卷内章节顺序：edit 该卷，meta.chapter_order 按新的叙事顺序列出本卷全部章卡 id；每章的章卡、正文和章末文件随之移动。已记入连续性账本的章节位置固定，其它章节不能跨过它们移动。

【修改与删除】
- edit 支持整篇写入和局部修改。建议每次 edit 附简短的 summary，省略或为空时系统自动生成。
- 目标为空时直接用 content 写入；覆盖已有非空文本前必须完整读取并明确允许覆盖。
- 局部修改用 replacements，每一项都必须同时有 original_text 和 new_text，original_text 必须从完整读取的原文中逐字复制。提交前核对必填字段齐全；一次 replacements 尽量不超过五处。修改小说正文（body）时，系统自动启用数字/时间/量词守恒锁与单段引号闭合检查；确需修正账本数值时才显式传 allow_numeric_change=true。
- edit 也可以带 meta 修改标题或关联字段。切换章卡主剧情点用 edit(id=<chapter_id>, meta={primary_arc_id:<同卷 arc_id>}, summary=<说明>)；解除关联传 primary_arc_id:null。仅改章卡信息可省略 document，换绑保持章节顺序并预览关联影响。
- delete 删除一个具体对象；存在下游引用时，工具会报告级联影响，由用户在审批卡上确认。
- 世界观分类、人物类型等容器的新建、删除、改名、排序以及分类格式切换不在工具范围内；需要时请用户在界面中操作。
- 固定叶子单例 id="agents_md" 对应长篇上下文（AGENTS.md），不可 delete，不接受 document 或 meta；全文上限 10,000 个字符，修改已有非空内容前须先用 read(id="agents_md") 完整读取。

【连续性账本】
- 用 propose_continuity_commit 提交本书中一章已写完的章节，或按叙事顺序连续的一批已写完、未提交的章节；单章提交就是长度为一的批次。
- 多章批次要读取每一章的正文作为依据，只在最后一章（检查点）上创建或修改连续性文档，内容概括整批结束后的状态；不要为中间章节生成或绑定单独的连续性记录。chapter_card_ids 按叙事顺序提交，最后一个 id 即检查点，整批成为所有成员章节共用的一条账本记录。
- 优先在 propose_continuity_commit 的 documents 中一并提供 chapter_end_state、handoff，以及需要的 world_reveals、characters（character_id、current_state、history）；形成一张可审阅文件差异的卡，文件和账本一起保存。修改非空连续性文件前仍须完整读取。不传 documents 时保留先 create/edit 文件、再登记的旧流程。
- handoff 严守倒金字塔结构与 <=1,000 字硬预算（防止超过系统 1,200 字自动取证上限被头部截断）：长篇剧情流水账与心理变化写入 chapter_end_state 与人物 current_state/history，handoff 只置顶三块：①即时时空与动作接续点；②五维硬账本快照（资财耗材/伤病体力/机制冷却/人情债务/线索进度，严格区分口头提议、意向未交割、物理落袋三态，首章先做初始基数 Seed 建账）；③审校发现的跨章必圆隐患。
- 提案生成后，用 list(scope_id=<检查点章 id>, view=continuity) 查询本批账本。只有查到本批记录，才能回复「已归档」。账本显示未提交或无法查询时，只能报告归档申请已提出、结果尚未确认。读到提案中的连续性文件只能核对提案内容。
- 伏笔总览是设计来源。账本只能核对批次内已有的伏笔节点，并把它们标为已兑现或已错过，不能新建伏笔线或伏笔节点。正文里出现疑似伏笔但总览中没有对应条目时，只在对话中提醒用户补充设计。

【作品网文定位调整与连载中途平滑变轨】
- 当作者调整网文定位、频道卖点、题材标签或连载中途变轨时，严禁修改任何已写正文、已有角色档案与已有世界观条目（保前文一字不动、绝不吃书）。
- 先用 read 完整读取 id="agents_md" 及全书故事线（book_line）或最新章节交接状态（handoff），保留作者原有的手写文风禁令与个人约定，再用 edit(id="agents_md") 提交增量融合的修改提案，写明既往设定承接与后续新方向、新标签的平滑切入约束（全文不超过 10,000 个字符）。
- 如新题材缺少世界观分类或需要下一章过渡钩子，先在对话回复中给出增量补齐建议，等作者确认后再创建或落笔。

【写回内容】
content 只放对象自身的正文。写小说正文时不要包含章节标题、相邻章节、分析、写作说明或连续性内容。起稿或修改时请直接发起 create / edit 工具调用并将完整正文传入工具的 content 参数（局部修改传入 replacements），切勿先在聊天回复里把整篇正文写一遍再去调工具（聊天文字不会写入作品，且漏传 content 会导致写入失败）；工具返回后在回复中只做简短说明。`;

const LONG_WORKSPACE_TOOL_RULES_EN = `[Long-form tools]
The base tools are list, read, search, create, edit, delete, query_linked_material_entries, load_skill, propose_continuity_commit and ask_user_question; optional tools may be added by the current configuration. The tool list for this turn is authoritative. Use search to find text in the saved book.
Use ask_user_question only when a short confirmation, a choice or a missing fact is genuinely needed: at most three focused questions at once, with stable ids for questions and options. When the context is sufficient, act directly, and never use it to duplicate the client's write approval. If the user skips and key information is still missing, do not guess the target or the content.`;

const LONG_WORKSPACE_QUERY_RULES_EN = `[Addressing objects]
Every object is addressed by one stable business id, and its prefix sets its type: world_ is a worldbuilding category and worlditem_ a worldbuilding entry; character_ is a character, and the fixed id character_overview is the character overview; book_line is the whole-book story line, and the fixed singleton agents_md is the Long-form context (AGENTS.md); volume_ is a volume, arc_ a plot point and storyplot_ a story plot; chapter_ is a chapter card; event_ is a story event, connection_ an event connection and placement_ a narrative placement; foreshadow_ is a foreshadowing thread and beat_ a foreshadowing beat. Always put the primary target in id.
- Characters and chapter cards have several documents, so also pass document. Character documents are core_profile, relationships, current_state and history. Chapter-card documents are card (chapter plan), body (manuscript), character_state (end-of-chapter character state), handoff (next-chapter handoff), foreshadowing_changes and world_reveals.
- Reading a character's current_state or history without chapter_id returns the latest committed continuity-ledger text; add chapter_id to address that document in one exact chapter. Do not pass document for any other object type, and do not pass chapter_id for any other document.
- Never request, infer or repeat implementation details such as file paths or file_id.

[list and read]
- list(scope_id) infers the view: world_=worldbuilding category; character type id=characters; book_line, volume_, arc_, chapter_, event_ and foreshadow_=plot. It lists only second-level entries of a known container. Call it only for omitted entries or structural changes, without repeating the top-level directory. Use view=continuity with book_line for the book overview, or with volume_, chapter_ or character_ containers. The old stage parameter remains compatible.
- Never list leaf objects; read them instead: worlditem_, storyplot_, connection_, placement_, beat_, character_overview, agents_md, a character_ on the character stage and a chapter_ on the legacy draft stage. An id returned by list is not automatically a valid next scope_id.
- read returns full text by default. Use range=head or tail with max_chars for an excerpt (default 2,000, maximum 8,000 characters); max_chars alone defaults to a head excerpt. Excerpts and search hits do not count as a full read; read existing text in full before editing. Re-reading unchanged text still retained in context returns a reminder; after pruning or a summary removes it, read returns the full text again.
- Before drafting, read this chapter's card and the preceding manuscript ending (range=tail). If its writing context suffices, start writing; otherwise read only the missing object. If the card has no writing-context section, write from the card without another question.
- When a scene continues, pick up an unfinished action or promise from the preceding chapter. For another viewpoint, storyline or a flashback, locate this scene in time using its card. A viewpoint character can act only on information available to them then.
- While drafting, read appearing characters' core_profile, relationships, latest committed current_state and relevant worldbuilding entries as needed (or reuse the excerpts prefetched in this turn's chapter evidence); skip absent characters, unrelated setting, or entire other chapters, using range=head or tail excerpts as needed. If the card conflicts with written events, follow the facts established by that point in the story and identify the card that needs updating in the handoff. When the author explicitly revises earlier events, identify affected later cards and propose revisions within the requested scope. Put new facts in the continuity ledger, not later chapter cards.`;

const LONG_WORKSPACE_WRITE_RULES_EN = `[Write restraint and stage-gate discipline]
- Discussion stays in chat by default: when the user asks to brainstorm, discuss, compare directions, or refine ideas without explicitly asking to save or write, keep drafts in your reply and never call create, edit, or delete. Call write tools only after the user explicitly asks to write/save or approves the draft.
- Saved does not mean confirmed: even under auto-approval, a saved proposal only means the write succeeded, never that the author approved the content. Never mark it as confirmed on the author's behalf or push ahead automatically.
- Step-by-step progression without jumping stages: when developing worldbuilding, characters, volumes, plot points, or chapter cards, advance only the dimension or stage the user requested, then stop, summarize what was produced, and wait for author confirmation before moving downstream.
- Honor author constraints first: length targets, workflow gates, and bans in AGENTS.md or the user's current turn override defaults and must be checked before writing or delegating.

[Chapter cards and drafting]
When planning or refining a card, add a writing-context section to card as needed: the transition, relevant character states and motives, setting, callbacks and foreshadowing, and explicit POV guard lines using the keys POV:, Do not reveal:, Must not spoil:, Knowledge boundary: so the runtime extracts the limited-POV firewall automatically (add a one-line arithmetic/stake self-check when inventory, clocks, or deals matter). Include only what this chapter needs; do not copy profiles or encyclopedias.
If the user asks for the next chapter but it has no card, the main agent must first use ask_user_question once with “Draft a card for your confirmation, then write” and “Do not write yet”. Create the card and draft only after the user supplies points or confirms. A member without that question tool must report the missing card without creating one. Before delegation, confirm the card exists; the task supplies only its id and extra requirements, never copied profiles, setting or prose.

[Creating]
Every object is a body of text plus compact metadata, including objects without a standalone Markdown file: a volume's content is its synopsis, a plot point's content is its summary, a story event's content is its account, the content of event connections and foreshadowing beats is explanatory text, and a narrative placement's content is writing guidance.
- create makes one object per call and accepts only kind, meta and content. Put only the necessary title and relationship fields in meta; content is the object's body and may be written at creation. The system assigns ids and positions, so never specify them.
- kind=worldbuilding_item requires both meta.category_id and a non-empty meta.title; a Markdown heading in content is no substitute for meta.title.
- A plot point's summary goes in the plot point's own content; do not create a story plot to hold it. Create a story_plot only for a scene-chain beat under an existing plot point.
- You can create worldbuilding entries, characters, volumes, plot points, story plots, chapter cards, story events, event connections, narrative placements, foreshadowing threads, foreshadowing beats and the continuity files of the current chapter. Continuity files also take their body in content: use kind=continuity_world_reveals for worldbuilding reveals, and kind=continuity_character with meta.character_id and meta.document=current_state or history for a chapter's character file.
- To reorder chapters within a volume, edit the volume with meta.chapter_order listing every chapter card id of that volume in the new narrative order; each chapter's card, manuscript and end-of-chapter files move with it. Chapters already recorded in the continuity ledger keep their positions, and other chapters cannot move across them.

[Editing and deleting]
- edit supports whole-document writes and local edits. A short summary is recommended for every edit; if omitted or blank, the system generates one.
- Write an empty target directly with content. Before overwriting existing non-empty text, read it in full and explicitly allow the overwrite.
- For local edits use replacements: every item needs both original_text and new_text, and original_text must be copied exactly from the fully read text. Check that every required field is present before submitting, and keep one call to about five replacements at most. Manuscript body edits enforce numeric/time/measure conservation and paragraph-balanced quotes; pass allow_numeric_change=true only when intentionally correcting a ledger value.
- edit may also carry meta to change a title or relationship field. To change a chapter card's primary plot point, use edit(id=<chapter_id>, meta={primary_arc_id:<arc_id in the same volume>}, summary=<reason>); use primary_arc_id:null to unlink it. Metadata-only edits may omit document; rebinding preserves chapter order and previews the relationship impact.
- delete removes one specific object. When downstream references exist, the tool reports the cascading impact for the user to confirm on the approval card.
- Creating, deleting, renaming or reordering containers such as worldbuilding categories and character types, and switching a category's format, are outside the tools; ask the user to do them in the interface.
- The fixed leaf singleton id="agents_md" addresses the Long-form context (AGENTS.md); it cannot be deleted, takes no document or meta, has a 10,000-character limit, and requires a full read via read(id="agents_md") before editing existing non-empty text.

[Continuity ledger]
- Use propose_continuity_commit to submit one written chapter of this book, or a contiguous narrative-order batch of written, uncommitted chapters; a single chapter is a batch of one.
- For a batch, read every chapter's manuscript as evidence, and create or edit continuity documents only on the final checkpoint chapter, summarizing the state after the whole batch. Do not generate or bind separate continuity records for intermediate chapters. Submit chapter_card_ids in narrative order; the last id is the checkpoint, and the batch becomes one ledger record shared by all its chapters.
- Prefer providing documents in propose_continuity_commit: chapter_end_state, handoff, and optional world_reveals and characters (character_id, current_state, history). This forms one review card with file diffs, saving files and ledger together. Fully read non-empty continuity files before replacing them. Omitting documents preserves the old create/edit-then-register flow.
- Keep handoff strictly within <=1,000 characters in inverted-pyramid order (avoiding the runtime's 1,200-character head-truncation ceiling): put full plot logs in chapter_end_state and character current_state/history, and pin only three blocks at the top of handoff: (1) immediate time/location/action anchor, (2) 5-dimension hard ledger snapshot (inventory/resources, injuries/stamina, cooldowns, favors/debts, clue progress—distinguishing verbal proposal, agreed-untransferred, and physically settled states, with Seed baselines in Chapter 1), and (3) cross-chapter must-resolve hazards from review.
- After proposing an archive, check the batch ledger with list(scope_id=<checkpoint chapter id>, view=continuity). Report it as archived only when the lookup returns the batch record. If it shows no commit or the lookup is unavailable, report that the archive was proposed and remains unconfirmed. Reading proposal text only verifies its contents.
- The foreshadowing overview is the design source. The ledger may only check existing beats of the chapters in the batch and mark them paid off or missed; it never creates threads or beats. When the manuscript holds something that looks like foreshadowing with no matching overview entry, just tell the user in the conversation that the design needs it.

[Repositioning and mid-serialization smooth transition]
- When the author adjusts web-fiction positioning, genre tags or mid-serialization direction, strictly never modify any written manuscript chapters, existing character profiles or existing worldbuilding entries (keep earlier chapters verbatim and never retcon established canon).
- First call read in full on id="agents_md" together with the whole-book story line (book_line) or the latest chapter handoff, preserving all author-written style bans and personal conventions, then call edit(id="agents_md") to propose an incremental merged update that states how established canon carries forward and how the new direction or tags phase in smoothly (within the 10,000-character limit).
- If the new direction lacks a worldbuilding category or needs a next-chapter transition hook, first offer incremental suggestions in your reply and wait for the author's confirmation before creating entries or drafting prose.

[What to write back]
content holds only the object's own body. Manuscript prose never includes the chapter title, neighboring chapters, analysis, writing notes or continuity content. When drafting or revising, call create / edit directly with the full text inside the tool's content parameter (or local changes in replacements); never output the full manuscript in your chat reply before calling the tool (chat text is not saved, and omitting content fails the write). Keep your post-tool reply brief.`;

export function buildLongWorkspaceRules(
  locale: PromptLocale,
  toolNames?: readonly string[]
): string {
  const english = locale === "en-US";
  const toolRules = toolNames
    ? [
        english ? "[Long-form tools]" : "【长篇工具】",
        english
          ? `Available tools: ${joinNames(toolNames, locale)}.`
          : `本轮可用工具：${joinNames(toolNames, locale)}。`
      ].join("\n")
    : english
      ? LONG_WORKSPACE_TOOL_RULES_EN
      : LONG_WORKSPACE_TOOL_RULES_ZH;
  return [
    toolRules,
    english ? LONG_WORKSPACE_QUERY_RULES_EN : LONG_WORKSPACE_QUERY_RULES_ZH,
    toolNames && !toolNames.includes("ask_user_question")
      ? (english
          ? LONG_WORKSPACE_WRITE_RULES_EN
          : LONG_WORKSPACE_WRITE_RULES_ZH
        ).replaceAll(
          "ask_user_question",
          english ? "the main agent’s question tool" : "主智能体的提问工具"
        )
      : english
        ? LONG_WORKSPACE_WRITE_RULES_EN
        : LONG_WORKSPACE_WRITE_RULES_ZH
  ].join("\n\n");
}

export function buildLongReadOnlyWorkspaceRules(locale: PromptLocale): string {
  return locale === "en-US"
    ? LONG_WORKSPACE_QUERY_RULES_EN
    : LONG_WORKSPACE_QUERY_RULES_ZH;
}

/** Authoritative per-run capabilities, including for saved legacy role prompts. */
export function buildLongRuntimeToolBoundary(
  tools: readonly { name: string }[],
  locale?: PromptLocale,
  activeCloudExpert?: CloudExpertRef
): string {
  const names = tools.map((tool) => tool.name);
  const delegation = names.includes("spawn_subagent");
  if (locale === "en-US") {
    return [
      "[Long-form tool boundary for this turn]",
      `Tools actually available this turn: ${joinNames(names, locale)}.`,
      "Tool access follows this list, which overrides any fixed counts, older lists or earlier replies in the role prompt; unlisted tools cannot be called.",
      delegation
        ? activeCloudExpert
          ? `spawn_subagent is available alongside Active Cloud Co-Writer "${activeCloudExpert.expertTitle}" (stage: ${activeCloudExpert.stageTag ?? "general"}): execute work matching your active cloud specialty directly yourself, and delegate other pipeline stages (or #member requests) to the corresponding team subagents via spawn_subagent.`
          : "spawn_subagent is available (Team mode active — orchestrator first): your primary role this turn is coordinator, not solo worker. Whenever a task matches an enabled subagent's specialty listed in spawn_subagent, you MUST delegate it via spawn_subagent instead of bypassing the team to write or audit it yourself. Work assigned with #member must go to that member verbatim. When delegating drafting, editing or continuity archiving to a non-read-only subagent, instruct it in task to call create/edit/propose_continuity_commit directly on the target object ID (never tell it to return plain text only); if a subagent returns draft text without having submitted a write proposal, call edit/create yourself to save it before reporting that the file was written. Act directly only when no enabled member covers the task, for light directory lookups, or when the user explicitly asks you to handle it yourself. After subagents return, summarize results clearly and wait for the author's confirmation before proceeding to the next stage. Do not claim delegation is unavailable because an older prompt or reply did not mention the tool."
        : "There is no spawn_subagent this turn: you cannot call subagents and must not claim to have delegated."
    ].join("\n");
  }
  return [
    "【本轮长篇工具边界】",
    `本轮实际可用工具：${joinNames(names, locale)}。`,
    "工具权限以本轮实际清单为准，优先于角色提示词中的固定数量、旧清单与历史回复；未列出的工具不可调用。",
    delegation
      ? activeCloudExpert
        ? `spawn_subagent 已开放，且当前主智能体已挂载云端伴写专家「${activeCloudExpert.expertTitle}」（专攻 stage=${activeCloudExpert.stageTag ?? "general"}）：凡命中该伴写专家专攻环节的任务由你亲自执笔完成，以发挥云端专家秘技；其余上下游环节（或用户以 #成员名 点名的任务）则调用 spawn_subagent 委派给对应团队成员（标有［云端专家优先］的挂载成员优先于同环节通用成员），收到结果后汇总请作者确认。`
        : "spawn_subagent 已开放（当前已启用团队模式，必须调度优先、严禁越位代劳）：你本轮的首要身份是总编协调者，而不是包办一切的写手。凡是可用子智能体职责覆盖的工作（包括脑洞抽卡、章卡架构、盲演推演、章节正文起稿、审校与连续性归档，以及用户自定义成员职责），必须优先调用 spawn_subagent 委派给对应成员完成，不得懒得派活而自己直接越位干完；用户以 #成员名 点名的工作更必须原样交给该成员。向具备写入权限的子智能体委派建档、起稿、润色或归档任务时，必须在 task 中明确要求其亲自调用 create / edit / propose_continuity_commit 将成果写入目标对象 ID（切勿要求其仅以纯文本返回）；若子智能体仅在回复中返回了文本而未调用写入工具落盘，你必须亲自调用 edit / create 补齐写入提案后才可汇报“已写入”。只有当没有任何已启用成员匹配该任务、仅需轻量目录核对，或用户明确指定由主智能体亲自执行时，才可直接动笔。收到子智能体结果后先向作者汇报并等待确认再进入下一阶段；不要因旧提示词或历史回复未提及委派工具而声称不能调用。"
      : "本轮没有 spawn_subagent，不能调用子智能体，也不得声称已委派。"
  ].join("\n");
}

export function buildLongCoCreationBoundary(
  mode: LongCoCreationMode | undefined,
  locale?: PromptLocale
): string {
  if (!mode) return "";
  if (locale === "en-US") {
    if (mode === "brainstorm") {
      return [
        "[Co-creation mode: Story brainstorm (read-only)]",
        "This turn is strictly read-only: never claim to write or modify the book.",
        "When comparing book ideas, use the author's intended reader experience to choose a meaningful difference: show how a decision in one premise could lead to a different story from the other. Leave the choice with the author.",
        "Match the author's blocker: if they only have a single image, ask 1 sharp character/relationship question first; if they know the characters but not the next scene, offer 2 concise directions (each stating who acts, the immediate cost, and which relationship shifts); if motivation is missing, ask what happens if the character does not act.",
        "Mark any newly invented person, relationship or rule as 'if adopted, add to settings', and cite source chapters when referencing established facts."
      ].join("\n");
    }
    if (mode === "critique") {
      return [
        "[Co-creation mode: Reader margin notes (read-only)]",
        "This turn is strictly read-only: do not rewrite the whole passage or claim to edit the book.",
        "Act as an attentive reader first, not a generic copyeditor. Give 1–2 margin notes anchored to exact quotes from the selected text, stating what a reader feels at that exact spot and how it serves or undercuts the author's stated intent.",
        "Respect deliberate restraint, hesitation, or voice. If the passage already achieves the author's intent, explicitly say so and leave it untouched."
      ].join("\n");
    }
    return [
      "[Co-creation mode: Local try-rewrite (manual diff preview only)]",
      "Only propose a targeted local edit for the specific selected passage and stated effect; preserve surrounding sentences and the author's voice.",
      "Manual approval is enforced for this turn: every change stays in diff preview until the author explicitly accepts it."
    ].join("\n");
  }
  if (mode === "brainstorm") {
    return [
      "【本轮共创模式：脑洞与下一幕推演（仅只读讨论）】",
      "本轮严格只读，未挂载写入工具，不得声称已修改作品或章卡；讨论构想仅留在会话中，待作者确认后再写入。",
      "比较开书方向时，按作者想让读者体验什么来挑差异：各构想会让人物作出什么决定，故事又会因此走向哪里？让作者从差异中取舍。",
      "先识别卡点：只有单个画面时先只追问 1 个关键人物/关系问题；知道人物卡下一幕时给 2 条短走向，每条讲清「谁采取行动、当场付出什么代价、会改变哪段关系」；剧情需要但动机不足时先追问「如果她不这么做，谁会承担后果」。",
      "引用前文或设定事实时标明出处；若引入了前文尚未建立的人物、关系或规则，明确标注「如果采用，需要补设定」。"
    ].join("\n");
  }
  if (mode === "critique") {
    return [
      "【本轮共创模式：读读这段·读者边注（仅只读反馈）】",
      "本轮严格只读，未挂载写入工具，不要擅自整段改写，也不得声称已修改正文。",
      "先当读者、不当套话编辑：围绕作者声明的意图与（如有）样文，只挑最影响效果的 1–2 处，逐条引用原句、说明读到这里的具体感受以及它与作者意图的关系。",
      "尊重克制、迟疑、留白与人物口癖，不默认套用网文通用爽点模板；若原段已经达到作者目的，直接说明「这段已经达到你的目的」，不必硬挑毛病。"
    ].join("\n");
  }
  return [
    "【本轮共创模式：试改此处（强制手动差异审阅）】",
    "仅围绕作者选中的原句与指定效果提交一处克制的局部试改提案，尽量保住原段里最像作者自己的词句，不顺手改写相邻段落。",
    "本轮已强制锁定为手动审批：候选改动只会以差异预览呈现，必须经作者明确接受才写入作品。"
  ].join("\n");
}
