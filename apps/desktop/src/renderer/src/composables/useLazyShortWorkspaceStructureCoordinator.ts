import { formatError } from "../i18n/errors";
import { createScopedTranslator } from "../i18n";
import { computed, ref } from "vue";
import type {
  CharacterItemDialogState,
  PendingExpertSectionCreation,
  PendingExpertSectionDeletion,
  ShortWorkspaceStructureCoordinatorOptions,
  ShortWorkspaceStructureDialogState
} from "./useShortWorkspaceStructureCoordinator";
import type { useShortWorkspaceStructureCoordinatorWithContext } from "./useShortWorkspaceStructureCoordinatorWithContext";

const t = createScopedTranslator("workspace");

type Coordinator = ReturnType<
  typeof useShortWorkspaceStructureCoordinatorWithContext
>;

export type LazyShortWorkspaceStructureOptions = Omit<
  ShortWorkspaceStructureCoordinatorOptions,
  "dialogState"
>;

export type ShortWorkspaceStructureModuleLoader = () => Promise<{
  useShortWorkspaceStructureCoordinatorWithContext: typeof useShortWorkspaceStructureCoordinatorWithContext;
}>;

function loadShortWorkspaceStructureModule(): Promise<{
  useShortWorkspaceStructureCoordinatorWithContext: typeof useShortWorkspaceStructureCoordinatorWithContext;
}> {
  return import("./useShortWorkspaceStructureCoordinatorWithContext");
}

/**
 * Keeps short/script dialog refs synchronous for the dialog host while the
 * transaction-heavy structure coordinator stays behind a dynamic import.
 */
