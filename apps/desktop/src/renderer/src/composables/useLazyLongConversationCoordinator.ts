import { computed, shallowRef, watch } from "vue";
import type {
  LongConversationCoordinator,
  LongConversationCoordinatorOptions
} from "./useLongConversationCoordinator";

type ModuleLoader = () => Promise<{
  useLongConversationCoordinator: (
    options: LongConversationCoordinatorOptions
  ) => LongConversationCoordinator;
}>;

function loadModule(): ReturnType<ModuleLoader> {
  return import("./useLongConversationCoordinator");
}

/**
 * Defers the long-conversation watches until a long book is active. The
 * conversation runtime registry stays eager elsewhere for cross-book events.
 */
export function useLazyLongConversationCoordinator(
  options: LongConversationCoordinatorOptions,
  load: ModuleLoader = loadModule
): LongConversationCoordinator {
  const loaded = shallowRef<LongConversationCoordinator | null>(null);
  let loadPromise: Promise<LongConversationCoordinator | null> | null = null;
  let disposed = false;

  async function ensure(): Promise<LongConversationCoordinator | null> {
    if (disposed) return null;
    if (loaded.value) return loaded.value;
    if (!loadPromise) {
      loadPromise = load()
        .then(({ useLongConversationCoordinator }) => {
          if (disposed) return null;
          const coordinator = useLongConversationCoordinator(options);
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
    () => options.state.activeBookId.value,
    (bookId) => {
      if (bookId) void ensure();
    },
    { flush: "post" }
  );

  function deferVoid(
    run: (coordinator: LongConversationCoordinator) => void
  ): void {
    void ensure().then((coordinator) => {
      if (coordinator) run(coordinator);
    });
  }

  const facade: LongConversationCoordinator = {
    activeConversation: computed(
      () => loaded.value?.activeConversation.value ?? null
    ),
    activeConversationKey: computed(
      () => loaded.value?.activeConversationKey.value ?? null
    ),
    availableMaterialReferences: computed(
      () => loaded.value?.availableMaterialReferences.value ?? []
    ),
    availableSkillReferences: computed(
      () => loaded.value?.availableSkillReferences.value ?? []
    ),
    sendPreflightPending: options.state.sendPreflightPending,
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
      ...args: Parameters<LongConversationCoordinator["newConversation"]>
    ) =>
      ensure().then((coordinator) =>
        coordinator?.newConversation(...args)
      )) as LongConversationCoordinator["newConversation"],
    selectAgentTeamMode: ((
      ...args: Parameters<LongConversationCoordinator["selectAgentTeamMode"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectAgentTeamMode(...args));
    }) as LongConversationCoordinator["selectAgentTeamMode"],
    selectApprovalMode: ((
      ...args: Parameters<LongConversationCoordinator["selectApprovalMode"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectApprovalMode(...args));
    }) as LongConversationCoordinator["selectApprovalMode"],
    selectConversation: ((
      ...args: Parameters<LongConversationCoordinator["selectConversation"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectConversation(...args));
    }) as LongConversationCoordinator["selectConversation"],
    selectModel: ((
      ...args: Parameters<LongConversationCoordinator["selectModel"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectModel(...args));
    }) as LongConversationCoordinator["selectModel"],
    selectTemperature: ((
      ...args: Parameters<LongConversationCoordinator["selectTemperature"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectTemperature(...args));
    }) as LongConversationCoordinator["selectTemperature"],
    selectThinking: ((
      ...args: Parameters<LongConversationCoordinator["selectThinking"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectThinking(...args));
    }) as LongConversationCoordinator["selectThinking"],
    selectWebSearch: ((
      ...args: Parameters<LongConversationCoordinator["selectWebSearch"]>
    ) => {
      deferVoid((coordinator) => coordinator.selectWebSearch(...args));
    }) as LongConversationCoordinator["selectWebSearch"],
    resendLongMessage: ((
      ...args: Parameters<LongConversationCoordinator["resendLongMessage"]>
    ) =>
      ensure().then((coordinator) =>
        coordinator?.resendLongMessage(...args)
      )) as LongConversationCoordinator["resendLongMessage"],
    sendLongMessage: ((
      ...args: Parameters<LongConversationCoordinator["sendLongMessage"]>
    ) =>
      ensure().then((coordinator) =>
        coordinator?.sendLongMessage(...args)
      )) as LongConversationCoordinator["sendLongMessage"],
    stopGeneration: async () => {
      await loaded.value?.stopGeneration();
    },
    updateDraft: ((
      ...args: Parameters<LongConversationCoordinator["updateDraft"]>
    ) => {
      deferVoid((coordinator) => coordinator.updateDraft(...args));
    }) as LongConversationCoordinator["updateDraft"],
    useSuggestion: ((
      ...args: Parameters<LongConversationCoordinator["useSuggestion"]>
    ) => {
      deferVoid((coordinator) => coordinator.useSuggestion(...args));
    }) as LongConversationCoordinator["useSuggestion"]
  };

  return facade;
}
