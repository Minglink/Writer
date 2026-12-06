<script setup lang="ts">
import type { GeneralSettings } from "@writer/contracts";
import type { storeToRefs } from "pinia";
import type { UnwrapRef } from "vue";
import type { useLongWorkspaceStore } from "../stores/longWorkspaceStore";
import type { useEditorAutoSaveCoordinator } from "../composables/useEditorAutoSaveCoordinator";
import type { useLazyApprovalNavigationCoordinator } from "../composables/useLazyApprovalNavigationCoordinator";
import type { useLazyLongStructureTransactionsCoordinator } from "../composables/useLazyLongStructureTransactionsCoordinator";
import type { useLazyProposalCoordinator } from "../composables/useLazyProposalCoordinator";
import type { useLongConversationCoordinator } from "../composables/useLongConversationCoordinator";
import type { useLongProposalRuntimeCoordinator } from "../composables/useLongProposalRuntimeCoordinator";
import type { useLongWorkspacePresentationCoordinator } from "../composables/useLongWorkspacePresentationCoordinator";
import type { useLongWorkspaceSessionCoordinator } from "../composables/useLongWorkspaceSessionCoordinator";
import type { LongWorkspaceEditorPort } from "../composables/useLongWorkspaceSessionCoordinator";
import type { useShortConversationCoordinator } from "../composables/useShortConversationCoordinator";
import type { useWorkspaceFeatureHostCoordinator } from "../composables/useWorkspaceFeatureHostCoordinator";
import type { useWorkspaceResourceNavigation } from "../composables/useWorkspaceResourceNavigation";
import type { useCatalogDocumentPersistence } from "../composables/useCatalogDocumentPersistence";
import type { useCatalogLibraryTransactionsCoordinator } from "../composables/useCatalogLibraryTransactionsCoordinator";
import type { useCreativeBookCreation } from "../composables/useCreativeBookCreation";
import type { useLazyLongBookLifecycleCoordinator } from "../composables/useLazyLongBookLifecycleCoordinator";
import type { useLazyShortBookLifecycleCoordinator } from "../composables/useLazyShortBookLifecycleCoordinator";
import type { useLongLedgerCommitDeletionCoordinator } from "../composables/useLongLedgerCommitDeletionCoordinator";
import type { useSettingsFeatureCoordinator } from "../composables/useSettingsFeatureCoordinator";
import type { useLazyShortWorkspaceStructureCoordinator } from "../composables/useLazyShortWorkspaceStructureCoordinator";
import type { useWorkspaceDialogModuleCoordinator } from "../composables/useWorkspaceDialogModuleCoordinator";
import type { BookTransferAction } from "./BookTransferDialog.vue";
import { LongWorkspaceModule, WorkspaceDialogLayer } from "./lazyAppComponents";
import WritingWorkspaceModule from "./WritingWorkspaceModule.vue";
import type { WritingEditorViewModel } from "./WritingWorkspaceModule.vue";

type LongStoreRefs = ReturnType<
  typeof storeToRefs<ReturnType<typeof useLongWorkspaceStore>>
>;

