# 2026-12-17 全仓健康修复与手机版深度优化验收报告

## 目标与成功标准

- 修复桌面端本地与 CI 发布环境变量割裂：同一安装包同时具备 `Google Gemini CLI` 内置 OAuth 客户端与在线「专家市场」。
- 降低桌面端首屏 `Renderer application JS` 体积，拉大 `1,235,000 B` 预算安全余量。
- 补齐 `subscriptions.account_trashed` 中英双语文案映射与桌面/手机双仓 `v0.2.6` 文档同步。
- 官网与专家市场（`apps/expert-market`）默认版本升级至 `0.2.6`，新增 `androidUrl`（Android APK 下载入口）与旧库平滑迁移。
- 手机版（`Writer手机版本`）完成 `FlatList` 虚拟列表、全书字数引用缓存、中文网文快捷标点与缩进栏、上/下篇切章及 AI 停止/超时/防串书竞态锁，双端编译打包与截图验收通过。

## 环境

- Windows 11 x64（`Node.js v24.19.0`、Electron `42.5.0`、JDK 21、Android Gradle `9.4.1`）
- 仓库：`c:/Users/Administrator/Desktop/Writer`（`0.2.6`）与 `C:/Users/Administrator/Desktop/Writer手机版本`（`0.2.6`）

## 步骤与命令

- 桌面端：`pnpm vitest run ...`、`pnpm lint`（`eslint` + `lint:boundary` + `lint:i18n`）、`pnpm typecheck`、`pnpm format:check`、`pnpm pack:win --skip-verify`，静默覆盖升级 `Programs\Writer\Writer.exe` 并运行 CDP 实机验收探针。
- 专家市场：`pnpm --filter @writer/expert-market typecheck`、`test`（24 项含 `0.2.0 → 0.2.6` SQLite 平滑升级测试）、`build`。
- 手机版：`npm run typecheck`、`npm test`（49 项）、`npx expo export --platform web`、`npm run build:apk` 及 `390×844`（浅/深色/目录筛选）与 `320×693` 紧凑视口零溢出截图。

## 结果

- **桌面端打包与实机升级通过**：首屏 `Renderer application JS` 由 `1,233,934 B` 降至 `1,219,074 B`（释放 `14,860 B`，余量扩至 `15,926 B`）；`Writer-0.2.6-win-x64.exe`（`107,120,117 B`）通过 42 项模块完整性与首次启动/重开冒烟；本机 `Writer.exe` 已升级至 `0.2.6`（`app.asar` 哈希一致），实机同时打开「专家市场」在线列表与 `Google Gemini CLI` OAuth 登录弹窗无报错。
- **官网与专家市场通过**：`v0.2.6` Windows x64 与 Android APK 双下载入口、`0.2.0` 旧库保下载计数平滑升级及 24 项测试全部通过。
- **手机版构建与交互验收通过**：49 项单测全过，`Writer-0.2.6-android.apk`（`38,632,953 B` / `36.84 MB`）签名构建成功；书页快捷标点栏、上/下篇切章、虚拟目录即时筛选与 `320px` 紧凑视口无横向溢出全部核验通过。
- 完整截图归档于 `test/2026-12-17-project-health-and-mobile-opt/`。

## 未覆盖与后续

- 线上生产服务器尚未执行 `pnpm --filter @writer/expert-market deploy` 推送，GitHub 远端未执行提交或新版本发版（待用户确认后执行）。
- Android APK 已完成真机包体 R8 编译签名与移动视口交互验收，本次未在实体 Android 手机上手动连接 USB 复测。
