# Writer 项目构建与继任 AI 架构交底手册

本文档面向后续接手 **Writer（作家）** 项目的研发工程师与继任 AI Agent，完整记录全栈仓库拓扑、核心子系统运行机制、800+ 章超长篇性能与防吃书不变量、桌面端与官网专家市场账号协同协议、硬性构建预算红线以及从本地开发、全量测试、Windows 安装包构建到服务端部署的标准作业流程（SOP）。

> 开始任何代码修改前，请同时阅读根目录 [AGENTS.md](../AGENTS.md)、[DESIGN.md](../DESIGN.md)、[ERROR.md](../ERROR.md) 与 [TEST.md](../TEST.md)。

---

## 1. 项目定位与全仓拓扑

**Writer** 是面向网文作家、剧本编剧与长篇创作者的**本地优先（Local-First）AI 写作书案工作台**，配套《作家 · 专家市场》官方网站与云端保密技能网关。

```text
Writer/
├── apps/
│   ├── desktop/                  # Electron 桌面客户端（五进程安全隔离 + Vue 3 工作台）
│   │   ├── src/main/             # 主进程：窗口、DPAPI 凭据加密、安全 IPC 路由、Utility 进程监管、专家市场客户端服务
│   │   ├── src/preload/          # Preload 桥：window.writer 双向 Zod Envelope 校验
│   │   ├── src/utilities/        # 受控子进程：core-entry（唯一作品落盘者）、agent-entry、tool-entry、storage-migration
│   │   ├── src/extras/           # 可选主进程能力：扩展智能体任务解析、MCP 外部控制桥、云备份与多端同步
│   │   └── src/renderer/         # Vue 3 + Pinia 界面：三栏书案工作台、五大创作空间、四大灵感工坊、专家市场与账号协同
│   └── expert-market/            # 官方网站、专家市场与云端保密技能网关（Node HTTP + SQLite WAL/FTS5 + Vue 3 SPA）
│       ├── server/               # 认证/恢复码、AES-256-GCM 秘卷存储、WEXP 卡密铸造、收藏与客户端同步、/pi-stream 网关
│       ├── shared/               # 官网前后端共享 Zod 契约
│       ├── web/                  # 宣纸昼/松烟夜文学风官网前端（名录、试笔台、个人书房、下载中心、站长后台）
│       └── deploy/               # Ubuntu + Nginx + systemd 生产部署配置与脚本
├── packages/
│   ├── contracts/                # 全栈共享 Zod 契约（src/index.ts 供 Node 端使用；src/renderer.ts 专供浏览器端按需导出）
│   ├── agent-runtime/            # 智能体运行时内核（kernel/ 共享循环、dsh/ DeepSeek Harness 通道、long-agent-tools/、extras/）
│   └── shared/                   # 无业务副作用的纯算法库（章节智能切分、仿写 7 字查重扫描器、哈希与 ID 工具）
└── tools/                        # 架构边界检查、i18n 模板扫描、首屏体积预算门禁、Windows x64/arm64 打包与冒烟编排
```

---

## 2. 核心架构边界与数据流铁律

### 2.1 Electron 五进程职责隔离

1. **Renderer（渲染进程）**：
   - 只允许从 `@writer/contracts/renderer`（或纯 `import type`）导入契约，严禁导入 `electron`、`node:*`、`better-sqlite3`、`@earendil-works/*` 或 `@writer/agent-runtime`（由 `tools/check-renderer-boundary.mjs` 强制门禁）。
   - 不持有任何明文模型 API Key、OAuth 刷新令牌、云端专家 `SKILL.md` 原文或 `WEXP` 完整卡密。
2. **Preload（预加载隔离桥）**：
   - 暴露强类型 `window.writer` API，所有跨进程请求与响应均封装为 `CommandEnvelope` / `SystemEventEnvelope` 并经 Zod 双向校验。
3. **Main（主进程）**：
   - 管理窗口生命周期、系统级凭据加密（Windows DPAPI / `safeStorage`）、模型与九大订阅平台 OAuth 令牌、专家市场会话与卡密保管箱（`expert-market-vault.json`），以及 `core` / `agent` / `tool` 三个 Utility Process 的启停监管。
   - 为 Agent 运行提供**只读 Core 查询桥**（Agent 只能读作品，不能直接改磁盘文件）。
