# WorkspaceShell 拆分设计（状态：步骤 2、3 已落地）

现状（2026-12-03 复核）：壳已不是 436KB 巨石。`WorkspaceShell.vue` 约 99KB / 2770 行（脚本 2407 + 模板 363），脚本主体是 60 个已抽出的协调器组合（`composables/use*Coordinator.ts`），`App.performance.test.ts` 强制壳 ≤2800 行且各协调器必须存在、被搬走的函数不得回流。模板 363 行不是瓶颈，协调器初始化才是；模板抽取只能省几十行壳行数，不降首屏 chunk。

结论：剩余工作是模板内容路由与对话框层的整包桥接抽取（设计步骤 2、3），不再拆脚本。

## 桥接图（已补，2026-12-03）

抽出的内容组件不收 40+ 零散标量 props（此前按标量 `Handler` 抽取时与子组件 emit 类型撞线回退）。改为整包对象注入，类型即协调器返回类型：

| prop | 类型 | 覆盖（模板里实际用到的成员） |
| --- | --- | --- |
| `longStoreRefs` | `ReturnType<typeof storeToRefs<...>>`（`longWorkspaceStore`） | activeLongBookSummary / workspaceIndex / selection / refreshStatus / contextReady / sendPreflightPending / workspaceLoading |
| `longWorkspacePresentation` | `ReturnType<typeof useLongWorkspacePresentationCoordinator>` | activeLongAgentProfile / longEditorLocked / longEditorLockedReason |
| `longProposalRuntime` | `ReturnType<typeof useLongProposalRuntimeCoordinator>` | activeConversationProposalItems / approveProposal / rejectProposal / retryProposalPreview / locateAcceptedProposal |
| `longWorkspaceSession` | `ReturnType<typeof useLongWorkspaceSessionCoordinator>` | selectCharacterTab / selectPlotPointTab / handleFileContextChange / handleDocumentSaved / retryActiveRefresh |
| `longConversation` | `ReturnType<typeof useLongConversationCoordinator>` | activeConversation / available{Skill,Material}References / newConversation / selectConversation / sendLongMessage / stopGeneration / updateDraft / useSuggestion / selectModel / selectThinking / selectTemperature / selectApprovalMode / selectAgentTeamMode |
| `longStructure` | `ReturnType<typeof useLazyLongStructureTransactionsCoordinator>` | renameLongCharacter / renameLongStructureTitle / openLong{Character,WorldbuildingItem,Volume,PlotPoint}Create / saveLong{VolumeOutline,PlotPointContent} / {handle,preview}ActiveLongStructureMutation / previewActiveLongNavigationStructure / deleteActiveLongNavigationStructure |
| `proposalCoordinator` | `ReturnType<typeof useLazyProposalCoordinator>` | reviewAgentEdit / reviewLongAgentEdit / discardAgentEdit |
| 短篇对应包 | `useShortConversationCoordinator` 等（同理） | activeConversation / 编辑器视图模型 / 会话操作 |
| 壳本地值 | 标量 props + emits | activeFeature / leftCollapsed / rightCollapsed（`update:*`）/ generalSettings / editorAutoSaveEnabled / hasDesktopRuntime / navigateToApprovalTarget / locateAcceptedEditProposal（壳本地函数） |

规则：

- 壳里 8 处协调器调用后各加一行消费包对象字面量（只含子组件用到的成员），子组件 prop 类型为 `Pick<ReturnType<...>, 消费成员>`；`longStoreRefs`、`longWorkspacePresentation`、`featureHost` 直接整包传递。成员名用协调器返回对象的原名（壳别名如 `activeConversation: activeLongConversation` 在消费包里显式映射）。
- 落地结果（2026-12-03）：`WorkspaceContent.vue` 270 行，壳 2767 行（≤2800 性能断言通过）；app-ready +6.7KB（子组件 render 绑定开销），预算仍过：1,274,517 B / 应用 JS 1,226,695 B（余量约 8KB）。
- 嵌套 ref 在子组件模板里写 `.value`（只有 setup 顶层 ref 才自动解包）。
- 壳里保留 destructuring 不变，仅把 5 处协调器调用改为"先存对象、再解构"，行为-neutral。
- 类型门：`pnpm typecheck`；噪音只看退出码与错误行。

## 目标与成功标准

- 壳行数 ≤2800（内容路由已移出约 110 行，消费包新增约 105 行净近零）；app-ready 增量在预算内（+6.7KB，仍 ≥49% 低于基线）。
- 首屏（空状态）仍走 Writing 内容同步渲染，不为减负延迟首屏。
- 行为不变：设置、对话框、调试入口、聊天浮层与跨书状态不丢。

## 边界

- `WorkspaceFrame`（壳）：侧栏、菜单、Toast、设置页入口、布局与分栏；永远首屏。
- `WorkspaceContent`：内容区路由（长篇工作台 / 短篇工作台）与功能页内嵌；按上表桥接对象消费。
- 共享状态（由 Frame 提供、Content 消费）：通用设置、窗口 API、资源树、对话与进度端口、布局偏好。经整包对象传递，避免新造全局单例与 150 字段标量上下文。

## 步骤

1. 建稳定性基线：预算、性能测试与界面截图全部通过。（已完成基线：app-ready 1,267,815 B，见 `test/2026-12-03-brainhole-split.md`）
2. 抽内容路由：已落地。`LongWorkspaceModule` / `WritingWorkspaceModule` 选择与布局参数抽成 `WorkspaceContent.vue`（270 行），按桥接表整包注入；`WritingEditorViewModel` 从 `WritingWorkspaceModule.vue` 导出复用。`App.performance.test.ts` 仍通过。
3. 抽对话框层：已落地。`WorkspaceDialogLayer`（约 90 行模板绑定）随 Content 迁移进 `WorkspaceContent.vue`（现 486 行），新增 7 个消费包（`catalogPersistence` / `catalogLibraryTransactions` / `longBookLifecycle` / `shortWorkspaceStructure` / `settingsFeature` / `creativeBook` / `ledgerDeletion`）+ `workspaceDialogModule` 整包（Ref 解包后传递）+ 5 个 ref 直写改 `update:*` 空值 emits。壳 2759 行（≤2800 性能断言通过）；app-ready 1,279,982 B（+5.5KB，子组件绑定开销累计），预算仍过，但应用 JS 余量仅剩约 2.8KB——后续新功能需先减负或涨预算。
4. 更新性能断言到新边界；复测长篇与短篇的真实打开路径。

## 风险

- 协调器依赖多，拆分时易丢事件或跨书状态；每步先跑 `pnpm typecheck` 与 `App.performance.test.ts`。
- 首屏空状态必须仍走 Content 同步渲染（WritingWorkspaceModule 即空状态），不能为减负而延迟首屏。
