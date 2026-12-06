import { ref } from "vue";
import type {
  CloudExpertRef,
  ExpertMarketAccountUser,
  ExpertMarketSnapshot
} from "@writer/contracts";

export const activeCloudExpert = ref<CloudExpertRef | null>(null);
export const expertMarketAccount = ref<ExpertMarketAccountUser | null>(null);
export const expertMarketPortalUrl = ref("");
export const expertMarketAllowLocalUpstream = ref(false);
export const expertMarketConnected = ref(false);
export const expertMarketFavoriteCount = ref(0);
export const expertMarketVaultCount = ref(0);
export const expertMarketMyExpertCount = ref(0);
export const expertMarketAuthDialogOpen = ref(false);

let initialized = false;

export function applyExpertMarketSnapshot(
  snap: Partial<ExpertMarketSnapshot> & {
    activeExpert: CloudExpertRef | null;
  }
): void {
  activeCloudExpert.value = snap.activeExpert;
  if (snap.account !== undefined) {
    expertMarketAccount.value = snap.account.authenticated
      ? snap.account.user
      : null;
  }
  if (typeof snap.portalUrl === "string" && snap.portalUrl.trim()) {
    expertMarketPortalUrl.value = snap.portalUrl.trim();
  }
  if (typeof snap.allowLocalUpstream === "boolean") {
    expertMarketAllowLocalUpstream.value = snap.allowLocalUpstream;
  }
  if (typeof snap.connected === "boolean") {
    expertMarketConnected.value = snap.connected;
  }
  if (Array.isArray(snap.favoriteExpertIds)) {
    expertMarketFavoriteCount.value = snap.favoriteExpertIds.length;
  }
  if (Array.isArray(snap.vaultItems)) {
    expertMarketVaultCount.value = snap.vaultItems.length;
  }
  if (Array.isArray(snap.myExperts)) {
    expertMarketMyExpertCount.value = snap.myExperts.length;
  }
}

export function openExpertMarketAuthDialog(): void {
  expertMarketAuthDialogOpen.value = true;
}

export function closeExpertMarketAuthDialog(): void {
  expertMarketAuthDialogOpen.value = false;
}

export async function refreshActiveCloudExpert(): Promise<void> {
  const api = (
    window as {
      writer?: {
        expertMarket?: {
          snapshot: () => Promise<ExpertMarketSnapshot>;
        };
      };
    }
  ).writer?.expertMarket;
  if (!api) return;
  try {
    const snap = await api.snapshot();
    applyExpertMarketSnapshot(snap);
  } catch {
    // Ignore background snapshot failure when offline.
  }
}

export function ensureActiveCloudExpertHydrated(): void {
  if (initialized) return;
  initialized = true;
  setTimeout(() => {
    void refreshActiveCloudExpert();
  }, 600);
}

export async function setActiveCloudExpertById(
  expertId: string | null
): Promise<void> {
  const api = (
    window as {
      writer?: {
        expertMarket?: {
          setActiveExpert: (id: string | null) => Promise<ExpertMarketSnapshot>;
        };
      };
    }
  ).writer?.expertMarket;
  if (!api) return;
  const snap = await api.setActiveExpert(expertId);
  applyExpertMarketSnapshot(snap);
}
