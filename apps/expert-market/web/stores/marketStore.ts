import { defineStore } from "pinia";
import { ref } from "vue";
import type {
  ExpertPublicSummary,
  LicenseKeyRecord,
  SiteSettings,
  SoftwareRelease,
  UserPublic
} from "../../shared/contracts";
import { apiFetch, setStoredToken } from "../api";

export interface ToastItem {
  readonly id: number;
  readonly kind: "ok" | "error" | "info";
  readonly text: string;
}

const THEME_STORAGE_KEY = "writer_expert_market_theme";

const FALLBACK_SETTINGS: SiteSettings = {
  siteTitle: "作家 · Writer",
  siteSubtitle: "专为网文作家与长篇创作者打造的本地优先 AI 写作书案工作台",
  announcementEnabled: true,
  announcementText:
    "作家 Writer v0.2.0 正式版开放下载 · 全新宣纸/炭黑书案工作台、四大灵感创作工坊与「专家市场」同步上线",
  announcementLink: "/download",
  githubUrl: "https://github.com/Minglink/Writer",
  communityUrl: "https://openorigin.link/",
  qqGroup: "1139440802",
  allowRegistration: true,
  maxKeysPerBatch: 200
};

export const useMarketStore = defineStore("market", () => {
  const user = ref<UserPublic | null>(null);
  const authReady = ref(false);
  const siteSettings = ref<SiteSettings>({ ...FALLBACK_SETTINGS });
  const latestRelease = ref<SoftwareRelease | null>(null);
  const featuredExperts = ref<ExpertPublicSummary[]>([]);
  const myBoundKeys = ref<LicenseKeyRecord[]>([]);
  const favoriteIds = ref<string[]>([]);
  const theme = ref<"day" | "night">(loadInitialTheme());
  const toasts = ref<ToastItem[]>([]);
  let toastSeq = 0;

  applyThemeAttr(theme.value);

  function loadInitialTheme(): "day" | "night" {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "night" || saved === "day") return saved;
    } catch {
      // Ignore storage access errors.
    }
    return "day";
  }

  function applyThemeAttr(mode: "day" | "night"): void {
    document.documentElement.setAttribute("data-theme", mode);
  }

  function toggleTheme(): void {
    theme.value = theme.value === "day" ? "night" : "day";
    applyThemeAttr(theme.value);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme.value);
    } catch {
      // Ignore storage access errors.
    }
  }

  function notify(
    text: string,
    kind: ToastItem["kind"] = "ok",
    durationMs = 3400
  ): void {
    const id = ++toastSeq;
    toasts.value.push({ id, kind, text });
    window.setTimeout(() => {
      toasts.value = toasts.value.filter((item) => item.id !== id);
    }, durationMs);
  }

  async function loadBootstrap(): Promise<void> {
    try {
      const res = await apiFetch<{
        settings: SiteSettings;
        latestRelease: SoftwareRelease | null;
        featuredExperts: ExpertPublicSummary[];
      }>("/api/v1/site/bootstrap");
      siteSettings.value = res.settings;
      latestRelease.value = res.latestRelease;
      featuredExperts.value = res.featuredExperts;
    } catch {
      // Keep fallback settings on initial offline render.
    }
  }

  async function restoreSession(): Promise<void> {
    await Promise.all([
      loadBootstrap(),
      (async () => {
        try {
          const res = await apiFetch<{
            authenticated: boolean;
            user: UserPublic | null;
          }>("/api/v1/auth/me");
          user.value = res.authenticated ? res.user : null;
          if (user.value) {
            await Promise.all([refreshMyBoundKeys(), refreshFavorites()]);
          }
        } catch {
          user.value = null;
        } finally {
          authReady.value = true;
        }
      })()
    ]);
  }

  async function refreshMyBoundKeys(): Promise<void> {
    if (!user.value) {
      myBoundKeys.value = [];
      return;
    }
    try {
      const res = await apiFetch<{ items: LicenseKeyRecord[] }>(
        "/api/v1/me/keys"
      );
      myBoundKeys.value = res.items;
    } catch {
      // Keep existing state on transient errors.
    }
  }

  async function refreshFavorites(): Promise<void> {
    if (!user.value) {
      favoriteIds.value = [];
      return;
    }
    try {
      const res = await apiFetch<{
        expertIds?: string[];
        favoriteIds?: string[];
        items?: ExpertPublicSummary[];
      }>("/api/v1/me/favorites");
      favoriteIds.value = Array.isArray(res.expertIds)
        ? res.expertIds
        : Array.isArray(res.favoriteIds)
          ? res.favoriteIds
          : [];
    } catch {
      // Keep existing state on transient errors.
    }
  }

  function isFavorited(expertId: string): boolean {
    return (favoriteIds.value ?? []).includes(expertId);
  }

  async function toggleFavorite(
    expertId: string,
    expertTitle?: string
  ): Promise<boolean> {
    if (!user.value) {
      notify("请先登录作家账号后再收藏专家（自动同步客户端）", "info");
      return false;
    }
    const nextFavorited = !isFavorited(expertId);
    const res = await apiFetch<{
      favorited: boolean;
      expertIds?: string[];
      favoriteIds?: string[];
    }>(`/api/v1/me/favorites/${encodeURIComponent(expertId)}`, {
      method: nextFavorited ? "PUT" : "DELETE"
    });
    favoriteIds.value = Array.isArray(res.expertIds)
      ? res.expertIds
      : Array.isArray(res.favoriteIds)
        ? res.favoriteIds
        : [];
    notify(
      nextFavorited
        ? `已收藏${expertTitle ? `《${expertTitle}》` : ""}，桌面端登录同账号可同步查看`
        : `已取消收藏${expertTitle ? `《${expertTitle}》` : ""}`
    );
    return res.favorited;
  }

  function applyAuthenticated(
    nextUser: UserPublic,
    token: string,
    remember = true
  ): void {
    setStoredToken(token, remember);
    user.value = nextUser;
    void refreshMyBoundKeys();
    void refreshFavorites();
  }

  async function signOut(): Promise<void> {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Proceed with local cleanup even if server session already expired.
    }
    setStoredToken(null);
    user.value = null;
    myBoundKeys.value = [];
    favoriteIds.value = [];
    notify("已安全退出登录", "info");
  }

  function findUsableKeyForExpert(expertId: string): string | undefined {
    const match = myBoundKeys.value.find(
      (k) =>
        k.expertId === expertId &&
        (k.status === "active" || k.status === "unused")
    );
    return match?.keyCode;
  }

  return {
    user,
    authReady,
    siteSettings,
    latestRelease,
    featuredExperts,
    myBoundKeys,
    favoriteIds,
    theme,
    toasts,
    toggleTheme,
    notify,
    loadBootstrap,
    restoreSession,
    refreshMyBoundKeys,
    refreshFavorites,
    isFavorited,
    toggleFavorite,
    applyAuthenticated,
    signOut,
    findUsableKeyForExpert
  };
});
