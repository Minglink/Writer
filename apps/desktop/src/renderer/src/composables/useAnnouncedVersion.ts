import { computed, onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { compareVersions } from "@writer/contracts/renderer";
import type { UpdateState } from "@writer/contracts";

export function announcedVersionStatus(
  announcedVersion: string | undefined,
  currentVersion: string,
  remoteVersion: string | undefined
): { hasVersionNotice: boolean; manualUpdateRequired: boolean } {
  if (!announcedVersion) {
    return { hasVersionNotice: false, manualUpdateRequired: false };
  }
  try {
    const hasVersionNotice =
      compareVersions(announcedVersion, currentVersion) > 0;
    return {
      hasVersionNotice,
      manualUpdateRequired: Boolean(
        hasVersionNotice &&
        remoteVersion &&
        compareVersions(remoteVersion, announcedVersion) < 0
      )
    };
  } catch {
    return { hasVersionNotice: false, manualUpdateRequired: false };
  }
}

const reminderKey = "writer.update.reminder";
export function updateReminderDue(
  version: string,
  mandatory: boolean,
  preference: string | null,
  now: number
): boolean {
  const [savedVersion, choice] = preference?.split(":") ?? [];
  if (version !== savedVersion) return true;
  if (choice === "skip") return mandatory;
  return !(Number(choice) > now);
}

export function useAnnouncedVersion(
  updateState: Ref<UpdateState>,
  openReminder: () => boolean
) {
  const preference = ref<string | null>(null);
  let nextCheck = 0;
  let checking = false;
  let pending = false;
  function dismissReminder(skip: boolean) {
    const { latestVersion, mandatory, status } = updateState.value;
    pending = false;
    if (!latestVersion || status !== "available") return;
    if (!skip && !mandatory && preference.value === latestVersion + ":skip")
      return;
    preference.value =
      latestVersion +
      ":" +
      (skip && !mandatory ? "skip" : Date.now() + 86400000);
    try {
      localStorage.setItem(reminderKey, preference.value);
    } catch {
      /* Session-only when storage is disabled. */
    }
  }

  async function checkWhenVisible() {
    const updates = window.writer?.updates;
    if (
      !updates ||
      disposed ||
      checking ||
      document.visibilityState !== "visible"
    )
      return;
    if (Date.now() >= nextCheck) {
      checking = true;
      nextCheck = Date.now() + 900000;
      try {
        const state = await updates.check();
        if (disposed) return;
        updateState.value = state;
        pending = state.status === "available";
        if (state.status !== "error") nextCheck = Date.now() + 6 * 3600000;
      } catch {
        // A failed background check must not interrupt writing.
      } finally {
        checking = false;
      }
    }
    const { status: phase, latestVersion, mandatory } = updateState.value;
    if (
      pending &&
      phase === "available" &&
      latestVersion &&
      document.visibilityState === "visible" &&
      updateReminderDue(
        latestVersion,
        mandatory,
        preference.value,
        Date.now()
      ) &&
      openReminder()
    )
      pending = false;
  }

  const announcedVersion = ref<string>();
  const officialDocsUrl = ref<string>();
  const status = computed(() =>
    announcedVersionStatus(
      announcedVersion.value,
      updateState.value.currentVersion,
      updateState.value.latestVersion
    )
  );
  let disposed = false;
  let refreshPromise: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;

  function refreshAnnouncedVersion(): Promise<void> {
    if (refreshPromise) return refreshPromise;
    officialDocsUrl.value = undefined;
    refreshPromise = (async () => {
      try {
        const snapshot = await window.writer?.appAlerts?.get();
        if (!disposed && snapshot) {
          announcedVersion.value = snapshot.pcLatestVersion;
          officialDocsUrl.value = snapshot.officialDocsUrl;
        }
      } catch {
        // Keep the last known announcement when IPC is temporarily unavailable.
      }
    })().finally(() => {
      refreshPromise = undefined;
    });
    return refreshPromise;
  }

  function refreshWhenVisible(): void {
    if (document.visibilityState === "visible") {
      void refreshAnnouncedVersion();
      void checkWhenVisible();
    }
  }

  onMounted(() => {
    try {
      preference.value = localStorage.getItem(reminderKey);
    } catch {
      /* Session-only when storage is disabled. */
    }
    refreshWhenVisible();
    timer = setInterval(refreshWhenVisible, 60_000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
  });

  onBeforeUnmount(() => {
    disposed = true;
    clearInterval(timer);
    window.removeEventListener("focus", refreshWhenVisible);
    document.removeEventListener("visibilitychange", refreshWhenVisible);
  });

  return {
    announcedVersion,
    officialDocsUrl,
    dismissReminder,
    hasVersionNotice: computed(() => {
      const current = updateState.value;
      if (current.canInstall || current.status === "downloading") return true;
      if (
        current.latestVersion &&
        !current.mandatory &&
        preference.value === current.latestVersion + ":skip" &&
        !status.value.manualUpdateRequired
      )
        return false;
      return current.status === "available" || status.value.hasVersionNotice;
    }),
    manualUpdateRequired: computed(() => status.value.manualUpdateRequired),
    refreshAnnouncedVersion
  };
}
