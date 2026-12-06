import { computed, shallowRef, watch } from "vue";
import type {
  ShortConversationCoordinator,
  ShortConversationCoordinatorOptions
} from "./useShortConversationCoordinator";

type ModuleLoader = () => Promise<{
  useShortConversationCoordinator: (
    options: ShortConversationCoordinatorOptions
  ) => ShortConversationCoordinator;
}>;

function loadModule(): ReturnType<ModuleLoader> {
  return import("./useShortConversationCoordinator");
}

/**
 * Defers short-conversation watches past first paint. Runtime registry /
 * system-event staging remain outside this coordinator.
 */
export function useLazyShortConversationCoordinator(
  options: ShortConversationCoordinatorOptions,
  load: ModuleLoader = loadModule
): ShortConversationCoordinator {
  const loaded = shallowRef<ShortConversationCoordinator | null>(null);
  let loadPromise: Promise<ShortConversationCoordinator | null> | null = null;
  let disposed = false;

  async function ensure(): Promise<ShortConversationCoordinator | null> {
    if (disposed) return null;
    if (loaded.value) return loaded.value;
    if (!loadPromise) {
      loadPromise = load()
        .then(({ useShortConversationCoordinator }) => {
          if (disposed) return null;
          const coordinator = useShortConversationCoordinator(options);
          loaded.value = coordinator;
          return coordinator;
        })
        .catch((error) => {
          loadPromise = null;
          throw error;
        });
    }
    return loadPromise;
  }

  watch(
    () => options.resource.selectedResourceId.value,
    (resourceId) => {
      if (resourceId) void ensure();
    },
    { flush: "post" }
  );

  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => {
      void ensure();
    });
  } else {
    setTimeout(() => {
      void ensure();
    }, 0);
  }

  function deferVoid(
    run: (coordinator: ShortConversationCoordinator) => void
  ): void {
    void ensure().then((coordinator) => {
      if (coordinator) run(coordinator);
    });
  }

  const facade = {
    activeConversation: computed(() => {
      void ensure();
      return (
        loaded.value?.activeConversation.value ??
        options.runtime.conversationForKey("__lazy_short_pending__", "shell")
      );
    }),
    activeConversationKey: computed(
      () => loaded.value?.activeConversationKey.value ?? ""
    ),
    conversationContext: computed(() => {
      void ensure();
      return (
        loaded.value?.conversationContext.value ??
        ({
          runtimeAvailable: options.runtimeAvailable(),
          allowLiveEditReview: true,
          contextTitle: "",
          bookTitle: "",
          stageLabel: "",
          agentLabel: "",
          agentId: undefined,
          agentWorkspaceType: "short" as const,
          availableSkills: [],
          availableMaterials: []
        } as unknown as ShortConversationCoordinator["conversationContext"]["value"])
      );
    }),
    sendPreflightPending: computed(
      () => loaded.value?.sendPreflightPending.value ?? false
    ),
    dispose: async () => {
      disposed = true;
      await loaded.value?.dispose();
      loaded.value = null;
      loadPromise = null;
    },
    drain: async () => {
      await loaded.value?.drain();
    },
    newConversation: ((
      ...args: Parameters<ShortConversationCoordinator["newConversation"]>
    ) =>
      ensure().then((coordinator) =>
        coordinator?.newConversation(...args)
      )) as ShortConversationCoordinator["newConversation"],
    selectAgentTeamMode: ((
      ...args: Parameters<ShortConversationCoordinator["selectAgentTeamMode"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectAgentTeamMode(...args));
    }) as ShortConversationCoordinator["selectAgentTeamMode"],
    selectApprovalMode: ((
      ...args: Parameters<ShortConversationCoordinator["selectApprovalMode"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectApprovalMode(...args));
    }) as ShortConversationCoordinator["selectApprovalMode"],
    selectConversation: ((
      ...args: Parameters<ShortConversationCoordinator["selectConversation"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectConversation(...args));
    }) as ShortConversationCoordinator["selectConversation"],
    selectModel: ((
      ...args: Parameters<ShortConversationCoordinator["selectModel"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectModel(...args));
    }) as ShortConversationCoordinator["selectModel"],
    selectTemperature: ((
      ...args: Parameters<ShortConversationCoordinator["selectTemperature"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectTemperature(...args));
    }) as ShortConversationCoordinator["selectTemperature"],
    selectThinking: ((
      ...args: Parameters<ShortConversationCoordinator["selectThinking"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectThinking(...args));
    }) as ShortConversationCoordinator["selectThinking"],
    selectWebSearch: ((
      ...args: Parameters<ShortConversationCoordinator["selectWebSearch"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectWebSearch(...args));
    }) as ShortConversationCoordinator["selectWebSearch"],
    resendMessage: ((
      ...args: Parameters<ShortConversationCoordinator["resendMessage"]>
    ) =>
      ensure().then((coordinator) =>
        coordinator?.resendMessage(...args)
      )) as ShortConversationCoordinator["resendMessage"],
    sendMessage: ((
      ...args: Parameters<ShortConversationCoordinator["sendMessage"]>
    ) =>
      ensure().then((coordinator) =>
        coordinator?.sendMessage(...args)
      )) as ShortConversationCoordinator["sendMessage"],
    stopGeneration: async () => {
      await loaded.value?.stopGeneration();
    },
    updateDraft: ((
      ...args: Parameters<ShortConversationCoordinator["updateDraft"]>
    ) => {
      deferVoid((coordinator) => coordinator.updateDraft(...args));
    }) as ShortConversationCoordinator["updateDraft"],
    useSuggestion: ((
      ...args: Parameters<ShortConversationCoordinator["useSuggestion"]>
    ) => {
      deferVoid((coordinator) => coordinator.useSuggestion(...args));
    }) as ShortConversationCoordinator["useSuggestion"]
  };

  return facade as unknown as ShortConversationCoordinator;
}
