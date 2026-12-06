# 《作家 · Writer》旗舰官方网站、专家市场与独立站长中心验证记录

## 目标与成功标准

1. **同步最新 `Writer v0.2.0` 视觉与功能体系**：同步客户端官方图标与 `0.2.0` 最新实机截图（宣纸/炭黑书案、11 项工具台、三层记忆抽屉、成稿体检去 AI 味、脑洞/仿写/人物剧场/图谱大纲四大工坊、五类型快速开书弹窗），更新版本志至 `v0.2.0`。
2. **完整前台用户登录 / 注册 / 找回密码与个人书房门禁**：实现登录（含 30 天保持登录）、注册（4 格实时密码强度、确认密码、服务协议弹窗、16 位 `WREC` 安全恢复密钥签发下载）、凭恢复密钥自助重置密码、本地自绘 SVG 验证码及 `/verify` 公开卡密查验台。
3. **彻底物理隔离站长总控后台（`/webmaster`）**：前台导航与页脚零暴露后台入口；站长后台采用全屏独立壳、专属登录门禁与独立 `admin` 作用域令牌，普通前台账号无法越权访问。
4. **数据库与索引优化**：`EXPLAIN QUERY PLAN` 实证验证 WAL、中文短语 `experts_fts` 倒排匹配与复合/部分索引零全表扫描。

## 环境

Windows 本地 Node.js `v24.19.0`、pnpm `11.7.0`、SQLite WAL + FTS5 引擎、Chromium `1440×900` 视口，预览服务运行于 `http://127.0.0.1:4318`。

## 步骤与命令

1. 运行 `pnpm --filter @writer/expert-market typecheck`、`pnpm exec eslint apps/expert-market eslint.config.js --max-warnings=0`、`pnpm lint:boundary`。
2. 运行 `pnpm --filter @writer/expert-market test`（验证 `database-indexes.test.ts` 索引计划 + 前后台会话物理隔离 + `WREC` 恢复码改密，以及 `market.integration.test.ts` 秘技零泄露与流式代理）并执行 `pnpm --filter @writer/expert-market build`。
3. 浏览器实机走查首页 `v0.2.0` 书案展演、四大工坊切换、注册强度校验、个人书房门禁与独立站长门禁并截图归档。

## 结果

- 全部 5 组集成测试、双端类型检查、ESLint 零警告、Renderer 边界检查与生产构建均通过。
- 最新实机截图归档于 `test/2026-12-04-expert-market/`：
  - [官网首页 · v0.2.0 宣纸书案与清净导航栏](2026-12-04-expert-market/v3-01-home-v020-desk.png)
  - [官网首页 · 四大创作工坊切换展演（人物剧场）](2026-12-04-expert-market/v3-02-home-v020-studios.png)
  - [完整账号中心 · 注册强度条/确认密码/验证码/协议](2026-12-04-expert-market/v3-03-register-full.png)
  - [个人书房未登录引导门禁](2026-12-04-expert-market/v3-04-workspace-gate.png)
  - [独立全屏站长总控登录门禁](2026-12-04-expert-market/v3-05-webmaster-isolated-gate.png)

## 未覆盖与后续

- 远端 Ubuntu 24.04 部署脚本已同步站长初始口令自动生成机制，待关闭本机代理 TUN 模式（`198.18.0.1`）后即可一键上线。
