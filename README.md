<div align="center">

# Writer

**当前源码 v0.2.7 · Windows 与 Android**

**专为网文作家与长篇创作者打造的本地优先 AI 写作 Agent 工作台（Windows 桌面端 + Android 手机端）**

*不替你喧宾夺主，只陪你稳稳驾驭百万字连载的每一个伏笔、人物与断章钩子——在电脑写完一段，拿起手机继续。*

[![Release](https://img.shields.io/github/v/release/Minglink/Writer?style=flat-square&label=Release&color=8B5E34)](https://github.com/Minglink/Writer/releases/latest)
[![Windows Download](https://img.shields.io/badge/Windows_x64-下载_v0.2.7_安装包-2C2824?style=flat-square&logo=windows)](https://github.com/Minglink/Writer/releases/tag/v0.2.7)
[![Android Download](https://img.shields.io/badge/Android-下载_v0.2.7_APK-3D6F56?style=flat-square&logo=android)](https://github.com/Minglink/Writer/releases/tag/v0.2.7)
[![Mobile Repo](https://img.shields.io/badge/Mobile_Source-Writer--Mobile-6E5A44?style=flat-square&logo=github)](https://github.com/Minglink/Writer-Mobile)
[![Agent Kernel](https://img.shields.io/badge/Kernel-DeepSeek_Harness-2F6668?style=flat-square)](./packages/agent-runtime/src/dsh)
[![Architecture](https://img.shields.io/badge/Electron-五进程安全隔离-40845A?style=flat-square&logo=electron)](./apps/desktop)
[![License](https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-A94F47?style=flat-square)](./LICENSE)
[![QQ 交流群](https://img.shields.io/badge/QQ_交流群-1138597895-2F6668?style=flat-square)](#交流与反馈)

`#订阅账号直连` · `#桌面与安卓双端WebDAV同步` · `#五大创作空间` · `#八百章零卡顿记忆` · `#动态Lorebook实体召回` · `#专家市场76+免费技能` · `#拆书仿写查重` · `#Diff可审阅改稿`

**简体中文** · [English](./README.en.md) · [图文使用教程](./docs/USER_GUIDE.md) · [架构与 AI 交底手册](./docs/ARCHITECTURE_AND_AI_HANDOFF.md) · [Android 手机端仓库](https://github.com/Minglink/Writer-Mobile) · [立即下载 v0.2.7](https://github.com/Minglink/Writer/releases/tag/v0.2.7) · [AI 技术交流论坛](https://openorigin.link/) · [QQ 交流群：1138597895](#交流与反馈)

</div>

---

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-workbench-light.png" alt="Writer v0.2.1 宣纸护眼三栏长篇写作工作台实拍" width="100%" />
</p>

## 写在前面：为什么要专门给网文作家做一套写作 Agent？

写长篇网文的人，大概都在凌晨两点遇到过这几件让人头疼的事：

- **写长了容易“吃书”**：连载到四十万字，前面随手埋的一枚信物、某个配角的暗伤、上一卷定下的境界代价，翻遍文件夹也找不准原话在哪一章。
- **普通聊天框根本接不住连载上下文**：每次开新对话都要重新喂一遍世界观、人设和大纲；一旦回改前面的章节，AI 还经常开“上帝视角”，把几十章后才揭晓的底牌提前写漏。
- **受不了浓重的“AI 腔”和乱改原稿**：很多工具一上来就把你熬夜磨出来的对白改成四平八稳的总结句，甚至直接覆盖正文，连逐行比对和反悔的余地都没有。
- **出门在外断更焦虑**：电脑上写了半章，通勤或睡前灵光一闪想改两段、推演下章章卡，却没有与电脑工程结构 100% 兼容的随身码字台。
- **盯屏十小时眼睛吃不消**：纯白刺眼的底色和冷黑高反差界面，根本不是给日更四千到一万字的文字工作者准备的。

**Writer 就是冲着这些真实痛点做的。**  
它不是那种输一句话吐三千字行活的“代笔玩具”，而是一套**把项目目录、八百章高速记忆账本、76+ 开源专家技能市场、四大灵感与仿写工坊、6 角色编剧室、主流 AI 订阅账号直连，以及 Windows 桌面端 ↔ Android 手机端无缝同步焊在一起的专业写作工程台**。你的每一个字都以纯正的 UTF-8 Markdown 留在自己设备里，AI 的每一次动笔都必须先递交 Diff 提案、由你拍板定夺。

---

## v0.2.6 双端检索、查找替换与防丢稿加固

- **Windows 全书即时搜索与跨章精准返回**：支持分页浏览超过 50 条的检索结果，刚落笔但尚未手动保存的章节草稿亦可立即检索，修复中文合成输入、Windows CRLF 换行与跨章连续跳转返回时的光标偏移。
- **Android 逐处替换、恢复前自动备份与大书虚拟化优化**：支持文稿内逐处/批量替换确认与一键撤销，恢复历史快照前自动备份当前在写版本；新增书页中文网文快捷标点缩进栏、800+ 章目录与全书检索虚拟列表、上下章直达及 AI 生成随时中断停止。

## v0.2.5 双端更新提醒

Windows 和 Android 启动后会检查稳定版更新，在前台每 6 小时复查。发现新版会显示更新说明，可选择下载、24 小时后提醒或跳过当前可选版本。自动检查失败不会打断写作。

- Windows 点击左下角头像 → 版本更新。下载完成后，确认重启再安装。
- Android 打开设置 → 关于 → 检查更新。应用会核对 APK 大小和 SHA-256，再打开系统安装器。使用 v0.2.4 或更早版本的手机需先手动覆盖安装一次。

## v0.2.4 账号管理

- 在「设置 → 订阅模型 → 全部账号」跨平台查找邮箱、名称、套餐、分组和备注，查看状态与配额，切换主账号或停用账号。
- Android 在「设置 → 模型账号」为同一服务商添加多套 API 账号，选定编剧室与工坊的默认账号。停用默认账号会清空选择，避免自动转发文稿。
- 回收站保留本机加密凭据，恢复后需手动启用。永久删除会清除本机密钥。APK 沿用上一版 Android Debug 签名证书。

## v0.2.3 写作与同步改进

- 手机书架会显示当前章节和文稿片段。点「继续写作」即可回到上次打开的章节和页签，切换作品后各自保留位置。
- 手机切到后台时会立即尝试保存。写入失败时可点「重试保存」，本地书案无法读取时会保留原文件。
- 手机切换 WebDAV 空间后会重新核对待同步内容，遇到损坏的同步记录会停止上传。桌面端按作品汇总同步空间，减少重复比较。

## v0.2.1 核心亮点与界面实拍

### 1. 全新书案启动台 × 宣纸昼 / 松烟夜双护眼主题 × 八百章零卡顿工作台
打开客户端即可从一句话灵感直达完整作品：支持一键套用男频爽文、女频拉扯、强反转短篇、反套路脑洞骨架，800+ 章超长篇开书 `23ms` 瞬开、单文件整本 TXT 智能分章导入，配合**目标任务两阶段写文流水线**（章纲规划 → 正文执笔 → 0-Token 去 AI 味成稿体检 → 连续性归档）稳控单章质量。

| 书案启动台（一键套用题材骨架与工坊直达） | 松烟暖炭黑夜间护眼模式 (`#1B1A18`) |
| :---: | :---: |
| ![Writer v0.2.1 书案启动台](./docs/images/showcase/v021-desktop-launchpad-light.png) | ![Writer v0.2.1 松烟夜间护眼工作台](./docs/images/showcase/v021-desktop-workbench-dark.png) |

---

### 2. Android 手机版 (`v0.2.1`) 正式上线 × 电脑手机 WebDAV 字节级无缝同步
全新推出独立原生安装包 **`Writer-0.2.1-android.apk`**（源码开源于 [Minglink/Writer-Mobile](https://github.com/Minglink/Writer-Mobile)），与桌面端共享 100% 一致的 `@writer/contracts` 工程契约与 `SyncRemote` WebDAV 同步协议：

- **在电脑写完一段，拿起手机继续**：支持坚果云与标准 HTTPS WebDAV，桌面端一键生成 `writer.sync.join` 连接码，双向增量同步**长篇、短篇、剧本、学术论文、随身素材库与自定义技能库**；双端离线并发改稿自动生成冲突副本保护，零丢稿风险。
- **手机端核心功能全兼容**：完整内置**五大创作空间**（含长篇五阶段目录树、四级人物卡、世界观条目、学术 `CiteKey` 文献卡）、**编剧室七席位分工与他者盲演沙盒**、**五大创作工坊**（脑洞裂变 / 仿写 + `4-gram` 查重 / 人物剧场 / 拆书炼技 / 书名简介）、**全书跨阶段检索**、**0-Token 去 AI 味成稿体检**、**Diff 审阅门 + 数字守恒锁**与系统 Keystore 硬件加密 API 接入。

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-device-sync.png" alt="桌面端双端同步：连接自己的网盘，电脑与手机共享同一创作空间" width="100%" />
</p>

| Android 17 真机书架（全面屏护眼适配） | 手机端编剧室七席位与盲演沙盒 | 手机端仿写工坊与 `4-gram` 查重 | 手机端 WebDAV 同步连接码 |
| :---: | :---: | :---: | :---: |
| ![Android 真机书架](./docs/images/showcase/mobile/v021-android-native-bookshelf.png) | ![手机端编剧室共创](./docs/images/showcase/mobile/v021-mobile-02-writers-room.png) | ![手机端仿写查重](./docs/images/showcase/mobile/v021-mobile-04-studio-imitation.png) | ![手机端双端同步](./docs/images/showcase/mobile/v021-mobile-05-webdav-sync.png) |

---

### 3. 专家市场（76+ 免费免卡密开源技能 + 9 套题材写文团）× 九大 AI 订阅账号直连
- **内置专家市场直连**：策展收录 **76+ 项免费开源网文/剧本实战技能** 与 **9 套开箱即用的分题材写文团队预设**（玄幻、仙侠、悬疑、现言、古言、同人、爆款短篇等），无需卡密即可一键设为当前执笔或整团克隆入驻本机。
- **覆盖 9 大主流 AI 订阅平台**：`Google Antigravity`（内置客户端开箱即登 + 多节点自动降级）、`Google Gemini CLI`、`OpenAI Codex (ChatGPT)`、`GitHub Copilot`、`Claude 订阅 (Pro / Max)`、`Kiro (AWS)`、`Cursor`、`Windsurf`、`CodeBuddy`；支持系统代理/PAC 自动穿透、回调链接手动粘贴兜底、多账号主备自动切号与单模型配额看板。

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-expert-market.png" alt="专家市场：76 项免费开源专家技能与 9 套分题材写文团预设" width="100%" />
</p>

| 九大订阅平台与多账号主备池 | 实时配额明细与单模型开关 |
| :---: | :---: |
| ![订阅模型管理-多平台与账号池](./docs/images/showcase/subscription-providers-pool.jpg) | ![订阅模型管理-Google Antigravity 配额与模型开关](./docs/images/showcase/subscription-antigravity.jpg) |

---

### 4. 四大灵感与仿写工坊 × 五大创作空间 × 精细网文开书蓝图
- **从 0 到 1 四大工坊**：
  - **仿写工坊 3.0**：支持「200–400 字黄金导语试梗」与完整成文换皮重塑，内置**连续 7 字不重合查重校验**，学节奏骨相而不抄皮毛词句；
  - **脑洞工坊**：输入一句引子批量裂变反套路设定、代价硬约束与黄金三章钩子，一键转原创开书；
  - **人物剧场**：加载全量人设档案与真实世界观，在无上帝视角下进行独白访谈、多角色对戏与圆桌推演；
  - **图谱与大纲**：双层真实人物/伏笔关系拓扑图 + 五层雪花突触树推演，修改标记一键回传右侧主智能体。
- **五大创作空间**：内置 **长篇小说、短篇故事、剧本/短剧、学术写作、剧本杀** 五套专业工程结构，覆盖男女频 60+ 细分题材与 **番茄快节奏 / 起点长线精品 / 晋江人设情感** 三大平台风向。

<p align="center">
  <img src="./docs/images/showcase/v021-desktop-studios-light.png" alt="仿写工坊 3.0：黄金导语试梗、世界观换皮重塑与连续 7 字查重保护" width="100%" />
</p>

| 五大创作空间与女频题材分类 | 男频赛道、三大平台节奏与流派标签 |
| :---: | :---: |
| ![新建书籍-五大创作空间与女频题材](./docs/images/showcase/create-book-types-female.jpg) | ![新建长篇-男频题材与三大平台节奏风向](./docs/images/showcase/create-book-male-pacing.jpg) |
| **实时生成题材开书蓝图与资料库绑定** | **七维世界观目录与五阶段一键切换** |
| ![新建长篇-题材开书蓝图与绑定技能素材库](./docs/images/showcase/create-book-blueprint.jpg) | ![长篇工作台-七维世界观与书籍阶段选择](./docs/images/showcase/long-stage-worldbuilding.jpg) |

---

## 核心能力：为百万字连载而生的工程设计

<p align="center">
  <img src="./docs/images/webnovel-agent-pipeline.svg" alt="百万字网文连载防吃书与共创管线" width="100%" />
</p>

### 5. 动态 Lorebook 实体召回与「限知防剧透」取证引擎
- **毫秒级跨卷记忆召回**：800+ 章长篇下动态召回在场人物档案、关联世界设定、未回收伏笔与章节边注（`72ms` 级响应），配合 `<=1,000` 字倒金字塔章末接续包，彻底告别长连载吃书。
- **严格时间线视角裁剪**：当你站在第 80 章回改第 18 章铺垫时，取证引擎自动按第 18 章时间线截断上下文，绝不把后续章节才揭晓的身份底牌污染进早章正文。

### 6. 铁律级「Diff 提案审阅门」+ 0-Token 数字守恒锁 + 成稿去 AI 味体检
- **红绿 Diff 审阅确认落盘**：智能体对任何文稿、大纲、设定的修改一律先生成红绿增删对照提案，经作者确认后由 Core 进程带乐观版本锁原子写入。
- **0-Token 数字守恒锁与成稿体检**：局部润色自动校验时间点、银两/灵石数量与量词锚点不被误删，拦截跨段未闭合引号与元话语泄密；编辑器内置「成稿体检」一键扫描高频 AI 套话与段落密度问题。

### 7. 6 角色专业长篇编剧室 × 拆书炼技闭环
- **6 角色长篇智能体团队**：内置 `反套路章卡架构师`、`他者盲演演员`（物理屏蔽底牌盲演沙盒）、`极净切片章节写手`、`只读总编审校官`、`连续性记录员`、`一致性审校`，支持按席位独立指派最擅长的模型。
- **拆书炼技闭环**：支持百万字长篇整书分批拆解、短篇拆书与个人改稿复盘，沉淀为可 `/` 挂载的 **技能（Skill）** 与可 `@` 引用的 **素材（Material）**。

完整分步操作请查看 [**Writer 图文使用教程（docs/USER_GUIDE.md）**](./docs/USER_GUIDE.md)。

| 6 角色长篇专业编剧室 | 连载中途平滑变轨 |
| :---: | :---: |
| ![6 角色长篇专业编剧室](./docs/images/guide/03-writers-room.png) | ![网文定位管理](./docs/images/guide/04-book-positioning.png) |

---

## 系统架构：五进程安全隔离 × DeepSeek Harness 内核

<p align="center">
  <img src="./docs/images/system-architecture.svg" alt="Writer 五进程安全隔离与智能体内核架构" width="100%" />
</p>

| 进程 / 模块 | 核心职责与工程边界 |
| --- | --- |
| **Renderer 渲染进程**<br>`apps/desktop/src/renderer` | Vue 3 + ProseMirror 工作台界面。严格通过编译期边界门禁（`lint:boundary`），**零 Node、零 Electron、零 SQLite、零 API Key / 订阅 Token 暴露**。 |
| **Preload 双向契约桥**<br>`packages/contracts` | 所有跨进程命令与流式事件全部经由 Zod Schema 双向强校验信封（Envelope）传输，并与 Android 手机端共享同一套作品与同步契约。 |
| **Main 主监管进程**<br>`apps/desktop/src/main` | 负责窗口生命周期、操作系统级 `SafeStorage` 密钥与订阅凭证保险箱、多账号调度器、系统代理自动穿透、WebDAV 双端同步、GitHub Release 自动更新与外部 MCP 网关。 |
| **Core Utility 存储进程**<br>`apps/desktop/src/utilities` | **全系统唯一的磁盘写入者**。作品以开放的 `writer.json` + UTF-8 Markdown 文件夹存储，采用临时文件原子重命名 + Revision 乐观锁 + SQLite 全文索引。 |
| **Agent Utility 智能体进程**<br>`packages/agent-runtime` | 搭载 **DeepSeek Harness 内核**（Cordis 运行时 + `LlmAdapter` 统一流式通道 + 作用域工具注册管道 + 订阅故障切号流式引擎），驱动多轮写作 Loop Agent 与 6 角色编剧室。 |
| **Tool Utility 工具沙盒**<br>`apps/desktop/src/utilities` | 独立进程运行受控工具、联网检索与大体量拆书批处理，超时与异常完全隔离，绝不卡顿主界面码字帧率。 |

---

## 快速开始

### 方式一：下载正式版安装包（Windows 桌面端 & Android 手机端）

前往 [**GitHub Releases (v0.2.7)**](https://github.com/Minglink/Writer/releases/tag/v0.2.7) 下载最新安装包：

| 平台 | 安装包文件 | 说明 |
| --- | --- | --- |
| **Windows 10 / 11 (x64)** | [`Writer-0.2.7-win-x64.exe`](https://github.com/Minglink/Writer/releases/download/v0.2.7/Writer-0.2.7-win-x64.exe) | 双击按向导安装，支持客户端内一键检测 GitHub Release 更新并自动升级 |
| **Android 7.0+ (`arm64-v8a` / `x86_64`)** | [`Writer-0.2.7-android.apk`](https://github.com/Minglink/Writer/releases/download/v0.2.7/Writer-0.2.7-android.apk) | 手机直接安装即用，支持通过坚果云 / WebDAV 与电脑端双向同步全部作品、素材库与技能库（[查看手机端源码](https://github.com/Minglink/Writer-Mobile)） |

**首次打开三步开写：**
1. 选择你的本地作品存放目录（纯本地开放 Markdown 文件夹）。
2. 在 **`设置 → 订阅模型管理 / 模型与连接`** 中一键接入已有的 AI 订阅账号或填入自定义 API Key，也可前往 **`专家市场`** 免费启用 76+ 开源写作专家技能。
3. 点击「`+ 新建作品`」或在书案启动台一键套用题材骨架，开启你的新书连载；需要手机续写时在 **`双端同步`** 配置网盘连接码即可无缝接力！

### 方式二：从源码运行与构建

**环境要求：** Windows 10 / 11 (x64)，`Node.js >= 24.0.0`，`pnpm >= 11.0.0`

```bash
# 1. 克隆桌面端主仓库
git clone https://github.com/Minglink/Writer.git
cd Writer

# 2. 安装依赖并启动桌面开发环境
pnpm install
pnpm dev
```

**常用工程与打包命令：**

```bash
pnpm build             # 构建生产产物并执行渲染包体量预算门禁
pnpm typecheck         # 全仓 Vue + TypeScript 跨包严格类型检查
pnpm lint              # ESLint 零警告 + 跨进程边界检查 + 多语言完整性检查
pnpm verify            # 全量格式、类型、边界、单测、磁盘集成测试与生产构建
pnpm pack:win          # 构建并冒烟校验 Windows x64 正式安装包 (apps/desktop/release/)
```

---

## 仓库目录导览

完整构建流程、800+ 章超长篇性能机制、云端专家网关协议与继任 AI 扩展红线请参阅 [**《Writer 项目构建与继任 AI 架构交底手册》(./docs/ARCHITECTURE_AND_AI_HANDOFF.md)**](./docs/ARCHITECTURE_AND_AI_HANDOFF.md)。

```text
Writer/
├── apps/
│   ├── desktop/                 # Electron 桌面客户端
│   │   ├── src/main/            # 主进程：窗口、密钥保险箱、订阅账号与专家市场协同、安全 IPC、自动更新
│   │   ├── src/preload/         # Preload：window.writer 受控桥与双向契约校验
│   │   ├── src/utilities/       # Core 原子存储、Agent 运行入口、Tool 受控执行沙盒
│   │   ├── src/renderer/        # Vue 3 书案工作台、四大灵感工坊、专家市场、成稿体检与编辑器
│   │   └── src/extras/          # 扩展智能体能力（拆书、仿写 3.0、人物剧场、脑洞、WebDAV 双端同步、MCP）
│   └── expert-market/           # 官方网站、专家市场（76+ 免费开源技能 + 团队预设）与安全网关服务
├── packages/
│   ├── contracts/               # 跨进程与跨设备（桌面 + Android）领域模型及同步协议 Zod 契约单一事实源
│   ├── agent-runtime/           # 智能体运行时内核、DeepSeek Harness 接缝 (dsh/)、动态 Lorebook 取证引擎
│   └── shared/                  # 无业务耦合通用工具（整书 TXT 智能分章、仿写连续 7 字查重器）
├── tools/                       # 架构边界门禁、性能预算、多平台打包编排与发布校验脚本
└── docs/                        # 图文使用教程、架构交底手册及桌面/移动端实拍展示图
```

---

## 交流与反馈

- **QQ 交流群**：`1138597895`
- **AI 技术交流论坛**：[https://openorigin.link/](https://openorigin.link/)
- **问题反馈 / 功能建议**：[GitHub Issues](https://github.com/Minglink/Writer/issues)

---

## 开源协议

本项目采用 **[PolyForm Noncommercial License 1.0.0](./LICENSE)** 非商业开源协议发布：

- **你可以自由地**：在个人创作、学习研究、学术交流与非商业场景下免费使用、阅读源码、修改定制和分享本项目。
- **未经授权禁止**：将本项目或其衍生版本用于任何商业售卖、付费 SaaS 托管服务或其他商业营利用途。

---

<div align="center">

**愿每一本用心构思的长篇，都不被琐碎的记忆负担与粗糙的工具辜负。**  
如果 **Writer** 对你的码字与创作有帮助，欢迎点亮右上角的 **Star** 支持项目持续迭代！  
[GitHub 主仓库](https://github.com/Minglink/Writer) · [Android 手机端仓库](https://github.com/Minglink/Writer-Mobile) · [Releases 下载](https://github.com/Minglink/Writer/releases) · [问题反馈 (Issues)](https://github.com/Minglink/Writer/issues) · [AI 技术交流论坛](https://openorigin.link/) · QQ 交流群：`1138597895`

</div>
