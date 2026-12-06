# 客户端「专家市场」全链路配套与服务端安全加固验收报告

## 目标与成功标准
- 修复 `apps/expert-market` 的 CORS 凭据隔离、数据库 `640` 权限、下载频控、搜索防抖，新增全协议 `/api/v1/client/experts/:id/pi-stream` 工具流与秘卷参数熔断网关并热部署生效。
- 桌面端编译期内嵌服务端地址，将「资源广场」全面升级为「专家市场」，支持 `safeStorage` 卡密加密入箱、首次调用激活保护、一键设为当前创作空间执笔专家与一键挂载写文团队，兼容 9 大登录订阅短期凭据与自定义 API Key，并守住红绿 Diff 提案与首屏体积预算。

## 环境
- Windows x64 / Node `v24.19.0` / Electron `42.5.0`；云端服务 Ubuntu 24.04 LTS + SQLite WAL（测试夹具统一使用 `https://market.example.test`）。

## 步骤与命令
1. `pnpm --filter @writer/expert-market typecheck && pnpm --filter @writer/expert-market test && pnpm --filter @writer/expert-market build` 并执行远端热部署与健康复核。
2. `pnpm vitest run`（覆盖 `expert-market-service.test.ts`、`agent-team-run-mode.test.ts`、`SkillMarketplacePage.test.ts`、`sidebarMoreFeatures.test.ts`、`App.performance.test.ts`、`subscriptions-runtime.test.ts`）。
3. `pnpm typecheck && pnpm lint:boundary && pnpm lint:i18n && pnpm exec eslint --max-warnings=0 <改动文件> && pnpm build`。
4. 运行隔离 Electron 实机探针截取 `1280×820` 与 `1000×680` 浅深双主题流程截图，并执行 `pnpm pack:win --skip-verify` 重打 `Writer-0.2.0-win-x64.exe` 覆盖安装本机。

## 结果
- 服务端 `3` 组套件 `7` 项集成测试与客户端 `6` 组套件 `49` 项单测全部通过；`typecheck`、`eslint`、`lint:boundary`、`lint:i18n` 零报错。
- 构建预算通过：`application JS = 1,221,589 B`（`< 1,235,000 B`），语言包 `834,194 B`（`< 845,000 B`），`MarketplacePage` 独立懒加载分包 `23.93 kB`。
- 实机截图（归档于 `test/2026-12-04-client-expert-market/`）验证侧边栏「专家市场」开箱直连在线、前后对照样章、深色卡密保管箱及 `1000×680` 防抖检索无裁切溢出。

## 未覆盖与后续
- 线上受图形验证码保护的网页端注册/后台写操作未绕过自动化执行；待绑定正式域名与 TLS 证书后，只需更新 `.env` 为 `https://` 地址即可平滑切换加密传输。
