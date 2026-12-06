# 旗舰性能优化、双端通行证协同与本地模型全链路实测报告

## 目标与成功标准
- 验证 800+ 章超长篇开书、游标全书检索、跨卷伏笔与动态设定（Lorebook）召回零卡顿，内存缓存有界。
- 验证单本 `.txt`（含公版《西游记》百回本）自动分章分卷导入，以及本地模型 `google/gemma-4-e4b` 完成开篇仿写、7 字查重、转向大纲与续写闭环。
- 验证桌面端与官网（`https://market.example.test`）通行证登录、卡密/收藏/自建专家双向同步，以及通行证鉴权经云端网关调用本地模型流式生成。
- 完成桌面端与官网浅/深双主题、`1200×800` 与 `1000×680` 实机截图验收（9 张），无溢出或低反差。

## 环境
- Windows x64（Node.js 24，Electron，SQLite WAL + FTS5），本地模型接口 LM Studio（`google/gemma-4-e4b`）。
- 线上验证使用临时 SSH 反向隧道与一次性测试会话，验后即清理并恢复默认 SSRF 边界（`allowLocalUpstream=false`）。

## 步骤与命令
1. 运行 805 章规模基准：`pnpm vitest run apps/desktop/src/utilities/long-workspace-scale-800.test.ts`
2. 运行双端账号同步与网关安全套件：`pnpm vitest run apps/desktop/src/main/expert-market/expert-market-account-sync.test.ts` 与 `pnpm --filter @writer/expert-market test`
3. 执行《西游记》全本拆章导入 + 本地 `gemma-4-e4b` 仿写全闭环 + 线上网关反向隧道流式实测，并抓取 9 张双端界面截图归档于 `test/2026-12-05-flagship-optimization-e2e/`。
4. 执行全量回归与重打包覆盖安装：`pnpm verify`、`pnpm pack:win --skip-verify`。

## 结果
- **805 章超长篇基准通过**：开书 `23ms`、证据包召回 `72ms`（含第 15 章旧角色与第 805 章跨卷伏笔）、全书游标检索命中第 803 章；目录树百章折叠与编辑器 24 章清洁缓存上限生效。
- **公版《西游记》与本地模型闭环通过**：百回本预览 `30ms`、自动分卷落盘 `4.68s`；加固小模型未转义引号/缺省字段 JSON 容错与云端超长技能本地 8K 窗口预算精简后，开篇、7 字去重、大纲、续写及线上网关隧道流式回复（`8.51s`）全部一次跑通。
- **双端视觉与交互通过**：修复登录态 `marketStore` 收藏字段兼容问题，9 张浅/深及紧凑视口截图验证通过。

## 未覆盖与后续
- Linux / macOS 安装包未在本机 Windows 环境构建，由跨平台 CI 管线按需覆盖。
