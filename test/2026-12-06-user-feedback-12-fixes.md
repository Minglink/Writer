# 2026-12-06 用户反馈 11 项问题与目录创建缺陷全闭环验收

## 目标与成功标准
1. 修复分析页模型下拉裁切/透底、Zod 原始英文报错、脑洞工坊数量=1 锁死与会话滚动不跟随最新消息。
2. 仿写工坊下线冲突连写，新增 200–400 字黄金导语转短篇扩写；创作空间上线「目标任务」两阶段写文流水线。
3. 人物剧场解除 2000 字截断与 `AGENTS.md` 误带入，兼容短篇文本人物、按需只读工具与受控提交防 JSON 外泄。
4. 图谱与大纲升级双层真实网状拓扑、五层雪花突触树、修改标记回传主智能体及团队角色边界无损适配器。
5. 专家市场上线 9 套分题材成套团队预设与内置团队无损克隆入团；修复 `acceptDraftSectionCreation` 报错吞噬、幂等死锁与快照滞后。

## 环境
- Windows x64 / Node.js / Electron 桌面端（`0.2.0`），隔离 `userData` 与占位模型端点 `https://api.example.test/v1`。

## 步骤与命令
1. `pnpm typecheck`、`pnpm lint:boundary`、`node tools/check-i18n.mjs`、`pnpm exec eslint`、`pnpm exec prettier --check`。
2. 25 个相关测试文件（含 `zod-error-map`、滚动跟随、受控提交工具、三工坊、流水线、图谱雪花适配、9 套团队预设与目录创建磁盘事务）Vitest 回归。
3. `pnpm --filter @writer/desktop build && node tools/check-renderer-build.mjs` 与 `analysis-page-probe.mjs style`。
4. Electron 无头双缓冲探针实机走查 10 视图（浅色 `1280×840` + 深色 `1000×680`）并执行 `pnpm pack:win --skip-verify`。

## 结果
- 类型、边界、多语言、ESLint/Prettier 及 25 个测试文件（103 项用例）全部通过。
- 首屏构建预算通过：应用 JS `1,232,614 B`（上限 `1,235,000 B`），语言数据 `834,194 B`（上限 `845,000 B`）。
- 10 张实机截图验收通过（`consoleErrors: []`）：模型下拉完整展开 `337×164`、人物剧场加载 >2000 字尾部设定与真实主线世界观、图谱修改回传自动展开右侧共创栏、目标任务弹层与深浅色专家市场成套团队预设布局无裁切。

## 未覆盖与后续
- 真实付费云端大模型在线多章长跑取决于用户本机配置的真实 API Key / 订阅配额；受控工具归一化与 Faux 跨进程链路已全覆盖。
