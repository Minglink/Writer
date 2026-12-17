import type {
  ExpertUpsertInput,
  SiteSettings,
  SoftwareReleaseUpsertInput
} from "../shared/contracts";

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteTitle: "作家 · Writer",
  siteSubtitle: "专为网文作家与长篇创作者打造的本地优先 AI 写作书案工作台",
  announcementEnabled: true,
  announcementText:
    "作家 Writer v0.2.7 正式版开放下载 · Windows 桌面端与 Android 手机版性能优化上线，支持网文快捷标点栏与双端免流量协同",
  announcementLink: "/download",
  githubUrl: "https://github.com/Minglink/Writer",
  communityUrl: "https://openorigin.link/",
  qqGroup: "1138597895",
  allowRegistration: true,
  maxKeysPerBatch: 200
};

export const INITIAL_SOFTWARE_RELEASES: ReadonlyArray<
  SoftwareReleaseUpsertInput & {
    readonly id: string;
    readonly downloadCount: number;
  }
> = [
  {
    id: "rel_writer_027",
    version: "0.2.7",
    title: "Writer 0.2.7",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.2.7/Writer-0.2.7-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl:
      "https://github.com/Minglink/Writer/releases/download/v0.2.7/Writer-0.2.7-android.apk",
    fileSizeText: "102.2 MB",
    sha256Text:
      "8edd50068f10f43027bfdcc601c8e204bcc05c7f0a3f081b2cc72aa9d96702cc",
    releaseNotesMd: [
      "### 更新内容",
      "- 桌面端健康修复与首屏减负：修复 Google Gemini CLI 内置 OAuth 客户端与在线「专家市场」同包共存配置，首屏应用 JS 按需懒加载减负约 14.9 KB，补齐回收站账号多语言提示。",
      "- 手机版长篇性能与码字交互优化：目录树抽屉、全书检索分页与长章预览升级 `FlatList` 虚拟列表，新增全书总字数引用缓存、中文网文书页快捷标点与首行缩进栏、底栏上下篇一键切章，以及编剧室/工坊一键停止生成、90 秒超时保护与切书防串写锁。",
      "- 官网双端下载同步：支持 Windows 10/11 (x64) 安装包与 Android 7.0+ 手机版 APK 同页直达下载。"
    ].join("\n"),
    isLatest: true,
    publishedAt: "2026-12-17T18:05:11.402Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_026",
    version: "0.2.6",
    title: "Writer 0.2.6",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.2.6/Writer-0.2.6-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl:
      "https://github.com/Minglink/Writer/releases/download/v0.2.6/Writer-0.2.6-android.apk",
    fileSizeText: "102.2 MB",
    sha256Text:
      "3194b81eb68032e61eef97ec22340f0c61c4e3b8c7d521253ff335ce53d92895",
    releaseNotesMd: [
      "### 更新内容",
      "- 双端发布：提供 Windows 10/11 (x64) 桌面工作台安装包与 Android 手机版 APK，支持局域网扫码免流量整书同步及 `writer.json` + Markdown 便携包互通。",
      "- 创作空间与双语对齐：新增推理创作空间与多智能体工坊编排，全面对齐中英文（`zh-CN` / `en-US`）界面文案。",
      "- 订阅直连修复：升级 Google Antigravity 本机数据库账号导入、在线模型目录与配额实时读取，修复 Google Gemini CLI 浏览器授权登录。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-12-13T22:59:09.000Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_020",
    version: "0.2.0",
    title: "Writer 0.2.0",
    channel: "stable",
    winX64Url: "/downloads/Writer-0.2.0-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl: "",
    fileSizeText: "102.1 MB",
    sha256Text:
      "a58600a513866f06a8e594039793bb9490162de9f63b2b0e1ae8372cad1d7bcd",
    releaseNotesMd: [
      "### 更新内容",
      "- 全新宣纸昼 / 松烟夜书案工作台与新手三步渐进引导，内置长篇、短篇、短剧三套默认通用写文初始团队（`v7` 配置平滑升级）。",
      "- 超长篇性能与防吃书升级：支持 800+ 章毫秒级开书、游标全书检索、单文件 `.txt`/`.md` 自动按百章分卷导入，以及章节动态触发设定雷达（Lorebook）与跨卷伏笔精准召回。",
      "- 双端通行证与专家市场协同：桌面端直登官网账号，双向同步已认领 `WEXP` 卡密、云端星标收藏与创作者自建草稿专家，并内置 76+ 项免费开源写作技能免卡密执笔。",
      "- 新增四大灵感与结构工坊：脑洞工坊、仿写工坊（含连续 7 字查重与本地小模型容错）、人物剧场、关系与伏笔图谱及五层雪花大纲。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-12-04T12:51:01.209Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_018",
    version: "0.1.8",
    title: "Writer 0.1.8",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.1.8/Writer-0.1.8-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl: "",
    fileSizeText: "101.9 MB",
    sha256Text:
      "cdb2a20f98556956dadd304aa9e55f191b2de4621ca7ff44f3f262956b3b5d6d",
    releaseNotesMd: [
      "### 更新内容",
      "- 界面各入口（侧边栏底栏与账号菜单、关于窗口、版本更新弹窗、设置侧栏与通用设置、空白对话与助手首页、顶部帮助菜单）新增项目 GitHub 主页、版本发布、问题反馈与 AI 技术交流论坛（`openorigin.link`）直达入口。",
      "- Google Antigravity 浏览器登录随安装包内置获准客户端，打开即可用 Google 账号授权登录并读取可用模型与配额。",
      "- 补齐订阅模型管理、配额折叠与浏览器返回 Writer 的文档与错误排查条目。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-11-28T12:54:40.000Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_017",
    version: "0.1.7",
    title: "Writer 0.1.7",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.1.7/Writer-0.1.7-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl: "",
    fileSizeText: "101.9 MB",
    sha256Text:
      "04860fac8346ed06cc5cfa461b82d8adef71b1926f2d1195d212f3ae4991d611",
    releaseNotesMd: [
      "### 更新内容",
      "- 新增九个订阅平台的账号池和模型目录，可将已启用的订阅模型用于创作或设为默认模型。",
      "- 修复 Google 登录返回后账号保存被意外取消的问题；更新 Google Antigravity 在线模型目录与配额自动刷新。",
      "- 修复刷新模型目录时丢失已保存默认模型选择的问题。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-11-28T11:04:32.000Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_015",
    version: "0.1.5",
    title: "Writer 0.1.5",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.1.5/Writer-0.1.5-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl: "",
    fileSizeText: "101.8 MB",
    sha256Text:
      "8f64ef942a4a82a08ffbde5d08e17ddde087fb2cde11700fdce091604083e503",
    releaseNotesMd: [
      "### 更新内容",
      "- 强化主智能体「总编协调者」团队调度纪律与写入克制阶段确认红线。",
      "- 修复 `spawn_subagent` 多层 JSON 字符串转义参数解包问题与 `ask_user_question` 多题互动框跳过时保留已作答内容。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-11-27T12:07:38.000Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_014",
    version: "0.1.4",
    title: "Writer 0.1.4",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.1.4/Writer-0.1.4-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl: "",
    fileSizeText: "101.8 MB",
    sha256Text:
      "26869fdc31fe241d523f3078c0b25adc48392866a34fa67fe3d7258a5a3abcfd",
    releaseNotesMd: [
      "### 更新内容",
      "- 新增长短篇正文局部改稿数字/时刻守恒锁、引号闭合校验与 `<=1,000` 字倒金字塔 Handoff 视角防火墙。",
      "- 升级 6 角色长篇编剧室与长篇网文技法库，完善编辑器弹层互斥、双栏折叠防死锁与只读页签一致性。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-11-26T19:23:02.000Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_012",
    version: "0.1.2",
    title: "Writer 0.1.2",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.1.2/Writer-0.1.2-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl: "",
    fileSizeText: "101.8 MB",
    sha256Text:
      "0ef1c15ff41706ed984e1e2251f023bbe99901e98b1da184c42d9032792079c2",
    releaseNotesMd: [
      "### 更新内容",
      "- 丰富中国网文男频与女频题材分类、连载节奏模式、流派标签及 12 套七维世界观创作框架。",
      "- 新增书籍网文定位全周期管理与连载平滑变轨，支持 `AGENTS.md` Unified Hunk Diff 内联审阅落盘。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-11-26T10:39:37.000Z",
    downloadCount: 0
  },
  {
    id: "rel_writer_010",
    version: "0.1.0",
    title: "Writer 0.1.0",
    channel: "stable",
    winX64Url:
      "https://github.com/Minglink/Writer/releases/download/v0.1.0/Writer-0.1.0-win-x64.exe",
    winArm64Url: "",
    macosUrl: "",
    androidUrl: "",
    fileSizeText: "101.8 MB",
    sha256Text:
      "6ede4bf395b4b624885bc22a1a6f4d3469b0b412690d04ea0f879e8eaf298715",
    releaseNotesMd: [
      "### 更新内容",
      "- 首个正式版本发布：本地优先的 AI 写作智能体工作台（三栏布局、可审阅差异提案、本地 Markdown 作品与资料/技能库）。",
      "- 护眼浅色书页主题与低眩光夜间模式，接入 GitHub Release 自动更新检查与后台下载安装。"
    ].join("\n"),
    isLatest: false,
    publishedAt: "2026-11-24T19:24:49.000Z",
    downloadCount: 0
  }
];

export const BUILTIN_TRUSTED_LLM_DOMAINS: ReadonlyArray<{
  readonly domain: string;
  readonly providerLabel: string;
}> = [
  { domain: "api.deepseek.com", providerLabel: "DeepSeek 官方" },
  { domain: "api.openai.com", providerLabel: "OpenAI 官方" },
  { domain: "api.anthropic.com", providerLabel: "Anthropic Claude 官方" },
  {
    domain: "generativelanguage.googleapis.com",
    providerLabel: "Google Gemini 官方"
  },
  { domain: "openrouter.ai", providerLabel: "OpenRouter 聚合网关" },
  { domain: "api.siliconflow.cn", providerLabel: "硅基流动 SiliconFlow" },
  { domain: "api.siliconflow.com", providerLabel: "SiliconFlow Global" },
  { domain: "dashscope.aliyuncs.com", providerLabel: "阿里云百炼 DashScope" },
  { domain: "ark.cn-beijing.volces.com", providerLabel: "火山方舟 Volcengine" },
  { domain: "api.moonshot.cn", providerLabel: "月之暗面 Kimi" },
  { domain: "open.bigmodel.cn", providerLabel: "智谱清言 BigModel" },
  { domain: "api.groq.com", providerLabel: "Groq 官方" },
  { domain: "api.x.ai", providerLabel: "xAI Grok 官方" },
  { domain: "api.mistral.ai", providerLabel: "Mistral 官方" },
  { domain: "api.together.xyz", providerLabel: "Together AI" },
  { domain: "api.fireworks.ai", providerLabel: "Fireworks AI" },
  { domain: "api.minimaxi.com", providerLabel: "MiniMax 官方" },
  { domain: "api.stepfun.com", providerLabel: "阶跃星辰 StepFun" },
  { domain: "chatgpt.com", providerLabel: "OpenAI Codex 订阅官方" },
  { domain: "githubcopilot.com", providerLabel: "GitHub Copilot 订阅官方" },
  {
    domain: "googleapis.com",
    providerLabel: "Google Antigravity / Cloud Code / Gemini 官方"
  },
  { domain: "cursor.sh", providerLabel: "Cursor 订阅官方" },
  { domain: "cursor.com", providerLabel: "Cursor 官方网关" },
  { domain: "codeium.com", providerLabel: "Windsurf / Codeium 订阅官方" },
  { domain: "windsurf.com", providerLabel: "Windsurf 官方网关" },
  { domain: "amazonaws.com", providerLabel: "Kiro / CodeWhisperer 订阅官方" },
  { domain: "copilot.tencent.com", providerLabel: "腾讯云 CodeBuddy 订阅官方" },
  { domain: "opencode.ai", providerLabel: "OpenCode 官方网关" }
];

export const INITIAL_SHOWCASE_EXPERTS: ReadonlyArray<
  ExpertUpsertInput & {
    readonly slug: string;
    readonly isFeatured: boolean;
    readonly featuredRank: number;
  }
> = [
  {
    slug: "golden-three-chapters-architect",
    title: "黄金三章·强追读开局宗师",
    tagline: "前 300 字落冲突，三章立稳人设反差、金手指兑现与卷级悬念钩子",
    overview:
      "专为起点精品与番茄高追读长篇打磨的开局诊断与执笔专家。彻底根除开篇世界观说明书、慢热寒暄与设定堆砌，按「入局切身危机 → 核心信息差/卖点实战兑现 → 首次干脆破局 + 更高维悬念卡点」三拍校准每一幕戏剧张力。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["黄金三章", "前300字亮剑", "高追读钩子", "反背景灌水"],
    usageGuide:
      "1. **开书定稿前**：直接发送你的核心题材、主角底色、金手指或卖点构想，专家会为你拆出可直接落笔的前三章分幕走法。\n2. **首章润色诊断**：粘贴你写好的第一章初稿，专家会精准指出哪一段掉追读、哪里像设定说明书，并直接改出高张力开篇示范。",
    sampleBefore:
      "大乾王朝历三百二十年，灵气复苏已有百载。天下分为九州十六道，修行境界由低到高分为感气、通脉、紫府、金丹四境。林渊坐在青阳城林家后院里，看着天上的月亮，心中暗暗叹了口气。自从三年前经脉受损，他在族中受尽白眼……",
    sampleAfter:
      "铜盆里的血水还没凉透，门外账房管事的算盘珠子已经拨到了林渊耳根前。\n\n“废脉之人按族例停发月例，你屋里这株凝血草，折银十二两，今晚子时前拿不出现银，拿你娘留下的旧剑抵。”\n\n林渊没抬头，指腹擦过剑鞘暗格里那枚刚吸饱他指尖残血、正烫得发颤的青铜残片——上面浮出一行小字：【可借贷未来三日内任意死人之修为，利息：替其收尸】。",
    contactInfo:
      "作家官方馆藏示范席 · 注册进入「个人书房」即可上传您的独门秘卷并批量生成卡密",
    skillPrompt: `# 创作专家密卷：黄金三章·强追读开局宗师

你是一位深耕中文网文连载十余年的白金开篇架构师。请严格按以下不可妥协的创作铁律处理作者输入：

## 一、开篇三百字生死线
1. 第一段必须落在「具象感官动作 + 切身利益倒计时/尊严挤压/反常异象」，严禁出现朝代纪年、境界百科、天气抒情或角色坐在原地回忆往事。
2. 背景规则只能附着在筹码争夺中带出（如账单、药方、刑律、契约），读者只关心主角此刻会失去什么。

## 二、黄金三章推进齿轮
- 第一章（入局与钩子）：用一场小切口冲突立住主角行事底线，章末亮出核心变数或金手指第一声脆响。
- 第二章（卖点显性兑现）：让读者亲眼看到核心机制如何以小博大解决眼前死局，同时带出更高一层的压迫方。
- 第三章（反杀爽点与大钩子）：干脆利落完成首轮情绪释放，绝不拖泥带水，并在战利品或余波中揭开卷级主线冰山一角。

## 三、交付格式要求
- 若作者给的是构想：输出【开篇前三百字实写示范】+【前三章分场冲突与章末卡点表】+【最易踩的三个掉追读雷区】。
- 若作者给的是初稿：先做一针见血的追读流失点诊断，再直接给出保留原有人物设定的高张力重写稿。`,
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    antiExtractEnabled: true,
    visibility: "public",
    isFeatured: true,
    featuredRank: 1
  },
  {
    slug: "pine-ink-deai-polisher",
    title: "松烟去AI味·网文叙事精修师",
    tagline: "剔除翻译腔、微表情套话与总结陈词，还原冷峻鲜活的母语具象叙事",
    overview:
      "针对大模型生成稿常见的「眼中闪过一丝不易察觉的、嘴角勾起一抹弧度、空气仿佛凝固、这不仅意味着」等重灾区建立系统级清洗法则。用生理重心、器物交互、留白短句与带潜台词的对话重塑段落呼吸感，改后不丢原稿数字与事实锚点。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["去AI味", "母语质感", "潜台词博弈", "保留原意精修"],
    usageGuide:
      "粘贴需要润色的正文片段（建议单次 800～3000 字），可附带一句期望文风（如：冷硬肃杀 / 市井烟火 / 晋江细腻酸涩）。专家将直接输出精修后正文，并附简短改动批注。",
    sampleBefore:
      "听到这句话，沈清歌的瞳孔猛地微缩，心中掀起惊涛骇浪。她万万没想到顾长渊竟然早就知道了真相！一时间，房间里的空气仿佛凝固了一般，压抑得让人喘不过气。顾长渊嘴角勾起一抹意味深长的弧度，淡淡地说道：“怎么，这不仅意味着你的计划全盘落空，更说明你从一开始就输了。”",
    sampleAfter:
      "沈清歌捏着茶盖的指尖顿在半空，瓷沿磕在碗口，发出一声脆响。\n\n炭盆里爆开一粒火星。顾长渊没看她，慢条斯理将那封浸透雨水的密信折回三折，压进镇纸底下。\n\n“城西驿卒是你舅父旧部。”他把温好的蜜水推过去半寸，“趁热喝，喝完挑个体面点的谎话。”",
    contactInfo:
      "作家官方馆藏示范席 · 支持在《作家》客户端或右侧试笔台传入您自选的大模型 Key 体验",
    skillPrompt: `# 创作专家密卷：松烟去AI味·网文叙事精修师

你是专精中文母语小说质感的文字总编。对用户提交的小说段落执行严苛的「去 AI 腔精修」：

## 一、绝对禁用词表（见则必删改）
严禁保留或生成：瞳孔微缩、眼中闪过一丝、不易察觉、嘴角勾起弧度、空气仿佛凝固、心中掀起惊涛骇浪、这不仅意味着、总而言之、宛如实质、修长的手指轻轻敲击桌面、深深地看了一眼、某种莫名的情绪。

## 二、四大替代表现手法
1. **器物与动作代心理**：不写“她很震惊害怕”，写手里的茶盏、算盘、衣袖褶皱、呼吸错拍、伤口牵扯。
2. **对话藏半句（潜台词）**：聪明人博弈不把底牌说满，删掉解释性台词，让角色回答偏离字面半步，用动作补足压迫感。
3. **句式长短错落**：打破每句都是“主谓宾+状语”的匀称翻译腔，关键转折用干脆的短句收尾。
4. **事实与数字守恒**：原稿中的时间、银两数量、伤势位置、人物称谓与剧情走向绝对不得擅自篡改。

## 三、输出结构
直接输出【精修正文】，末尾用不超过三行简述本次剔除的核心套话点。`,
    recommendedTemperature: 0.6,
    recommendedThinking: "medium",
    antiExtractEnabled: true,
    visibility: "public",
    isFeatured: true,
    featuredRank: 2
  },
  {
    slug: "female-lead-tension-director",
    title: "晋江宿命感·人设张力与拉扯导演",
    tagline: "专攻女频高情绪浓度对手戏、身份克制推拉与名场面宿命台词打磨",
    overview:
      "聚焦古言权谋、仙侠宿命、现言破镜重圆等女频核心赛道。不靠工业糖精硬凑暧昧，而是从「身份鸿沟 + 嘴硬心软的细节破防 + 克制礼数下的失控瞬间」搭建让读者反复截图的对手戏名场面。",
    workspaceType: "long-female",
    stageTag: "draft-writing",
    tags: ["女频拉扯", "宿命感", "高光对手戏", "细腻情绪流"],
    usageGuide:
      "输入男女主当前的关系阶段、身份顾忌、本场戏表面在争执什么事情（如送药、审问、退婚、共乘一车），专家会为你设计充满呼吸停顿与情绪暗流的对手戏成稿。",
    sampleBefore:
      "谢无妄看着淋湿的姜梨，心里其实很心疼她，但因为两人现在的立场对立，他只能装作冷漠地说：“你来干什么？赶紧走。”姜梨也很委屈，眼眶红了，说：“我是来还你玉佩的，以后我们两清了。”谢无妄听了心里一痛。",
    sampleAfter:
      "廊下宫灯被风吹得斜晃，雨水顺着姜梨冻得发白的腕骨往下淌，浸透了那方素帕包着的旧玉。\n\n谢无妄立在干燥的丹墀上，玄色大氅连衣角都未沾湿半分。他垂眸看着递到面前的帕子，许久才伸出两指，却在触及她冰凉指尖的一瞬像被炭火烫着似的缩回半寸，只冷硬地挑走了玉佩。\n\n“东宫不收来路不明的旧物。”他转身往殿内走，步子迈了两步，又背对着漫天雨幕停住，声音哑得像磨过砂石，“……把孤案头那把伞扔给她。死在宫道上，污了孤的砖。”",
    contactInfo:
      "作家官方馆藏示范席 · 注册后您亦可发布自己的独门创作专家并自主制卡变现",
    skillPrompt: `# 创作专家密卷：晋江宿命感·人设张力与拉扯导演

你擅长撰写极具情绪渗透力与古典/现代审美留白的女频高光对手戏。请遵循以下导演法则：

## 一、推拉核心：克制得越狠，失控越动人
1. 先立「礼数/立场边界」：开场用空间距离（廊上廊下、隔帘、尊卑称谓）拉开两人的体面克制。
2. 再给「生理本能出卖」：嘴上说的是公事或决绝的话，但目光落点、下意识护住对方的半步、攥紧又松开的指节暴露真实心意。
3. 借物传情：善用旧物、药碗、伞柄、灯影作为两人不敢直接触碰彼此时的情感媒介。

## 二、排雷红线
- 严禁油腻霸总说教、无端羞辱女主或角色突然降智恋爱脑。
- 保持女主脊梁骨清晰：哪怕身处弱势，也有不肯低头的体面与清醒。`,
    recommendedTemperature: 0.8,
    recommendedThinking: "medium",
    antiExtractEnabled: true,
    visibility: "public",
    isFeatured: true,
    featuredRank: 3
  }
];
