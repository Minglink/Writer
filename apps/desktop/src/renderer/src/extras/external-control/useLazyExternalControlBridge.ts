import { getCurrentScope, onScopeDispose } from "vue";
import {
  systemEventCenter,
  type SystemEventOf
} from "../../events/systemEventCenter";
import {
  activeWorkspaceControlPorts,
  setActiveWorkspaceControlPorts,
  type ExternalControlBridgePorts
} from "./externalControlPorts";

type WindowRequestEvent = SystemEventOf<"externalControl.window_request">;

export function useLazyExternalControlBridge(
  ports: ExternalControlBridgePorts
): () => void {
  setActiveWorkspaceControlPorts(ports);
  let disposed = false;
  let realDispose: (() => void) | null = null;
  let loading: Promise<void> | null = null;
  const buffered: WindowRequestEvent[] = [];

  const stopBootstrap = systemEventCenter.subscribe(
    "externalControl.window_request",
    (event) => {
      if (disposed || realDispose) return;
      buffered.push(event);
      loading ??= import("./useExternalControlBridge")
        .then(({ useExternalControlBridge }) => {
          if (disposed) return;
          stopBootstrap();
          const initialEvents = buffered.splice(0, buffered.length);
          realDispose = useExternalControlBridge(ports, { initialEvents });
        })
        .catch(() => {
          loading = null;
          const failed = buffered.splice(0, buffered.length);
          for (const item of failed) {
            void ports
              .api()
              ?.externalControl.respond({
                requestId: item.id,
                ok: false,
                code: "external.not_ready",
                message: "Writer 窗口没能完成这次操作。"
              })
              .catch(() => undefined);
          }
        });
    }
  );

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopBootstrap();
    buffered.length = 0;
    if (realDispose) {
      realDispose();
      realDispose = null;
    } else if (activeWorkspaceControlPorts === ports) {
      setActiveWorkspaceControlPorts(null);
    }
  };

  if (getCurrentScope()) {
    onScopeDispose(dispose);
  }
  return dispose;
}
