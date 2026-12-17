import { createScopedTranslator, locale } from "../i18n";
import type { IconName } from "../types/workspace";
import type { MoreFeatureId, MoreFeaturesSettings } from "@writer/contracts";

const t = createScopedTranslator("components.sidebarMoreFeatures");
const identityT = createScopedTranslator("extras.bookIdentity");
const decompositionT = createScopedTranslator("extras.longBookDecomposition");
const packT = createScopedTranslator("extras.longMaterialPack");
export const moreFeatures: Array<{
  id: MoreFeatureId;
  label: string;
  description: string;
  icon: IconName;
}> = [
  {
    id: "chat-assistant",
    get label() {
      return t("chat");
    },
    get description() {
      return t("openStandaloneChatAssistant");
    },
    icon: "message"
  },
  {
    id: "skill-marketplace",
    get label() {
      return t("marketplace");
    },
    get description() {
      return t("discoverSkillsAndTeams");
    },
    icon: "globe"
  },
  {
    id: "short-book-analysis",
    get label() {
      return t("shortStoryAnalysis");
    },
    get description() {
      return t("analyzeFullWorksCombiningUpTo10Books");
    },
    icon: "book"
  },
  {
    id: "long-book-analysis",
    get label() {
      return t("novelAnalysis");
    },
    get description() {
      return t("extractNovelPlotCharactersAndStyleInBatches");
    },
    icon: "ledger"
  },
  {
    id: "device-sync",
    get label() {
      return t("deviceSync");
    },
    get description() {
      return t("continueWritingUsingYourOwnCloudDrive");
    },
    icon: "refresh"
  },
  {
    id: "long-book-decomposition",
    get label() {
      return decompositionT("title");
    },
    get description() {
      return decompositionT("description");
    },
    icon: "directory"
  },
  {
    id: "long-material-pack",
    get label() {
      return packT("title");
    },
    get description() {
      return packT("sidebarDescription");
    },
    icon: "library"
  },
  {
    id: "revision-analysis",
    get label() {
      return t("revisionAnalysis");
    },
    get description() {
      return t("learnReusableSkillsFromManuscriptRevisions");
    },
    icon: "edit"
  },
  {
    id: "style-comparison",
    get label() {
      return t("styleComparison");
    },
    get description() {
      return t("compareTheStyleAndSimilarityOfTwoTexts");
    },
    icon: "replace"
  },
  {
    id: "imitation-writing",
    get label() {
      return locale.value.startsWith("en") ? "Imitation Studio" : "仿写工坊";
    },
    get description() {
      return locale.value.startsWith("en")
        ? "Decompose structure & style, rebuild world & cast with overlap check"
        : "拆解范文节奏与爽点，重塑世界观人物并自带查重校验";
    },
    icon: "wand"
  },
  {
    id: "character-theater",
    get label() {
      return locale.value.startsWith("en") ? "Character Theater" : "人物剧场";
    },
    get description() {
      return locale.value.startsWith("en")
        ? "Monologue interview, multi-character roleplay & scene rehearsal"
        : "独白访谈、多角色同桌对戏、小剧场试演与圆桌推演";
    },
    icon: "user"
  },
  {
    id: "brainhole-studio",
    get label() {
      return locale.value.startsWith("en") ? "Brainhole Studio" : "脑洞工坊";
    },
    get description() {
      return locale.value.startsWith("en")
        ? "Fresh hook generation, anti-trope premises & twist escalation"
        : "参考导语裂变、反套路设定破局与反转加码";
    },
    icon: "sparkles"
  },
  {
    id: "story-studio",
    get label() {
      return locale.value.startsWith("en")
        ? "Story Graph & Outline"
        : "图谱与大纲";
    },
    get description() {
      return locale.value.startsWith("en")
        ? "Interactive character/foreshadowing graph, Snowflake outline & prompt check"
        : "人物伏笔关系图谱、五层雪花大纲与设定提示词诊断";
    },
    icon: "outline"
  },
  {
    id: "book-identity",
    get label() {
      return identityT("title");
    },
    get description() {
      return identityT("description");
    },
    icon: "image"
  },
  {
    id: "cloud-backup",
    get label() {
      return t("cloudBackup");
    },
    get description() {
      return t("backUpTheWorkspaceAndReferences");
    },
    icon: "archive"
  },
  {
    id: "publish-assistant",
    get label() {
      return locale.value.startsWith("en") ? "Publish Assistant" : "平台发布";
    },
    get description() {
      return locale.value.startsWith("en")
        ? "Clean Markdown, schedule chapters & publish to Fanqie, Qidian, Qimao, JJWXC or custom sites"
        : "番茄/七猫/起点/晋江/纵横及自定义站点净化排期与防风控批量存稿";
    },
    icon: "globe"
  }
];

const featureById = new Map(
  moreFeatures.map((feature) => [feature.id, feature])
);

export const MORE_FEATURE_GROUPS = [
  {
    id: "writing",
    featureIds: [
      "chat-assistant",
      "imitation-writing",
      "character-theater",
      "brainhole-studio",
      "story-studio"
    ]
  },
  {
    id: "analysis",
    featureIds: [
      "short-book-analysis",
      "long-book-analysis",
      "long-book-decomposition",
      "long-material-pack",
      "revision-analysis",
      "style-comparison",
      "book-identity"
    ]
  },
  {
    id: "sync",
    featureIds: ["device-sync", "publish-assistant", "skill-marketplace"]
  }
] as const satisfies readonly {
  id: string;
  featureIds: readonly MoreFeatureId[];
}[];

const moreFeatureGroupLabels = {
  writing: () => t("groupWriting"),
  analysis: () => t("groupAnalysis"),
  sync: () => t("groupSync")
} as const;

const moreFeatureGroupById = new Map<
  MoreFeatureId,
  keyof typeof moreFeatureGroupLabels
>(
  MORE_FEATURE_GROUPS.flatMap((group) =>
    group.featureIds.map((id) => [id, group.id] as const)
  )
);

export function groupMoreFeatures<T extends { feature: { id: MoreFeatureId } }>(
  items: readonly T[]
) {
  const buckets = new Map<string, T[]>(
    MORE_FEATURE_GROUPS.map((group) => [group.id, []])
  );
  for (const item of items) {
    const groupId = moreFeatureGroupById.get(item.feature.id);
    if (groupId) buckets.get(groupId)?.push(item);
  }
  return MORE_FEATURE_GROUPS.map((group) => ({
    id: group.id,
    label: moreFeatureGroupLabels[group.id](),
    items: buckets.get(group.id) ?? []
  }));
}

export function configuredMoreFeatures(settings: MoreFeaturesSettings) {
  const marketplaceVisible = settings.some(
    ({ id, visible }) =>
      (id === "skill-marketplace" || id === "agent-team-marketplace") && visible
  );
  let marketplaceAdded = false;
  return settings.flatMap((preference) => {
    if (preference.id === "cloud-backup") return [];
    if (
      preference.id === "skill-marketplace" ||
      preference.id === "agent-team-marketplace"
    ) {
      if (marketplaceAdded) return [];
      marketplaceAdded = true;
      return [
        {
          id: "skill-marketplace" as const,
          visible: marketplaceVisible,
          feature: featureById.get("skill-marketplace")!
        }
      ];
    }
    return [{ ...preference, feature: featureById.get(preference.id)! }];
  });
}
