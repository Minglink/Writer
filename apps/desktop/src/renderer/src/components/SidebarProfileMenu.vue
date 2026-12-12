<script setup lang="ts">
import { formatError } from "../i18n/errors";
import { createScopedTranslator, locale } from "../i18n";
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref
} from "vue";
import type { UpdateState } from "@writer/contracts";
import AppIcon from "./AppIcon.vue";
import { useAnnouncedVersion } from "../composables/useAnnouncedVersion";
import {
  closeExpertMarketAuthDialog,
  ensureActiveCloudExpertHydrated,
  expertMarketAccount,
  expertMarketAuthDialogOpen,
  expertMarketPortalUrl,
  openExpertMarketAuthDialog
} from "../stores/activeCloudExpert";
import { getProjectLinkItems } from "../utils/projectLinks";
import { uiMessage } from "../ui-feedback";

const t = createScopedTranslator("components.sidebarProfileMenu");
const isEn = computed(() => locale.value.startsWith("en"));
const cloudCopy = computed(() =>
  isEn.value
    ? {
        signInPassport: "Sign in · Cloud Sync",
        signedInPassport: (username: string) => `Account · @${username}`,
        openPortal: "Official Website & Market",
        syncedOnline: "Cloud account connected"
      }
    : {
        signInPassport: "登录官网账号（云端同步）",
        signedInPassport: (username: string) => `官网通行证 · @${username}`,
        openPortal: "官方网站与专家市场",
        syncedOnline: "官网账号已连接"
      }
);
const primaryPromoLinks = computed(() => getProjectLinkItems(false));
const menuPromoLinks = computed(() =>
  getProjectLinkItems(true).filter((item) => item.id !== "issues")
);
const VersionUpdateDialog = defineAsyncComponent(
  () => import("./VersionUpdateDialog.vue")
);
const AnnouncementDialog = defineAsyncComponent(
  () => import("./AnnouncementDialog.vue")
);
const ExpertMarketAuthDialog = defineAsyncComponent(
  () => import("./expert-market/ExpertMarketAuthDialog.vue")
);
const props = defineProps<{
  marketplaceDisplayName?: string | undefined;
}>();
const emit = defineEmits<{
  openSettings: [];
}>();

const accountMenuRoot = ref<HTMLElement | null>(null);
const accountMenuOpen = ref(false);
const profileDialog = ref<"announcement" | "update" | null>(null);
const displayedUserName = computed(
  () =>
    expertMarketAccount.value?.displayName?.trim() ||
    props.marketplaceDisplayName?.trim() ||
    t("author")
);
const safePortalUrl = computed(() => {
  const raw = expertMarketPortalUrl.value.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.href
      : null;
  } catch {
    return null;
  }
});
const avatarInitial = computed(
  () => Array.from(displayedUserName.value.trim())[0] ?? t("a")
);
const updateState = ref<UpdateState>({
  status: "idle",
  currentVersion: "—",
  releaseNotes: [],
  mandatory: false,
  canDownload: false,
  canInstall: false
});
let unsubscribeUpdates: (() => void) | undefined;

const {
  announcedVersion,
  officialDocsUrl,
  hasVersionNotice,
  manualUpdateRequired,
  refreshAnnouncedVersion,
  dismissReminder
} = useAnnouncedVersion(updateState, () => {
  if (
    profileDialog.value ||
    accountMenuOpen.value ||
    expertMarketAuthDialogOpen.value ||
    document.querySelector('[role="dialog"], [role="alertdialog"]') ||
    document.activeElement?.matches('input,textarea,[contenteditable="true"]')
  )
    return false;
  profileDialog.value = "update";
  return true;
});
const updateInstalling = computed(
  () => updateState.value.status === "installing"
);

function showUpdateError(state: UpdateState): void {
  if (state.status === "error") {
    uiMessage.error(state.message ?? t("updateFailedTryAgainLater"));
  }
}

function toggleAccountMenu(): void {
  accountMenuOpen.value = !accountMenuOpen.value;
}

function openAnnouncementDialog(): void {
  accountMenuOpen.value = false;
  profileDialog.value = "announcement";
}