4. **Core Utility（核心存储进程）**：
   - 全系统**唯一的作品与路径注册表写入者**。
   - 所有作品均为开放本地文件夹：清单 `writer.json` + UTF-8 Markdown 文档；长篇额外维护 `long/index.json` 与 `long/ledger/` 连续性提交账本。一切写入经临时文件 + 原子替换（`commitLongProjectTransaction`）完成。
5. **Agent Utility & Tool Utility（智能体与受控工具进程）**：
   - 运行 `PiAgentRuntimeAdapter` 与共享内核 `AgentRunKernel`。智能体对正文、章卡、`AGENTS.md` 的修改只生成 **Diff Proposal（差异提案）**，经用户在右侧或中栏审阅点击「接受」后，才交由 Core 带版本锁落盘。

### 2.2 创作空间智能体 vs 「更多功能」扩展智能体

- **五大创作空间（长篇 `long`、短篇 `short`、剧本 `script`、学术 `academic`、剧本杀 `mystery`）与资料库**：统一走 `session.prompt` -> `adapter.start()`，支持多角色智能体团队（协调者派活 / 阶段流水线 / 抽卡比稿）与云端执笔专家挂载。
- **「更多功能」与四大工坊（脑洞工坊、仿写工坊、人物剧场、拆书、长短篇分析、书名简介封面、独立聊天等）**：统一走 `extrasAgent.run` -> `adapter.startExtras()`。Renderer 只传 `profileId`，由 Main 的 `resolveExtrasTask` 权威注入提示词与作品快照，三端通过 `assertExtrasAgentBudget` 校验上下文容量，并在系统提示词末尾强制追加不可篡改的 `【运行边界】`。

---

## 3. 超长篇（800～1,000+ 章）零卡顿性能与连续性引擎

针对网文连载至七八百章（250 万字以上、单书 5,000+ 索引文件）的常见性能瓶颈与“吃书”痛点，系统建立了以下关键机制，继任开发须严格保持：

### 3.1 磁盘与内存性能不变量

1. **双端同步 Schema 零破坏原则（必读 [error/schema-compat.md](../error/schema-compat.md)）**：
   - `writer.json` 与 `long/index.json` 会通过网盘与移动端同步，使用 `.strict()` 校验。**严禁单方面在持久化 JSON 中新增未同步字段**；字数缓存、导航摘要戳等派生加速结构均在内存按 `(bookId, fileId, updatedAt)` 增量记忆化。
2. **文档读缓存与路径哈希记忆化**：
   - `apps/desktop/src/utilities/long-project-store/paths.ts` 对 `storageKey(id)` 做有界（32,768 项）SHA-256 记忆化，消除每次保存数万次重复哈希开销。
   - `types.ts` 中 `DOCUMENT_READ_CACHE_MAX_ENTRIES = 8192`（总内存上限 `DOCUMENT_READ_CACHE_MAX_COST = 128 MiB`），写入事务采用**按变更路径精准失效**而非清空整表，且 `readAgentsMd` / `readChapterNotes` / `writeDocument` 复用 `loadProjectForRead` 保持项目索引热缓存。
   - 长篇目录注册表上限 `MAX_REGISTRY_BYTES = 32 MiB`（单书摘要上限 `3 MiB`），单书章节批注上限 `LONG_CHAPTER_NOTES_MAX_PER_BOOK = 5,000`。
3. **全书游标自动翻页检索（零截断）**：
   - 单次底层 `store.search` 扫描上限保持 `MAX_SEARCH_SCANNED_FILES = 64` 以保证单次 IPC 响应毫秒级返回；`LongBookSearchPanel.vue`、`useLongEditorEntrySearch.ts` 与智能体 `tool-search.ts` 均自动沿 `nextCursor` 循环翻页，确保第 800+ 章关键词不漏检，热缓存下全书检索耗时 `< 50ms`。
4. **目录树窗口化渲染与编辑器会话 LRU**：
   - `TreeNodeItem.vue` 在单节点子项超过 `100` 条时自动启用围绕当前选中项的滑动窗口（`±40` 项 + 首尾直达按钮），避免一次性挂载上千个章节 DOM。
   - `useLongEditorDocumentSession.ts` 对未修改（clean）文档状态实施 `24` 篇上限的 LRU 淘汰，自动保存监听器仅追踪 `dirty === true` 的文档，杜绝逐字输入时的 `O(已打开章节数)` 扫描。
