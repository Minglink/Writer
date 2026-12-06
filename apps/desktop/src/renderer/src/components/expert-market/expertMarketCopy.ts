import type {
  ExpertMarketPricingFilter,
  SubagentAgentMode
} from "@writer/contracts";
import type { TeamPresetFilterTab } from "./genreTeamPresets";

export interface ExpertMarketCopy {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly onlineLatency: (ms: number | null) => string;
  readonly offlineStatus: string;
  readonly retryConnect: string;
  readonly keyVaultBtn: (count: number) => string;
  readonly verifyKeyBtn: string;
  readonly activeBannerLabel: string;
  readonly clearActiveBtn: string;
  readonly searchPlaceholder: string;
  readonly clearSearch: string;
  readonly sortLabel: string;
  readonly sortFeatured: string;
  readonly sortPopular: string;
  readonly sortLatest: string;
  readonly pricingLabel: string;
  readonly pricingLabels: Record<ExpertMarketPricingFilter, string>;
  readonly channelLabel: string;
  readonly channelAll: string;
  readonly stageLabel: string;
  readonly stageAll: string;
  readonly workspaceLabels: Record<string, string>;
  readonly stageLabels: Record<string, string>;
  readonly thinkingLabels: Record<string, string>;
  readonly featuredBadge: string;
  readonly freeBadge: string;
  readonly antiExtractBadge: string;
  readonly unlockedLifetime: string;
  readonly unlockedUnused: (days: number | null) => string;
  readonly unlockedRemaining: (days: number | null) => string;
  readonly lockedBadge: string;
  readonly runCountStat: (count: number) => string;
  readonly tempStat: (temp: number) => string;
  readonly viewDetailBtn: string;
  readonly setActiveBtn: string;
  readonly activeNowBtn: string;
  readonly mountTeamBtn: string;
  readonly bindUnlockBtn: string;
  readonly loadingExperts: string;
  readonly emptyExperts: string;
  readonly emptyMarket: string;
  readonly resetFiltersBtn: string;
  readonly offlineEmptyHint: string;
  readonly detailModalTitle: string;
  readonly authorByline: (name: string) => string;
  readonly sourceAttributionHeading: string;
  readonly sourceAuthorLabel: string;
  readonly sourceLicenseLabel: string;
  readonly sourceRepoLinkLabel: string;
  readonly sourceFileLinkLabel: string;
  readonly usageGuideHeading: string;
  readonly sampleComparisonHeading: string;
  readonly sampleBeforeLabel: string;
  readonly sampleAfterLabel: string;
  readonly recommendedParamsHeading: string;
  readonly contactHeading: string;
  readonly closeBtn: string;
  readonly vaultModalTitle: string;
  readonly vaultTabBind: string;
  readonly vaultTabInspect: string;
  readonly keyInputPlaceholder: string;
  readonly lazyActivateHint: string;
  readonly activateImmediatelyLabel: string;
  readonly bindSubmitBtn: string;
  readonly bindingBtn: string;
  readonly inspectSubmitBtn: string;
  readonly inspectingBtn: string;
  readonly inspectResultHeading: string;
  readonly planLifetime: string;
  readonly planDays: (days: number | null) => string;
  readonly statusUnused: string;
  readonly statusActive: string;
  readonly statusExpired: string;
  readonly statusRevoked: string;
  readonly deviceQuota: (bound: number, max: number) => string;
  readonly usageTotal: (count: number) => string;
  readonly savedKeysHeading: string;
  readonly noSavedKeys: string;
  readonly removeKeyBtn: string;
  readonly toastKeyBound: (title: string) => string;
  readonly toastKeyRemoved: string;
  readonly toastActiveSet: (title: string) => string;
  readonly toastActiveCleared: string;
  readonly toastMountedToTeam: (
    expertTitle: string,
    teamName: string
  ) => string;
  readonly accountSignInBtn: string;
  readonly accountSyncedBtn: (username: string) => string;
  readonly syncNowBtn: string;
  readonly scopeAll: string;
  readonly scopeFavorites: (count: number) => string;
  readonly scopeUnlocked: (count: number) => string;
  readonly scopeMine: (count: number) => string;
  readonly favoriteBtn: string;
  readonly favoritedBtn: string;
  readonly ownerDirectBadge: string;
  readonly draftBadge: string;
  readonly unlistedBadge: string;
  readonly emptyFavorites: string;
  readonly emptyMine: string;
  readonly signInToFavoriteToast: string;
  readonly toastFavorited: (title: string) => string;
  readonly toastUnfavorited: (title: string) => string;
  readonly toastSynced: string;
  readonly viewNavLabel: string;
  readonly viewTabSkills: string;
  readonly viewTabTeams: string;
  readonly viewTabTeamsBadge: (count: number) => string;
  readonly teamFilterLabel: string;
  readonly teamSearchPlaceholder: string;
  readonly teamWorkspaceLabels: Record<TeamPresetFilterTab, string>;
  readonly teamNonDestructiveNote: string;
  readonly teamReadyChip: string;
  readonly teamInstalledChip: string;
  readonly teamEnabledChip: string;
  readonly teamPipelineHeading: string;
  readonly teamModeBadge: Record<SubagentAgentMode, string>;
  readonly teamModeDetailLabel: Record<SubagentAgentMode, string>;
  readonly teamInspectRolesBtn: string;
  readonly teamInstallOnlyBtn: string;
  readonly teamInstallAndEnableBtn: string;
  readonly teamInstallingBtn: string;
  readonly teamEnableNowBtn: string;
  readonly teamEnabledNowBtn: string;
  readonly teamDisableToggleTitle: string;
  readonly teamSwitchingBtn: string;
  readonly teamEmptyPresets: string;
  readonly teamDetailModalTitle: string;
  readonly teamRoleDutyLabel: string;
  readonly teamRoleBoundaryLabel: string;
  readonly teamRolePromptExpandLabel: string;
  readonly toastTeamInstalledAndEnabled: (name: string) => string;
  readonly toastTeamInstalledOnly: (name: string) => string;
  readonly toastTeamEnabled: (name: string) => string;
  readonly toastTeamDisabled: (name: string) => string;
  readonly teamInstallErrorFallback: string;
}

