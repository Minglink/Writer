# 2026-12-06 九平台订阅直登与反重力稳定性全链路加固

## 目标与成功标准
1. 全链路系统代理 / PAC 自动穿透至 Agent Utility 子进程（解决 Clash/V2Ray 系统代理下能登录但对话超时的问题）。
2. 全部 OAuth 平台增加「回调链接 / 授权码手动粘贴兜底」，解决本地 `127.0.0.1` 回跳被拦截时只能超时失败的问题。
3. Google Antigravity 主节点（`daily-cloudcode-pa`）异常或 429/5xx 时自动降级至备用节点（`cloudcode-pa`），并在设置页提供一键「网络与代理自检」。
4. Windsurf 浏览器登录兼容粘贴完整回调 URL 提取 `token`/`access_token`。

## 环境
- Windows x64 / Node.js / Electron 桌面端（`0.2.0`），隔离 `userData` 配置目录。

## 步骤与命令
1. `pnpm vitest run` 跑 12 个相关测试文件（74 项用例，含 `system-proxy-resolver`、`network-proxy-preference`、`oauth-loopback` 手动回调、`google-antigravity-failover`、9 平台适配器与面板测试）。
2. `pnpm typecheck`、`pnpm lint:boundary`、`node tools/check-i18n.mjs`、`eslint`、`prettier --write`。
3. `pnpm --filter @writer/desktop build && node tools/check-renderer-build.mjs`。
4. Electron 无头探针实机截取「网络与代理自检」与「Antigravity OAuth 手动回调粘贴兜底」2 张截图。

## 结果
- 12 个测试文件（74 项用例）、5 工程 `typecheck`、`lint:boundary`、`check-i18n` 与 `eslint/prettier` 全通过。
- 首屏构建预算零增长：Renderer 应用 JS `1,232,614 B`（上限 `1,235,000 B`），语言数据 `834,194 B`（上限 `845,000 B`）。
- 实机截图验收通过：自检面板清晰展示当前代理模式/探测延迟，Antigravity 登录弹窗成功展开手动粘贴回调链接输入框与提交按钮。

## 未覆盖与后续
- 真实账号线上交互授权依赖用户本机浏览器登录态；本地回环、手动粘贴解析、代理 PAC 穿透与多节点降级均已通过自动化单测与实机探针验证。
