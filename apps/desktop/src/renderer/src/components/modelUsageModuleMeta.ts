import { createScopedTranslator, locale } from "../i18n";
import { academicTreeT } from "./academic/academicTreeLabels";
import { mysteryLabels } from "../features/mystery/mysterySharedLabels";
import type { ModelUsageModule } from "@writer/contracts";

const t = createScopedTranslator("components.modelUsageModuleMeta");
const identityT = createScopedTranslator("extras.bookIdentity");
const decompositionT = createScopedTranslator("extras.longBookDecomposition");
const packT = createScopedTranslator("extras.longMaterialPack");

export const MODULE_META: Record<
  ModelUsageModule,
  { label: string; detail: string }
> = {
  "book-identity": {
    get label() {
      return identityT("title");
    },
    get detail() {
      return identityT("description");
    }
  },
  "long-book-decomposition": {
    get label() {
      return decompositionT("title");
    },
    get detail() {
      return decompositionT("description");
    }
  },
  "long-material-pack": {
    get label() {
      return packT("title");
    },
    get detail() {
      return packT("sidebarDescription");
    }
  },
  "short-writing": {
    get label() {
      return t("shortStoryWriting");
    },
    get detail() {
      return t("shortStoryWorkspace");
    }
  },
  "script-writing": {
    get label() {
      return t("screenplayWriting");
    },
    get detail() {
      return t("screenplayWorkspace");
    }
  },
  "long-writing": {
    get label() {
      return t("novelWriting");
    },
    get detail() {
      return t("novelWorkspace");
    }
  },
  "academic-writing": {
    get label() {
      return academicTreeT("academicWritingModule");
    },
    get detail() {
      return academicTreeT("academicWritingModuleDesc");
    }
  },
  "mystery-writing": {
    get label() {
      return mysteryLabels("mysteryWriting");
    },
    get detail() {
      return mysteryLabels("mysteryWorkspace");
    }
  },
  "skill-library": {
    get label() {
      return t("skillLibrary");
    },
    get detail() {
      return t("skillLibraryConversationsAndProcessing");
    }
  },
  "material-library": {
    get label() {
      return t("materialLibrary");
    },
    get detail() {
      return t("materialLibraryConversationsAndProcessing");
    }
  },
  "learning-imitation": {
    get label() {
      return t("learnAndImitateRetired");
    },
    get detail() {
      return t("retiredLearningAndImitationWorkflow");
    }
  },
  "style-comparison": {
    get label() {
      return t("styleComparison");
    },
    get detail() {
      return t("writingStyleSimilarityAnalysisOfTwoTexts");
    }
  },
  "imitation-writing": {
    get label() {
      return locale.value.startsWith("en") ? "Imitation Studio" : "仿写工坊";
    },
    get detail() {
      return locale.value.startsWith("en")
        ? "Reference structure rewrite and original pivot"
        : "范文拆解换皮重写与长篇原创转向";
    }
  },
  "character-theater": {
    get label() {
      return locale.value.startsWith("en") ? "Character Theater" : "人物剧场";
    },
    get detail() {
      return locale.value.startsWith("en")
        ? "Monologue, multi-character roleplay and mini-theater"
        : "角色独白访谈、多角色对戏、小剧场与酒馆圆桌";
    }
  },
  "brainhole-studio": {
    get label() {
      return locale.value.startsWith("en") ? "Brainhole Studio" : "脑洞工坊";
    },
    get detail() {
      return locale.value.startsWith("en")
        ? "Viral lead cloning and anti-trope brainholes"
        : "反套路脑洞与同类型爆款导语生成";
    }
  },
  "revision-analysis": {
    get label() {
      return t("revisionAnalysis");
    },
    get detail() {
      return t("learnFromManuscriptRevisions");
    }
  },
  "short-book-analysis": {
    get label() {
      return t("shortStoryAnalysis");
    },
    get detail() {
      return t("combinedFullTextShortStoryAnalysis");
    }
  },
  "long-book-analysis": {
    get label() {
      return t("novelAnalysis");
    },
    get detail() {
      return t("novelAnalysisWorkflow");
    }
  },
  "subagent-authoring": {
    get label() {
      return t("subagent");
    },
    get detail() {
      return t("subagentGenerationAndExecution");
    }
  },
  "assistant-chat": {
    get label() {
      return t("chatAssistant");
    },
    get detail() {
      return t("standaloneChatAssistant");
    }
  },
  "model-test": {
    get label() {
      return t("modelTesting");
    },
    get detail() {
      return t("modelConnectionTests");
    }
  },
  unknown: {
    get label() {
      return t("other");
    },
    get detail() {
      return t("uncategorizedModelCalls");
    }
  }
};