async function openUpdateDialog(): Promise<void> {
  void refreshAnnouncedVersion();
  accountMenuOpen.value = false;
  profileDialog.value = "update";
  if (!window.writer?.updates) {
    updateState.value = {
      ...updateState.value,
      status: "unsupported",
      message: t("thisEnvironmentDoesNotSupportDesktopUpdateChecks")
    };
    return;
  }
  try {
    updateState.value = await window.writer.updates.getState();
    if (
      !updateState.value.canInstall &&
      !["downloading", "downloaded", "installing"].includes(
        updateState.value.status
      )
    ) {
      updateState.value = await window.writer.updates.check();
    }
  } catch (error: unknown) {
    uiMessage.error(formatError(error, t("couldNotCheckForUpdates")));
  }
}

async function checkUpdate(): Promise<void> {
  void refreshAnnouncedVersion();
  try {
    updateState.value = await window.writer!.updates.check();
  } catch (error: unknown) {
    uiMessage.error(formatError(error, t("couldNotCheckForUpdates")));
  }
}

async function downloadUpdate(): Promise<void> {
  if (manualUpdateRequired.value) return;
  try {
    updateState.value = await window.writer!.updates.download();
  } catch (error: unknown) {
    uiMessage.error(formatError(error, t("couldNotDownloadUpdate")));
  }
}

async function installUpdate(): Promise<void> {
  if (manualUpdateRequired.value) return;
  try {
    await window.writer!.updates.install();
  } catch (error: unknown) {
    if (updateState.value.status !== "error") {
      uiMessage.error(formatError(error, t("couldNotStartUpdateInstallation")));
    }
  }
}

function closeProfileDialog(): void {
  if (profileDialog.value === "update" && updateInstalling.value) return;
  if (profileDialog.value === "update") dismissReminder(false);
  const restoreFocus = profileDialog.value === "announcement";
  profileDialog.value = null;
  if (restoreFocus) {
    void nextTick(() => {
      accountMenuRoot.value
        ?.querySelector<HTMLButtonElement>("button")
        ?.focus();
    });
  }
}

function openSettings(): void {
  accountMenuOpen.value = false;
  emit("openSettings");
}

function openPassportDialog(): void {
  accountMenuOpen.value = false;
  openExpertMarketAuthDialog();
}

function handleDocumentPointerDown(event: PointerEvent): void {
  if (
    accountMenuOpen.value &&
    event.target instanceof Node &&
    !accountMenuRoot.value?.contains(event.target)
  ) {
    accountMenuOpen.value = false;
  }
}

function handleDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  if (profileDialog.value) {
    closeProfileDialog();
    return;
  }
  accountMenuOpen.value = false;
}

onMounted(() => {
  ensureActiveCloudExpertHydrated();
  document.addEventListener("pointerdown", handleDocumentPointerDown);
  document.addEventListener("keydown", handleDocumentKeydown);
  unsubscribeUpdates = window.writer?.updates?.subscribe((state) => {
    updateState.value = state;
    if (profileDialog.value === "update") showUpdateError(state);
  });
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", handleDocumentPointerDown);
  document.removeEventListener("keydown", handleDocumentKeydown);
  unsubscribeUpdates?.();
});
</script>

