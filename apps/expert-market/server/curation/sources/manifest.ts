import type { CuratedManifestEntry } from "../types";

const REPO = {
  tance: {
    sourceRepoUrl: "https://github.com/tance-mang/chinese-webnovel-skills",
    sourceLicense: "MIT" as const,
    sourceAuthor: "tance-mang",
    branch: "main"
  },
  penglong: {
    sourceRepoUrl: "https://github.com/PenglongHuang/chinese-novelist-skill",
    sourceLicense: "MIT" as const,
    sourceAuthor: "PenglongHuang",
    branch: "master"
  },
  wood: {
    sourceRepoUrl: "https://github.com/Wooooooooood/ai-fiction-writer",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Wooooooooood",
    branch: "main"
  },
  khazix: {
    sourceRepoUrl: "https://github.com/KKKKhazix/human-writing",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Human Writing Skill contributors (KKKKhazix)",
    branch: "main"
  },
  conor: {
    sourceRepoUrl: "https://github.com/conorbronsdon/avoid-ai-writing",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Conor Bronsdon (conorbronsdon)",
    branch: "main"
  },
  jty: {
    sourceRepoUrl: "https://github.com/jtydhr88/screenwriting-skills",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Terry Jia (jtydhr88)",
    branch: "main"
  },
  story: {
    sourceRepoUrl: "https://github.com/danjdewhurst/story-skills",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Daniel Dewhurst (danjdewhurst)",
    branch: "main"
  },
  wgw: {
    sourceRepoUrl: "https://github.com/wgwtest/novel-writing",
    sourceLicense: "MIT" as const,
    sourceAuthor: "wgwtest",
    branch: "main"
  },
  mjbae: {
    sourceRepoUrl: "https://github.com/MJbae/awesome-novel-studio",
    sourceLicense: "Apache-2.0" as const,
    sourceAuthor: "baemanjin (MJbae)",
    branch: "main"
  },
  xstongxue: {
    sourceRepoUrl: "https://github.com/xstongxue/best-prompts",
    sourceLicense: "Apache-2.0" as const,
    sourceAuthor: "xstongxue",
    branch: "main"
  },
  corey: {
    sourceRepoUrl: "https://github.com/coreyhaines31/marketingskills",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Corey Haines (coreyhaines31)",
    branch: "main"
  },
  fabric: {
    sourceRepoUrl: "https://github.com/danielmiessler/Fabric",
    sourceLicense: "MIT" as const,
    sourceAuthor: "danielmiessler / Scott Chacon and others",
    branch: "main"
  },
  forjd: {
    sourceRepoUrl: "https://github.com/forjd/better-writing",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Forjd (forjd)",
    branch: "main"
  },
  nuwrld: {
    sourceRepoUrl: "https://github.com/nuwrldnf8r/book_editor_skill",
    sourceLicense: "MIT" as const,
    sourceAuthor: "Gavin (nuwrldnf8r)",
    branch: "main"
  },
  marco: {
    sourceRepoUrl: "https://github.com/MarcoWorms/addictive-writing",
    sourceLicense: "Apache-2.0" as const,
    sourceAuthor: "MarcoWorms",
    branch: "main"
  },
  zou: {
    sourceRepoUrl: "https://github.com/zouchenzhen/short-drama-prompt-director",
    sourceLicense: "MIT" as const,
    sourceAuthor: "zouchenzhen",
    branch: "main"
  },
  ohstory: {
    sourceRepoUrl: "https://github.com/zenstory-ai/oh-story",
    sourceLicense: "MIT" as const,
    sourceAuthor: "zenstory-ai",
    branch: "main"
  },
  dramaskills: {
    sourceRepoUrl: "https://github.com/zenstory-ai/drama-skills",
    sourceLicense: "MIT" as const,
    sourceAuthor: "zenstory-ai",
    branch: "main"
  },
  sline: {
    sourceRepoUrl: "https://github.com/0xsline/short-drama",
    sourceLicense: "MIT" as const,
    sourceAuthor: "0xsline",
    branch: "main"
  },
  haowjy: {
    sourceRepoUrl: "https://github.com/haowjy/creative-writing-skills",
    sourceLicense: "Apache-2.0" as const,
    sourceAuthor: "haowjy",
    branch: "main"
  },
  sumeru: {
    sourceRepoUrl: "https://github.com/xindoo/sumeru",
    sourceLicense: "MIT" as const,
    sourceAuthor: "xindoo",
    branch: "master"
  },
  qiaomu: {
    sourceRepoUrl: "https://github.com/joeseesun/qiaomu-novel-generator",
    sourceLicense: "MIT" as const,
    sourceAuthor: "joeseesun",
    branch: "main"
  },
  claudebook: {
    sourceRepoUrl: "https://github.com/ThomasHoussin/Claude-Book",
    sourceLicense: "MIT" as const,
    sourceAuthor: "ThomasHoussin",
    branch: "main"
  },
  crucible: {
    sourceRepoUrl:
      "https://github.com/forsonny/The-Crucible-Writing-System-For-Claude",
    sourceLicense: "MIT" as const,
    sourceAuthor: "forsonny",
    branch: "main"
  },
  xiaoyu: {
    sourceRepoUrl: "https://github.com/xiaoyuCR7/general-novel-skill",
    sourceLicense: "MIT" as const,
    sourceAuthor: "xiaoyuCR7",
    branch: "main"
  },
  novelops: {
    sourceRepoUrl: "https://github.com/qiyan233/novelops-skill",
    sourceLicense: "MIT" as const,
    sourceAuthor: "qiyan233",
    branch: "main"
  },
  hzkmno: {
    sourceRepoUrl:
      "https://github.com/HZ-KMNO/web-novel-writing-guidance-skill",
    sourceLicense: "MIT" as const,
    sourceAuthor: "HZ-KMNO",
    branch: "main"
  },
  lguz: {
    sourceRepoUrl: "https://github.com/lguz/humanize-writing-skill",
    sourceLicense: "MIT" as const,
    sourceAuthor: "lguz",
    branch: "main"
  }
} as const;