const zhCN: ExpertMarketCopy = {
  eyebrow: "EXPERT MARKET · 云端秘卷工坊",
  title: "专家市场",
  subtitle:
    "甄选网文与剧本实战创作专家。专家核心提示词在云端安全内存装配，无缝兼容本机九大登录订阅模型与自定义 API Key，一切改稿仍经右侧红绿差异审阅后落盘。",
  onlineLatency: (ms) =>
    ms !== null ? `云端服务在线 · ${ms} ms` : "云端服务在线",
  offlineStatus: "云端服务暂未连通",
  retryConnect: "重新连接",
  keyVaultBtn: (count) => `卡密保管箱 (${count})`,
  verifyKeyBtn: "查验真伪",
  activeBannerLabel: "当前创作空间执笔专家：",
  clearActiveBtn: "卸下并恢复默认",
  searchPlaceholder: "搜索专家名称、黄金三章、去AI味、人设拉扯、主理人……",
  clearSearch: "清空搜索",
  sortLabel: "排序方式",
  sortFeatured: "精选推荐",
  sortPopular: "热门执笔",
  sortLatest: "最新上架",
  pricingLabel: "获取方式",
  pricingLabels: {
    all: "全部",
    free: "免费开源",
    paid: "付费卡密"
  },
  channelLabel: "适用文体",
  channelAll: "全部文体",
  stageLabel: "创作阶段",
  stageAll: "全部阶段",
  workspaceLabels: {
    "long-male": "长篇男频",
    "long-female": "长篇女频",
    "short-viral": "爆款短篇",
    script: "剧本短剧",
    general: "通用技法"
  },
  stageLabels: {
    "opening-hook": "黄金三章·开篇",
    worldbuilding: "世界观·人设",
    "chapter-outline": "章卡·细纲",
    "draft-writing": "正文执笔",
    "polish-deai": "去AI味·润色",
    "continuity-audit": "审稿·防吃书"
  },
  thinkingLabels: {
    off: "关闭思考",
    low: "轻度推演",
    medium: "均衡推演",
    high: "深度推演"
  },
  featuredBadge: "馆藏精选",
  freeBadge: "免费开源",
  antiExtractBadge: "秘技防套词保护",
  unlockedLifetime: "已解锁 · 永久买断",
  unlockedUnused: (days) =>
    days ? `已入箱 · ${days}天卡（首用起算）` : "已入箱 · 待首用激活",
  unlockedRemaining: (days) =>
    days !== null ? `生效中 · 剩 ${days} 天` : "已解锁 · 生效中",
  lockedBadge: "凭卡解锁",
  runCountStat: (count) => `累计执笔 ${count} 次`,
  tempStat: (temp) => `推荐温度 ${temp}`,
  viewDetailBtn: "详情与样章",
  setActiveBtn: "设为当前执笔",
  activeNowBtn: "执笔中 · 点击卸下",
  mountTeamBtn: "加入写文团队",
  bindUnlockBtn: "输入卡密解锁",
  loadingExperts: "正在同步云端专家目录……",
  emptyExperts: "未找到符合当前筛选条件的创作专家。",
  emptyMarket:
    "专家市场当前暂无公开上架的创作专家。若您已持有创作者发放的 WEXP 卡密，可点击右上角「卡密保管箱」绑定解锁使用。",
  resetFiltersBtn: "重置筛选条件",
  offlineEmptyHint:
    "当前无法连接云端专家市场，您仍可正常使用本地创作空间与内置通用写文团队。",
  detailModalTitle: "创作专家详情与实测样章",
  authorByline: (name) => `主理人：${name || "官方馆藏"}`,
  sourceAttributionHeading: "开源出处与许可协议",
  sourceAuthorLabel: "原作者",
  sourceLicenseLabel: "开源协议",
  sourceRepoLinkLabel: "源码仓库",
  sourceFileLinkLabel: "技能源文件",
  usageGuideHeading: "适用场景与调用指引",
  sampleComparisonHeading: "实测执笔前后对照",
  sampleBeforeLabel: "原稿 / 粗纲输入",
  sampleAfterLabel: "专家执笔后成稿",
  recommendedParamsHeading: "推荐运行参数",
  contactHeading: "获取卡密与主理人联络",
  closeBtn: "关闭",
  vaultModalTitle: "专家卡密保管箱与真伪核验",
  vaultTabBind: "绑卡入箱",
  vaultTabInspect: "仅查验真伪（不激活）",
  keyInputPlaceholder: "粘贴专家卡密，例如 WEXP-8K3M-9P2Q-4R7V",
  lazyActivateHint:
    "周期天卡默认采用「首次执笔才起算」保护：入箱时仅校验绑定，首次在创作空间实际发送消息时才开始计算到期时间。",
  activateImmediatelyLabel: "入箱时立即激活倒计时",
  bindSubmitBtn: "核验并存入保管箱",
  bindingBtn: "核验中……",
  inspectSubmitBtn: "零损耗查验真伪",
  inspectingBtn: "查验中……",
  inspectResultHeading: "卡密核验结果（未消耗激活时长）",
  planLifetime: "永久买断卡",
  planDays: (days) => `${days ?? 30} 天周期卡`,
  statusUnused: "待首次执笔激活",
  statusActive: "生效中",
  statusExpired: "已到期",
  statusRevoked: "已停用",
  deviceQuota: (bound, max) => `设备 ${bound}/${max} 台`,
  usageTotal: (count) => `已调用 ${count} 次`,
  savedKeysHeading: "本机加密保管的卡密",
  noSavedKeys: "保管箱暂无卡密。粘贴创作者发放的 WEXP 卡密即可解锁对应专家。",
  removeKeyBtn: "移除",
  toastKeyBound: (title) => `已绑定专家「${title}」卡密。`,
  toastKeyRemoved: "已从本机保管箱移除该卡密。",
  toastActiveSet: (title) =>
    `已将「${title}」设为当前创作空间执笔专家，返回创作空间即可直接对话改稿。`,
  toastActiveCleared: "已卸下云端执笔专家，恢复默认本地智能体。",
  toastMountedToTeam: (expertTitle, teamName) =>
    `已将「${expertTitle}」挂载至团队「${teamName}」。`,
  accountSignInBtn: "登录官网同步资产",
  accountSyncedBtn: (username) => `@${username} · 已同步`,
  syncNowBtn: "同步资产",
  scopeAll: "全部名录",
  scopeFavorites: (count) => `★ 我的收藏 (${count})`,
  scopeUnlocked: (count) => `已解锁 (${count})`,
  scopeMine: (count) => `我发布的专家 (${count})`,
  favoriteBtn: "☆ 收藏",
  favoritedBtn: "★ 已收藏",
  ownerDirectBadge: "主理人免卡直通",
  draftBadge: "草稿内测",
  unlistedBadge: "私密链接",
  emptyFavorites:
    "您尚未收藏创作专家。点击任意专家卡片右上角「☆ 收藏」，即可同步保存至官网与桌面端。",
  emptyMine:
    "当前账号名下暂无发布的创作专家。可前往官网「个人书房」上传 SKILL.md，并在客户端免卡密直接调试调用。",
  signInToFavoriteToast: "请先登录官网作家通行证以开启云端收藏同步。",
  toastFavorited: (title) => `已收藏「${title}」并同步至官网账号。`,
  toastUnfavorited: (title) => `已取消收藏「${title}」。`,
  toastSynced: "已与官网个人书房完成卡密、收藏与名下专家双向同步。",
  viewNavLabel: "专家市场视图切换",
  viewTabSkills: "单点专家技能",
  viewTabTeams: "成套团队预设 · 开箱即用",
  viewTabTeamsBadge: (count) => `${count} 套`,
  teamFilterLabel: "适用文体",
  teamSearchPlaceholder:
    "搜索团队名称、玄幻爽文、无限流盲演、防OOC、短剧卡点、学术、剧本杀……",
  teamWorkspaceLabels: {
    all: "全部",
    long: "长篇小说",
    short: "短篇故事",
    script: "短剧剧本",
    academic: "学术论文",
    mystery: "剧本杀"
  },
  teamNonDestructiveNote:
    "无损安装保障：成套团队将作为独立团队新增至「我的团队」，绝不覆盖或篡改内置「通用写文团」，随时可一键切回。",
  teamReadyChip: "开箱即用",
  teamInstalledChip: "已安装",
  teamEnabledChip: "已安装 · 当前启用",
  teamPipelineHeading: "多角色咬合协作链路",
  teamModeBadge: {
    standard: "读写落盘",
    "pure-read": "只读审校",
    "pure-bare": "纯盲演"
  },
  teamModeDetailLabel: {
    standard: "标准读写（改稿经右侧差异提案审阅落盘）",
    "pure-read": "纯只读审校（物理禁用写入工具）",
    "pure-bare": "纯盲演隔离（无全书上下文 · 无工具防剧透）"
  },
  teamInspectRolesBtn: "查看成员分工",
  teamInstallOnlyBtn: "仅安装到我的团队",
  teamInstallAndEnableBtn: "一键安装并启用",
  teamInstallingBtn: "安装中…",
  teamEnableNowBtn: "已安装 · 立即启用",
  teamEnabledNowBtn: "已启用",
  teamDisableToggleTitle: "点击停用当前预设团队（仍保留在我的团队列表中）",
  teamSwitchingBtn: "切换中…",
  teamEmptyPresets: "未找到符合当前筛选条件的成套团队预设。",
  teamDetailModalTitle: "成套团队成员分工与运行边界",
  teamRoleDutyLabel: "岗位职责",
  teamRoleBoundaryLabel: "运行与交接硬性边界",
  teamRolePromptExpandLabel: "展开查看完整系统提示词",
  toastTeamInstalledAndEnabled: (name) =>
    `已安装并启用团队「${name}」，内置通用写文团保持完好无损。`,
  toastTeamInstalledOnly: (name) =>
    `已将「${name}」无损安装至我的团队，可随时一键启用。`,
  toastTeamEnabled: (name) => `已切换启用团队「${name}」。`,
  toastTeamDisabled: (name) =>
    `已停用团队「${name}」，可随时重新启用或在智能体团队页切回通用写文团。`,
  teamInstallErrorFallback: "安装或切换预设团队失败，请稍后重试。"
};

