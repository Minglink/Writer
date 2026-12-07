# 反重力（Antigravity / agy CLI）与 Google Gemini CLI 登录及模型拉取实机验收

## 目标与成功标准
1. 修复发行包 `Google Gemini CLI` 点击「获取登录链接」报未启用、本机 `FileKeychain` / 系统钥匙串无法识别及 `fetchAvailableModels` `403` / `_vertex` 重复桶问题。
2. 对齐 `cockpit-tools` 与 Antigravity 2.0 / `agy` CLI，支持读取系统凭据 `gemini:antigravity`、`jetski-standalone-oauth-token`、`antigravity-oauth-token`、`Antigravity IDE` `state.vscdb` 与 `cockpit-tools` AES-256-GCM 加密账号库，并提供「粘贴凭证」入口与直连失败系统代理回退。
3. 修复导入过期令牌后未同步实时模型目录与配额、Claude 思考模式缺 `anthropic-beta`、Gemini 3 Flash 小 `maxTokens` 思考预算饥饿及前端点击「测试」时 Vue Proxy 跨 IPC `DataCloneError`。

## 环境
- Windows 10.0.26200 x64，Electron `42.5.0`，Node.js `24.19.0`，本机已登录 Antigravity 2.0（Windows 凭据管理器 `gemini:antigravity`）。
- 产物：`apps/desktop/release/Writer-0.2.1-win-x64.exe`（`107,126,394 B`）并覆盖更新 `Programs\Writer`（`app.asar` SHA-256 一致）。

## 步骤与命令
1. `pnpm vitest run apps/desktop/src/main/subscriptions apps/desktop/src/main/subscription-remote-fetch.test.ts apps/desktop/src/main/model-config-store.subscriptions.test.ts apps/desktop/src/renderer/src/components/subscriptions/SubscriptionModelSettingsPanel.test.ts packages/agent-runtime/src/subscriptions`
2. `pnpm lint:boundary`、`pnpm exec eslint <改动文件>`、`pnpm typecheck`
3. `pnpm pack:win --skip-verify` 及 `WRITER_PROBE_BUNDLED_GOOGLE_OAUTH=1 node apps/desktop/scripts/subscription-accounts-probe.mjs --packaged`
4. 覆盖更新 `Programs\Writer` 后连接真实 Google 上游执行本机扫描导入、配额/模型目录拉取与 6 款实时模型流式连通测试，截图归档至 `test/2026-12-07-antigravity-gemini-cli-live/`。

## 结果
- 92 项订阅与运行时单测（含九平台零泄密与只读安全审计）、类型检查、模块边界、九平台 18 账号打包探针与首屏零膨胀预算（应用 JS `1,232,614 B`）全部通过。
- 本机已安装 `Writer.exe` 实测：`Google Gemini CLI` 正常弹出内置 OAuth PKCE 登录框与手动粘贴入口；`Google Antigravity` 自动发现 Windows 凭据管理器账号，一键导入刷新令牌并拉回 `Ultra` 套餐（Gemini / Claude 5h 与周配额条）及 20 个实时模型；`gemini-4-neon-high`、`gemini-4-hydrogen-high`、`claude-opus-5-5-high`、`claude-sonnet-5-5-high`、`gemini-3-flash`、`gemini-3.5-flash-lite` 端到端流式调用及界面「测试」按钮绿标提示全部通过。

## 未覆盖与后续
- macOS Keychain（`security`）与 Linux `secret-tool` 读取分支仅经代码与单元测试核对，未在对应物理机实测。
