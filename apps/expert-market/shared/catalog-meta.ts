export const EXPERT_WORKSPACE_TYPES = [
  "long-male",
  "long-female",
  "short-viral",
  "script",
  "general"
] as const;

export type ExpertWorkspaceType = (typeof EXPERT_WORKSPACE_TYPES)[number];

export const EXPERT_WORKSPACE_LABELS: Record<ExpertWorkspaceType, string> = {
  "long-male": "长篇男频",
  "long-female": "长篇女频",
  "short-viral": "爆款短篇",
  script: "剧本短剧",
  general: "通用技法"
};

export const EXPERT_STAGE_TAGS = [
  "opening-hook",
  "worldbuilding",
  "chapter-outline",
  "draft-writing",
  "polish-deai",
  "continuity-audit"
] as const;

export type ExpertStageTag = (typeof EXPERT_STAGE_TAGS)[number];

export const EXPERT_STAGE_LABELS: Record<ExpertStageTag, string> = {
  "opening-hook": "黄金三章·开篇",
  worldbuilding: "世界观·人设",
  "chapter-outline": "章卡·细纲",
  "draft-writing": "正文执笔",
  "polish-deai": "去AI味·润色",
  "continuity-audit": "审稿·防吃书"
};

export const THINKING_LEVELS = ["off", "low", "medium", "high"] as const;
export type ThinkingLevelOption = (typeof THINKING_LEVELS)[number];

export const THINKING_LEVEL_LABELS: Record<ThinkingLevelOption, string> = {
  off: "关闭深度思考",
  low: "轻度推演",
  medium: "均衡推演",
  high: "深度推演"
};

export const UPSTREAM_API_PROTOCOLS = [
  "openai-completions",
  "openai-responses",
  "anthropic-messages",
  "google-generative-ai"
] as const;

export type UpstreamApiProtocol = (typeof UPSTREAM_API_PROTOCOLS)[number];

export interface UpstreamPresetItem {
  readonly id: string;
  readonly label: string;
  readonly api: UpstreamApiProtocol;
  readonly baseUrl: string;
  readonly defaultModel: string;
}

export const UPSTREAM_PRESETS: readonly UpstreamPresetItem[] = [
  {
    id: "deepseek",
    label: "DeepSeek 官方",
    api: "openai-completions",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat"
  },
  {
    id: "siliconflow",
    label: "硅基流动 SiliconFlow",
    api: "openai-completions",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "deepseek-ai/DeepSeek-V3"
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    api: "openai-completions",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "anthropic/claude-sonnet-4"
  },
  {
    id: "dashscope",
    label: "阿里云百炼 DashScope",
    api: "openai-completions",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-max"
  },
  {
    id: "volcengine",
    label: "火山方舟 Volcengine",
    api: "openai-completions",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    defaultModel: "deepseek-v3-250324"
  },
  {
    id: "openai",
    label: "OpenAI 官方",
    api: "openai-completions",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1"
  },
  {
    id: "anthropic",
    label: "Anthropic Claude 官方",
    api: "anthropic-messages",
    baseUrl: "https://api.anthropic.com",
    defaultModel: "claude-sonnet-4-5-20250929"
  },
  {
    id: "gemini",
    label: "Google Gemini 官方",
    api: "google-generative-ai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.5-pro"
  }
];