const enUS: ExpertMarketCopy = {
  eyebrow: "EXPERT MARKET · CLOUD ATELIER",
  title: "Expert Market",
  subtitle:
    "Curated cloud writing specialists. Prompts are assembled in cloud RAM, compatible with all 9 OAuth subscriptions and custom API keys, while preserving local red/green Diff approval.",
  onlineLatency: (ms) => (ms !== null ? `Online · ${ms} ms` : "Online"),
  offlineStatus: "Service unreachable",
  retryConnect: "Reconnect",
  keyVaultBtn: (count) => `Key Vault (${count})`,
  verifyKeyBtn: "Verify Key",
  activeBannerLabel: "Active Cloud Co-Writer:",
  clearActiveBtn: "Unpin Expert",
  searchPlaceholder: "Search experts by title, craft, genre, or creator…",
  clearSearch: "Clear search",
  sortLabel: "Sort",
  sortFeatured: "Featured",
  sortPopular: "Most Popular",
  sortLatest: "Latest",
  pricingLabel: "Access",
  pricingLabels: {
    all: "All",
    free: "Free & Open",
    paid: "Licensed"
  },
  channelLabel: "Genre",
  channelAll: "All Genres",
  stageLabel: "Stage",
  stageAll: "All Stages",
  workspaceLabels: {
    "long-male": "Long · Action/Male",
    "long-female": "Long · Romance/Female",
    "short-viral": "Viral Short",
    script: "Script / Drama",
    general: "General Craft"
  },
  stageLabels: {
    "opening-hook": "Opening Hook",
    worldbuilding: "World & Cast",
    "chapter-outline": "Chapter Outline",
    "draft-writing": "Draft Writing",
    "polish-deai": "De-AI Polish",
    "continuity-audit": "Continuity Audit"
  },
  thinkingLabels: {
    off: "Thinking Off",
    low: "Low Reasoning",
    medium: "Balanced Reasoning",
    high: "Deep Reasoning"
  },
  featuredBadge: "Featured",
  freeBadge: "Free · Open Source",
  antiExtractBadge: "Prompt Shield",
  unlockedLifetime: "Unlocked · Lifetime",
  unlockedUnused: (days) =>
    days ? `Saved · ${days}d (Starts on 1st run)` : "Saved · Starts on 1st run",
  unlockedRemaining: (days) =>
    days !== null ? `Active · ${days}d left` : "Unlocked · Active",
  lockedBadge: "Key Required",
  runCountStat: (count) => `${count} runs`,
  tempStat: (temp) => `Temp ${temp}`,
  viewDetailBtn: "Details & Sample",
  setActiveBtn: "Use in Workspace",
  activeNowBtn: "Active · Click to Unpin",
  mountTeamBtn: "Add to Team",
  bindUnlockBtn: "Unlock with Key",
  loadingExperts: "Loading cloud experts…",
  emptyExperts: "No experts match the current filters.",
  emptyMarket:
    "No public experts are currently listed in the marketplace. If you already hold a WEXP license key, click Key Vault above to bind and unlock it.",
  resetFiltersBtn: "Reset Filters",
  offlineEmptyHint:
    "Cloud Expert Market is currently unreachable. Local workspaces and built-in writing teams remain fully available.",
  detailModalTitle: "Expert Details & Before/After Sample",
  authorByline: (name) => `By ${name || "Official Curator"}`,
  sourceAttributionHeading: "Open-Source Attribution & License",
  sourceAuthorLabel: "Author",
  sourceLicenseLabel: "License",
  sourceRepoLinkLabel: "Source Repo",
  sourceFileLinkLabel: "Skill File",
  usageGuideHeading: "Usage Guide",
  sampleComparisonHeading: "Before & After Comparison",
  sampleBeforeLabel: "Raw Input / Draft",
  sampleAfterLabel: "Expert Output",
  recommendedParamsHeading: "Recommended Parameters",
  contactHeading: "Creator Contact",
  closeBtn: "Close",
  vaultModalTitle: "WEXP Key Vault & Verification",
  vaultTabBind: "Add Key to Vault",
  vaultTabInspect: "Verify Only (No Activation)",
  keyInputPlaceholder: "Paste license key, e.g. WEXP-8K3M-9P2Q-4R7V",
  lazyActivateHint:
    "Periodic keys only start counting down on your first actual writing run in the workspace.",
  activateImmediatelyLabel: "Activate countdown immediately upon binding",
  bindSubmitBtn: "Verify & Save to Vault",
  bindingBtn: "Verifying…",
  inspectSubmitBtn: "Inspect Key",
  inspectingBtn: "Inspecting…",
  inspectResultHeading: "Inspection Result (Unactivated)",
  planLifetime: "Lifetime License",
  planDays: (days) => `${days ?? 30}-Day Pass`,
  statusUnused: "Starts on 1st run",
  statusActive: "Active",
  statusExpired: "Expired",
  statusRevoked: "Revoked",
  deviceQuota: (bound, max) => `Devices ${bound}/${max}`,
  usageTotal: (count) => `${count} runs`,
  savedKeysHeading: "Encrypted Local Keys",
  noSavedKeys:
    "No keys saved yet. Paste a WEXP license key to unlock an expert.",
  removeKeyBtn: "Remove",
  toastKeyBound: (title) => `Bound license key for “${title}”.`,
  toastKeyRemoved: "Removed license key from local vault.",
  toastActiveSet: (title) =>
    `Set “${title}” as active workspace expert. Return to your workspace to co-write.`,
  toastActiveCleared: "Cleared active cloud expert.",
  toastMountedToTeam: (expertTitle, teamName) =>
    `Added “${expertTitle}” to team “${teamName}”.`,
  accountSignInBtn: "Sign in · Sync",
  accountSyncedBtn: (username) => `@${username} · Synced`,
  syncNowBtn: "Sync",
  scopeAll: "All Experts",
  scopeFavorites: (count) => `★ Starred (${count})`,
  scopeUnlocked: (count) => `Unlocked (${count})`,
  scopeMine: (count) => `My Experts (${count})`,
  favoriteBtn: "☆ Star",
  favoritedBtn: "★ Starred",
  ownerDirectBadge: "Creator Direct",
  draftBadge: "Draft",
  unlistedBadge: "Unlisted",
  emptyFavorites:
    "No starred experts yet. Click Star on any expert card to sync across devices.",
  emptyMine:
    "You have not published any experts yet. Visit Website Studio to upload SKILL.md and debug directly.",
  signInToFavoriteToast:
    "Please sign in to your official account to sync starred experts.",
  toastFavorited: (title) => `Starred “${title}” and synced to cloud.`,
  toastUnfavorited: (title) => `Removed “${title}” from starred.`,
  toastSynced: "Synchronized keys, favorites, and creator skills.",
  viewNavLabel: "Expert Market view mode",
  viewTabSkills: "Individual Specialist Skills",
  viewTabTeams: "Team Presets · Out of the Box",
  viewTabTeamsBadge: (count) => `${count} sets`,
  teamFilterLabel: "Workspace",
  teamSearchPlaceholder: "Search team presets by genre, workflow, or role…",
  teamWorkspaceLabels: {
    all: "All",
    long: "Long Novel",
    short: "Short Story",
    script: "Micro-Drama Script",
    academic: "Academic Paper",
    mystery: "Murder Mystery"
  },
  teamNonDestructiveNote:
    "Non-destructive install: presets are added as standalone teams without overwriting built-in starter teams.",
  teamReadyChip: "Ready to Use",
  teamInstalledChip: "Installed",
  teamEnabledChip: "Installed · Enabled",
  teamPipelineHeading: "Collaboration Pipeline",
  teamModeBadge: {
    standard: "Read/Write",
    "pure-read": "Read-Only",
    "pure-bare": "Blind Actor"
  },
  teamModeDetailLabel: {
    standard: "Standard Read/Write (staged via diff proposal)",
    "pure-read": "Pure Read-Only (write tools physically disabled)",
    "pure-bare": "Pure Blind Actor (no book context · no tools)"
  },
  teamInspectRolesBtn: "Inspect Roles",
  teamInstallOnlyBtn: "Install Only",
  teamInstallAndEnableBtn: "Install & Enable",
  teamInstallingBtn: "Installing…",
  teamEnableNowBtn: "Installed · Enable Now",
  teamEnabledNowBtn: "Enabled",
  teamDisableToggleTitle:
    "Click to disable this team preset (kept in My Teams)",
  teamSwitchingBtn: "Switching…",
  teamEmptyPresets: "No team presets match the current filter.",
  teamDetailModalTitle: "Team Preset Roles & Runtime Boundaries",
  teamRoleDutyLabel: "Responsibility",
  teamRoleBoundaryLabel: "Hard Runtime & Handoff Boundary",
  teamRolePromptExpandLabel: "View full system prompt",
  toastTeamInstalledAndEnabled: (name) =>
    `Installed and enabled “${name}”. Built-in starter teams remain untouched.`,
  toastTeamInstalledOnly: (name) => `Installed “${name}” to My Teams.`,
  toastTeamEnabled: (name) => `Enabled team “${name}”.`,
  toastTeamDisabled: (name) => `Disabled team “${name}”.`,
  teamInstallErrorFallback:
    "Failed to install or switch team preset. Please try again."
};

export function resolveExpertMarketCopy(locale: string): ExpertMarketCopy {
  return locale === "en-US" ? enUS : zhCN;
}