export function useLazyShortWorkspaceStructureCoordinator(
  options: LazyShortWorkspaceStructureOptions,
  loadModule: ShortWorkspaceStructureModuleLoader = loadShortWorkspaceStructureModule
): Coordinator {
  const plotStructureBookId = ref<string | null>(null);
  const characterItemDialog = ref<CharacterItemDialogState | null>(null);
  const pendingExpertSectionCreation = ref<PendingExpertSectionCreation | null>(
    null
  );
  const pendingExpertSectionDeletion = ref<PendingExpertSectionDeletion | null>(
    null
  );
  const dialogState: ShortWorkspaceStructureDialogState = {
    plotStructureBookId,
    characterItemDialog,
    pendingExpertSectionCreation,
    pendingExpertSectionDeletion
  };
  const plotStructureBook = computed(() =>
    plotStructureBookId.value
      ? (options.catalog.findBook(plotStructureBookId.value) ?? null)
      : null
  );

  let coordinator: Coordinator | null = null;
  let coordinatorPromise: Promise<Coordinator | null> | null = null;
  let disposed = false;
  let loadFailureReported = false;

  function loadCoordinator(): Promise<Coordinator | null> {
    if (disposed) return Promise.resolve(null);
    if (coordinator) return Promise.resolve(coordinator);
    if (coordinatorPromise) return coordinatorPromise;
    loadFailureReported = false;
    const loading = loadModule()
      .then(async ({ useShortWorkspaceStructureCoordinatorWithContext }) => {
        const loaded = useShortWorkspaceStructureCoordinatorWithContext({
          ...options,
          dialogState
        });
        coordinator = loaded;
        if (disposed) {
          await loaded.dispose();
          return null;
        }
        return loaded;
      })
      .catch((error: unknown) => {
        if (coordinatorPromise === loading) coordinatorPromise = null;
        throw error;
      });
    coordinatorPromise = loading;
    return loading;
  }

  function reportLoadFailure(error: unknown): void {
    if (disposed || loadFailureReported) return;
    loadFailureReported = true;
    options.notifications.error(
      formatError(
        error,
        t(
          "shortWorkspaceStructureCoordinator.couldNotDuplicateTheWritingWorkspace"
        )
      )
    );
  }

  function deferVoid(run: (loaded: Coordinator) => void | Promise<void>): void {
    void loadCoordinator()
      .then(async (loaded) => {
        if (!loaded || disposed) return;
        await run(loaded);
      })
      .catch(reportLoadFailure);
  }

  async function deferAsync(
    run: (loaded: Coordinator) => void | Promise<void>
  ): Promise<void> {
    try {
      const loaded = await loadCoordinator();
      if (!loaded || disposed) return;
      await run(loaded);
    } catch (error: unknown) {
      reportLoadFailure(error);
    }
  }

  function closePlotStructureDialog(): void {
    plotStructureBookId.value = null;
    coordinator?.closePlotStructureDialog();
  }

  function closeCharacterItemDialog(): void {
    characterItemDialog.value = null;
    coordinator?.closeCharacterItemDialog();
  }

  function closeCreateExpertSectionDialog(): void {
    pendingExpertSectionCreation.value = null;
    coordinator?.closeCreateExpertSectionDialog();
  }

  function closeRemoveExpertSectionDialog(): void {
    pendingExpertSectionDeletion.value = null;
    coordinator?.closeRemoveExpertSectionDialog();
  }

  const facade = {
    plotStructureBookId,
    plotStructureBook,
    characterItemDialog,
    pendingExpertSectionCreation,
    pendingExpertSectionDeletion,
    writingContext: computed(() => coordinator?.writingContext.value ?? null),
    writingContextLoading: computed(
      () => coordinator?.writingContextLoading.value ?? false
    ),
    writingContextPending: computed(
      () => coordinator?.writingContextPending.value ?? false
    ),
    legacyDraftSectionConversationKeys: ((
      workspaceId: string,
      sectionId: string
    ) =>
      coordinator?.legacyDraftSectionConversationKeys(workspaceId, sectionId) ??
      []) as Coordinator["legacyDraftSectionConversationKeys"],
    prepareBookMutation: (async (bookId: string) => {
      const loaded = await loadCoordinator().catch((error: unknown) => {
        reportLoadFailure(error);
        return null;
      });
      return loaded ? loaded.prepareBookMutation(bookId) : false;
    }) as Coordinator["prepareBookMutation"],
    duplicateCatalogBook: ((
      ...args: Parameters<Coordinator["duplicateCatalogBook"]>
    ) =>
      deferAsync((loaded) =>
        loaded.duplicateCatalogBook(...args)
      )) as Coordinator["duplicateCatalogBook"],
    openPlotStructureDialog: (async (bookId: string) => {
      const loaded = await loadCoordinator().catch((error: unknown) => {
        reportLoadFailure(error);
        return null;
      });
      return loaded ? loaded.openPlotStructureDialog(bookId) : false;
    }) as Coordinator["openPlotStructureDialog"],
    closePlotStructureDialog,
    mutateCharacterStructure: ((
      ...args: Parameters<Coordinator["mutateCharacterStructure"]>
    ) =>
      deferAsync((loaded) =>
        loaded.mutateCharacterStructure(...args)
      )) as Coordinator["mutateCharacterStructure"],
    mutatePlotStructure: ((
      ...args: Parameters<Coordinator["mutatePlotStructure"]>
    ) =>
      deferAsync((loaded) =>
        loaded.mutatePlotStructure(...args)
      )) as Coordinator["mutatePlotStructure"],
    selectCharacterItemTab: ((
      ...args: Parameters<Coordinator["selectCharacterItemTab"]>
    ) =>
      deferAsync((loaded) =>
        loaded.selectCharacterItemTab(...args)
      )) as Coordinator["selectCharacterItemTab"],
    addCharacterItemFromEditor: (() => {
      deferVoid((loaded) => loaded.addCharacterItemFromEditor());
    }) as Coordinator["addCharacterItemFromEditor"],
    deleteCharacterItemFromEditor: (() => {
      deferVoid((loaded) => loaded.deleteCharacterItemFromEditor());
    }) as Coordinator["deleteCharacterItemFromEditor"],
    requestCreateCharacterItem: ((
      ...args: Parameters<Coordinator["requestCreateCharacterItem"]>
    ) => {
      deferVoid((loaded) => loaded.requestCreateCharacterItem(...args));
    }) as Coordinator["requestCreateCharacterItem"],
    handleCharacterItemAction: ((
      ...args: Parameters<Coordinator["handleCharacterItemAction"]>
    ) => {
      deferVoid((loaded) => loaded.handleCharacterItemAction(...args));
    }) as Coordinator["handleCharacterItemAction"],
    closeCharacterItemDialog,
    submitCharacterItemDialog: ((
      ...args: Parameters<Coordinator["submitCharacterItemDialog"]>
    ) =>
      deferAsync((loaded) =>
        loaded.submitCharacterItemDialog(...args)
      )) as Coordinator["submitCharacterItemDialog"],
    addExpertSection: ((...args: Parameters<Coordinator["addExpertSection"]>) =>
      deferAsync((loaded) =>
        loaded.addExpertSection(...args)
      )) as Coordinator["addExpertSection"],
    closeCreateExpertSectionDialog,
    confirmCreateExpertSection: ((
      ...args: Parameters<Coordinator["confirmCreateExpertSection"]>
    ) =>
      deferAsync((loaded) =>
        loaded.confirmCreateExpertSection(...args)
      )) as Coordinator["confirmCreateExpertSection"],
    addExpertSectionFromEditor: (() => {
      deferVoid((loaded) => loaded.addExpertSectionFromEditor());
    }) as Coordinator["addExpertSectionFromEditor"],
    moveExpertSection: ((
      ...args: Parameters<Coordinator["moveExpertSection"]>
    ) =>
      deferAsync((loaded) =>
        loaded.moveExpertSection(...args)
      )) as Coordinator["moveExpertSection"],
    reorderShortTreeNode: ((
      ...args: Parameters<Coordinator["reorderShortTreeNode"]>
    ) =>
      deferAsync((loaded) =>
        loaded.reorderShortTreeNode(...args)
      )) as Coordinator["reorderShortTreeNode"],
    removeExpertSectionFromEditor: (() => {
      deferVoid((loaded) => loaded.removeExpertSectionFromEditor());
    }) as Coordinator["removeExpertSectionFromEditor"],
    requestRemoveExpertSection: ((
      ...args: Parameters<Coordinator["requestRemoveExpertSection"]>
    ) => {
      deferVoid((loaded) => loaded.requestRemoveExpertSection(...args));
    }) as Coordinator["requestRemoveExpertSection"],
    closeRemoveExpertSectionDialog,
    confirmRemoveExpertSection: ((
      ...args: Parameters<Coordinator["confirmRemoveExpertSection"]>
    ) =>
      deferAsync((loaded) =>
        loaded.confirmRemoveExpertSection(...args)
      )) as Coordinator["confirmRemoveExpertSection"],
    saveWritingContext: ((
      ...args: Parameters<Coordinator["saveWritingContext"]>
    ) =>
      deferAsync((loaded) =>
        loaded.saveWritingContext(...args)
      )) as Coordinator["saveWritingContext"],
    drain: (async () => {
      await coordinator?.drain();
    }) as Coordinator["drain"],
    dispose: (async () => {
      disposed = true;
      plotStructureBookId.value = null;
      characterItemDialog.value = null;
      pendingExpertSectionCreation.value = null;
      pendingExpertSectionDeletion.value = null;
      await coordinator?.dispose();
      coordinator = null;
      coordinatorPromise = null;
    }) as Coordinator["dispose"]
  };

  return facade as unknown as Coordinator;
}
