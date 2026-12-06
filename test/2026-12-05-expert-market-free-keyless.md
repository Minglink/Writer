# 专家市场开源免费技能与免卡密直用端到端及线上部署验证记录

## 目标与成功标准

1. **开源写作技能策展与合规署名**：从 16 个经核验的 MIT / Apache-2.0 公开 GitHub 仓库策展 76 项写作技能（含 `tance-expand` 等网文扩写/世界观/大纲/钩子/去 AI 味/剧本/文案/通用写作），完整保留 `sourceRepoUrl`、`sourceLicense`、`sourceAuthor`、`sourceFileUrl` 与 FTS5 索引。
2. **双端免卡密浏览与执行**：Web 市场与桌面端 `ExpertMarketPanel.vue` 支持按「获取方式（全部 / 免费开源 / 付费卡密）」筛选，免卡密选中执笔、加入写文团队与在线试笔推演；付费专家保留卡密校验与「凭卡解锁」隔离。
3. **安全加固与线上同步**：通过 112 项 E2E（含 10 项 Tier-5 对抗回归：`GAP-01`～`GAP-15`）及生产同步校验，仓内零真实 IP、域名或凭据泄露。

## 环境

Windows 本地 Node.js `v24.19.0`、Electron `42.5.0`（`1200×800` / `1000×680` / `1280×840` 隐藏窗口隔离探针，`127.0.0.1:0` 临时 `createMarketServer` 与模拟 SSE 上游 `http://127.0.0.1:0/v1`），远端 `https://market.example.test`（Ubuntu Node.js + SQLite WAL + systemd + Nginx）。

## 步骤与命令

1. 运行 `@writer/expert-market` `typecheck`、`test`、`build` 与 `vitest run --config vitest.e2e.config.ts`（112 项 E2E）。
2. 通过 Electron 隐藏窗口加载桌面端 `ExpertMarketPanel.vue` 与 Web 端 `dist/web`（`GalleryView`、`ExpertDetailView`、`ExpertSandboxPanel`），核验双主题、筛选、免密激活/入团/试笔 SSE、空出处省略（GAP-06）、`scrollWidth <= clientWidth + 1` 与 `0` 控制台报错，截图归档至 `test/2026-12-05-expert-market-free-keyless/`（`01`～`08`）。
3. 远端热备 SQLite 后执行 `pnpm --filter @writer/expert-market run deploy`，核验 `dist/` 61 个文件 SHA-256 一致、`--offline` 幂等导入（`unchanged=76`）、库权限 `0640` 及 `/api/health`、`/api/v1/experts?pricing=free`、免密 `/sandbox` 与 `/pi-stream` SSE 就绪态。
4. 终版编辑后复跑 `pnpm format:check`、`pnpm typecheck`、`pnpm lint`、`pnpm build` 及 R4 敏感信息扫描。

## 结果

- 112 项 E2E（`t0`～`t5`）、`format:check`、`typecheck`、`lint`、`build` 及 `@writer/expert-market` 单元/构建全部通过；8 张实机截图验收无溢出裁切且空出处详情页正确省略 `.attribution-card`。
- 线上服务激活运行，`dist/` 61 文件零差异，数据库含 76 项开源免费专家与 FTS5 索引，免密流式接口返回 `200 text/event-stream` 与 `X-Expert-License-Mode: free`。

## 未覆盖与后续

- 全量 `pnpm verify` 中有 6 个与本次专家市场改动无关的既有工作区未提交重构测试文件失败（`tool-edit.ts` 与 `WorkspaceShell.vue` 拆分导致）；线上零付费专家，付费 401 门禁由自动化 E2E 覆盖。
