# 应用内项目主页与社区推广入口（0.1.8 重打发布）

## 目标与成功标准

在 Writer 桌面端核心界面与文档中植入可点击的项目主页（`https://github.com/Minglink/Writer`、`Releases`、`Issues`）与 AI 技术交流论坛（`https://openorigin.link/`）入口，确保浅/深色主题、`1000×680` 大字号无溢出、中英文切换正常、点击后经由 Electron 主进程 `shell.openExternal` 拉起外部浏览器，并按授权覆盖更新 `0.1.8` 安装包与 GitHub `v0.1.8` Release。

## 环境

2026-11-30，Windows x64，Node v24.19.0，Electron 42.5.0，Writer `0.1.8`。界面探测与冒烟均在临时隔离 `userData` 目录运行，并通过 `shell.openExternal` 桩拦截核对实际触发 URL。

## 步骤与命令

- 定向检查：`pnpm exec prettier --check ...`、`pnpm exec eslint --max-warnings=0 ...`、`pnpm lint:i18n`、`pnpm lint:boundary`、`pnpm typecheck`、`pnpm build`
- 单元测试：`pnpm vitest run ProjectLinksStrip.test.ts App.performance.test.ts App.general-settings.test.ts componentLocalization.test.ts messages.test.ts AgentConversation.test.ts SubscriptionModelSettingsPanel.test.ts tools/i18n-resources.test.mjs`
- 桌面端冒烟与界面探针：`node apps/desktop/scripts/electron-smoke.mjs --i18n-only`、`pnpm smoke:conversation`、`promo-links-probe.mjs`（11 张浅/深色、紧凑大字号及英文切换截图）
- 打包与发布：清理 `apps/desktop/release/` 后运行 `pnpm pack:win --skip-verify`，生成 `latest.yml` 与 `SHA256SUMS.txt`，推送 `main`、更新 `v0.1.8` tag 与 Release 资产并校验远端 `update.json` 与附件列表。

## 结果

- 新增 `ProjectLinksStrip` 复用组件与 `WRITER_PROJECT_LINKS` 契约常量，接入侧栏左下角快捷图标与账户菜单、关于弹窗、版本更新弹窗、设置页侧栏底标、常规设置页卡片、顶部帮助菜单、对话欢迎页及聊天助手首页，并同步 `package.json`、`README.md`、`README.en.md`、`docs/USER_GUIDE.md`。
- 定向 Vitest、ESLint、Prettier、`lint:i18n`、`lint:boundary`、`typecheck` 全通过；`pnpm build` 预算通过（`Renderer application JS` `1,226,475 B`，`Renderer language data` `833,596 B`）。
- 界面探针 11 张截图（`test/2026-11-30-project-promo-links/`）0 报错、0 溢出，4 个外部链接均由 `shell.openExternal` 准确捕获；`i18n` 与 `conversation` 冒烟（39 页）通过。
- `Writer-0.1.8-win-x64.exe`（`106,869,879` 字节，SHA-256 `cdb2a20f98556956dadd304aa9e55f191b2de4621ca7ff44f3f262956b3b5d6d`）包内首次启动与重开冒烟通过，GitHub `v0.1.8` 资产与 `update.json` 已同步更新。

## 未覆盖与后续

- 本轮仅重新构建与上传 Windows x64 安装包，未构建 macOS/Linux 产物；测试与发布前未跑全量 `pnpm verify`（由 GitHub Actions Verify 覆盖）。
- 原已安装旧版 `0.1.8` 的终端因版本号同为 `0.1.8`，不会自动触发增量更新提示，需从 GitHub Releases 重新下载安装包。