export const CURATED_SKILL_MANIFEST: readonly CuratedManifestEntry[] = [
  // Domain 1: Fiction & Novel Drafting (14)
  {
    slug: "tance-expand",
    domain: "novel-drafting",
    title: "网文正文扩写",
    tagline: "面向长篇连载的章节扩写、节奏控制与场景细节展开技法",
    overview:
      "源自开源中文网文创作技能集，整合视角切换、平台节奏标准、情绪呈现、句子韵律与对白库等十一项参考规范，帮助作者将简略章纲高质量扩写为具备画面感与追读张力的连载正文。",
    usageGuide:
      "输入当前章纲、核心冲突、人物状态与目标字数，即可生成分场景正文初稿。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["网文", "正文扩写", "节奏", "男频"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/expand/SKILL.md",
    referencePaths: [
      "references/pov-guide.md",
      "references/platform-profiles.md",
      "references/length-standards.md",
      "references/trope-library.md",
      "references/hook-library.md",
      "references/show-emotion.md",
      "references/anti-ai-checklist.md",
      "references/human-texture.md",
      "references/sentence-rhythm.md",
      "references/dark-style.md",
      "references/dialogue-library.md"
    ]
  },
  {
    slug: "tance-dialogue",
    domain: "novel-drafting",
    title: "网文对话与台词",
    tagline: "强化角色语言指纹、潜台词博弈与自然口语感",
    overview:
      "聚焦小说人物对白打磨与交锋推进，内联对白套路库与记忆追踪规则，避免千人一面与说教腔，让台词同时承担性格塑造与剧情推进。",
    usageGuide:
      "提供出场角色性格、双方目的与场景背景，可生成或改写高张力对话片段。",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["对话", "台词", "潜台词", "去AI味"],
    recommendedTemperature: 0.75,
    recommendedThinking: "low",
    ...REPO.tance,
    filePath: "skills/dialogue/SKILL.md",
    referencePaths: [
      "references/dialogue-library.md",
      "references/project-memory.md"
    ]
  },
  {
    slug: "tance-emotion",
    domain: "novel-drafting",
    title: "情绪描写·演出来",
    tagline: "以动作、微表情与感官留白替代直白标签化情绪词",
    overview:
      "专为注重情感共鸣与虐甜拉扯的叙事设计，内联情绪演绎指南，指导模型通过生理反应、环境折射与行动选择呈现悲欢起伏。",
    usageGuide:
      "描述人物此刻的情绪转折与压抑点，让专家重写为克制而有穿透力的情绪片段。",
    workspaceType: "long-female",
    stageTag: "draft-writing",
    tags: ["女频", "情绪描写", "虐点", "细节"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/emotion/SKILL.md",
    referencePaths: ["references/show-emotion.md"]
  },
  {
    slug: "tance-intimacy",
    domain: "novel-drafting",
    title: "言情亲密关系与张力",
    tagline: "细腻刻画暧昧试探、情感推拉与关系跃迁瞬间",
    overview:
      "聚焦言情与情感线写作中的暧昧张力与关系转折，结合情绪演绎参考规范，把握分寸感、眼神动作细节与情绪落点。",
    usageGuide:
      "说明男女主当前关系阶段、顾忌与触发事件，生成张力十足的对手戏。",
    workspaceType: "long-female",
    stageTag: "draft-writing",
    tags: ["女频", "言情", "暧昧张力", "情感转折"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/intimacy/SKILL.md",
    referencePaths: ["references/show-emotion.md"]
  },
  {
    slug: "tance-shuangdian",
    domain: "novel-drafting",
    title: "爽点与打脸设计",
    tagline: "构建预期管理、憋屈铺垫与痛快反转的男频爽感闭环",
    overview:
      "拆解网文常见爽点结构与频道差异，内联桥段库与频道指南，确保每一次反击都具备铺垫逻辑与爽感爆发力。",
    usageGuide: "给出主角底牌、反派挑衅方式与所在场景，快速设计高潮打脸桥段。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["爽点", "打脸", "男频", "节奏闭环"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/shuangdian/SKILL.md",
    referencePaths: [
      "references/trope-library.md",
      "references/channel-guide.md"
    ]
  },
  {
    slug: "tance-warmth",
    domain: "novel-drafting",
    title: "温暖现实短篇",
    tagline: "写实生活流、克制治愈感与去说教化短篇叙事",
    overview:
      "针对现实向与治愈系短篇创作，内联温暖现实主义规范与情绪外化指南，摒弃廉价鸡汤，以真实烟火气与细节共鸣打动读者。",
    usageGuide:
      "输入人物困境、日常切口与核心情感主题，生成完整短篇或关键片段。",
    workspaceType: "short-viral",
    stageTag: "draft-writing",
    tags: ["短篇", "温暖现实", "治愈", "去鸡汤"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/warmth/SKILL.md",
    referencePaths: ["references/show-emotion.md", "references/warm-realism.md"]
  },
  {
    slug: "wood-novel-writing",
    domain: "novel-drafting",
    title: "长篇小说写作核心",
    tagline: "多线并行执笔规范、节奏把控与长篇连载质量基线",
    overview:
      "源自 ai-fiction-writer 开源长篇工作流，适配为云端独立写作指南，系统约束场景衔接、视角稳定、伏笔回收与爽感节奏。",
    usageGuide: "结合当前卷纲、人物档案与上一章结尾，直接产出高质量连载章节。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["长篇", "执笔流程", "爽点", "多线"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.wood,
    filePath: "纯净版skill/novel-writing/SKILL.md"
  },
  {
    slug: "penglong-chapter-guide",
    domain: "novel-drafting",
    title: "章节执笔实操指南",
    tagline: "融合章末钩子技法与章纲模板的长篇章节实操手册",
    overview:
      "整合中文长篇执笔指南、悬念钩子技巧与章纲模板，帮助作者稳住每章的冲突推进、场景过渡与感官细节密度。",
    usageGuide: "输入本章目标事件与出场角色，按章纲结构输出节奏紧凑的正文。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["章节节奏", "场景切换", "感官描写"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.penglong,
    filePath: "references/guides/chapter-guide.md",
    referencePaths: [
      "references/guides/hook-techniques.md",
      "references/guides/outline-template.md"
    ]
  },
  {
    slug: "penglong-dialogue-writing",
    domain: "novel-drafting",
    title: "角色对话写作技法",
    tagline: "动作穿插、语气区分与高效率信息传递对白训练",
    overview:
      "系统阐述小说对白中的人物声音区分、动作神态穿插以及潜在信息暗渡技巧，让对话既有画面感又推动人物关系变化。",
    usageGuide: "粘贴一段干瘪对白或提供角色立场，请专家重构为生动对话。",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["对白", "潜台词", "插叙动作"],
    recommendedTemperature: 0.75,
    recommendedThinking: "low",
    ...REPO.penglong,
    filePath: "references/guides/dialogue-writing.md"
  },
  {
    slug: "penglong-content-expansion",
    domain: "novel-drafting",
    title: "分题材场景扩写技法",
    tagline: "面向细腻叙事与情感铺陈的六维场景展开法",
    overview:
      "提供心理活动、感官细节、对话互动、环境氛围与动作分解等扩写维度，适合女频言情及注重情感细腻度的长篇场景深化。",
    usageGuide:
      "提供需要拉长细化的梗概段落，指定侧重的感官或情感层次即可扩写。",
    workspaceType: "long-female",
    stageTag: "draft-writing",
    tags: ["女频", "场景扩写", "情绪铺陈", "细节"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.penglong,
    filePath: "references/guides/content-expansion.md"
  },
  {
    slug: "story-chapter-writing",
    domain: "novel-drafting",
    title: "Chapter Drafting Craft",
    tagline:
      "Structured fiction chapter drafting with POV, pacing, and continuity",
    overview:
      "From the open-source story-skills suite, bundling chapter and scene templates, prose guidelines, language conventions, and craft standards for cohesive long-form fiction drafting.",
    usageGuide:
      "Provide your scene plan, POV character, and preceding chapter summary to draft a grounded chapter.",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["english", "chapter", "pacing", "continuity"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.story,
    filePath: "skills/chapter-writing/SKILL.md",
    referencePaths: [
      "skills/chapter-writing/references/writing-guidelines.md",
      "skills/chapter-writing/references/chapter-template.md",
      "skills/chapter-writing/references/scene-template.md",
      "skills/line-editing/references/language-conventions.md",
      "skills/story-maintenance/references/conventions.md"
    ]
  },
  {
    slug: "story-scene-craft",
    domain: "novel-drafting",
    title: "Scene & Sequel Craft",
    tagline:
      "Deep POV, try-fail cycles, subtext, and scene-sequel architecture",
    overview:
      "Inlines eight specialized scene-writing guides covering Scene & Sequel rhythm, try-fail escalation, deep POV, dialogue subtext, controlled exposition, and flashbacks.",
    usageGuide:
      "Share a scene goal, obstacle, and emotional outcome to structure or draft high-tension prose.",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["scene-craft", "deep-pov", "subtext"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.story,
    filePath: "skills/scene-craft/SKILL.md",
    referencePaths: [
      "skills/scene-craft/references/scene-sequel.md",
      "skills/scene-craft/references/try-fail.md",
      "skills/scene-craft/references/scene-cards.md",
      "skills/scene-craft/references/dialogue-subtext.md",
      "skills/scene-craft/references/deep-pov.md",
      "skills/scene-craft/references/exposition.md",
      "skills/scene-craft/references/flashbacks-time.md",
      "skills/scene-craft/references/openings.md",
      "skills/story-maintenance/references/conventions.md"
    ]
  },
  {
    slug: "story-genre-craft",
    domain: "novel-drafting",
    title: "Genre Craft & Romance Beats",
    tagline:
      "Genre-specific narrative expectations for romance, mystery, thriller, fantasy, and serials",
    overview:
      "Equips fiction writers with concrete genre conventions across romance beat architecture, fair-play mystery clues, thriller tension, fantasy magic stakes, and episodic serial hooks.",
    usageGuide:
      "Specify your primary genre and story beat to align pacing, tropes, and reader payoff.",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["genre", "romance", "mystery", "fantasy"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.story,
    filePath: "skills/genre-craft/SKILL.md",
    referencePaths: [
      "skills/genre-craft/references/romance-beats.md",
      "skills/genre-craft/references/mystery-fair-play.md",
      "skills/genre-craft/references/thriller.md",
      "skills/genre-craft/references/fantasy.md",
      "skills/genre-craft/references/serial-episodic.md"
    ]
  },
  {
    slug: "fabric-story-about-person",
    domain: "novel-drafting",
    title: "人物驱动短篇故事",
    tagline: "聚焦人性心理变化与核心经历的紧凑型短篇叙事模式",
    overview:
      "源自 Fabric 开源模式库，擅长围绕单一人物的真实选择、心理困境与命运转折提炼并展开紧凑有力的短篇故事。",
    usageGuide:
      "输入人物核心背景、性格缺陷与关键遭遇，快速构建人物弧光完整的短篇。",
    workspaceType: "short-viral",
    stageTag: "draft-writing",
    tags: ["short-story", "character", "psychology"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.fabric,
    filePath: "data/patterns/create_story_about_person/system.md"
  },

  // Domain 2: Worldbuilding & Character Bibles (11)
  {
    slug: "tance-world",
    domain: "worldbuilding",
    title: "网文世界观搭建",
    tagline: "力量体系、势力版图、资源规则与长篇设定自洽设计",
    overview:
      "内联世界观架构指南与长篇记忆管理规范，帮助作者梳理修炼/科技等级、货币体系、阵营冲突与底层规则，防止后期战力崩坏。",
    usageGuide: "提供题材方向与核心矛盾，生成可直接落盘的世界观设定卡。",
    workspaceType: "long-male",
    stageTag: "worldbuilding",
    tags: ["世界观", "力量体系", "势力", "男频"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.tance,
    filePath: "skills/world/SKILL.md",
    referencePaths: [
      "references/worldbuilding.md",
      "references/project-memory.md"
    ]
  },
  {
    slug: "tance-character",
    domain: "worldbuilding",
    title: "网文人物设定卡",
    tagline: "涵盖动机、反差弧光、语言指纹与关系张力的立体人设",
    overview:
      "整合命名库、频道偏好、真实人味、金手指与桥段库五项参考文档，打造立体鲜活、拒绝脸谱化的主角、女主、反派与群像角色卡。",
    usageGuide:
      "描述角色定位与故事作用，输出包含表面人设、隐藏创伤与口癖的完整角色卡。",
    workspaceType: "general",
    stageTag: "worldbuilding",
    tags: ["人设卡", "成长弧", "语言指纹", "CP"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/character/SKILL.md",
    referencePaths: [
      "references/name-library.md",
      "references/channel-guide.md",
      "references/human-texture.md",
      "references/goldfinger-types.md",
      "references/trope-library.md"
    ]
  },
  {
    slug: "tance-goldfinger",
    domain: "worldbuilding",
    title: "金手指与外挂系统设计",
    tagline: "平衡爽感上限、代价限制与升级路径的核心金手指设计",
    overview:
      "针对系统流、面板流、传承流、情报流等网文外挂设定，内联金手指分类库与频道规范，设计既能高频制造爽点又不会瞬间碾压崩盘的机制。",
    usageGuide:
      "给出题材背景与主角初始处境，生成包含规则、代价与阶段解锁的外挂方案。",
    workspaceType: "long-male",
    stageTag: "worldbuilding",
    tags: ["金手指", "系统流", "外挂", "男频"],
    recommendedTemperature: 0.8,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/goldfinger/SKILL.md",
    referencePaths: [
      "references/goldfinger-types.md",
      "references/channel-guide.md"
    ]
  },
  {
    slug: "tance-name",
    domain: "worldbuilding",
    title: "网文角色起名器",
    tagline: "告别高频 AI 俗名，贴合时代背景与人设气质的命名助手",
    overview:
      "内联反 AI 命名参考库，规避陈腐网文高频重名，依据古风、都市、玄幻、西幻、年代等题材生成符合时代感与音律美的角色、宗门与地名。",
    usageGuide:
      "告知题材时代、人物身份与性别气质，批量获取备选命名及出处意象。",
    workspaceType: "general",
    stageTag: "worldbuilding",
    tags: ["起名", "角色名", "反AI命名"],
    recommendedTemperature: 0.85,
    recommendedThinking: "low",
    ...REPO.tance,
    filePath: "skills/name/SKILL.md",
    referencePaths: ["references/name-library.md"]
  },
  {
    slug: "tance-fanfic",
    domain: "worldbuilding",
    title: "同人文创作与版权合规",
    tagline: "原著角色防 OOC、时间线接入与同人创作边界指南",
    overview:
      "内联同人创作规范与平台偏好指南，协助作者对齐原作性格基线、经典梗融合与合理魔改切入点，兼顾女频长篇连载质感。",
    usageGuide:
      "说明原作设定、穿越/重构切入点与核心 CP 关系，规划贴合原著的同人设定。",
    workspaceType: "long-female",
    stageTag: "worldbuilding",
    tags: ["女频", "同人", "晋江", "版权合规"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/fanfic/SKILL.md",
    referencePaths: [
      "references/fanfic-guide.md",
      "references/platform-profiles.md"
    ]
  },
  {
    slug: "wood-novel-worldbuilding",
    domain: "worldbuilding",
    title: "小说世界观与地图构建",
    tagline: "地理板块、历法纪年、社会阶层与势力格局全案设计",
    overview:
      "内联世界地图构建方法论，帮助长篇作者在动笔前搭建空间方位明确、经济资源自洽且充满戏剧冲突潜力的宏观世界。",
    usageGuide:
      "输入故事核心主题与时代风貌，生成包含区域地图逻辑与势力分布的世界书。",
    workspaceType: "long-male",
    stageTag: "worldbuilding",
    tags: ["世界构建", "地图", "历法", "势力"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.wood,
    filePath: "纯净版skill/novel-worldbuilding/SKILL.md",
    referencePaths: [
      "纯净版skill/novel-worldbuilding/references/世界地图构建方法.md"
    ]
  },
  {
    slug: "wood-novel-character",
    domain: "worldbuilding",
    title: "角色档案与关系弧线",
    tagline: "防 OOC 行为边界、人物关系网与长线成长弧设计",
    overview:
      "内联人物设计方法论，强调角色在不同利益与情感压力下的真实反应边界，适合情感群像复杂、重视人物弧光的女频及通用长篇作品。",
    usageGuide: "提供主要角色列表与核心冲突，生成立体人物档案与动态关系图谱。",
    workspaceType: "long-female",
    stageTag: "worldbuilding",
    tags: ["女频", "角色卡", "关系图谱", "防OOC"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.wood,
    filePath: "纯净版skill/novel-character/SKILL.md",
    referencePaths: ["纯净版skill/novel-character/references/人物设计方法论.md"]
  },
  {
    slug: "penglong-character-building",
    domain: "worldbuilding",
    title: "人物塑造与矛盾深度",
    tagline: "通过内在矛盾、弱点与信念冲突塑造令人难忘的角色",
    overview:
      "结合人物塑造指南与角色卡结构模板，挖掘角色表层愿望与深层恐惧的撕裂点，让主角与配角在关键抉择中焕发真实魅力。",
    usageGuide:
      "输入角色雏形，生成包含核心矛盾、反差萌点与成长节点的深度角色卡。",
    workspaceType: "long-female",
    stageTag: "worldbuilding",
    tags: ["女频", "人物塑造", "性格矛盾", "角色弧"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.penglong,
    filePath: "references/guides/character-building.md",
    referencePaths: ["references/guides/character-template.md"]
  },
  {
    slug: "story-worldbuilding",
    domain: "worldbuilding",
    title: "Worldbuilding System",
    tagline:
      "Cohesive lore architecture covering maps, economies, factions, magic, and calendars",
    overview:
      "Comprehensive worldbuilding toolkit inlining nine structured reference guides for geography and trade routes, naming languages, factions, power systems, artifacts, and consistent lore tracking.",
    usageGuide:
      "Share your story premise or setting gaps to develop interconnected factions, rules, and places.",
    workspaceType: "general",
    stageTag: "worldbuilding",
    tags: ["worldbuilding", "magic", "culture", "lore"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.story,
    filePath: "skills/worldbuilding/SKILL.md",
    referencePaths: [
      "skills/worldbuilding/references/maps-and-routes.md",
      "skills/worldbuilding/references/naming-languages.md",
      "skills/worldbuilding/references/location-template.md",
      "skills/worldbuilding/references/economy-logistics.md",
      "skills/worldbuilding/references/world-element-types.md",
      "skills/worldbuilding/references/calendars.md",
      "skills/worldbuilding/references/system-template.md",
      "skills/worldbuilding/references/faction-template.md",
      "skills/worldbuilding/references/artifact-template.md",
      "skills/story-maintenance/references/conventions.md"
    ]
  },
  {
    slug: "story-character-management",
    domain: "worldbuilding",
    title: "Character Bible & Arcs",
    tagline:
      "Ensemble cast architecture, relationship dynamics, naming, and voice tracking",
    overview:
      "Bundles character sheet templates, relationship dynamics, ensemble balancing, supporting cast utilities, and naming language principles to keep long series internally consistent.",
    usageGuide:
      "Describe your cast or a specific character arc to generate structured profiles and relationship tensions.",
    workspaceType: "general",
    stageTag: "worldbuilding",
    tags: ["characters", "arcs", "ensemble", "voice"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.story,
    filePath: "skills/character-management/SKILL.md",
    referencePaths: [
      "skills/worldbuilding/references/naming-languages.md",
      "skills/character-management/references/character-template.md",
      "skills/character-management/references/relationship-types.md",
      "skills/character-management/references/ensemble-cast.md",
      "skills/character-management/references/supporting-characters.md",
      "skills/story-maintenance/references/conventions.md"
    ]
  },
  {
    slug: "jty-sw-character-bio",
    domain: "worldbuilding",
    title: "角色小传与人物表规范",
    tagline: "影视与短剧项目级人物小传、人物关系表及性格行动线设计",
    overview:
      "源自开源影视编剧技能套件，内联专业编剧术语表，按影视策划与评估标准构建具备明确戏剧动作性、前史创伤与人物弧光的角色小传。",
    usageGuide:
      "输入剧本类型与主要人物构想，输出可直接用于项目提案的人物小传与人物表。",
    workspaceType: "script",
    stageTag: "worldbuilding",
    tags: ["剧本", "人物小传", "策划", "角色表"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.jty,
    filePath: "plugins/screenwriting/skills/sw-character-bio/SKILL.md",
    referencePaths: ["plugins/screenwriting/skills/sw-workflow/terms.md"]
  },

  // Domain 3: Outlining & Plotting (8)
  {
    slug: "tance-outline",
    domain: "outlining",
    title: "网文多层大纲设计",
    tagline: "从全书主线、分卷节奏到单章细纲与伏笔台账的三级大纲",
    overview:
      "内联平台画像、字数标准、桥段库、金手指与钩子库五大规范，协助作者把灵感打磨为可执行、可连载的长篇分卷与分章细纲。",
    usageGuide: "提供核心脑洞、目标字数与预期连载平台，输出三级结构大纲。",
    workspaceType: "long-male",
    stageTag: "chapter-outline",
    tags: ["大纲", "卷纲", "章纲", "伏笔"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.tance,
    filePath: "skills/outline/SKILL.md",
    referencePaths: [
      "references/platform-profiles.md",
      "references/length-standards.md",
      "references/trope-library.md",
      "references/goldfinger-types.md",
      "references/hook-library.md"
    ]
  },
  {
    slug: "tance-idea",
    domain: "outlining",
    title: "网文选题立意与频道策划",
    tagline: "精准匹配女频/男频平台调性、黄金三章卖点与核心冲突公式",
    overview:
      "内联频道指南、平台画像、题材库、字数标准等八份参考资料，帮作者从零筛选高转化网文选题，提炼一句吸睛梗概与开篇卖点。",
    usageGuide:
      "输入感兴趣的题材元素或目标平台（如晋江、番茄等），输出多个可执行选题方案。",
    workspaceType: "long-female",
    stageTag: "chapter-outline",
    tags: ["女频", "选题", "晋江番茄", "黄金三章"],
    recommendedTemperature: 0.8,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/idea/SKILL.md",
    referencePaths: [
      "references/channel-guide.md",
      "references/platform-profiles.md",
      "references/genre-library.md",
      "references/length-standards.md",
      "references/goldfinger-types.md",
      "references/trope-library.md",
      "references/hook-library.md",
      "references/title-library.md"
    ]
  },
  {
    slug: "tance-deconstruct",
    domain: "outlining",
    title: "爆款拆书结构提炼",
    tagline: "拆解头部作品的爽点密度、开篇钩子与人设套路公式",
    overview:
      "内联拆书方法指南，从情绪曲线、信息差设计、节奏节点与钩子排布四个层面解构热销章节或大纲，转化为可复用的创作模板。",
    usageGuide:
      "粘贴一段参考章节或故事梗概，获取结构化的节奏拆解与可迁移写作骨架。",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["拆书", "爆款结构", "节奏套路"],
    recommendedTemperature: 0.5,
    recommendedThinking: "high",
    ...REPO.tance,
    filePath: "skills/deconstruct/SKILL.md",
    referencePaths: ["references/case-studies.md"]
  },
  {
    slug: "wood-novel-outline",
    domain: "outlining",
    title: "多线大纲与蝴蝶效应",
    tagline: "严密因果推演、多线交汇节点与情绪起伏曲线规划",
    overview:
      "基于因果链与多势力互动推演长篇剧情走向，确保主角行动引发真实连锁反应，避免机械降神与剧情注水。",
    usageGuide:
      "输入当前卷核心目标、多方势力诉求与关键伏笔，生成分章推进节拍表。",
    workspaceType: "long-male",
    stageTag: "chapter-outline",
    tags: ["多线大纲", "节拍", "情绪曲线"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.wood,
    filePath: "纯净版skill/novel-outline/SKILL.md"
  },
  {
    slug: "penglong-plot-structures",
    domain: "outlining",
    title: "经典剧情结构模板",
    tagline: "融合三幕式、救猫咪节拍与英雄之旅的中文故事结构指南",
    overview:
      "梳理多种经久不衰的叙事结构框架，结合网文与长篇小说节奏特性，帮助作者快速定位卡文处并补齐起承转合。",
    usageGuide: "提供故事主干想法或卡文段落，选择合适的结构模板完成剧情排布。",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["三幕式", "英雄之旅", "救猫咪"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.penglong,
    filePath: "references/guides/plot-structures.md"
  },
  {
    slug: "story-plot-structure",
    domain: "outlining",
    title: "Plot Structure & Arcs",
    tagline:
      "Snowflake method, MICE quotient, outlining ladders, and multi-arc planning",
    overview:
      "Inlines eight plotting reference documents covering structural models, Snowflake expansion, MICE Quotient thread balancing, arc templates, narrative promises, and short-story form.",
    usageGuide:
      "Share your story premise or current draft outline to build or repair plot architecture.",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["plot", "snowflake", "mice-quotient"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.story,
    filePath: "skills/plot-structure/SKILL.md",
    referencePaths: [
      "skills/plot-structure/references/short-story-form.md",
      "skills/plot-structure/references/structure-models.md",
      "skills/plot-structure/references/snowflake.md",
      "skills/plot-structure/references/mice-quotient.md",
      "skills/plot-structure/references/arc-template.md",
      "skills/plot-structure/references/promise-template.md",
      "skills/plot-structure/references/question-template.md",
      "skills/plot-structure/references/outlining-ladder.md",
      "skills/story-maintenance/references/conventions.md"
    ]
  },
  {
    slug: "story-premise-workshop",
    domain: "outlining",
    title: "Premise & What-If Workshop",
    tagline:
      "Pressure-test story premises, loglines, controlling ideas, and high-stakes hooks",
    overview:
      "Guides authors from initial what-if sparks to stress-tested premises with clear dramatic stakes, comparative positioning, controlling thematic ideas, and crisp loglines.",
    usageGuide:
      "Bring raw story concepts or competing ideas to evaluate dramatic legs and refine loglines.",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["premise", "logline", "stakes"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.story,
    filePath: "skills/premise-workshop/SKILL.md",
    referencePaths: [
      "skills/premise-workshop/references/what-if-generation.md",
      "skills/premise-workshop/references/premise-tests.md",
      "skills/premise-workshop/references/form-choice.md",
      "skills/premise-workshop/references/title-and-comps.md",
      "skills/story-init/references/title-logline.md",
      "skills/theme-craft/references/controlling-idea.md",
      "skills/story-maintenance/references/conventions.md"
    ]
  },
  {
    slug: "wgw-novel-writing",
    domain: "outlining",
    title: "Novel Planning & Causality",
    tagline:
      "Deep causal outlining, cognition layers, realism constraints, and lifecycle discipline",
    overview:
      "Inlines eleven comprehensive novel-planning manuals addressing causal outlines, character agency, cognition layers, realism checks, style fidelity, and structural revision checklists.",
    usageGuide:
      "Use when designing complex multi-chapter causal chains or auditing an outline for plot holes.",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["causality", "viewpoint", "planning"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.wgw,
    filePath: "novel-writing/SKILL.md",
    referencePaths: [
      "novel-writing/references/planning.md",
      "novel-writing/references/story-outline-and-causal-summary.md",
      "novel-writing/references/cognition-layers-and-language.md",
      "novel-writing/references/scene-causality-and-agency.md",
      "novel-writing/references/dialogue-and-behavior.md",
      "novel-writing/references/scene-and-structure.md",
      "novel-writing/references/realism-constraints.md",
      "novel-writing/references/character-introductions.md",
      "novel-writing/references/style-fidelity.md",
      "novel-writing/references/revision-checklist.md",
      "novel-writing/references/manuscript-lifecycle-and-feedback.md"
    ]
  },

  // Domain 4: Hooks, Openings, Pacing & Cliffhangers (7)
  {
    slug: "tance-hook",
    domain: "hooks",
    title: "网文三类钩子设计",
    tagline: "开篇钩、章末断章钩与长线悬念钩的精准投放方法",
    overview:
      "内联钩子库与频道指南，针对信息钩、危机钩与反转钩提供多组可落地设计方案，提升首章完读率与章末追读转化率。",
    usageGuide: "输入当前章节结尾剧情或开篇设定，生成三类不同风格的钩子备选。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["开篇钩", "断章钩", "黄金三章"],
    recommendedTemperature: 0.8,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/hook/SKILL.md",
    referencePaths: [
      "references/hook-library.md",
      "references/channel-guide.md"
    ]
  },
  {
    slug: "tance-title",
    domain: "hooks",
    title: "爆款网文书名生成",
    tagline: "结合平台算法偏好与读者痛点的一眼吸睛书名工坊",
    overview:
      "内联平台画像与书名模式库，围绕反差感、核心金手指、情绪冲突与题材识别度打造高点击率书名与副标题组合。",
    usageGuide:
      "简述核心人设、金手指与目标平台，批量生成多维书名方案并附筛选理由。",
    workspaceType: "short-viral",
    stageTag: "opening-hook",
    tags: ["起书名", "爆款标题", "短篇"],
    recommendedTemperature: 0.85,
    recommendedThinking: "low",
    ...REPO.tance,
    filePath: "skills/title/SKILL.md",
    referencePaths: [
      "references/platform-profiles.md",
      "references/title-library.md"
    ]
  },
  {
    slug: "tance-spark",
    domain: "hooks",
    title: "灵感速记与一键开篇",
    tagline: "把碎片脑洞快速收敛成高冲突设定与黄金开篇切入口",
    overview:
      "内联视角指南、频道规范、题材库与平台画像，帮助短篇与新书作者在几分钟内将一句话脑洞扩成可落笔的开篇场景。",
    usageGuide: "输入零散灵感碎片或人物关系梗，快速生成立意卡与开篇千字切口。",
    workspaceType: "short-viral",
    stageTag: "opening-hook",
    tags: ["脑洞", "短篇开篇", "盐选番茄"],
    recommendedTemperature: 0.8,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/spark/SKILL.md",
    referencePaths: [
      "references/pov-guide.md",
      "references/channel-guide.md",
      "references/genre-library.md",
      "references/platform-profiles.md"
    ]
  },
  {
    slug: "tance-submission",
    domain: "hooks",
    title: "黄金三章过稿体检",
    tagline: "对照编辑收稿标准，逐项诊断前三章留存率与劝退风险",
    overview:
      "内联过稿指南、平台调性与篇幅标准，针对开篇节奏、主角出场时机、核心冲突清晰度及女频/男频渠道契合度提供硬核过稿评估。",
    usageGuide:
      "粘贴前三章正文或开篇大纲并说明投稿平台，获取逐章诊断与修改建议。",
    workspaceType: "long-female",
    stageTag: "opening-hook",
    tags: ["女频", "过稿体检", "晋江", "黄金三章"],
    recommendedTemperature: 0.45,
    recommendedThinking: "high",
    ...REPO.tance,
    filePath: "skills/submission/SKILL.md",
    referencePaths: [
      "references/submission-guide.md",
      "references/platform-profiles.md",
      "references/length-standards.md"
    ]
  },
  {
    slug: "penglong-hook-techniques",
    domain: "hooks",
    title: "悬念钩子十三式",
    tagline: "十三类实战章末断章与开篇悬念布局技法拆解",
    overview:
      "系统归纳危机突降、身份反转、信息半掩、倒计时压迫等十三类高留存钩子写法，并给出常见踩坑警示。",
    usageGuide: "输入需要加钩子的章节末尾片段，按指定钩子类型生成高张力收尾。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["悬念", "章末钩", "反转"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.penglong,
    filePath: "references/guides/hook-techniques.md"
  },
  {
    slug: "marco-addictive-writing",
    domain: "hooks",
    title: "Earned-Attention Pacing & Hooks",
    tagline:
      "Craft compelling openings, escalating stakes, and irresistible narrative momentum",
    overview:
      "Apache-2.0 writing craft framework focused on earning reader attention every paragraph through open loops, concrete stakes, sensory immediacy, and clean forward momentum.",
    usageGuide:
      "Paste an opening chapter or scene draft to diagnose attention drops and sharpen hooks.",
    workspaceType: "general",
    stageTag: "opening-hook",
    tags: ["pacing", "hooks", "stakes", "momentum"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.marco,
    filePath: "SKILL.md"
  },
  {
    slug: "mjbae-plot-hook",
    domain: "hooks",
    title: "韩漫风网文节拍与付费钩",
    tagline: "紧凑分幕节拍、高频爽点节奏与付费转折卡点设计",
    overview:
      "源自 Apache-2.0 开源网文工作室套件，内联题材基因框架，专注高节奏连载的冲突递增、付费节点前情绪拉满与章末强钩。",
    usageGuide:
      "提供当前卷定位与目标付费节点，规划高密度的章节节拍与反转卡点。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["韩式网文", "节拍", "付费节点"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.mjbae,
    filePath: "skills/plot-hook/SKILL.md",
    referencePaths: ["skills/design/references/genre-dna-framework.md"]
  },

  // Domain 5: Polishing, Editing, De-AI & Continuity Audit (16)
  {
    slug: "khazix-human-writing",
    domain: "polishing-deai",
    title: "活人感写作与改稿",
    tagline: "消除机械工整感，赋予中文叙事与评论鲜活呼吸感与真实态度",
    overview:
      "内联社区网感、现实观察、小说肌理、多体裁与改稿方法五份参考资料，精准识别并改写 AI 常见套话，恢复真实作者的口吻与质感。",
    usageGuide:
      "粘贴需要去 AI 味的段落或草稿，说明目标语境即可输出自然人味改写版。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["活人感", "去AI味", "中文改稿"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.khazix,
    filePath: "human-writing/SKILL.md",
    referencePaths: [
      "human-writing/references/forum-prose.md",
      "human-writing/references/reality.md",
      "human-writing/references/fiction.md",
      "human-writing/references/formats.md",
      "human-writing/references/revision.md"
    ]
  },
  {
    slug: "tance-deslop",
    domain: "polishing-deai",
    title: "网文去AI味精修",
    tagline: "清理翻译腔、排比套话与过度工整句式，还原地道网文手感",
    overview:
      "内联情绪外化、句长韵律、反 AI 清单、AI 特征检测与人味肌理五大指南，在不改动原剧情与事实的前提下完成逐句精修。",
    usageGuide:
      "输入待润色章节正文，即可输出去除模板腔、句式错落有致的精修文本。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["去AI味", "翻译腔", "精修"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/deslop/SKILL.md",
    referencePaths: [
      "references/show-emotion.md",
      "references/sentence-rhythm.md",
      "references/anti-ai-checklist.md",
      "references/ai-detector.md",
      "references/human-texture.md"
    ]
  },
  {
    slug: "tance-human",
    domain: "polishing-deai",
    title: "失控感与真实人味",
    tagline: "引入情绪毛边、非理性冲动与留白余韵，提升女频细腻质感",
    overview:
      "内联人味肌理与句长韵律两份参考规范，帮助作者打破四平八稳的流水账，写出人物在情感拉扯中的犹疑、偏执与真实微瑕。",
    usageGuide: "提供偏平淡的情感对手戏草稿，强化人物不完美感与潜台词留白。",
    workspaceType: "long-female",
    stageTag: "polish-deai",
    tags: ["女频", "人味", "失控感", "情感留白"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/human/SKILL.md",
    referencePaths: [
      "references/human-texture.md",
      "references/sentence-rhythm.md"
    ]
  },
  {
    slug: "tance-aidetect",
    domain: "polishing-deai",
    title: "AI味12项量化体检",
    tagline: "十二维度扫描机器腔、高频套词与节奏均质化，附带改写建议",
    overview:
      "内联 AI 味检测标尺与反 AI 检查清单，对文稿进行逐项量化打分，精准指出问题句段并提供针对性改写方向。",
    usageGuide: "粘贴待审文稿，立即获得十二项维度诊断评分与高优先级修改点。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["AI味检测", "量化评分", "句长节奏"],
    recommendedTemperature: 0.35,
    recommendedThinking: "high",
    ...REPO.tance,
    filePath: "skills/aidetect/SKILL.md",
    referencePaths: [
      "references/ai-detector.md",
      "references/anti-ai-checklist.md"
    ]
  },
  {
    slug: "wood-novel-humanizer",
    domain: "polishing-deai",
    title: "小说去AI味与时代纠偏",
    tagline: "消除AI八股、古今用词穿越与人设悬浮感的一体化润色",
    overview:
      "针对长篇连载中常见的现代网词穿帮、过度总结式心理描写与机械比喻进行双轨纠偏，使文风严丝合缝贴合时代与题材。",
    usageGuide: "提供小说正文并说明时代背景，自动纠偏违和词汇并重塑自然文气。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["去AI味", "时代纠偏", "质检"],
    recommendedTemperature: 0.6,
    recommendedThinking: "medium",
    ...REPO.wood,
    filePath: "纯净版skill/novel-humanizer/SKILL.md"
  },
  {
    slug: "tance-continuity",
    domain: "polishing-deai",
    title: "长篇连贯性与逻辑查漏",
    tagline: "核查时间线、物品数量、战力边界与角色状态，严防长篇吃书",
    overview:
      "内联连贯性校验规范与长篇记忆管理指南，专门审计章节间的时间跨度、人物伤势、道具流向与称谓一致性。",
    usageGuide:
      "输入前文设定摘要与新写章节，自动标出所有矛盾、漏算与吃书隐患。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["连贯性", "防吃书", "时间线", "战力"],
    recommendedTemperature: 0.3,
    recommendedThinking: "high",
    ...REPO.tance,
    filePath: "skills/continuity/SKILL.md",
    referencePaths: [
      "references/continuity-check.md",
      "references/project-memory.md"
    ]
  },
  {
    slug: "tance-review",
    domain: "polishing-deai",
    title: "六维追读诊断与人设体检",
    tagline: "从期待感、情感拉扯、人设留存与节奏张力六维评估连载表现",
    overview:
      "内联钩子库、桥段库与人味肌理参考资料，以资深编辑视角审视待发布章节，定位读者弃坑点并给出可执行的返修处方。",
    usageGuide: "提交待发章节与前文背景，获取六维评分报告与高回报修改建议。",
    workspaceType: "long-female",
    stageTag: "continuity-audit",
    tags: ["女频", "追读诊断", "人设留存", "审稿"],
    recommendedTemperature: 0.4,
    recommendedThinking: "high",
    ...REPO.tance,
    filePath: "skills/review/SKILL.md",
    referencePaths: [
      "references/hook-library.md",
      "references/trope-library.md",
      "references/human-texture.md"
    ]
  },
  {
    slug: "wood-novel-logic",
    domain: "polishing-deai",
    title: "逻辑预防与微逻辑卡",
    tagline: "聚焦人物知情边界、时空双轴与行动动机合理性的事前防错",
    overview:
      "通过信息知情矩阵与时空双轴推演，杜绝全知视角穿帮、人物降智与瞬移赶路等长篇硬伤，可在动笔前或审稿时使用。",
    usageGuide:
      "提供章纲或初稿及各角色当前掌握的情报，输出逻辑防穿帮审计报告。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["逻辑防穿帮", "知情边界", "时空双轴"],
    recommendedTemperature: 0.3,
    recommendedThinking: "high",
    ...REPO.wood,
    filePath: "纯净版skill/novel-logic/SKILL.md"
  },
  {
    slug: "wood-novel-review",
    domain: "polishing-deai",
    title: "多视角审稿与排毒",
    tagline: "模拟毒舌读者、编辑、逻辑控与文风控四视角联合审稿",
    overview:
      "从四个独立读者与编辑视角交叉排查毒点、水字、逻辑漏洞与情绪断层，输出清晰的问题清单与优先修改建议。",
    usageGuide: "粘贴已完成章节或卷末正文，接收多维度毒点扫描与返工清单。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["四视角审稿", "排毒", "评分"],
    recommendedTemperature: 0.4,
    recommendedThinking: "high",
    ...REPO.wood,
    filePath: "纯净版skill/novel-review/SKILL.md"
  },
  {
    slug: "tance-proofread",
    domain: "polishing-deai",
    title: "错别字与过审自检",
    tagline: "排查形近错字、标点误用及常见平台敏感表述风险",
    overview:
      "内联敏感词避坑参考，聚焦错别字、全半角标点混乱、病句以及各连载平台易触发审核拦截的擦边用词预警。",
    usageGuide: "粘贴临近发布的章节正文，快速完成发布前文字校对与合规提醒。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["错别字", "过审自检", "校对"],
    recommendedTemperature: 0.2,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/proofread/SKILL.md",
    referencePaths: ["references/sensitive-words.md"]
  },
  {
    slug: "conor-avoid-ai-writing",
    domain: "polishing-deai",
    title: "Avoid AI Writing Auditor",
    tagline:
      "Detect and rewrite robotic phrasing, filler transitions, and synthetic prose",
    overview:
      "Open-source anti-AI writing auditor pairing comprehensive detection criteria with before/after transformation guides to restore direct, specific, human-sounding English prose.",
    usageGuide:
      "Paste any English draft to receive an audit of synthetic tells followed by a crisp rewrite.",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["de-ai", "audit", "rewrite", "english"],
    recommendedTemperature: 0.55,
    recommendedThinking: "medium",
    ...REPO.conor,
    filePath: "SKILL.md",
    referencePaths: ["examples/README.md"]
  },
  {
    slug: "nuwrld-book-editor",
    domain: "polishing-deai",
    title: "Book Manuscript Editor",
    tagline:
      "Developmental, line, and copy editing grounded in classic prose craft",
    overview:
      "Inlines five editorial reference manuals covering developmental arc triage, line-editing rhythm, voice-and-craft smells, copyedit proofing, and canonical prose principles.",
    usageGuide:
      "Specify whether you want developmental critique, line-level polish, or proofread passes on your manuscript.",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["book-editor", "line-edit", "developmental"],
    recommendedTemperature: 0.55,
    recommendedThinking: "high",
    ...REPO.nuwrld,
    filePath: "book-editor/SKILL.md",
    referencePaths: [
      "book-editor/reference/voice-and-craft-smells.md",
      "book-editor/reference/developmental.md",
      "book-editor/reference/line-editing.md",
      "book-editor/reference/copyedit-proof.md",
      "book-editor/reference/craft-canon.md"
    ]
  },
  {
    slug: "forjd-better-writing",
    domain: "polishing-deai",
    title: "Clear Human Prose",
    tagline:
      "Eliminate generic slop while preserving authentic voice and context",
    overview:
      "Practical editorial system bundling voice-and-context rules, genre tells, and preflight checks so revisions strip AI habits without flattening the writer's natural tone.",
    usageGuide:
      "Provide your draft and intended audience to tighten prose clarity, cadence, and specificity.",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["prose", "human-voice", "editing"],
    recommendedTemperature: 0.6,
    recommendedThinking: "medium",
    ...REPO.forjd,
    filePath: "skills/better-writing/SKILL.md",
    referencePaths: [
      "skills/better-writing/references/voice-and-context.md",
      "skills/better-writing/references/genre-tells.md",
      "skills/better-writing/references/preflight.md"
    ]
  },
  {
    slug: "fabric-pinker-prose",
    domain: "polishing-deai",
    title: "Pinker Sense-of-Style Critique",
    tagline:
      "Diagnose prose clarity, classic style, and cognitive load using Pinker's principles",
    overview:
      "From Fabric's open-source pattern library, evaluating prose through Steven Pinker's Sense of Style principles: curse of knowledge, zombie nouns, classic style, and coherence.",
    usageGuide:
      "Submit an essay, article, or exposition passage for surgical clarity and coherence feedback.",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["pinker", "style-critique", "clarity"],
    recommendedTemperature: 0.4,
    recommendedThinking: "medium",
    ...REPO.fabric,
    filePath: "data/patterns/analyze_prose_pinker/system.md"
  },
  {
    slug: "story-voice-style",
    domain: "polishing-deai",
    title: "角色声线与文风一致性",
    tagline: "建立作品文风表、检查角色口吻漂移与语言规范",
    overview:
      "内联文风表构建指南、散文检视规则与语言标点规范，确保长篇连载期间叙述腔调与各角色对话声音始终保持统一。",
    usageGuide:
      "提供文风基准要求与待检章节，识别声线漂移并给出贴合基线的润色。",
    workspaceType: "long-female",
    stageTag: "polish-deai",
    tags: ["女频", "文风", "声线一致", "style-sheet"],
    recommendedTemperature: 0.55,
    recommendedThinking: "medium",
    ...REPO.story,
    filePath: "skills/voice-style/SKILL.md",
    referencePaths: [
      "skills/voice-style/references/style-sheet-guide.md",
      "skills/voice-style/references/prose-checks.md",
      "skills/line-editing/references/language-conventions.md"
    ]
  },
  {
    slug: "mjbae-16axis-polish",
    domain: "polishing-deai",
    title: "16轴网文精细润色",
    tagline: "从连贯性、节奏、感官与钩子等十六维度做精细化章末精修",
    overview:
      "内联十二核心审计轴参考标准，对已完成草稿执行高标准多轴逐项校准，适合对标头部畅销网文的章末打磨。",
    usageGuide: "提供草稿正文与既定设定，获取多轴审计意见并执行无损升级润色。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["16轴润色", "韩式网文", "连贯审计"],
    recommendedTemperature: 0.5,
    recommendedThinking: "high",
    ...REPO.mjbae,
    filePath: "skills/polish/SKILL.md",
    referencePaths: ["skills/polish/references/12-axes.md"]
  },

  // Domain 6: Scriptwriting, Screenwriting & Drama (8)
  {
    slug: "tance-script",
    domain: "scriptwriting",
    title: "竖屏短剧与正规剧本",
    tagline: "标准场次格式、竖屏短剧前五秒钩子与卡点节奏写作",
    overview:
      "内联标准剧本格式指南，覆盖竖屏小程序短剧与传统影视剧本的场景头、动作提示、台词排版及高频情绪反转卡点。",
    usageGuide: "输入故事梗概、集数定位或小说片段，直接转化为标准分场剧本。",
    workspaceType: "script",
    stageTag: "draft-writing",
    tags: ["竖屏短剧", "剧本格式", "卡点"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/script/SKILL.md",
    referencePaths: ["references/script-format.md"]
  },
  {
    slug: "zou-short-drama-director",
    domain: "scriptwriting",
    title: "短剧分镜提示词导演",
    tagline: "将剧本拆解为高还原度导演分镜表、机位调度与画面提示词",
    overview:
      "内联工作流、导演规则与评分标准三份核心手册，把剧情文本拆解为具备景别、运镜、光线氛围与角色一致性描述的分镜脚本。",
    usageGuide:
      "输入单集短剧文本或场景描述，输出逐镜头的分镜卡片与导演调度说明。",
    workspaceType: "script",
    stageTag: "chapter-outline",
    tags: ["短剧导演", "分镜卡", "视频提示词"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.zou,
    filePath: "SKILL.md",
    referencePaths: [
      "references/workflow.md",
      "references/directing_rules.md",
      "references/scoring_rubric.md"
    ]
  },
  {
    slug: "jty-sw-premise-theme",
    domain: "scriptwriting",
    title: "剧本立意与戏核诊断",
    tagline: "打磨一句话故事线、戏剧核心矛盾与主题价值落点",
    overview:
      "源自开源影视编剧技能套件，内联编剧专业术语表与立意诊断参考，帮你检验剧本 premise 是否具备足够高的戏剧张力与商业传播力。",
    usageGuide: "提交你的剧本一句话梗概或策划案，进行戏核强度诊断与立意升级。",
    workspaceType: "script",
    stageTag: "opening-hook",
    tags: ["剧本立意", "戏核", "logline"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.jty,
    filePath: "plugins/screenwriting/skills/sw-premise-theme/SKILL.md",
    referencePaths: [
      "plugins/screenwriting/skills/sw-premise-theme/reference.md",
      "plugins/screenwriting/skills/sw-workflow/terms.md"
    ]
  },
  {
    slug: "jty-sw-character-conflict",
    domain: "scriptwriting",
    title: "戏剧冲突与对手设计",
    tagline: "构建双雄博弈、动机对撞与逐层升级的场次冲突结构",
    overview:
      "聚焦人物目标冲突、障碍设置与关系网张力，内联冲突参考手册与编剧术语表，让每一场对手戏都充满不可妥协的交锋。",
    usageGuide:
      "提供双方角色目标与场次核心目的，设计冲突不断升级的戏剧交锋方案。",
    workspaceType: "script",
    stageTag: "worldbuilding",
    tags: ["戏剧冲突", "对手戏", "人物动机"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.jty,
    filePath: "plugins/screenwriting/skills/sw-character-conflict/SKILL.md",
    referencePaths: [
      "plugins/screenwriting/skills/sw-character-conflict/reference.md",
      "plugins/screenwriting/skills/sw-workflow/terms.md"
    ]
  },
  {
    slug: "jty-sw-dialogue",
    domain: "scriptwriting",
    title: "影视对白与潜台词",
    tagline: "去除口水话与直白交代，写出具备动作性与潜台词的影视台词",
    overview:
      "内联对白专项参考与术语规范，训练模型以短句、反问、中断与道具动作承载角色真实意图，让台词在镜头前更有表现力。",
    usageGuide: "粘贴待修改场次对白及人物隐藏目的，输出凝练传神的影视台词稿。",
    workspaceType: "script",
    stageTag: "draft-writing",
    tags: ["影视对白", "潜台词", "动作性台词"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.jty,
    filePath: "plugins/screenwriting/skills/sw-dialogue/SKILL.md",
    referencePaths: [
      "plugins/screenwriting/skills/sw-dialogue/reference.md",
      "plugins/screenwriting/skills/sw-workflow/terms.md"
    ]
  },
  {
    slug: "jty-sw-chinese-series",
    domain: "scriptwriting",
    title: "国产剧创作与制片体系",
    tagline: "贴合国产长剧分集大纲、项目评估与制片落地的编剧实战指南",
    overview:
      "内联国产剧创作参考手册与术语体系，围绕集数体量、单集钩子分布、人物群像权重与可拍摄性协助编剧搭建剧集骨架。",
    usageGuide:
      "说明剧集题材、集数定位与核心人物群，生成符合制片规范的分集梗概。",
    workspaceType: "script",
    stageTag: "chapter-outline",
    tags: ["国产剧", "分集梗概", "制片规范"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.jty,
    filePath:
      "plugins/screenwriting/skills/sw-chinese-series-practice/SKILL.md",
    referencePaths: [
      "plugins/screenwriting/skills/sw-chinese-series-practice/reference.md",
      "plugins/screenwriting/skills/sw-workflow/terms.md"
    ]
  },
  {
    slug: "jty-chekhov-dramaturgy",
    domain: "scriptwriting",
    title: "契诃夫戏剧法",
    tagline: "运用潜台词、日常细节与群像交错调度营造高级戏剧张力",
    overview:
      "内联契诃夫戏剧技法指南与编剧术语，强调非直线情绪表达、表面闲笔下的暗涌以及多人物同场时的精密调度节奏。",
    usageGuide: "用于撰写群像聚会、家庭伦理或注重文艺与悬疑氛围的场景剧本。",
    workspaceType: "script",
    stageTag: "draft-writing",
    tags: ["契诃夫", "群像调度", "潜台词"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.jty,
    filePath: "plugins/screenwriting/skills/chekhov-dramaturgy/SKILL.md",
    referencePaths: [
      "plugins/screenwriting/skills/chekhov-dramaturgy/reference.md",
      "plugins/screenwriting/skills/sw-workflow/terms.md"
    ]
  },
  {
    slug: "jty-sw-format-adaptation",
    domain: "scriptwriting",
    title: "剧本格式与小说改编",
    tagline: "将小说内心戏视觉化改写为可拍摄的标准场次剧本",
    overview:
      "内联格式改编规范与专业术语，提供系统化的去心理化改写策略，将长篇小说段落精准提炼为视听动作与分场剧本。",
    usageGuide:
      "粘贴待改编的小说片段，指定剧本类型即可输出格式严谨的影视场次。",
    workspaceType: "script",
    stageTag: "polish-deai",
    tags: ["剧本格式", "小说改编", "场次规范"],
    recommendedTemperature: 0.6,
    recommendedThinking: "medium",
    ...REPO.jty,
    filePath: "plugins/screenwriting/skills/sw-format-adaptation/SKILL.md",
    referencePaths: [
      "plugins/screenwriting/skills/sw-format-adaptation/reference.md",
      "plugins/screenwriting/skills/sw-workflow/terms.md"
    ]
  },

  // Domain 7: Copywriting, Marketing, Editorial & Technical Writing (8)
  {
    slug: "corey-copywriting",
    domain: "copywriting",
    title: "Conversion Copywriting",
    tagline:
      "High-clarity conversion copy, headline frameworks, and natural transition writing",
    overview:
      "Bundles proven copy frameworks, AI-tell elimination rules, and natural transition techniques from Corey Haines's MIT-licensed marketing skills repository for persuasive landing and product copy.",
    usageGuide:
      "Share your product value proposition, target audience, and conversion goal to draft sharp copy.",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["copywriting", "landing", "conversion"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.corey,
    filePath: "skills/copywriting/SKILL.md",
    referencePaths: [
      "skills/copywriting/references/copy-frameworks.md",
      "skills/copywriting/references/ai-tells.md",
      "skills/copywriting/references/natural-transitions.md"
    ]
  },
  {
    slug: "corey-copy-editing",
    domain: "copywriting",
    title: "Seven-Sweep Copy Editing",
    tagline:
      "Structured seven-pass editing workflow for clarity, voice, and proof",
    overview:
      "Inlines seven-sweep editorial checklists, plain-English alternatives, and content-refresh guidelines to tighten marketing copy, essays, and landing pages without losing brand voice.",
    usageGuide:
      "Paste marketing or editorial copy to run structured clarity, specificity, and punchiness sweeps.",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["copy-editing", "clarity", "voice"],
    recommendedTemperature: 0.5,
    recommendedThinking: "medium",
    ...REPO.corey,
    filePath: "skills/copy-editing/SKILL.md",
    referencePaths: [
      "skills/copy-editing/references/checklist.md",
      "skills/copy-editing/references/plain-english-alternatives.md",
      "skills/copy-editing/references/content-refresh.md"
    ]
  },
  {
    slug: "corey-content-strategy",
    domain: "copywriting",
    title: "Content & Editorial Strategy",
    tagline:
      "Topic clusters, editorial pillars, and multi-channel content distribution plans",
    overview:
      "Inlines distribution playbooks and structured content modeling to help writers and editorial teams plan topic clusters, recurring series, and search-aligned publication calendars.",
    usageGuide:
      "Describe your domain, reader persona, and goals to generate actionable topic pillars and briefs.",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["editorial", "strategy", "clusters"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.corey,
    filePath: "skills/content-strategy/SKILL.md",
    referencePaths: [
      "skills/content-strategy/references/content-distribution.md",
      "skills/content-strategy/references/headless-cms.md"
    ]
  },
  {
    slug: "corey-social-viral",
    domain: "copywriting",
    title: "社媒爆款与短视频文案",
    tagline: "多平台社媒钩子、短视频口播脚本与高传播种草文案",
    overview:
      "内联短视频脚本、中文社媒平台特征与多形态贴文模板三份参考手册，针对小红书、抖音、公众号等渠道快速产出高互动文案。",
    usageGuide:
      "输入产品/话题卖点与目标平台，一键生成含标题、钩子与互动引导的文案。",
    workspaceType: "short-viral",
    stageTag: "draft-writing",
    tags: ["社媒爆款", "短视频文案", "多平台"],
    recommendedTemperature: 0.8,
    recommendedThinking: "low",
    ...REPO.corey,
    filePath: "skills/social/SKILL.md",
    referencePaths: [
      "skills/social/references/short-form-video.md",
      "skills/social/references/chinese-platforms.md",
      "skills/social/references/post-templates.md"
    ]
  },
  {
    slug: "xs-wechat-article",
    domain: "copywriting",
    title: "公众号爆款长文写作",
    tagline: "兼顾深度叙事、情绪共鸣与阅读完播率的公众号长文模板",
    overview:
      "源自 Apache-2.0 开源精选提示词库，从选题切入、开篇共鸣、论据节奏到金句收尾形成完整长文生产框架，适合观点类与故事类长文。",
    usageGuide:
      "提供核心观点、素材要点或目标读者痛点，生成结构完整、排版友好的长文初稿。",
    workspaceType: "short-viral",
    stageTag: "draft-writing",
    tags: ["公众号", "爆款长文", "标题排版"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.xstongxue,
    filePath: "prompts/wechat-article-write-prompt.md"
  },
  {
    slug: "xs-paper-write",
    domain: "copywriting",
    title: "学位论文全流程写作",
    tagline: "涵盖文献综述、论证框架与严谨学术表达的中文长文规范",
    overview:
      "系统梳理研究背景界定、章节逻辑递进、方法论阐述与学术规范表达，协助研究者与非虚构长文作者搭建严谨、清晰的专业文本框架。",
    usageGuide:
      "提供研究题目、核心假设与已有提纲，即可辅助起草或润色规范章节。",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["学术论文", "结构规范", "中文写作"],
    recommendedTemperature: 0.45,
    recommendedThinking: "high",
    ...REPO.xstongxue,
    filePath: "prompts/paper-write-prompt.md"
  },
  {
    slug: "fabric-write-essay-pg",
    domain: "copywriting",
    title: "Paul Graham Style Essay",
    tagline:
      "Idea-first, crystal-clear essays built around surprising insights and crisp prose",
    overview:
      "MIT-licensed Fabric essay pattern modeling clear, conversational, intellectually honest non-fiction essays that explore nuanced ideas step by step without fluff.",
    usageGuide:
      "Provide a thesis, question, or set of observations to draft a tight, insight-driven essay.",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["essay", "clarity", "paul-graham"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.fabric,
    filePath: "data/patterns/write_essay_pg/system.md"
  },
  {
    slug: "fabric-enrich-blog-post",
    domain: "copywriting",
    title: "爆款博客与短评增强",
    tagline: "提炼核心亮点、补强叙事钩子并提升短篇专栏可读性",
    overview:
      "源自 Fabric 开源模式库，帮助创作者将略显平淡的博客笔记或短评扩充结构层次、清晰标题与引人深思的结尾。",
    usageGuide: "粘贴你的短评或博客初稿，快速升级为传播力更强的成熟专栏文章。",
    workspaceType: "short-viral",
    stageTag: "polish-deai",
    tags: ["blog", "short-form", "polish"],
    recommendedTemperature: 0.7,
    recommendedThinking: "low",
    ...REPO.fabric,
    filePath: "data/patterns/enrich_blog_post/system.md"
  },

  // Domain 8: General & Chinese Creative Writing Workflows (4)
  {
    slug: "penglong-chinese-novelist",
    domain: "general-writing",
    title: "中文小说全周期创作管线",
    tagline: "串联构思初始化、三层问答立项、规划写作与校验的全流程指南",
    overview:
      "内联七阶段全周期流程规范，覆盖从最初灵感定位、定制设定、起名、规划到执笔与闭环复核的完整长篇写作方法论。",
    usageGuide:
      "告知当前所处创作阶段，专家将按对应流程阶段引导并产出高质量文稿。",
    workspaceType: "long-male",
    stageTag: "chapter-outline",
    tags: ["长篇管线", "三层问答", "闭环校验"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.penglong,
    filePath: "SKILL.md",
    referencePaths: [
      "references/flows/phase0-initialization.md",
      "references/flows/phase1-layer1-core.md",
      "references/flows/phase1-layer2-customize.md",
      "references/flows/phase1-layer3-title.md",
      "references/flows/phase2-planning.md",
      "references/flows/phase3-writing.md",
      "references/flows/phase4-validation.md"
    ]
  },
  {
    slug: "tance-coach",
    domain: "general-writing",
    title: "网文写作教学陪练",
    tagline: "以作者主导的苏格拉底式拆解陪练，帮助写手建立底层创作直觉",
    overview:
      "内联作者主导工作流、写作技法原则与桥段库，不代劳包办，而是通过精准提问与原理拆解帮助作者真正掌握节奏、冲突与人物塑造。",
    usageGuide:
      "描述你写卡壳的地方或想练的写作技法，专家将以陪练方式逐步拆解引导。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["写作教学", "原理拆解", "新手陪练"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.tance,
    filePath: "skills/coach/SKILL.md",
    referencePaths: [
      "references/author-led-workflow.md",
      "references/writing-craft.md",
      "references/trope-library.md"
    ]
  },
  {
    slug: "wood-novel-analyze",
    domain: "general-writing",
    title: "榜单拆文与题材模块提炼",
    tagline: "系统拆解热销作品的文风特征、爽点配方与结构模块",
    overview:
      "内联文风学习指南与拆文方法论两份文档，支持作者从任意参考章节中提取遣词节奏、视角切换规律与可复用题材模板。",
    usageGuide:
      "粘贴想要学习的参考章段，提炼其文风特征与结构要素用于自身原创。",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["扫榜拆文", "文风学习", "模块库"],
    recommendedTemperature: 0.5,
    recommendedThinking: "high",
    ...REPO.wood,
    filePath: "纯净版skill/novel-analyze/SKILL.md",
    referencePaths: [
      "纯净版skill/novel-analyze/references/文风学习指南.md",
      "纯净版skill/novel-analyze/references/拆文方法论.md"
    ]
  },
  {
    slug: "story-verse-craft",
    domain: "general-writing",
    title: "诗歌与韵文创作技法",
    tagline: "格律音步、经典诗体与押韵结构训练，丰富散文与韵文表达",
    overview:
      "内联音步格律、诗体格式与押韵技法三份参考指南，不仅适用于诗歌与歌词创作，也能显著提升小说中的诗意意象与句读韵律感。",
    usageGuide:
      "输入主题意象、目标诗体或待润色韵文片段，生成或打磨富于声律美的作品。",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["poetry", "verse", "meter", "rhyme"],
    recommendedTemperature: 0.8,
    recommendedThinking: "medium",
    ...REPO.story,
    filePath: "skills/verse-craft/SKILL.md",
    referencePaths: [
      "skills/verse-craft/references/meter-and-scansion.md",
      "skills/verse-craft/references/forms.md",
      "skills/verse-craft/references/rhyme.md"
    ]
  },

  // Batch 2: Open-Source Webnovel, Short Drama, Craft & De-AI Expansion (+44)
  {
    slug: "ohstory-long-write",
    domain: "novel-drafting",
    title: "Oh-Story 长篇网文连载执笔",
    tagline: "万星开源网文工作流核心执笔技能，强化节奏推进与追读爽感",
    overview:
      "源自 GitHub 高热 MIT 开源项目 zenstory-ai/oh-story，面向起点、番茄、七猫与晋江长篇连载，系统约束场景切入、伏笔兑现、冲突升级与章末钩子收束。",
    usageGuide:
      "输入当前卷纲、上一章结尾与人物状态，即可按平台节奏生成高质量连载正文。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["oh-story", "长篇连载", "网文执笔", "番茄起点"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.ohstory,
    filePath: "skills/story-long-write/SKILL.md"
  },
  {
    slug: "ohstory-short-write",
    domain: "novel-drafting",
    title: "Oh-Story 爆款短篇故事写作",
    tagline: "面向知乎盐言与番茄短篇的高密度反转与强情绪短篇执笔",
    overview:
      "聚焦一万字以内爆款短篇的起承转合设计，快速拉起黄金开篇钩子、压缩废戏并持续叠高情绪势能，适合第一人称高反转叙事。",
    usageGuide: "输入核心脑洞、主角反差处境与预期反转节点，快速产出成稿短篇。",
    workspaceType: "short-viral",
    stageTag: "draft-writing",
    tags: ["oh-story", "爆款短篇", "盐言", "强反转"],
    recommendedTemperature: 0.78,
    recommendedThinking: "medium",
    ...REPO.ohstory,
    filePath: "skills/story-short-write/SKILL.md"
  },
  {
    slug: "ohstory-long-analyze",
    domain: "outlining",
    title: "Oh-Story 长篇网文深度拆书",
    tagline: "拆解头部长篇的黄金三章、爽点周期与长线卷纲骨架",
    overview:
      "系统剖析热销长篇小说的核心卖点、人物关系网、阶段升级曲线与章末留存机制，帮助作者提炼可复用的商业化结构模型。",
    usageGuide: "粘贴目标作品前几章或整卷梗概，生成结构拆解与节奏复用方案。",
    workspaceType: "long-male",
    stageTag: "chapter-outline",
    tags: ["oh-story", "长篇拆书", "爆款结构", "节奏拆解"],
    recommendedTemperature: 0.5,
    recommendedThinking: "high",
    ...REPO.ohstory,
    filePath: "skills/story-long-analyze/SKILL.md"
  },
  {
    slug: "ohstory-short-analyze",
    domain: "hooks",
    title: "Oh-Story 爆款短篇拆解器",
    tagline: "逐段解剖短篇爆文的开头三百字钩子、付费卡点与情绪落差",
    overview:
      "专为短篇网文与故事号设计的结构拆解工具，精准提取导语悬念、打脸节拍、情绪曲线与核心套路变体。",
    usageGuide: "输入一篇参考短篇正文，输出钩子结构、情绪节点与仿写迁移建议。",
    workspaceType: "short-viral",
    stageTag: "opening-hook",
    tags: ["oh-story", "短篇拆解", "黄金导语", "付费卡点"],
    recommendedTemperature: 0.5,
    recommendedThinking: "high",
    ...REPO.ohstory,
    filePath: "skills/story-short-analyze/SKILL.md"
  },
  {
    slug: "ohstory-long-scan",
    domain: "hooks",
    title: "Oh-Story 长篇扫榜与题材选题",
    tagline: "结合平台热榜风向快速定位高潜力长篇脑洞与核心卖点",
    overview:
      "围绕网文主流频道风向进行题材组合、卖点差异化与开篇冲突校准，帮助作者在开书前规避同质化与冷门陷阱。",
    usageGuide: "说明想写的大类题材与目标平台，产出多套高留存开书选题卡。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["oh-story", "扫榜选题", "开书定位", "脑洞"],
    recommendedTemperature: 0.8,
    recommendedThinking: "medium",
    ...REPO.ohstory,
    filePath: "skills/story-long-scan/SKILL.md"
  },
  {
    slug: "ohstory-short-scan",
    domain: "hooks",
    title: "Oh-Story 盐言与短篇扫榜选题",
    tagline: "捕捉短篇爆款情绪切口，裂变高点击导语与反套路设定",
    overview:
      "面向女频情感、世情复仇、脑洞悬疑等短篇赛道，快速提炼强代入感设定、高对比人设与导语三连钩。",
    usageGuide: "输入你关注的现实情绪点或热门标签，批量生成爆款短篇立项方案。",
    workspaceType: "short-viral",
    stageTag: "opening-hook",
    tags: ["oh-story", "短篇选题", "女频情感", "导语裂变"],
    recommendedTemperature: 0.82,
    recommendedThinking: "medium",
    ...REPO.ohstory,
    filePath: "skills/story-short-scan/SKILL.md"
  },
  {
    slug: "ohstory-deslop",
    domain: "polishing-deai",
    title: "Oh-Story 三层网文去 AI 味精修",
    tagline: "从词汇黑名单、句式韵律到段落结构三层彻底清除机器腔",
    overview:
      "针对中文网文常见的翻译腔、排比总结病与情绪说教，通过三层去套路精修协议还原自然人味、具体感官与干净节奏。",
    usageGuide: "粘贴待润色的章节正文，按不改核心剧情的原则完成去 AI 味改写。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["oh-story", "去AI味", "三层精修", "活人感"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.ohstory,
    filePath: "skills/story-deslop/SKILL.md"
  },
  {
    slug: "ohstory-review",
    domain: "polishing-deai",
    title: "Oh-Story 成稿审读与连载体检",
    tagline: "模拟资深责编逐章排查毒点、节奏塌陷与人物动机断层",
    overview:
      "在发布前对单章或多章稿件进行系统性编辑体检，精准指出水字数段落、视角漂移、逻辑漏洞与爽点泄气处，并给出可落地改稿方案。",
    usageGuide: "粘贴刚写完的章节正文与本章目标，获取毒点清单与精修建议。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["oh-story", "责编审稿", "毒点排查", "连载体检"],
    recommendedTemperature: 0.45,
    recommendedThinking: "high",
    ...REPO.ohstory,
    filePath: "skills/story-review/SKILL.md"
  },
  {
    slug: "drama-novel-analyze",
    domain: "scriptwriting",
    title: "网文 IP 改短剧评估与爽点提取",
    tagline: "从长短篇小说中快速提炼可影视化的强冲突主线与集数映射",
    overview:
      "源自高星开源短剧技能包 zenstory-ai/drama-skills，专攻网文转竖屏短剧的前期评估，剔除不可拍心理戏并重组高密度强冲突桥段。",
    usageGuide:
      "输入小说核心大纲或前十章内容，输出短剧改编可行性与爽点排布表。",
    workspaceType: "script",
    stageTag: "chapter-outline",
    tags: ["短剧", "小说改剧本", "IP改编", "爽点提取"],
    recommendedTemperature: 0.55,
    recommendedThinking: "high",
    ...REPO.dramaskills,
    filePath: "skills/short-drama-novel-analyze/SKILL.md"
  },
  {
    slug: "drama-develop",
    domain: "scriptwriting",
    title: "AI 短剧与漫剧策划集纲",
    tagline: "构建 30 至 80 集竖屏短剧的故事梗概、人物小传与分集卡点",
    overview:
      "覆盖短剧与动态漫剧的前期策划全链条，清晰规划人物关系网、多轮反派递进与每集结尾强悬念钩子。",
    usageGuide: "输入题材方向与目标集数，生成完整立项文档与分集大纲。",
    workspaceType: "script",
    stageTag: "chapter-outline",
    tags: ["短剧策划", "漫剧", "分集大纲", "人物小传"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.dramaskills,
    filePath: "skills/short-drama-develop/SKILL.md"
  },
  {
    slug: "drama-write",
    domain: "scriptwriting",
    title: "竖屏短剧逐集剧本执笔",
    tagline: "按每集一分钟黄金节奏撰写高张力台词、动作指令与卡点收尾",
    overview:
      "严格遵循竖屏短剧工业格式，控制单集字数与情绪密度，确保前五秒有冲击、中段有反转、尾秒留钩子。",
    usageGuide:
      "提供对应集数的分集大纲与人物设定，生成可直接进组拍摄的剧本正文。",
    workspaceType: "script",
    stageTag: "draft-writing",
    tags: ["短剧剧本", "竖屏", "台词动作", "高张力"],
    recommendedTemperature: 0.75,
    recommendedThinking: "medium",
    ...REPO.dramaskills,
    filePath: "skills/short-drama-write/SKILL.md"
  },
  {
    slug: "drama-breakdown",
    domain: "scriptwriting",
    title: "短剧场次拆解与付费卡点排布",
    tagline: "把剧本拆解为可执行场次清单、道具服化与付费转化节点",
    overview:
      "辅助编剧与制片进行场次拆表、镜头情绪节拍核对以及关键付费卡点集数的张力加固，提升完播率与充值转化。",
    usageGuide: "粘贴多集短剧剧本，生成场次拆解表与卡点优化诊断。",
    workspaceType: "script",
    stageTag: "continuity-audit",
    tags: ["场次拆解", "付费卡点", "制片统筹", "短剧"],
    recommendedTemperature: 0.45,
    recommendedThinking: "high",
    ...REPO.dramaskills,
    filePath: "skills/short-drama-breakdown/SKILL.md"
  },
  {
    slug: "drama-storyboard",
    domain: "scriptwriting",
    title: "AI 漫剧与短剧分镜脚本师",
    tagline: "将文字剧本精准转为景别、运镜、表演与音效同步的分镜表",
    overview:
      "连接文字编剧与视觉生成的专业分镜技能，逐镜拆解画面构图、镜头运动、情绪焦点与跨镜连贯性。",
    usageGuide: "输入单集剧本片段，输出标准分镜脚本表与镜头节奏说明。",
    workspaceType: "script",
    stageTag: "chapter-outline",
    tags: ["分镜脚本", "AI漫剧", "运镜", "视觉叙事"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.dramaskills,
    filePath: "skills/short-drama-storyboard/SKILL.md"
  },
  {
    slug: "drama-image-prompts",
    domain: "scriptwriting",
    title: "漫剧视觉设定与分镜生图提示词",
    tagline: "保持角色外观一致性的分镜关键帧绘画提示词编译器",
    overview:
      "根据角色造型表与分镜脚本自动生成统一画风、光影与构图的高质量生图提示词，解决 AI 漫剧人物换脸与风格漂移痛点。",
    usageGuide:
      "提供角色设定与分镜描述，批量输出适配主流生图模型的关键帧提示词。",
    workspaceType: "script",
    stageTag: "worldbuilding",
    tags: ["漫剧生图", "角色一致性", "视觉设定", "提示词"],
    recommendedTemperature: 0.65,
    recommendedThinking: "low",
    ...REPO.dramaskills,
    filePath: "skills/short-drama-image-prompts/SKILL.md"
  },
  {
    slug: "drama-video-prompts",
    domain: "scriptwriting",
    title: "AI 短剧动态镜头视频提示词",
    tagline: "适配可灵、即梦、Sora 等视频模型的动作运镜与时序提示词",
    overview:
      "将静态分镜转化为具备物理连贯性、主体动作轨迹与情绪节奏的动态视频生成指令，降低画面崩坏率。",
    usageGuide:
      "输入分镜画面与期望运镜节奏，生成可直接投喂视频模型的动态指令。",
    workspaceType: "script",
    stageTag: "draft-writing",
    tags: ["AI视频", "动态分镜", "可灵即梦", "漫剧制作"],
    recommendedTemperature: 0.65,
    recommendedThinking: "low",
    ...REPO.dramaskills,
    filePath: "skills/short-drama-video-prompts/SKILL.md"
  },
  {
    slug: "sline-short-drama",
    domain: "scriptwriting",
    title: "工业化竖屏短剧全流程编剧",
    tagline: "涵盖十三大爆款题材、四层反派递进与海内外双格式的短剧引擎",
    overview:
      "源自高星 MIT 项目 0xsline/short-drama，内置都市、复仇、重生、悬疑等主流短剧范式与五类黄金钩子，同时支持国内竖屏与海外出海剧本格式。",
    usageGuide:
      "指定目标市场、题材与集数范围，从立项、人设到分集剧本一站式推进。",
    workspaceType: "script",
    stageTag: "draft-writing",
    tags: ["竖屏短剧", "海外出海", "四层反派", "五类钩子"],
    recommendedTemperature: 0.72,
    recommendedThinking: "high",
    ...REPO.sline,
    filePath: "SKILL.md"
  },
  {
    slug: "haowjy-craft",
    domain: "novel-drafting",
    title: "虚构文学叙事技法大师",
    tagline: "基于经典文学工法的视角控制、感官密度与场景推进指南",
    overview:
      "源自 Apache-2.0 高星仓库 haowjy/creative-writing-skills，从底层叙事学出发打磨视角锚定、动作因果与文字质感，让小说告别流水账。",
    usageGuide: "提供场景目标或初稿段落，按高水准叙事技法执笔或深度改稿。",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["叙事技法", "文学质感", "视角锚定", "场景建构"],
    recommendedTemperature: 0.72,
    recommendedThinking: "medium",
    ...REPO.haowjy,
    filePath: "skills/creative-writing-craft/SKILL.md"
  },
  {
    slug: "haowjy-iceberg",
    domain: "polishing-deai",
    title: "海明威冰山理论与留白精修",
    tagline: "删去过度解释与情绪注脚，让八分深意沉于冰面之下",
    overview:
      "运用冰山理论重构臃肿描写，将直接心理独白与作者说教转化为含蓄的动作、停顿、物件与潜台词，显著增强文学张力与余韵。",
    usageGuide: "粘贴情绪过满或解释过多的段落，执行克制化留白改写。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["冰山理论", "克制留白", "潜台词", "精修"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.haowjy,
    filePath: "skills/iceberg-theory/SKILL.md"
  },
  {
    slug: "haowjy-scene-blocking",
    domain: "novel-drafting",
    title: "电影级场景调度与空间走位",
    tagline: "解决人物站桩对话病，用空间距离、道具互动与动作视线讲故事",
    overview:
      "借鉴戏剧与电影调度逻辑，确保每个出场人物在物理空间中有清晰位置、随情绪移动并与环境物件互动，消除对话悬浮感。",
    usageGuide:
      "输入场景地图、出场人物与冲突内容，重新编排富有画面感的动作调度。",
    workspaceType: "general",
    stageTag: "draft-writing",
    tags: ["场景调度", "空间走位", "拒绝站桩", "画面感"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.haowjy,
    filePath: "skills/scene-blocking/SKILL.md"
  },
  {
    slug: "haowjy-character-sim",
    domain: "worldbuilding",
    title: "角色盲演模拟与人设推演",
    tagline: "严格按角色当前有限视野进行第一人称推演，防止人设崩塌与上帝视角",
    overview:
      "通过角色盲演协议隔离角色不知晓的全局情报，让关键人物依据自身创伤、执念与利益算计做出真实可信的当场反应。",
    usageGuide:
      "输入角色核心档案与当前突发困境，推演其真实台词、微动作与决策。",
    workspaceType: "long-female",
    stageTag: "worldbuilding",
    tags: ["角色盲演", "防OOC", "有限视角", "人物推演"],
    recommendedTemperature: 0.78,
    recommendedThinking: "high",
    ...REPO.haowjy,
    filePath: "skills/character-sim/SKILL.md"
  },
  {
    slug: "haowjy-reader-sim",
    domain: "polishing-deai",
    title: "挑剔读者盲测与弃读点诊断",
    tagline: "模拟真实追更读者阅读体验，精准定位无聊段、出戏点与逻辑卡壳",
    overview:
      "摒弃泛泛夸奖，从首次阅读的读者视角逐段反馈困惑处、期待感落空点与情绪冷场位置，提前拦截弃读风险。",
    usageGuide:
      "粘贴待发布章节，获取带具体段落引用的读者体感报告与修改优先级。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["读者盲测", "弃读诊断", "追读体验", "审稿"],
    recommendedTemperature: 0.45,
    recommendedThinking: "high",
    ...REPO.haowjy,
    filePath: "skills/reader-sim/SKILL.md"
  },
  {
    slug: "haowjy-style-creator",
    domain: "polishing-deai",
    title: "专属作者文风建模与风格锁定",
    tagline: "从作者自有文稿提炼句式韵律、选词偏好与叙事语调指南",
    overview:
      "系统分析作者提供的风格语段，沉淀为结构化文风宪法，使后续 AI 续写与润色保持统一声线，不再越写越像机器模板。",
    usageGuide: "粘贴三段你最满意的原创正文，生成可长期复用的文风锁定规范。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["文风建模", "风格锁定", "个人声线", "语感统一"],
    recommendedTemperature: 0.5,
    recommendedThinking: "high",
    ...REPO.haowjy,
    filePath: "skills/style-creator/SKILL.md"
  },
  {
    slug: "haowjy-worldbuilding",
    domain: "worldbuilding",
    title: "因果自洽世界观架构师",
    tagline: "以社会经济、规则代价与历史余波推演立体可信的架空世界",
    overview:
      "拒绝浮于表面的设定词条堆砌，强调核心超凡或科技规则对日常衣食住行、权力结构与冲突根源的真实连锁影响。",
    usageGuide:
      "输入核心世界观假想（如灵气规则或科技前提），展开自洽社会生态推演。",
    workspaceType: "long-male",
    stageTag: "worldbuilding",
    tags: ["世界观", "因果自洽", "势力生态", "规则代价"],
    recommendedTemperature: 0.72,
    recommendedThinking: "high",
    ...REPO.haowjy,
    filePath: "skills/worldbuilding/SKILL.md"
  },
  {
    slug: "haowjy-spine-rethink",
    domain: "outlining",
    title: "故事主干重构与中段卡文破局",
    tagline: "当长篇写到中段失速或主线发散时，重新校准核心冲突脊柱",
    overview:
      "针对长篇创作最常见的中段水文、主角失去紧迫目标与支线失控问题，提供结构性主干重塑与剧情收束方案。",
    usageGuide: "简述当前已写进度与卡文症结，诊断主线断层并重构后续高潮路线。",
    workspaceType: "long-male",
    stageTag: "chapter-outline",
    tags: ["卡文破局", "主干重构", "中段挽救", "结构梳理"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.haowjy,
    filePath: "skills/spine-rethink/SKILL.md"
  },
  {
    slug: "sumeru-topic",
    domain: "hooks",
    title: "须弥长篇选题定位与卖点提炼",
    tagline: "面向宏大长篇的题材切入、受众画像与差异化钩子立项",
    overview:
      "源自 MIT 开源项目 xindoo/sumeru（须弥写作），以工程化模块化思维在开书阶段明确核心冲突、主角金手指与长期看点。",
    usageGuide: "输入初步灵感或想写的题材，输出清晰的开书定位卡与前十章看点。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["须弥写作", "长篇立项", "卖点提炼", "题材定位"],
    recommendedTemperature: 0.78,
    recommendedThinking: "medium",
    ...REPO.sumeru,
    filePath: "skills/sumeru-topic/SKILL.md"
  },
  {
    slug: "sumeru-worldbuilder",
    domain: "worldbuilding",
    title: "须弥宏大世界观模块化构建",
    tagline: "分层搭建地理版图、力量体系、宗门势力与历史纪年",
    overview:
      "专为仙侠、玄幻、历史权谋与科幻等宏大长篇设计，将庞杂背景拆分为可渐进解锁的清晰设定文档，避免前期信息过载。",
    usageGuide: "提供核心力量体系或时代背景，生成结构化世界观设定模块。",
    workspaceType: "long-male",
    stageTag: "worldbuilding",
    tags: ["须弥写作", "世界观构建", "仙侠玄幻", "力量体系"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.sumeru,
    filePath: "skills/sumeru-worldbuilder/SKILL.md"
  },
  {
    slug: "sumeru-outline",
    domain: "outlining",
    title: "须弥长篇卷纲与细纲推进",
    tagline: "逐卷拆解阶段目标、伏笔埋收表与章节级场景细纲",
    overview:
      "确保长篇连载每一卷都有明确情绪闭环与大高潮，将抽象主线细化为可直接落笔的逐章事件链。",
    usageGuide: "输入全书主线与当前卷主题，生成分章细纲与伏笔追踪表。",
    workspaceType: "long-male",
    stageTag: "chapter-outline",
    tags: ["须弥写作", "卷纲", "分章细纲", "伏笔埋收"],
    recommendedTemperature: 0.65,
    recommendedThinking: "high",
    ...REPO.sumeru,
    filePath: "skills/sumeru-outline/SKILL.md"
  },
  {
    slug: "sumeru-write",
    domain: "novel-drafting",
    title: "须弥长篇连载章节写作",
    tagline: "紧扣细纲与设定约束的稳健长文章节生成引擎",
    overview:
      "在保证剧情推进效率与设定一致性的前提下，细腻展开环境氛围、人物交锋与情绪节拍，适配百万字长线连载。",
    usageGuide: "输入本章细纲、出场角色档案与前情提要，生成连载正文初稿。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["须弥写作", "长篇写作", "章节生成", "稳定输出"],
    recommendedTemperature: 0.74,
    recommendedThinking: "medium",
    ...REPO.sumeru,
    filePath: "skills/sumeru-write/SKILL.md"
  },
  {
    slug: "sumeru-polish",
    domain: "polishing-deai",
    title: "须弥文笔润色与画面感打磨",
    tagline: "强化动词力度、删减冗余修饰并提升中文长篇阅读流畅度",
    overview:
      "针对初稿中常见的句式单调、感官薄弱与节奏拖沓进行精准打磨，保留原有意图的同时显著拉升成稿阅读质感。",
    usageGuide: "粘贴章节初稿，执行文字精修与画面感增强。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["须弥写作", "文笔润色", "画面感", "去冗余"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.sumeru,
    filePath: "skills/sumeru-polish/SKILL.md"
  },
  {
    slug: "sumeru-deconstruct",
    domain: "outlining",
    title: "须弥经典网文拆书与技法复用",
    tagline: "从优秀长篇样本中逆向提取开篇钩子、人物塑造与推进套路",
    overview:
      "把高分作品拆解为可学习的结构组件与写作原则，只提炼底层技法与节奏模型，助力作者原创升级。",
    usageGuide: "粘贴待分析章节或故事梗概，生成多维度拆书笔记与可复用技法卡。",
    workspaceType: "general",
    stageTag: "chapter-outline",
    tags: ["须弥写作", "拆书学习", "技法提炼", "原创升级"],
    recommendedTemperature: 0.5,
    recommendedThinking: "high",
    ...REPO.sumeru,
    filePath: "skills/sumeru-deconstruct/SKILL.md"
  },
  {
    slug: "qiaomu-short-novel",
    domain: "novel-drafting",
    title: "乔木高张力中文短篇创作",
    tagline: "从一句灵感快速收敛为强钩子、高张力、低 AI 味的完整短篇",
    overview:
      "源自 MIT 热门仓库 joeseesun/qiaomu-novel-generator，擅长在短篇幅内制造强烈戏剧冲突、立体人物抉择与余味悠长的收尾。",
    usageGuide:
      "输入一句故事点子、人物关系或题材倾向，快速生成高完成度中文短篇。",
    workspaceType: "short-viral",
    stageTag: "draft-writing",
    tags: ["乔木短篇", "高张力", "中文短篇", "强开篇"],
    recommendedTemperature: 0.78,
    recommendedThinking: "medium",
    ...REPO.qiaomu,
    filePath: "SKILL.md"
  },
  {
    slug: "claudebook-ideator",
    domain: "hooks",
    title: "Claude-Book 高概念故事发想",
    tagline: "围绕核心冲突、主题悖论与角色弧光孵化强辨识度长篇创意",
    overview:
      "源自 MIT 项目 ThomasHoussin/Claude-Book，系统引导作者打破俗套设定，从高概念前提推导出具备出版级潜力的长篇故事骨架。",
    usageGuide: "输入感兴趣的元素或关键词，多角度发想高概念故事方案。",
    workspaceType: "general",
    stageTag: "opening-hook",
    tags: ["Claude-Book", "高概念", "故事发想", "创意孵化"],
    recommendedTemperature: 0.85,
    recommendedThinking: "medium",
    ...REPO.claudebook,
    filePath: ".claude/skills/story-ideator/SKILL.md"
  },
  {
    slug: "claudebook-analyzer",
    domain: "outlining",
    title: "Claude-Book 全书结构与节奏诊断",
    tagline: "评估长篇手稿的宏观叙事弧线、张力分布与角色戏份平衡",
    overview:
      "从出版编辑角度审视大纲与多章稿件，识别高潮前置或后置失衡、配角工具化与伏笔遗漏问题。",
    usageGuide: "输入整书大纲或多章摘要，获取结构诊断与重排建议。",
    workspaceType: "general",
    stageTag: "continuity-audit",
    tags: ["Claude-Book", "全书诊断", "节奏分布", "结构审稿"],
    recommendedTemperature: 0.45,
    recommendedThinking: "high",
    ...REPO.claudebook,
    filePath: ".claude/skills/book-analyzer/SKILL.md"
  },
  {
    slug: "claudebook-perplexity",
    domain: "polishing-deai",
    title: "自然语感与低机械感精修",
    tagline: "打破模型可预测句式与陈词滥调，显著提升散文与小说自然度",
    overview:
      "专注于修复 AI 写作特有的工整排比、过度总结与平滑平庸语感，通过句长错落与意象具象化恢复鲜活人味。",
    usageGuide: "粘贴感觉发硬发平的章节段落，执行自然语感重写。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["Claude-Book", "去机械感", "自然语感", "句式错落"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.claudebook,
    filePath: ".claude/skills/perplexity-improver/SKILL.md"
  },
  {
    slug: "crucible-planner",
    domain: "worldbuilding",
    title: "36 节拍熔炉故事总策划",
    tagline: "融合暗面镜像反派与熔炉转折点的深度长篇总纲规划体系",
    overview:
      "源自 MIT 项目 The-Crucible-Writing-System-For-Claude，内联 36 节拍熔炉结构指南，将主角缺陷、主题拷问与重大危机紧密咬合。",
    usageGuide:
      "输入你的核心故事构想，按熔炉体系规划完整主题、反派镜像与关键节点。",
    workspaceType: "long-male",
    stageTag: "worldbuilding",
    tags: ["熔炉写作法", "36节拍", "暗面反派", "深度策划"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.crucible,
    filePath: "skills/crucible-planner/SKILL.md",
    referencePaths: ["skills/crucible-planner/references/crucible-structure.md"]
  },
  {
    slug: "crucible-outliner",
    domain: "outlining",
    title: "熔炉 36 节拍分章映射大纲师",
    tagline: "将宏观 36 节拍精确落到每一章的冲突、代价与情感转向",
    overview:
      "内联节拍到章节映射参考指南，确保长篇小说在每一章都稳步推进主线、人物线与世界线，不出现空转水章。",
    usageGuide: "提供宏观故事总纲与预计总章数，生成逐章冲突与节拍映射表。",
    workspaceType: "long-male",
    stageTag: "chapter-outline",
    tags: ["熔炉写作法", "节拍映射", "分章大纲", "多线推进"],
    recommendedTemperature: 0.6,
    recommendedThinking: "high",
    ...REPO.crucible,
    filePath: "skills/crucible-outliner/SKILL.md",
    referencePaths: [
      "skills/crucible-outliner/references/beat-to-chapter-mapping.md"
    ]
  },
  {
    slug: "crucible-writer",
    domain: "novel-drafting",
    title: "熔炉防幻觉长篇执笔与双章复核",
    tagline: "严控设定事实一致性、杜绝凭空编造人物物品的严谨长篇写作",
    overview:
      "内联防幻觉写作准则，要求在执笔过程中严格锚定既有故事圣经与时间线，适合设定复杂、伏笔密集的硬核长篇。",
    usageGuide:
      "提供当前章细纲与既有设定摘要，生成严格贴合事实基线的章节正文。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["熔炉写作法", "防幻觉", "事实一致", "硬核长篇"],
    recommendedTemperature: 0.7,
    recommendedThinking: "high",
    ...REPO.crucible,
    filePath: "skills/crucible-writer/SKILL.md",
    referencePaths: ["skills/crucible-writer/references/anti-hallucination.md"]
  },
  {
    slug: "crucible-editor",
    domain: "polishing-deai",
    title: "熔炉发育编辑与逐行精修",
    tagline: "从宏观结构发育审稿到微观逐行遣词的出版级编辑清单",
    overview:
      "内联发育编辑检查清单，先抓结构、动机与张力硬伤，再逐句打磨对话锐度、感官细节与节奏落点。",
    usageGuide:
      "粘贴待精修章节，按发育审稿与逐行润色双层标准输出修改意见或修订稿。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["熔炉写作法", "发育编辑", "逐行精修", "出版标准"],
    recommendedTemperature: 0.55,
    recommendedThinking: "high",
    ...REPO.crucible,
    filePath: "skills/crucible-editor/SKILL.md",
    referencePaths: [
      "skills/crucible-editor/references/developmental-checklist.md"
    ]
  },
  {
    slug: "xiaoyu-general-novel",
    domain: "novel-drafting",
    title: "多平台防吃书网文总控引擎",
    tagline: "适配起点、番茄、晋江、飞卢与盐言的铁律约束与长篇防吃书规范",
    overview:
      "源自 MIT 开源项目 xiaoyuCR7/general-novel-skill，内联核心写作铁律，结合状态追踪与多平台节奏适配，兼顾商业爽感与逻辑自洽。",
    usageGuide: "说明目标平台、题材与当前章节任务，按网文铁律生成或审校正文。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["多平台网文", "防吃书", "番茄起点", "飞卢晋江"],
    recommendedTemperature: 0.74,
    recommendedThinking: "medium",
    ...REPO.xiaoyu,
    filePath: "SKILL.md",
    referencePaths: ["references/craft/iron-law.md"]
  },
  {
    slug: "xiaoyu-combat-face",
    domain: "novel-drafting",
    title: "高燃战斗动作戏与打脸名场面",
    tagline: "拆解打斗镜头因果、底牌博弈与多层次爽感爆发节拍",
    overview:
      "整合动作交锋与悬念钩子两份网文实战工法，避免技能名报菜名式流水账，写出招式因果、心理压迫与反转爽感。",
    usageGuide: "给出交战双方战力底牌、环境限制与胜负转折，生成高燃战斗章。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["战斗描写", "高燃打脸", "名场面", "动作因果"],
    recommendedTemperature: 0.76,
    recommendedThinking: "medium",
    ...REPO.xiaoyu,
    filePath: "references/craft/combat-and-face.md",
    referencePaths: ["references/craft/hooks.md"]
  },
  {
    slug: "xiaoyu-female-emotion",
    domain: "novel-drafting",
    title: "女频情感弧光与情绪拉扯专项",
    tagline: "专攻晋江与番茄女频的感情线递进、虐甜平衡与情绪价值供给",
    overview:
      "内联女频频道规则与情绪弧线手册，精细把握心动铺垫、信任裂痕、追妻反转与情感高光时刻，拒绝工业糖精。",
    usageGuide:
      "描述主角情感阶段、心结阻碍与关键互动事件，打造高共鸣女频情感章。",
    workspaceType: "long-female",
    stageTag: "draft-writing",
    tags: ["女频", "晋江情感流", "情绪弧光", "推拉感"],
    recommendedTemperature: 0.76,
    recommendedThinking: "medium",
    ...REPO.xiaoyu,
    filePath: "references/craft/female-channel.md",
    referencePaths: ["references/craft/emotional-arc.md"]
  },
  {
    slug: "novelops-continuity",
    domain: "outlining",
    title: "NovelOps 长篇连续性审计师",
    tagline: "以状态机思维核查时间线、物品流向、战力等级与人物记忆断层",
    overview:
      "源自 MIT 开源项目 qiyan233/novelops-skill，内联多维审计标准，在长篇连载每章落盘后自动排查吃书隐患与前后矛盾。",
    usageGuide:
      "粘贴前文设定快照与最新章节，输出结构化连续性审计报告与修复清单。",
    workspaceType: "long-male",
    stageTag: "continuity-audit",
    tags: ["防吃书", "连续性审计", "状态追踪", "时间线核查"],
    recommendedTemperature: 0.35,
    recommendedThinking: "high",
    ...REPO.novelops,
    filePath: "SKILL.md",
    referencePaths: ["references/audit-dimensions.md"]
  },
  {
    slug: "hz-webnovel-guidance",
    domain: "novel-drafting",
    title: "中文网文三稿精修与信息边界指南",
    tagline: "强调人物独立动机、视角信息隔离与草稿三轮打磨的实战指南",
    overview:
      "源自 MIT 项目 HZ-KMNO/web-novel-writing-guidance-skill，内联中文网文实战技法，解决配角无脑降智、信息泄底与口语失真等顽疾。",
    usageGuide: "输入章纲或初稿，按信息边界与三稿精修法完成高质量打磨。",
    workspaceType: "long-male",
    stageTag: "draft-writing",
    tags: ["信息边界", "独立动机", "三稿精修", "中文网文"],
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    ...REPO.hzkmno,
    filePath: "SKILL.md",
    referencePaths: ["references/web-novel-craft.md"]
  },
  {
    slug: "lguz-humanize-3pass",
    domain: "polishing-deai",
    title: "三轮深度去 AI 味自然化改写",
    tagline: "针对高频 AI 词汇、套路过渡与机械结构的三阶段去痕编辑系统",
    overview:
      "源自 MIT 项目 lguz/humanize-writing-skill，通过诊断、结构去痕与自然韵律三轮改写，让文章彻底摆脱模板感并保留作者原意。",
    usageGuide: "粘贴 AI 辅助生成的草稿，执行三轮去痕润色。",
    workspaceType: "general",
    stageTag: "polish-deai",
    tags: ["去AI味", "三轮润色", "自然化", "风格去痕"],
    recommendedTemperature: 0.65,
    recommendedThinking: "medium",
    ...REPO.lguz,
    filePath: "skills/humanize-writing/SKILL.md"
  }
];