5. **单文件全书 TXT / Markdown 导入与百章自动分卷**：
   - `packages/shared/src/novel-chapter-splitter.ts` 提供统一的 `splitNovelChapters`（识别中英文卷章回幕节、过滤目录页与裸数字误切）及 `buildNovelImitationSample`（开篇 + 中段 + 高潮多点采样）。
   - `long-continuation-import.ts` 支持直接导入**章节文件夹**或**单个全本 `.txt`/`.md` 文件**，平铺超过 120 章时自动按每 100 章切分分卷，并将前 `N-1` 章封存为连续性检查点。

### 3.2 动态 Lorebook 实体雷达与防吃书护栏

`packages/agent-runtime/src/long-chapter-evidence-assembler.ts` 在每次长篇执笔前执行零模型开销的确定性取证（总预算 `5,200` tokens，其中为动态设定预留 `1,100` tokens 独立子预算）：

- **跨卷全局章序解析**：支持 `第X章`、`第X千Y百Z十章`、`廿/卅` 等中文数词及多卷累加章序，确保第 2～10 卷首章绝不会被误判为全书第 1 章，且伏笔回收距离按全局章序精准排序。
- **跨百章旧角色回归召回**：当本章章卡、草稿或用户指令命中早期出场角色名/别名时，通过 `latestCommittedContinuityChapter` 跨历史提交回溯该角色最后一次定稿状态与核心人设，并同步注入 `ledger.projection` 中的事实表（`facts`）与未闭合悬念（`openLoops`）。
- **限知视角防剧透与改稿数字守恒锁**：自动提取章卡中的 `视角 / 禁止透露 / 知情边界` 构造限知防火墙；局部替换（`replacements`）时核对时间、金额、数量与百分比锚点，防止润色误删状态数据。
- **可视化记忆抽屉**：`LongMemoryDrawer.vue` 实时展示「本章动态命中设定 & 实体雷达」与「伏笔回收雷达」，点击胶囊即可一键跳转对应设定或角色档案。

---

## 4. 官方网站、专家市场与客户端双向账号协同

### 4.1 服务端（`apps/expert-market`）核心机制

- **存储引擎**：Node 24 内置/原生 SQLite（WAL 模式 + 中文分词 FTS5 全文检索 + 复合索引），单库支撑用户、会话、专家秘卷、卡密、设备绑定、云端收藏与 14 日脱敏调用遥测。
- **知识产权加密与保密网关**：
  - 创作者上传的 `SKILL.md` 采用 `AES-256-GCM` 独立密钥落盘，公开接口与客户端快照永不下发明文提示词。
  - 执笔走 `/api/v1/client/experts/:id/pi-stream`（桌面端完整 Pi 工具流协议）与 `/api/v1/experts/:id/execute`（网页试笔台），在服务端内存完成提示词装配、防套词护栏与工具参数防泄密熔断。
- **四种执笔授权模式**：
  1. `free-open`：76+ 项经 MIT / Apache-2.0 等宽松协议审核入库的 GitHub 开源写作专家，免卡密直接调用。
  2. `owner-debug`：已登录创作者调用本人名下专家（含 `draft` 草稿内测与 `unlisted` 私密专家），免卡密直连调试。
  3. `license-key`：凭 `WEXP-XXXX-XXXX-XXXX` 卡密解锁（支持永久卡与「首次实际执笔才起算」的周期天卡）。
  4. **账号绑定卡密免传回退**：若桌面端已携带 `Authorization: Bearer <sessionToken>` 且该账号名下已认领有效卡密，网关自动匹配放行。
- **本地模型接入远端网关（SSRF 安全白名单）**：
  - 默认公网网关拒绝访问回环与内网地址以防御 SSRF。
  - 当通过 SSH 反向隧道或内网推理机接入本地模型（如 LM Studio / Ollama / vLLM）时，仅需在服务端环境变量显式配置白名单源 `ALLOWED_LOCAL_UPSTREAM_ORIGINS=http://127.0.0.1:18434`（或配置托管默认上游 `MANAGED_UPSTREAM_BASE_URL` / `MANAGED_UPSTREAM_MODEL_ID`），`/api/v1/site/bootstrap` 会自动向客户端广播 `gatewayCapabilities.allowLocalUpstream = true`，其它未授权内网端口依然严格拦截（`403`）。

### 4.2 客户端（`apps/desktop`）账号协同链路

