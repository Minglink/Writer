import { describe, expect, it, vi } from "vitest";
import { systemEventCenter } from "../../events/systemEventCenter";
import {
  activeWorkspaceControlPorts,
  type ExternalControlBridgePorts
} from "./externalControlPorts";
import { useLazyExternalControlBridge } from "./useLazyExternalControlBridge";

describe("useLazyExternalControlBridge", () => {
  it("synchronously exposes workspace ports and replays initial window requests", async () => {
    const respond = vi.fn(async () => undefined);
    const ports: ExternalControlBridgePorts = {
      api: () => ({ externalControl: { respond } }) as never,
      open: async () => true,
      conversation: () => null,
      conversationsRestored: async () => undefined,
      teamAvailable: () => false,
      sendReady: () => true,
      send: async () => undefined,
      longEditorHasUnsavedChanges: (bookId) => bookId === "dirty-book"
    };

    const dispose = useLazyExternalControlBridge(ports);
    expect(activeWorkspaceControlPorts).toBe(ports);

    systemEventCenter.publish({
      protocolVersion: 1,
      id: "req-1",
      type: "externalControl.window_request",
      timestamp: new Date().toISOString(),
      context: { correlationId: "req-1" },
      payload: {
        action: "long_editor_state",
        bookId: "dirty-book"
      }
    });

    await vi.waitFor(
      () => {
        expect(respond).toHaveBeenCalledTimes(1);
      },
      { timeout: 6_000 }
    );
    expect(respond).toHaveBeenCalledWith({
      requestId: "req-1",
      ok: true,
      result: { dirty: true }
    });

    dispose();
    expect(activeWorkspaceControlPorts).toBeNull();
  });
});
