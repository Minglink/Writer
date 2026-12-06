# 官网与专家市场去虚拟数据及真实包体对齐验证记录

## 目标与成功标准

1. **移除全部虚拟演示与占位数据**：默认生产库不注入 `usr_official_curator` 系统示范号与 3 席示范专家及虚构计数；独立站长账号 `usr_webmaster_root` 不计入「注册作家账户」且不混入「全站作家账户名录」；线上库保留真实站长、3 位真实注册作家账号与活跃会话。
2. **对齐真实版本志与下载闭环**：移除未发版的 `0.1.9` 及虚构下载数，对齐 `0.2.0` 真实包体（`106,995,420` 字节，SHA-256 `2fca16c0ddcba9d4d99410d8b2b141b8b0d57264de5d2e561466b1304e988ebf`，`/downloads/` 托管）与 GitHub Releases `0.1.8`～`0.1.0` 真实校验和；编辑历史版本保留原始 `publishedAt`；前端点击同步触发附件下载避免弹窗拦截；畸形 URI 编码返回 `400/404`。
3. **清零空态与多端提示**：修复 14 日趋势图 `0` 次假底柱、后台发版预填值、沙盒假样稿、审计列表与桌面端 `ExpertMarketPanel` 无筛选空态文案；清理本地残留预览进程与旧 `data/expert-market.db*`。

## 环境

Windows 本地 Node.js `v24.19.0`、Electron `42.5.0`（`1280×840` 脱敏探针），远端 Ubuntu 24.04（`https://market.example.test`）SQLite WAL + Nginx 静态附件分发。

## 步骤与命令

1. 运行 `pnpm --filter @writer/expert-market test`（4 文件 9 项集成测试）、`pnpm typecheck`、`pnpm --filter @writer/expert-market typecheck`、`pnpm exec eslint`、`pnpm lint:boundary`、`pnpm lint:i18n` 与生产构建。
2. 部署至远端服务，复核 `/api/v1/site/bootstrap`、`/api/v1/experts`、`/api/v1/releases`、`/downloads/Writer-0.2.0-win-x64.exe`（`HEAD 200` + `MZ` 头 + 远端 `sha256sum`）、畸形 URI `400/404`，确认大盘 `userCount = 3`、名录无占位邮箱且站长活跃会话完整保留。
3. 在隔离库截取双主题页面归档于 `test/2026-12-04-expert-market-real-data/`（`01`～`07`）。

## 结果

- 服务端 9 项集成测试、客户端性能与专家市场单测、全仓 `typecheck`、`eslint`、`lint:boundary`、`lint:i18n` 全部通过；线上 7 个版本直链全部可用，`0.2.0` 远端 SHA-256 与本地构建包 100% 一致。
- 实机截图归档于 `test/2026-12-04-expert-market-real-data/`（`01-home-featured-empty-light.png`～`07-webmaster-users-empty-light.png`）。

## 未覆盖与后续

- `ExpertMarketPanel.vue` 空市场文案已在源码更新并通过类型/多语言检查；线上托管的 `Writer-0.2.0-win-x64.exe` 保持既有发布哈希不变，新文案随下一客户端版本打包生效。
