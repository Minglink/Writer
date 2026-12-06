import { promptLocaleOf } from "./prompt-locale";
import { buildWriterSystemPrompt } from "./prompts-base";
import {
  scriptRuntimeSystemRequirements,
  shortRuntimeSystemRequirements
} from "./prompts-writing";
import {
  scriptReadOnlyRuntimeSystemRequirements,
  shortReadOnlyRuntimeSystemRequirements
} from "./prompts-writing-readonly";
import type { AgentRunInput } from "./runtime-types";
import type { ShortWorkspaceToolSharedState } from "./short-agent-tools";
import type { BuildSpawnSubagentToolInput } from "./subagent-types";
import { currentWritingWorkspaceNavigation } from "./writing-workspace-directory";

/** Resolve after preceding children finish, rather than when tools are built. */
export function writingSubagentContext(
  input: AgentRunInput,
  state: ShortWorkspaceToolSharedState | undefined
): Pick<
  BuildSpawnSubagentToolInput,
  | "systemPromptRequirements"
  | "pureReadSystemPromptRequirements"
  | "augmentChildTask"
> {
  const locale = promptLocaleOf(input);
  const english = locale === "en-US";
  const { scriptWorkspace, shortWorkspace } = input.workspaceContext ?? {};
  const currentInput = (): AgentRunInput => ({
    ...input,
    workspaceContext: {
      ...input.workspaceContext,
      ...(scriptWorkspace && state
        ? {
            scriptWorkspace: currentWritingWorkspaceNavigation(
              scriptWorkspace,
              state
            )
          }
        : shortWorkspace && state
          ? {
              shortWorkspace: currentWritingWorkspaceNavigation(
                shortWorkspace,
                state
              )
            }
          : {})
    }
  });
  const agentsMdBlock = (): string => {
    const liveAgentsMd =
      state?.agentsMd.content ??
      (scriptWorkspace ?? shortWorkspace)?.agentsMd ??
      "";
    if (!liveAgentsMd.trim()) return "";
    const label = english
      ? "[Work context (AGENTS.md)]"
      : `【${scriptWorkspace ? "剧本" : "短篇"}上下文（AGENTS.md）】`;
    return `${label}\n${liveAgentsMd.trim()}`;
  };
  const augmentChildTask: NonNullable<
    BuildSpawnSubagentToolInput["augmentChildTask"]
  > = async (_definition, task) => {
    if (!state) return undefined;
    const matchedById = state.expertSectionOrder.find(
      (id) => id.length >= 2 && task.includes(id)
    );
    const matchedByTitle = matchedById
      ? undefined
      : state.expertSectionOrder.find((id) => {
          const title = state.expertSections.get(id)?.title.trim();
          return Boolean(title && title.length >= 2 && task.includes(title));
        });
    const matchedSectionId = matchedById ?? matchedByTitle;
    const hasDraftIntent =
      Boolean(matchedSectionId) ||
      /正文|剧本|分集|小节|起稿|撰写|续写|润色|编剧|第\s*[0-9一二三四五六七八九十百零两]+\s*[集节章]|\b(?:episode|section|draft|polish|scene)\b/iu.test(
        task
      );
    if (!hasDraftIntent) return undefined;

    const blocks: string[] = [];
    if (matchedSectionId) {
      const matchedSection = state.expertSections.get(matchedSectionId);
      if (matchedSection) {
        blocks.push(
          english
            ? `### Target section\n- ${matchedSection.title} (id=${matchedSectionId}, status=${matchedSection.body.content.trim() ? "non-empty" : "empty"})`
            : `### 目标${scriptWorkspace ? "剧集" : "小节"}定位\n- 《${matchedSection.title}》（id=${matchedSectionId}，当前正文${matchedSection.body.content.trim() ? '非空，整篇覆盖需先 read 并传 overwrite_mode="replace_all"' : "为空，可直接用 edit 写入 content"}）`
        );
      }
    }
    if (state.characterItemOrder.length > 0) {
      const charLines = state.characterItemOrder
        .slice(0, 6)
        .map((id) => state.characterItems.get(id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map(
          (item) =>
            `- ${item.title}：${item.content.trim().slice(0, 260) || "（暂无内容）"}`
        );
      if (charLines.length > 0) {
        blocks.push(
          `${english ? "### Character profiles" : "### 人物设定摘录（必须严格沿用真实人物姓名与关系）"}\n${charLines.join("\n")}`
        );
      }
    } else {
      const charText = state.stageBodies.get("character_design")?.trim();
      if (charText) {
        blocks.push(
          `${english ? "### Character design" : "### 人物设定摘录（必须严格沿用真实人物姓名与关系）"}\n${charText.slice(0, 1_000)}`
        );
      }
    }

    const plotParts: string[] = [];
    let plotChars = 0;
    for (const stageId of state.plotStageOrder) {
      const stageBody = state.stageBodies.get(stageId)?.trim();
      if (!stageBody) continue;
      const stageTitle = state.plotStages.get(stageId)?.title ?? stageId;
      const snippet = stageBody.slice(0, 500);
      if (plotChars + snippet.length > 1_400) break;
      plotParts.push(`- 【${stageTitle}】${snippet}`);
      plotChars += snippet.length;
    }
    if (plotParts.length > 0) {
      blocks.push(
        `${english ? "### Plot & outline digest" : "### 剧情与大纲摘录"}\n${plotParts.join("\n")}`
      );
    }

    let prevSection: ReturnType<typeof state.expertSections.get>;
    if (matchedSectionId) {
      const idx = state.expertSectionOrder.indexOf(matchedSectionId);
      if (idx > 0) {
        prevSection = state.expertSections.get(
          state.expertSectionOrder[idx - 1]!
        );
      }
    } else if (state.expertSectionOrder.length > 0) {
      const targetsFirstUnit =
        /第\s*[1一]\s*[集节章]|\b(?:episode|section)\s*1\b/iu.test(task) &&
        !/续写|接续|承接第\s*[1一]\s*[集节章]/iu.test(task);
      if (!targetsFirstUnit) {
        for (let i = state.expertSectionOrder.length - 1; i >= 0; i -= 1) {
          const cand = state.expertSections.get(state.expertSectionOrder[i]!);
          if (
            cand &&
            (cand.body.content.trim() || cand.characterState.content.trim())
          ) {
            prevSection = cand;
            break;
          }
        }
      }
    }
    if (prevSection) {
      const prevState = prevSection.characterState.content.trim().slice(0, 400);
      const prevTail = prevSection.body.content.trim().slice(-400);
      const contLines = [
        prevState ? `前序状态：${prevState}` : "",
        prevTail ? `前序结尾：${prevTail}` : ""
      ].filter(Boolean);
      if (contLines.length > 0) {
        blocks.push(
          `${english ? `### Preceding continuity (${prevSection.title})` : `### 前序衔接（${prevSection.title}）`}\n${contLines.join("\n")}`
        );
      }
    }

    if (blocks.length === 0) return undefined;
    const header = english
      ? "[Auto-attached work canon & continuity digest — strictly preserve established character names, props, and plot beats]"
      : "【系统自动附带的作品人设、大纲与前序衔接摘要（必须严格沿用其中人物姓名、核心道具与剧情事件，严禁凭空编造其他主角名）】";
    return `${task}\n\n${header}\n${blocks.join("\n\n")}`;
  };
  const standard = scriptWorkspace
    ? scriptRuntimeSystemRequirements
    : shortRuntimeSystemRequirements;
  const readOnly = scriptWorkspace
    ? scriptReadOnlyRuntimeSystemRequirements
    : shortReadOnlyRuntimeSystemRequirements;
  return {
    augmentChildTask,
    systemPromptRequirements: (toolNames) =>
      [
        buildWriterSystemPrompt(locale),
        agentsMdBlock(),
        standard(currentInput(), toolNames)
      ]
        .filter(Boolean)
        .join("\n\n"),
    pureReadSystemPromptRequirements: (toolNames) =>
      [
        buildWriterSystemPrompt(locale),
        agentsMdBlock(),
        readOnly(currentInput(), toolNames)
      ]
        .filter(Boolean)
        .join("\n\n")
  };
}
