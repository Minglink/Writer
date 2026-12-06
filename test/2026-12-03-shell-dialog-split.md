# 壳对话框层拆分验证（2026-12-03）

## 目标与成功标准

- 按 `design/shell-split.md` 步骤 3：`WorkspaceDialogLayer` 随 Content 迁移进 `WorkspaceContent.vue`，事件回路经整包桥接保留。
- typecheck、eslint、性能断言、构建预算、开发版实机各通过；对话框打开与关闭行为不变。

## 环境

- 本机 Windows，分支 `main`，`pnpm dev` 开发版 + 桌面截图；预算以 `pnpm build && pnpm smoke:renderer` 为准。

## 步骤与命令

- 壳新增 7 个对话框消费包、`longStructure`/`resourceNavigation` 扩成员；5 个 ref 直写改 `update:*` 空值 emits。
- `WorkspaceContent.vue` 加对话框模板（复刻原绑定）+ 9 组 props/emits；`WorkspaceDialogLayer` import 随之迁移。
- `pnpm exec prettier --write`、`pnpm exec eslint`、`pnpm typecheck`（含 `vue-tsc`）。
- `pnpm exec vitest run App.performance.test.ts`、`pnpm build`、`pnpm smoke:renderer`。
- `pnpm dev`：点"新建书籍"开新建长篇对话框、点 ✕ 关闭，存档 `test/2026-12-03-shell-dialog-split/`。

## 结果

- 壳 2759 行（≤2800 性能断言通过），子组件 486 行；typecheck/eslint 0 问题。
- 构建预算通过：app-ready 1,279,982 B（48.9% 低于基线）、应用 JS 1,232,160 B（余量约 2.8KB，已很薄）、语言数据 833,596 B。
- 开发版新建对话框打开与关闭正常；首屏正常。

## 未覆盖与后续

- 50 个对话框事件只实测了打开/关闭路径，其余提交类事件仅靠类型与编译验证。
- 壳拆分三步已走完；下一步新功能前先解决 JS 预算余量（拆分绑定开销累计约 12KB）。
- 真实模型生成端到端未验（缺密钥）。