<template>
  <footer class="sidebar-footer">
    <div class="account-controls">
      <div ref="accountMenuRoot" class="account-profile">
        <button
          class="account-row account-identity-button"
          type="button"
          aria-haspopup="menu"
          :aria-expanded="accountMenuOpen"
          aria-controls="account-menu"
          @click="toggleAccountMenu"
        >
          <span class="avatar account-avatar">
            {{ avatarInitial }}
            <span
              v-if="hasVersionNotice"
              class="version-notice-dot avatar-version-notice"
              role="img"
              :aria-label="t('updateNotification')"
            />
            <span
              v-else-if="expertMarketAccount"
              class="cloud-online-dot avatar-version-notice"
              role="img"
              :aria-label="cloudCopy.syncedOnline"
            />
          </span>
          <span class="account-copy">
            <strong :title="displayedUserName">{{ displayedUserName }}</strong>
          </span>
        </button>

        <div
          v-if="accountMenuOpen"
          id="account-menu"
          class="account-menu"
          role="menu"
        >
          <button
            type="button"
            class="account-sign-in-button"
            role="menuitem"
            @click="openPassportDialog"
          >
            <AppIcon name="user" :size="16" />
            <span>{{
              expertMarketAccount
                ? cloudCopy.signedInPassport(expertMarketAccount.username)
                : cloudCopy.signInPassport
            }}</span>
          </button>
          <div class="account-menu-divider" role="separator" />
          <button type="button" role="menuitem" @click="openSettings">
            <AppIcon name="settings" :size="16" />
            <span>{{ t("settings") }}</span>
          </button>
          <button type="button" role="menuitem" @click="openAnnouncementDialog">
            <AppIcon name="bell" :size="16" />
            <span>{{ t("announcements") }}</span>
          </button>
          <button type="button" role="menuitem" @click="openUpdateDialog">
            <AppIcon name="download" :size="16" />
            <span>{{ t("updates") }}</span>
            <span
              v-if="hasVersionNotice"
              class="version-notice-dot menu-version-notice"
              role="img"
              :aria-label="t('updateNotification')"
            />
          </button>
          <div class="account-menu-divider" role="separator" />
          <a
            v-if="safePortalUrl"
            role="menuitem"
            :href="safePortalUrl"
            target="_blank"
            rel="noopener noreferrer"
            :title="`${cloudCopy.openPortal} · ${safePortalUrl}`"
            @click="accountMenuOpen = false"
          >
            <AppIcon name="sparkles" :size="16" />
            <span>{{ cloudCopy.openPortal }}</span>
            <AppIcon class="account-menu-external" name="external" :size="12" />
          </a>
          <a
            v-for="item in menuPromoLinks"
            :key="item.id"
            role="menuitem"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
            :title="`${item.label} · ${item.url}`"
            @click="accountMenuOpen = false"
          >
            <AppIcon :name="item.icon" :size="16" />
            <span>{{ item.label }}</span>
            <AppIcon class="account-menu-external" name="external" :size="12" />
          </a>
        </div>
      </div>
      <div class="account-promo-links">
        <button
          type="button"
          class="account-promo-link"
          :aria-label="t('settings')"
          :title="t('settings')"
          @click="openSettings"
        >
          <AppIcon name="settings" :size="15" />
        </button>
        <a
          v-for="item in primaryPromoLinks"
          :key="item.id"
          class="account-promo-link"
          :href="item.url"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="`${item.label} (${item.displayUrl})`"
          :title="`${item.label} · ${item.url}`"
        >
          <AppIcon :name="item.icon" :size="15" />
        </a>
      </div>
    </div>
  </footer>
  <ExpertMarketAuthDialog
    v-if="expertMarketAuthDialogOpen"
    @close="closeExpertMarketAuthDialog"
  />
  <AnnouncementDialog
    v-if="profileDialog === 'announcement'"
    @close="closeProfileDialog"
  />
  <Teleport to="body">
    <VersionUpdateDialog
      v-if="profileDialog === 'update'"
      :update-state="updateState"
      :announced-version="announcedVersion"
      :official-docs-url="officialDocsUrl"
      :manual-update-required="manualUpdateRequired"
      @close="closeProfileDialog"
      @skip="
        dismissReminder(true);
        profileDialog = null;
      "
      @check="checkUpdate"
      @download="downloadUpdate"
      @install="installUpdate"
    />
  </Teleport>
</template>

<style scoped>
.account-avatar {
  position: relative;
}
.version-notice-dot,
.cloud-online-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--surface-raised);
}
.version-notice-dot {
  background: var(--danger);
}
.cloud-online-dot {
  background: var(--success);
}
.avatar-version-notice {
  position: absolute;
  top: 0;
  right: 0;
}
.account-menu button:has(.menu-version-notice) {
  grid-template-columns: 22px minmax(0, 1fr) 8px;
}
</style>
