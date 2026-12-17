export type AppView = "workspace" | "settings";

export type WorkspaceMainView =
  | "conversation"
  | "directory"
  | "long-book-analysis"
  | "long-book-decomposition"
  | "long-material-pack"
  | "revision-analysis"
  | "short-book-analysis"
  | "style-comparison"
  | "imitation-writing"
  | "character-theater"
  | "brainhole-studio"
  | "story-studio"
  | "book-identity"
  | "agent-team"
  | "marketplace"
  | "agent-team-marketplace"
  | "cloud-backup"
  | "device-sync"
  | "publish-assistant";

export type PrimaryFeature =
  | "directory"
  | "long-book-analysis"
  | "long-book-decomposition"
  | "long-material-pack"
  | "revision-analysis"
  | "short-book-analysis"
  | "style-comparison"
  | "imitation-writing"
  | "character-theater"
  | "brainhole-studio"
  | "story-studio"
  | "book-identity"
  | "chat-assistant"
  | "agent-teams"
  | "skill-marketplace"
  | "agent-team-marketplace"
  | "cloud-backup"
  | "device-sync"
  | "publish-assistant";

export function primaryFeatureForView(
  view: WorkspaceMainView
): PrimaryFeature | undefined {
  switch (view) {
    case "agent-team":
      return "agent-teams";
    case "marketplace":
      return "skill-marketplace";
    case "agent-team-marketplace":
    case "device-sync":
    case "publish-assistant":
    case "cloud-backup":
    case "directory":
    case "long-book-analysis":
    case "long-book-decomposition":
    case "long-material-pack":
    case "revision-analysis":
    case "short-book-analysis":
    case "style-comparison":
    case "imitation-writing":
    case "character-theater":
    case "brainhole-studio":
    case "story-studio":
    case "book-identity":
      return view;
    default:
      return undefined;
  }
}
