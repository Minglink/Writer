import { ref } from "vue";
import { getActivePinia } from "pinia";
import type {
  ChatAssistantProjectRef,
  UserPromptAttachment
} from "@writer/contracts/renderer";
import { useLayoutStore } from "./layoutStore";

export interface PendingWorkspacePromptIntent {
  project: ChatAssistantProjectRef;
  draft: string;
  attachments?: UserPromptAttachment[];
}

export const pendingWorkspacePromptIntent =
  ref<PendingWorkspacePromptIntent | null>(null);

export function queuePendingWorkspacePromptIntent(
  intent: PendingWorkspacePromptIntent
): void {
  pendingWorkspacePromptIntent.value = intent;
  if (getActivePinia()) {
    useLayoutStore().setPaneCollapsed("right", false);
  }
}

export function consumePendingWorkspacePromptIntent(
  project?: ChatAssistantProjectRef | null
): PendingWorkspacePromptIntent | null {
  const current = pendingWorkspacePromptIntent.value;
  if (!current) return null;
  if (
    project &&
    (current.project.projectType !== project.projectType ||
      current.project.projectId !== project.projectId)
  ) {
    return null;
  }
  pendingWorkspacePromptIntent.value = null;
  return current;
}
