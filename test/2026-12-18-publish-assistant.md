# 平台发布助手（一期 + 二期，桌面端与手机端）验收报告

- **日期**：2026-12-18
- **结论**：通过

## 覆盖范围

1. **桌面端（`Writer`）**：
   - 契约与进程边界：`packages/contracts/src/publish-assistant.ts`、`apps/desktop/src/preload/publish-assistant-api.ts`、`apps/desktop/src/extras/publish-assistant/`。
   - 内置 5 大平台规则（番茄小说 / 七猫中文网 / 起点作家专区 / 晋江文学城 / 纵横中文网）+ 自定义站点规则 CRUD + 实时页面选择器探测（`inspect-portal`）+ JSON 导出。
   - Markdown 净化与段首双全角缩进、字数与引号闭合预检、多时段跨日防乱序定时排期、可见持久化 `BrowserWindow` 防风控串行填充（遇登录/滑块/弹窗立即暂停交由作者处理）、SHA-256 原子发布台账。
2. **手机端（`Writer手机版本`）**：
   - `src/core/publish-assistant.ts` + `src/ui/PublishAssistantPanel.tsx` 接入工坊「平台发布」标签页，支持 5 大内置平台 + 自定义站点、Markdown 净化与定时排期、一键复制标题/正文/批量发布包、跳转作家后台与本地发布台账。

## 验证结果

- 桌面端 `pnpm format:check`、`pnpm lint`（`eslint` + `lint:boundary` + `lint:i18n`）、`pnpm typecheck`：全部通过。
- 桌面端 `pnpm build`：`Renderer application JS` 1,220,086 B（预算 ≤ 1,235,000 B），`Renderer language data` 834,368 B（零增量，预算 ≤ 845,000 B），通过。
- 桌面端全量 `pnpm test`：1,141 / 1,141 测试文件、7,532 项测试全部通过（含 `publish-assistant.test.ts`、`more-features-settings.test.ts`、`sidebarMoreFeatures.test.ts`、`App.performance.test.ts`）。
- 桌面端 `pnpm smoke`（`electron-smoke.mjs`）：通过。
- 手机端 `pnpm typecheck` + `pnpm test`：0 错误，8 / 8 测试文件、53 项测试全部通过（含 `publish-assistant.test.ts`）。
- 实机截图验收（`test/2026-12-18-publish-assistant/`）：通过 Electron 隐藏窗口实拍发现并修复了 Vue Proxy 跨 IPC 克隆异常与主按钮文字对比度，复拍 1200×800 与 1000×680 全部正常。

## 未覆盖

- 真实平台账号线上登录与提交（需作者本人在可见窗口内自行登录操作，无测试凭据）。
