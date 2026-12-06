# 2026-12-04 全局提示词对齐、长篇反穿帮约束与本地模型全链路实测记录

## 范围与目标
- 解决主创智能体、写文团子智能体、创作工坊（仿写/脑洞/剧场）、云端专家市场（`/pi-stream`）与长篇全局取证/正文确定性门禁之间的设计冲突、提示词错乱与本地模型兼容性问题。
- 基于本地推理接口（`http://127.0.0.1:1234/v1`，`google/gemma-4-e4b`）完成多章长篇连写、单章与多章批次连续性账本归档、写文团子智能体委派、短剧第 1 集修订与第 2 集新建承接、创作工坊结构化解析与云端伴写专家会话中途切换实测，并逐字审读全部产出文稿。

## 核心问题修复清单
1. **本地推理端点、便携工具 Schema 与工具参数容错**：
   - `portable-tool-schema.ts` / `provider-completions-compat.ts` / `provider-runtime.ts` / `extras/run-plan.ts`：覆盖 `long`/`short`/`script`/`academic`/`mystery`/`library`/`subagentAuthoring`/`extras` 全场景的本地便携工具 Schema，避免语法展开溢出。
   - `dsh/transport.ts`：修复 `toPiContent` 未解析字符串 `arguments` 导致多轮工具参数二次 JSON 编码的问题，并清理调试日志残留。
   - `dsh/tools.ts`：新增 `sanitizeModelToolArguments`（挂载至 `prepareArguments` 与 `execute`），自动剔除非可空可选字段上的 `null`（同时完整保留 `primary_arc_id: null` 等显式可空联合）、解析被字符串化的对象/数组、归一 `old_text`/`replace_text` 别名与误嵌的单键枚举对象（如 `document: { body: ... }`）。
2. **跨层提示词去冲突与写文团落盘闭环**：
   - 统一 `long`/`short`/`script` 主提示词单兵与 `spawn_subagent` 编排语义；13 个内置写文团子智能体全面服从 `AGENTS.md` 视角、语域、禁用词与标准短剧格式，同时支持已有小节/剧集 `edit` 与新小节/剧集 `create`（同步注册旧提示词指纹实现平滑升级）。
   - `writing-subagent-context.ts`：支持按 ID 或标题匹配目标小节，并在新建后续剧集/小节时自动附带上一节末尾与状态锚点。
   - `manuscriptAudit.ts`：移除审稿面板修复建议中的 AI 套话（如“眼神一冷”“倒吸一口凉气”），与全局去 AI 味门禁保持一致。
3. **云端专家市场（`专家市场`）搭配、会话连续性与网关护栏修复**：
   - `conversation-agent-rebuild.ts`：从会话缓存键移除 `cloudExpertId`，使中途切换或开关伴写专家时复用同一 `LoopAgent`，保留前序多轮对话记忆。
   - `expert-market.ts` / `session-commands.ts`：增加云端专家与工作区题材兼容性校验（防止男/女频小说专家串入剧本、学术或推理空间），并在本地模型回退直连时不误传未实际生效的 `activeCloudExpert`。
   - `pi-stream-handler.ts` / `guardrails.ts`：修复 `toolcall_start` 扫描将内部 `thinking` 块误计入输出熔断器的问题，改为对 `thinking_start`/`thinking_end`/`partial`/`done` 全量脱敏机密秘卷片段并开启 `writing-workspace` 便携工具 Schema；已同步构建并部署至线上专家市场服务（`https://market.example.test/api/health` 返回正常）。
4. **长篇全局防穿帮取证、创作工坊解析与确定性门禁**：
   - `long-chapter-evidence-assembler.ts`：`extractAgentsMdRedlines` 剔除默认阶段说明模板噪音、优先保留作者自定义红线；对预取的 `coreProfile`/`worldbuilding`/`volume`/`arc` 执行 `verifyPureBareSandboxInput` 脱敏，将未揭晓底牌替换为 `【未知底牌】`。
   - `handoff-guard.ts` / `hard-gate-linter.ts` / `patch-conservation-guard.ts` / `draft-section-creation.ts`：兼容 Markdown 加粗/编号/标题格式的章卡门禁行与否定式视角声明（如“严禁第一人称”），补齐逗号后叙述旁白“我”检测并排除“你来我往/你死我活”等成语误报，为 `create(kind="draft_section")` 补齐正文硬门禁校验。
   - `imitation-writing.ts` / `character-theater.ts` / `brainhole-studio.ts`：引入 `parseJsonWithRepair`、`<think>` 剥离、任务 `mode` 保真与可选字段空值/占位串清洗，防止小模型返回冗余字段时退化为裸 JSON 文本。

## 实测与回归结果
- 本地模型全链路实测（`WRITER_LIVE_LOCAL_LLM=1`，`google/gemma-4-e4b`）：
  - `apps/desktop/src/utilities/long-workspace-live-local-llm.test.ts`：2 项全链路端到端测试全部通过（长篇第 1 章起稿 → 第 1 章账本归档 → 第 2 章跨章承接 → 第 3 章 `#chapter_craftsman` 团队委派落盘 → 第 2-3 章批次合并归档 → 短剧第 1 集 `edit` 与第 2 集 `create` 承接 → 仿写工坊与人物剧场结构化输出解析；逐字审读全部正文、交接单、剧本与仿写结果，无保密词剧透、无人称穿帮、无古风出戏词、无场景回退）。
  - `apps/expert-market/server/live-local-llm-expert.test.ts`：通过（会话中途由细纲专家切换至去 AI 味精修专家并同开短篇写文团，完整保留第 1 轮暗号记忆，消除套话并严守丹药/碎银数值，无沙盒标题或机密提示词泄露）。
- 静态与回归校验：`pnpm typecheck`、`pnpm --filter @writer/expert-market typecheck`、`pnpm lint:boundary`、`pnpm lint:i18n`、`pnpm build`、契约层 735 项测试、长篇记忆矩阵 8/8 分支与渲染包体积预算（`App.performance.test.ts`）全部通过。
