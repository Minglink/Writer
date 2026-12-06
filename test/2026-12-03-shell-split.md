# 壳内容路由拆分验证（2026-12-03）

## 目标与成功标准

- 按 `design/shell-split.md` 桥接图抽内容路由：`LongWorkspaceModule` / `WritingWorkspaceModule` 移入 `WorkspaceContent.vue`，整包对象（`Pick<ReturnType<...>>`）注入。
- typecheck、eslint、性能断言、构建预算、开发版实机各通过；行为不变。

## 环境

- 本机 Windows，分支 `main`，`pnpm dev` 开发版 + 桌面截图；预算以 `pnpm build && pnpm smoke:renderer` 为准。

## 步骤与命令

- 建 `components/WorkspaceContent.vue`（270 行），壳 8 处协调器块后加消费包、模板两块换 `<WorkspaceContent/>`。
- `WritingWorkspaceModule.vue` 导出 `WritingEditorViewModel` 供子组件复用。
- `pnpm exec prettier --write`（3 文件）、`pnpm exec eslint`、`pnpm typecheck`（含 `vue-tsc` 复验）。
- `pnpm exec vitest run App.performance.test.ts`、`pnpm build`、`pnpm smoke:renderer`。
- `pnpm dev`：首屏空状态（经新子组件渲染 `WritingWorkspaceModule`）与脑洞工坊页截图，存档 `test/2026-12-03-shell-split/`。

## 结果

- 壳 2767 行（≤2800 性能断言通过），子组件 270 行；typecheck/eslint 0 问题。
- 构建预算通过：app-ready 1,274,517 B（49.1% 低于基线，+6.7KB 为子组件绑定开销）、应用 JS 1,226,695 B（余量约 8KB）、语言数据 833,596 B。
- 开发版首屏"尚未打开书籍"正常；脑洞工坊页最大化窗口正常渲染。

## 未覆盖与后续

- 打开真实长篇/短篇书的端到端点击未做（侧栏书目点开路径绕），长篇内容区仅靠类型与编译验证。
- 步骤 3 对话框层仍待办（同桥接法）；真实模型生成端到端未验（缺密钥）。