- `ExpertMarketService`（`apps/desktop/src/main/expert-market/expert-market-service.ts`）将官网 `sessionToken` 与本机 `WEXP` 卡密统一经系统级 `safeStorage`（Windows DPAPI）加密持久化于 `expert-market-vault.json`。
- 用户在客户端左下角头像菜单、启动台或专家市场顶部点击「登录官网同步资产」（`ExpertMarketAuthDialog.vue`）完成登录/注册后，自动调用 `/api/v1/client/account/sync-keys` 与 `/api/v1/client/account/sync`，实现**本机卡密 ↔ 官网已认领卡密、云端收藏夹（`★`）、我发布的专家（含草稿）**双向实时同步。

---

## 5. 继任 AI 必读：硬性构建预算与工程红线

每次修改代码前务必对照以下门禁，任何一项超标都会导致 `pnpm verify` 或打包失败：

| 门禁项 | 硬性阈值 / 规则 | 校验脚本 / 测试 |
| --- | --- | --- |
| **首屏应用 JS 体积** | `APP_READY_APPLICATION_JS_BUDGET_BYTES <= 1,235,000 B` | `pnpm build` (`tools/check-renderer-build.mjs`) |
| **首屏多语言 JSON 体积** | `APP_READY_LANGUAGE_DATA_BUDGET_BYTES <= 845,000 B` | `pnpm build` (`tools/check-renderer-build.mjs`) |
| **工作台主壳行数** | `WorkspaceShell.vue <= 2,800` 行 | `App.performance.test.ts` |
| **Renderer 模块边界** | 严禁引入 Node/Electron/Pi 运行时；值导入须在 `contracts/src/renderer.ts` 导出 | `pnpm lint:boundary` |
| **Vue 模板多语言门禁** | `apps/desktop/src/renderer/src/**/*.vue` 的 `<template>` 禁止出现静态中文字面量或中文静态属性 | `pnpm lint:i18n` |
| **UI 控件与主题规范** | 禁止原生 `<select>`（统一用 `<PopupSelect>`）；禁止硬编码颜色或像素字号；最小视口 `1000×680` 无裁切 | [DESIGN.md](../DESIGN.md) |
| **内置智能体提示词指纹** | 修改内置创作智能体默认提示词后，必须同步更新测试中的 SHA-256 指纹锁与版本号 | [error/builtin-prompt-fingerprint.md](../error/builtin-prompt-fingerprint.md) |
| **敏感信息零残留（R4）** | 仓库内任何源码、测试、文档、配置严禁出现真实公网 IP、生产域名、SSH 密码或可用 API Key（统一用 `example.test` 与占位值） | 提交与发版前全文扫描 |

> **首屏体积控制诀窍**：新增弹窗、抽屉或次级面板一律使用 `defineAsyncComponent(() => import(...))` 懒加载，组件专属中英文文案放在该异步模块内部（如 `*Copy.ts`），即可做到首屏 JS 与语言包 **0 字节膨胀**。

---

## 6. 项目构建、测试、打包与部署标准流程

### 6.1 环境要求

- **操作系统**：Windows 10/11 x64（安装包构建与本机实测）；Linux / macOS 可跑全量单测与服务端构建
- **Node.js**：`>= 24.0.0`（推荐 `v24.19.0+`）
- **包管理器**：`pnpm >= 11.0.0`（依赖版本统一由根目录 `pnpm-workspace.yaml` 的 `catalog:` 管理）

### 6.2 常用开发与全量门禁命令

在仓库根目录执行（Windows PowerShell 5.1 请使用 `; if ($LASTEXITCODE -eq 0) { ... }` 串联命令，勿用 `&&`）：

```powershell
# 1. 安装依赖并确保 Electron 二进制就绪
pnpm install
pnpm electron:ensure

# 2. 启动桌面端开发环境（Renderer 支持热更新；改 Main/Preload/Contracts 后需重启）
pnpm dev

# 3. 格式化检查与自动格式化（仅格式化改动文件时传具体路径）
pnpm format:check

# 4. 全栈 TypeScript 类型检查（含 Desktop Web/Node、Contracts、Shared、Agent-Runtime 与 Expert-Market）
pnpm typecheck
pnpm --filter @writer/expert-market typecheck

# 5. 代码规范、Renderer 进程边界与 Vue 模板多语言检查
pnpm lint

# 6. 运行桌面端与共享包 Vitest 测试套件（L1 跑 vitest related，L3 跑全量）
pnpm test

# 7. 运行官网与专家市场服务端测试套件（常规单测 + 112 项全链路 E2E）
pnpm --filter @writer/expert-market test
pnpm --filter @writer/expert-market exec vitest run --config vitest.e2e.config.ts

# 8. 生产构建与首屏体积预算校验
pnpm build
pnpm --filter @writer/expert-market build

# 9. 一键执行桌面端 L3 全量门禁（format:check + typecheck + lint + test + build）
pnpm verify
```

