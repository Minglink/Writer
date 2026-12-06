import {
  LONG_WORLDBUILDING_DIRECTORY_MAX_CATEGORIES,
  LONG_WORLDBUILDING_DIRECTORY_MAX_ITEMS,
  LONG_WORLDBUILDING_DIRECTORY_MAX_ITEMS_PER_CATEGORY,
  createLongWorkspaceNavigationSnapshot,
  type LongWorldbuildingDirectorySnapshot,
  type LongWorkspaceIndexSnapshot
} from "@writer/contracts";
import { createLongToolContext } from "./long-agent-tools/context";
import type { LongWorkspaceToolSharedState } from "./long-agent-tools";
import { promptLocaleOf } from "./prompt-locale";
import { buildWriterSystemPrompt } from "./prompts-base";
import { buildLongFixedContextLines } from "./prompts-long";
import {
  buildLongReadOnlyWorkspaceRules,
  buildLongWorkspaceRules
} from "./prompts-long-rules";
import type { AgentRunInput } from "./runtime-types";
import type { BuildSpawnSubagentToolInput } from "./subagent-types";
import { writeApprovalBoundary } from "./write-approval";

function buildLiveWorldbuildingDirectory(
  index: LongWorkspaceIndexSnapshot
): LongWorldbuildingDirectorySnapshot {
  const sortedCategories = [...index.worldbuilding].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id)
  );
  const visibleCategories = sortedCategories.slice(
    0,
    LONG_WORLDBUILDING_DIRECTORY_MAX_CATEGORIES
  );
  let remainingItems = LONG_WORLDBUILDING_DIRECTORY_MAX_ITEMS;
  const categories: LongWorldbuildingDirectorySnapshot["categories"] =
    visibleCategories.map((cat) => {
      if (cat.format === "text") {
        return {
          categoryId: cat.id,
          title: cat.title,
          order: cat.order,
          format: "text" as const
        };
      }
      const sortedItems = [...cat.items].sort(
        (a, b) => a.order - b.order || a.id.localeCompare(b.id)
      );
      const takeCount = Math.min(
        sortedItems.length,
        remainingItems,
        LONG_WORLDBUILDING_DIRECTORY_MAX_ITEMS_PER_CATEGORY
      );
      remainingItems -= takeCount;
      const items = sortedItems.slice(0, takeCount).map((item) => ({
        itemId: item.id,
        title: item.title,
        order: item.order
      }));
      return {
        categoryId: cat.id,
        title: cat.title,
        order: cat.order,
        format: "list" as const,
        itemCount: sortedItems.length,
        items,
        omittedItemCount: sortedItems.length - items.length
      };
    });
  return {
    categories,
    omittedCategoryCount: Math.max(
      0,
      sortedCategories.length - visibleCategories.length
    )
  };
}

export function longSubagentContext(
  input: AgentRunInput,
  state: LongWorkspaceToolSharedState | undefined
): Pick<
  BuildSpawnSubagentToolInput,
  "systemPromptRequirements" | "pureReadSystemPromptRequirements"
> {
  const locale = promptLocaleOf(input);
  const workspace = input.workspaceContext?.longWorkspace;
  const context =
    workspace && input.longAgentProfile && input.longCommandExecutor
      ? createLongToolContext({
          workspace,
          profile: input.longAgentProfile,
          sessionId: input.sessionId,
          runId: input.runId,
          executor: input.longCommandExecutor,
          ...(state ? { sharedState: state } : {})
        })
      : undefined;
  const directory = async (): Promise<string> => {
    if (!workspace) return "";
    const liveIndex = context ? await context.reloadIndex(input.signal) : null;
    const navigation = liveIndex
      ? createLongWorkspaceNavigationSnapshot(liveIndex)
      : workspace.navigation;
    const worldbuildingDirectory = liveIndex
      ? buildLiveWorldbuildingDirectory(liveIndex)
      : workspace.worldbuildingDirectory;
    return buildLongFixedContextLines({
      ...workspace,
      navigation,
      ...(worldbuildingDirectory ? { worldbuildingDirectory } : {})
    })
      .filter(Boolean)
      .join("\n");
  };
  const delegated =
    locale === "en-US"
      ? "This is a single-level task delegated by the long-form main agent. Use only the inherited tools for this book. Honor AGENTS.md, the target chapter card's POV firewall (Do not reveal / Must not spoil), character voice, and ledger continuity. When handing back, list the changes you submitted."
      : "这是长篇主智能体委派的单层子任务。只能使用本书继承的工具；必须严守本书 AGENTS.md、目标章卡视角防火墙（禁止透露/不能写破）、人物专属声线与连续性硬账本，交回结果时列出已提交的修改。";
  const readOnly =
    locale === "en-US"
      ? "This is a single-level read-only task delegated by the long-form main agent. Use only the inherited query tools for this book. There are no write tools: never claim to have changed the work or committed to the continuity ledger."
      : "这是长篇主智能体委派的单层只读子任务。只能使用本书继承的查询工具；没有写入工具，不得声称已修改作品或已提交连续性账本。";
  return {
    systemPromptRequirements: async (toolNames) =>
      [
        buildWriterSystemPrompt(locale),
        buildLongWorkspaceRules(locale, toolNames),
        writeApprovalBoundary(input.writeApprovalMode, locale),
        await directory(),
        delegated
      ].join("\n\n"),
    pureReadSystemPromptRequirements: async () =>
      [
        buildWriterSystemPrompt(locale),
        buildLongReadOnlyWorkspaceRules(locale),
        await directory(),
        readOnly
      ].join("\n\n")
  };
}