defineProps<{
  activeFeature: string;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  paneLayout: GeneralSettings["workspacePaneLayout"];
  defaultTextViewMode: GeneralSettings["defaultTextViewMode"];
  editorAutoSaveEnabled: boolean;
  hasDesktopRuntime: boolean;
  writingEditorViewModel: WritingEditorViewModel;
  longStoreRefs: LongStoreRefs;
  longWorkspacePresentation: ReturnType<
    typeof useLongWorkspacePresentationCoordinator
  >;
  longProposalRuntime: Pick<
    ReturnType<typeof useLongProposalRuntimeCoordinator>,
    | "activeConversationProposalItems"
    | "approveProposal"
    | "locateAcceptedProposal"
    | "rejectProposal"
    | "retryProposalPreview"
  >;
  longWorkspaceSession: Pick<
    ReturnType<typeof useLongWorkspaceSessionCoordinator>,
    | "handleDocumentSaved"
    | "handleFileContextChange"
    | "retryActiveRefresh"
    | "selectCharacterTab"
    | "selectPlotPointTab"
  >;
  longConversation: Pick<
    ReturnType<typeof useLongConversationCoordinator>,
    | "activeConversation"
    | "availableMaterialReferences"
    | "availableSkillReferences"
    | "newConversation"
    | "selectAgentTeamMode"
    | "selectApprovalMode"
    | "selectConversation"
    | "selectModel"
    | "selectTemperature"
    | "selectThinking"
    | "sendLongMessage"
    | "stopGeneration"
    | "updateDraft"
    | "useSuggestion"
  >;
  longStructure: Pick<
    ReturnType<typeof useLazyLongStructureTransactionsCoordinator>,
    | "closeLongCharacterCreate"
    | "closeLongChapterCardCreate"
    | "closeLongDraftSectionDelete"
    | "closeLongTreeItemDelete"
    | "closeLongVolumeCreate"
    | "closeLongWorldbuildingItemCreate"
    | "closeLongPlotPointCreate"
    | "closeLongStructureDialog"
    | "confirmDeleteLongDraftSection"
    | "confirmDeleteLongTreeItem"
    | "createLongCharacter"
    | "createLongChapterCard"
    | "createLongPlotPoint"
    | "createLongVolume"
    | "createLongWorldbuildingItem"
    | "deleteActiveLongNavigationStructure"
    | "handleActiveLongStructureMutation"
    | "handleLongWorldbuildingSync"
    | "openLongCharacterCreate"
    | "openLongPlotPointCreate"
    | "openLongVolumeCreate"
    | "openLongWorldbuildingItemCreate"
    | "previewActiveLongNavigationStructure"
    | "previewActiveLongStructureMutation"
    | "renameLongCharacter"
    | "renameLongStructureTitle"
    | "saveLongPlotPointContent"
    | "saveLongVolumeOutline"
  >;
  proposalCoordinator: Pick<
    ReturnType<typeof useLazyProposalCoordinator>,
    "discardAgentEdit" | "reviewAgentEdit" | "reviewLongAgentEdit"
  >;
  shortConversation: Pick<
    ReturnType<typeof useShortConversationCoordinator>,
    | "activeConversation"
    | "conversationContext"
    | "newConversation"
    | "selectAgentTeamMode"
    | "selectApprovalMode"
    | "selectConversation"
    | "selectModel"
    | "selectTemperature"
    | "selectThinking"
    | "sendMessage"
    | "stopGeneration"
    | "updateDraft"
    | "useSuggestion"
  >;
  resourceNavigation: Pick<
    ReturnType<typeof useWorkspaceResourceNavigation>,
    | "clearEditorSelectionReferences"
    | "insertEditorSelectionReference"
    | "locateEditorSelectionReference"
    | "removeEditorSelectionReference"
    | "resourceNode"
    | "selectDraftFile"
    | "selectEditorEntrySearchResult"
    | "selectLongEntrySearchResult"
  >;
  editorAutoSave: Pick<
    ReturnType<typeof useEditorAutoSaveCoordinator>,
    "apply" | "setComposing"
  >;
  featureHost: ReturnType<typeof useWorkspaceFeatureHostCoordinator>;
  navigateToApprovalTarget: ReturnType<
    typeof useLazyApprovalNavigationCoordinator
  >["navigateToTarget"];
  locateAcceptedEditProposal: (input: {
    runId: string;
    proposalId: string;
  }) => Promise<void>;
  updateLongWorkspaceEditorPort: (port: LongWorkspaceEditorPort | null) => void;
  selectEditorSection: (sectionId: string) => void;
  createEditorSection: () => void;
  deleteEditorSection: () => void;
  handleLiveDocumentChange: (rawPayload: {
    id: string;
    title: string;
    content: string;
  }) => void;
  handleFormatAllBodies: () => void;
  prepareEditorEntrySearch: () => Promise<void>;
  workspaceDialogModule: UnwrapRef<
    ReturnType<typeof useWorkspaceDialogModuleCoordinator>
  >;
  shortBookLifecycle: ReturnType<typeof useLazyShortBookLifecycleCoordinator>;
  catalogPersistence: Pick<
    ReturnType<typeof useCatalogDocumentPersistence>,
    | "keepSaveConflictDraft"
    | "overwriteSaveConflictOnDisk"
    | "reloadSaveConflictFromDisk"
  >;
  catalogLibraryTransactions: Pick<
    ReturnType<typeof useCatalogLibraryTransactionsCoordinator>,
    | "confirmCatalogLibraryEntryMove"
    | "confirmLibraryRemoval"
    | "createCatalogLibrary"
    | "createCatalogLibraryEntry"
    | "externalLibraryImport"
    | "libraryPackage"
    | "removeCatalogLibraryEntry"
    | "renameCatalogLibrary"
    | "renameCatalogLibraryEntry"
    | "saveCatalogLibraryGroup"
  >;
  shortWorkspaceStructure: Pick<
    ReturnType<typeof useLazyShortWorkspaceStructureCoordinator>,
    | "closeCharacterItemDialog"
    | "closeCreateExpertSectionDialog"
    | "closeRemoveExpertSectionDialog"
    | "confirmCreateExpertSection"
    | "confirmRemoveExpertSection"
    | "mutateCharacterStructure"
    | "mutatePlotStructure"
    | "saveWritingContext"
    | "submitCharacterItemDialog"
  >;
  longBookLifecycle: Pick<
    ReturnType<typeof useLazyLongBookLifecycleCoordinator>,
    | "closeContinuationImportDialog"
    | "closeLegacySyncDialog"
    | "closeLongBookRemovalDialog"
    | "closeLongBookRenameDialog"
    | "closeLongExportDialog"
    | "confirmContinuationImport"
    | "confirmLegacySync"
    | "confirmLongBookRemoval"
    | "exportLongBookManuscript"
    | "handleLongBookAction"
    | "renameLongBook"
    | "saveLongAgentsMd"
  >;
  settingsFeature: Pick<
    ReturnType<typeof useSettingsFeatureCoordinator>,
    "closeStartupAlert"
  >;
  creativeBook: Pick<
    ReturnType<typeof useCreativeBookCreation>,
    "closeCreateBookDialog" | "createCreativeBook" | "openTemplateSettings"
  >;
  ledgerDeletion: Pick<
    ReturnType<typeof useLongLedgerCommitDeletionCoordinator>,
    "close" | "confirm"
  >;
  closeShortStructureDialog: () => void;
  handleBookTransferSelect: (action: BookTransferAction) => void;
}>();