### 6.3 构建 Windows x64 安装包并覆盖安装到本机

当完成本轮验证需出包并覆盖本机安装版时（详见 `.agents/skills/windows-package/SKILL.md`）：

```powershell
# 1. 构建并运行包内首次启动/重开会话冒烟校验（已跑过前置门禁时加 --skip-verify）
pnpm pack:win --skip-verify

# 产物路径：apps/desktop/release/Writer-<version>-win-x64.exe
# 解包目录：apps/desktop/release/win-unpacked/

# 2. 静默覆盖安装到本机默认目录（C:\Users\Administrator\AppData\Local\Programs\Writer）
Start-Process -FilePath "apps\desktop\release\Writer-0.2.0-win-x64.exe" -ArgumentList "/S" -Wait

# 3. 核对已安装 Writer.exe 与构建产物的 SHA-256 一致性
Get-FileHash "apps\desktop\release\win-unpacked\Writer.exe", "$env:LOCALAPPDATA\Programs\Writer\Writer.exe" -Algorithm SHA256
```

### 6.4 部署官网与专家市场服务端（`apps/expert-market`）

1. 若重新打包了客户端 `.exe`，先计算 `apps/desktop/release/Writer-<version>-win-x64.exe` 的 SHA-256，同步更新 `apps/expert-market/server/seed-data.ts` 中对应版本记录的 `sha256Text` 与 `fileSizeLabel`，并将安装包上传至服务器下载目录 `/var/www/writer-downloads/`。
2. 通过环境变量传入目标主机与凭据执行一键构建部署（**严禁把真实主机 IP 或密码写入任何仓库文件**）：

```powershell
$env:DEPLOY_HOST = "market.example.test"
$env:DEPLOY_USER = "root"
$env:DEPLOY_SSH_PASS = "<your-ssh-password-in-memory-only>"
pnpm --filter @writer/expert-market deploy
```

部署脚本会自动打包 `dist/` 与 `deploy/`，上传至 `/opt/writer-expert-market`，执行 `provision-ubuntu.sh` 校准文件权限（数据库 `640`）、重载 `writer-expert-market.service` 与 Nginx，并保持 `/var/lib/writer-expert-market/expert-market.db` 中的线上真实用户、站长账号与秘卷数据完整无损。

---

## 7. 标准扩展 SOP（供后续迭代快速索引）

1. **新增跨进程 IPC 命令**：
   `packages/contracts/src/` 定义 Schema 与类型（Renderer 需用的值同步从 `contracts/src/renderer.ts` 导出） → `apps/desktop/src/preload/` 封装校验方法 → `apps/desktop/src/main/ipc/` 注册命令路由 → `apps/desktop/src/utilities/` 实现原子处理 → 跑 `pnpm typecheck` 与 `pnpm lint:boundary`。
2. **新增「更多功能」扩展智能体**：
   `packages/contracts/src/extras-agent/` 定义输入/结果/Profile Schema 与预算函数 → `apps/desktop/src/extras/agents/profile-catalogs.ts` 注册内置预设 →（如需读取作品快照）`task-resolver.ts` 注入只读上下文 → `packages/agent-runtime/src/extras/agents/` 实现智能体定义、不可编辑 `【运行边界】` 与 Faux 测试响应 → `run-plan.ts` 的 `resolveExtrasAgent` 注册 → 在 Renderer 中用异步组件承载界面。
3. **接入本地大模型（LM Studio / Ollama）联调全链路**：
   - 本地直连：启动 LM Studio（`lms server start`，默认 `http://127.0.0.1:1234/v1`）或 Ollama（`http://127.0.0.1:11434/v1`），在客户端「设置 → 模型与连接」添加 OpenAI 兼容模型即可直接用于创作空间、拆书与仿写工坊。
   - 经云端专家网关账号鉴权联调：在测试或私有网关服务端的 `/etc/writer-expert-market/server.env` 中设置 `ALLOWED_LOCAL_UPSTREAM_ORIGINS=http://127.0.0.1:1234`（远端服务器可配合 `ssh -R 127.0.0.1:18434:127.0.0.1:1234` 反向隧道按需开启，联调完毕后移除该环境变量恢复公网零内网暴露）。
