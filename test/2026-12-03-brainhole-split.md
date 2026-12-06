# 脑洞工坊拆分验证（2026-12-03）

## 目标与成功标准

- 脑洞工坊按故事工坊同法拆分：文案入 `messages.ts`（`brainholeCopy(locale)`）、逻辑入 `useBrainholeStudio.ts`（含原缺失的 `onBeforeUnmount` 清理，修任务订阅泄漏），页面脚本只剩接线。
- 页面行为不变：模式、chips、生成、保存短篇经 `onBookSaved` 回调保持原 `refreshCatalog` 顺序。
- typecheck、eslint、构建预算、开发版实机各通过。

## 环境

- 本机 Windows，分支 `main`，`pnpm dev` 开发版 + 桌面截图；预算以 `pnpm build && pnpm smoke:renderer` 为准。

## 步骤与命令

- `node .scratch/brainhole-splice.mjs` 替换页面 `<script setup>`（执行后删除脚本）。
- `pnpm exec prettier --write apps/desktop/src/renderer/src/extras/brainhole-studio/`
- `pnpm exec eslint apps/desktop/src/renderer/src/extras/brainhole-studio/`（0 问题）
- `pnpm typecheck`
- `pnpm build` + `pnpm smoke:renderer`
- `pnpm dev`，更多功能 → 脑洞工坊，截图存档 `test/2026-12-03-brainhole-split/01-brainhole.png`

## 结果

- 页面 375 行（拆分前约 700+），composable 366 行，文案 55 行；故事工坊同步保持约 817 行。
- typecheck 通过；eslint 0 问题；构建预算通过：app-ready 1,267,815 B（49.4% 低于基线）、应用 JS 1,219,993 B、语言数据 833,596 B。
- 开发版首屏"尚未打开书籍"正常；脑洞工坊页标题、页签、chips、输入区、模型设置均正常渲染，无启动崩溃。
- 脑洞页无渲染单测（`rg` 确认），未跑 `pnpm verify` 全量。

## 未覆盖与后续

- 生成/保存短篇的真实模型端到端未验（缺密钥）；`onBeforeUnmount` 清理仅代码审阅 + 页面可正常挂载，未做挂载-卸载-重进的订阅计数断言。
- 后续同法可选：剧场/仿写/体检均在 600–660 行内、已有 store 拆分，无巨石，暂不动。