const emit = defineEmits<{
  "update:leftCollapsed": [collapsed: boolean];
  "update:rightCollapsed": [collapsed: boolean];
  "update:libraryRemovalDialog": [value: null];
  "update:bookTransferDialogMode": [value: null];
  "update:libraryProjectDialog": [value: null];
  "update:pendingLibraryEntryMove": [value: null];
  "update:libraryGroupDialog": [value: null];
}>();
</script>

<template>
  <LongWorkspaceModule
    v-if="activeFeature === 'long-workspace'"
    :conversation-controller="longConversation.activeConversation.value"
    :book="longStoreRefs.activeBookSummary.value"
    :selection="longStoreRefs.selection.value"
    :workspace-index="longStoreRefs.workspaceIndex.value"
    :agent-profile="longWorkspacePresentation.activeLongAgentProfile.value"
    :available-skill-references="
      longConversation.availableSkillReferences.value
    "
    :available-material-references="
      longConversation.availableMaterialReferences.value
    "
    :proposal-items="longProposalRuntime.activeConversationProposalItems.value"
    :refresh-status="longStoreRefs.activeRefreshStatus.value"
    :runtime-available="hasDesktopRuntime"
    :send-context-ready="longStoreRefs.activeContextReady.value"
    :send-preflight-pending="longStoreRefs.sendPreflightPending.value"
    :editor-locked="longWorkspacePresentation.longEditorLocked.value"
    :editor-locked-reason="
      longWorkspacePresentation.longEditorLockedReason.value
    "
    :loading="longStoreRefs.workspaceLoading.value"
    :left-collapsed="leftCollapsed"
    :right-collapsed="rightCollapsed"
    :pane-layout="paneLayout"
    :default-text-view-mode="defaultTextViewMode"
    :auto-save-enabled="editorAutoSaveEnabled"
    @update:draft="longConversation.updateDraft"
    @editor-port-change="updateLongWorkspaceEditorPort"
    @expand-left="emit('update:leftCollapsed', false)"
    @toggle-left="emit('update:leftCollapsed', !leftCollapsed)"
    @toggle-right="emit('update:rightCollapsed', !rightCollapsed)"
    @collapse-right="emit('update:rightCollapsed', true)"
    @new-conversation="longConversation.newConversation"
    @select-conversation="longConversation.selectConversation"
    @send="longConversation.sendLongMessage"
    @stop="longConversation.stopGeneration"
    @suggestion="longConversation.useSuggestion"
    @select-model="longConversation.selectModel"
    @select-thinking="longConversation.selectThinking"
    @select-temperature="longConversation.selectTemperature"
    @select-approval="longConversation.selectApprovalMode"
    @select-agent-team-mode="longConversation.selectAgentTeamMode"
    @review-edit="proposalCoordinator.reviewLongAgentEdit"
    @locate-edit-proposal="locateAcceptedEditProposal"
    @approve-long-proposal="longProposalRuntime.approveProposal"
    @discard-edit-proposal="proposalCoordinator.discardAgentEdit"
    @reject-long-proposal="longProposalRuntime.rejectProposal"
    @retry-long-proposal-preview="longProposalRuntime.retryProposalPreview"
    @locate-long-proposal="longProposalRuntime.locateAcceptedProposal"
    @retry-workspace-refresh="longWorkspaceSession.retryActiveRefresh"
    @saved="longWorkspaceSession.handleDocumentSaved"
    @context-change="longWorkspaceSession.handleFileContextChange"
    @select-character="longWorkspaceSession.selectCharacterTab"
    @select-plot-point="longWorkspaceSession.selectPlotPointTab"
    @select-entry-search-result="
      resourceNavigation.selectLongEntrySearchResult(
        $event,
        navigateToApprovalTarget
      )
    "
    @rename-character="longStructure.renameLongCharacter"
    @rename-structure-title="longStructure.renameLongStructureTitle"
    @create-character="longStructure.openLongCharacterCreate"
    @create-worldbuilding-item="longStructure.openLongWorldbuildingItemCreate"
    @create-plot-point="longStructure.openLongPlotPointCreate"
    @create-volume="longStructure.openLongVolumeCreate"
    @preview-delete-structure="
      longStructure.previewActiveLongNavigationStructure
    "
    @delete-structure="longStructure.deleteActiveLongNavigationStructure"
    @save-volume-outline="longStructure.saveLongVolumeOutline"
    @save-plot-point-content="longStructure.saveLongPlotPointContent"
    @preview-mutation="longStructure.previewActiveLongStructureMutation"
    @mutation="longStructure.handleActiveLongStructureMutation"
  />

  <WritingWorkspaceModule
    v-if="activeFeature === 'conversation'"
    :conversation-controller="shortConversation.activeConversation.value"
    :conversation-context="shortConversation.conversationContext.value"
    :editor="writingEditorViewModel"
    :right-collapsed="rightCollapsed"
    :pane-layout="paneLayout"
    @update:draft="shortConversation.updateDraft"
    @new-conversation="featureHost.newConversation"
    @select-conversation="shortConversation.selectConversation"
    @send="shortConversation.sendMessage"
    @stop="shortConversation.stopGeneration"
    @suggestion="shortConversation.useSuggestion"
    @toggle-left="emit('update:leftCollapsed', !leftCollapsed)"
    @toggle-right="emit('update:rightCollapsed', !rightCollapsed)"
    @select-model="shortConversation.selectModel"
    @select-thinking="shortConversation.selectThinking"
    @select-temperature="shortConversation.selectTemperature"
    @select-approval="shortConversation.selectApprovalMode"
    @select-agent-team-mode="shortConversation.selectAgentTeamMode"
    @review-edit="proposalCoordinator.reviewAgentEdit"
    @locate-edit-proposal="locateAcceptedEditProposal"
    @discard-edit-proposal="proposalCoordinator.discardAgentEdit"
    @clear-editor-references="resourceNavigation.clearEditorSelectionReferences"
    @remove-editor-reference="resourceNavigation.removeEditorSelectionReference"
    @locate-editor-reference="resourceNavigation.locateEditorSelectionReference"
    @collapse="emit('update:rightCollapsed', true)"
    @save="editorAutoSave.apply"
    @live-change="handleLiveDocumentChange"
    @composition-change="editorAutoSave.setComposing"
    @format-all-bodies="handleFormatAllBodies"
    @insert-selection="resourceNavigation.insertEditorSelectionReference"
    @select-section="selectEditorSection"
    @create-section="createEditorSection"
    @delete-section="deleteEditorSection"
    @select-draft-file="resourceNavigation.selectDraftFile"
    @select-entry-search-result="
      resourceNavigation.selectEditorEntrySearchResult(
        $event,
        navigateToApprovalTarget
      )
    "
    @prepare-entry-search="prepareEditorEntrySearch"
  />

  <WorkspaceDialogLayer
    v-if="workspaceDialogModule"
    :module="workspaceDialogModule"
    @close-book-resource="shortBookLifecycle.closeBookDialog"
    @rename-book="shortBookLifecycle.renameBook"
    @remove-book="shortBookLifecycle.removeBook"
    @delete-book="shortBookLifecycle.deleteBook"
    @close-plot-structure="closeShortStructureDialog"
    @open-book-rename="
      (id) => {
        const node = resourceNavigation.resourceNode(id);
        if (node) void shortBookLifecycle.openBookDialog('rename', node);
      }
    "
    @plot-structure-mutation="shortWorkspaceStructure.mutatePlotStructure"
    @character-structure-mutation="
      shortWorkspaceStructure.mutateCharacterStructure
    "
    @save-writing-context="shortWorkspaceStructure.saveWritingContext"
    @close-character-item="shortWorkspaceStructure.closeCharacterItemDialog"
    @submit-character-item="shortWorkspaceStructure.submitCharacterItemDialog"
    @close-export-short="shortBookLifecycle.closeBookExportDialog"
    @export-short="shortBookLifecycle.exportBookManuscript"
    @close-export-long="longBookLifecycle.closeLongExportDialog"
    @export-long="longBookLifecycle.exportLongBookManuscript"
    @close-library-removal="emit('update:libraryRemovalDialog', null)"
    @confirm-library-removal="catalogLibraryTransactions.confirmLibraryRemoval"
    @open-template-settings="creativeBook.openTemplateSettings"
    @close-create-book="creativeBook.closeCreateBookDialog"
    @submit-create-book="creativeBook.createCreativeBook"
    @close-book-transfer="emit('update:bookTransferDialogMode', null)"
    @select-book-transfer="handleBookTransferSelect"
    @close-continuation-import="longBookLifecycle.closeContinuationImportDialog"
    @confirm-continuation-import="longBookLifecycle.confirmContinuationImport"
    @close-legacy-sync="longBookLifecycle.closeLegacySyncDialog"
    @confirm-legacy-sync="longBookLifecycle.confirmLegacySync"
    @close-long-structure="longStructure.closeLongStructureDialog"
    @long-book-action="longBookLifecycle.handleLongBookAction"
    @long-structure-mutation="longStructure.handleActiveLongStructureMutation"
    @save-long-agents-md="longBookLifecycle.saveLongAgentsMd"
    @sync-long-worldbuilding="longStructure.handleLongWorldbuildingSync"
    @close-create-long-character="longStructure.closeLongCharacterCreate"
    @submit-create-long-character="longStructure.createLongCharacter"
    @close-create-long-worldbuilding-item="
      longStructure.closeLongWorldbuildingItemCreate
    "
    @submit-create-long-worldbuilding-item="
      longStructure.createLongWorldbuildingItem
    "
    @close-create-long-plot-point="longStructure.closeLongPlotPointCreate"
    @submit-create-long-plot-point="longStructure.createLongPlotPoint"
    @close-create-long-chapter-card="longStructure.closeLongChapterCardCreate"
    @submit-create-long-chapter-card="longStructure.createLongChapterCard"
    @close-delete-long-draft="longStructure.closeLongDraftSectionDelete"
    @confirm-delete-long-draft="longStructure.confirmDeleteLongDraftSection"
    @close-delete-long-tree="longStructure.closeLongTreeItemDelete"
    @confirm-delete-long-tree="longStructure.confirmDeleteLongTreeItem"
    @close-delete-long-ledger-commit="ledgerDeletion.close"
    @confirm-delete-long-ledger-commit="ledgerDeletion.confirm"
    @close-create-long-volume="longStructure.closeLongVolumeCreate"
    @submit-create-long-volume="longStructure.createLongVolume"
    @close-long-rename="longBookLifecycle.closeLongBookRenameDialog"
    @submit-long-rename="longBookLifecycle.renameLongBook"
    @close-long-removal="longBookLifecycle.closeLongBookRemovalDialog"
    @confirm-long-removal="longBookLifecycle.confirmLongBookRemoval"
    @close-library-project="emit('update:libraryProjectDialog', null)"
    @create-library="catalogLibraryTransactions.createCatalogLibrary"
    @create-library-entry="catalogLibraryTransactions.createCatalogLibraryEntry"
    @rename-library="catalogLibraryTransactions.renameCatalogLibrary"
    @rename-library-entry="catalogLibraryTransactions.renameCatalogLibraryEntry"
    @remove-library-entry="catalogLibraryTransactions.removeCatalogLibraryEntry"
    @close-library-package-export="
      catalogLibraryTransactions.libraryPackage.closeExport
    "
    @submit-library-package-export="
      catalogLibraryTransactions.libraryPackage.submitExport
    "
    @close-library-package-import="
      catalogLibraryTransactions.libraryPackage.closeImport
    "
    @choose-library-package-source="
      catalogLibraryTransactions.libraryPackage.chooseSource
    "
    @restart-library-package-import="
      catalogLibraryTransactions.libraryPackage.restartImport
    "
    @submit-library-package-import="
      catalogLibraryTransactions.libraryPackage.submitImport
    "
    @close-external-library-import="
      catalogLibraryTransactions.externalLibraryImport.close
    "
    @choose-external-library-import="
      catalogLibraryTransactions.externalLibraryImport.chooseSource
    "
    @submit-external-library-import="
      catalogLibraryTransactions.externalLibraryImport.submit
    "
    @close-library-entry-move="emit('update:pendingLibraryEntryMove', null)"
    @submit-library-entry-move="
      catalogLibraryTransactions.confirmCatalogLibraryEntryMove
    "
    @close-library-group="emit('update:libraryGroupDialog', null)"
    @submit-library-group="catalogLibraryTransactions.saveCatalogLibraryGroup"
    @keep-save-conflict="catalogPersistence.keepSaveConflictDraft"
    @reload-save-conflict="catalogPersistence.reloadSaveConflictFromDisk"
    @overwrite-save-conflict="catalogPersistence.overwriteSaveConflictOnDisk"
    @close-create-expert-section="
      shortWorkspaceStructure.closeCreateExpertSectionDialog
    "
    @submit-create-expert-section="
      shortWorkspaceStructure.confirmCreateExpertSection
    "
    @close-delete-expert-section="
      shortWorkspaceStructure.closeRemoveExpertSectionDialog
    "
    @confirm-delete-expert-section="
      shortWorkspaceStructure.confirmRemoveExpertSection
    "
    @close-startup-alert="settingsFeature.closeStartupAlert"
  />
</template>
