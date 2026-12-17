import type { WriterApi, ExternalWindowTarget } from "@writer/contracts";
import type { AgentConversationController } from "../../composables/useAgentConversation";

export interface ExternalControlBridgePorts {
  api(): WriterApi | undefined;
  open(
    target: ExternalWindowTarget,
    options?: { preserveSelection?: boolean }
  ): Promise<boolean>;
  /** The conversation shown after opening a target. */
  conversation(): AgentConversationController | null | undefined;
  /** Settles once opened conversations have their saved settings back. */
  conversationsRestored(): Promise<void>;
  /** Undefined until the team catalog can answer. */
  teamAvailable(target: ExternalWindowTarget): boolean | undefined;
  sendReady(): boolean;
  /** What the composer's send button does for that conversation. */
  send(): Promise<void>;
  longEditorHasUnsavedChanges(bookId: string): boolean;
}

export let activeWorkspaceControlPorts: ExternalControlBridgePorts | null =
  null;

export function setActiveWorkspaceControlPorts(
  ports: ExternalControlBridgePorts | null
): void {
  activeWorkspaceControlPorts = ports;
}
