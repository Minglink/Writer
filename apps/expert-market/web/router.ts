import { computed, ref } from "vue";

export type RouteName =
  | "home"
  | "market"
  | "teams"
  | "verify"
  | "expert-detail"
  | "download"
  | "workspace"
  | "webmaster"
  | "auth";

export type AuthRouteMode = "login" | "register" | "forgot";

export interface ResolvedRoute {
  readonly name: RouteName;
  readonly param?: string;
  readonly subtab?: string;
  readonly authMode?: AuthRouteMode;
  readonly redirect?: string;
}

const currentHref = ref(
  (window.location.pathname || "/") + (window.location.search || "")
);

window.addEventListener("popstate", () => {
  currentHref.value =
    (window.location.pathname || "/") + (window.location.search || "");
});

export function navigateTo(target: string): void {
  if (target === currentHref.value) return;
  window.history.pushState({}, "", target);
  currentHref.value = target;
  window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
}

export const activeRoute = computed<ResolvedRoute>(() => {
  const parsed = new URL(currentHref.value, "http://localhost");
  const path = parsed.pathname.replace(/\/+$/u, "") || "/";
  const rawRedirect = parsed.searchParams.get("redirect") ?? "";
  const safeRedirect =
    rawRedirect.startsWith("/") &&
    !rawRedirect.startsWith("//") &&
    !rawRedirect.startsWith("/webmaster") &&
    !rawRedirect.startsWith("/admin")
      ? rawRedirect
      : undefined;

  if (path === "/") return { name: "home" };
  if (path === "/market") return { name: "market" };
  if (path === "/teams" || path === "/agent-teams") return { name: "teams" };
  if (path === "/verify" || path === "/my-keys") return { name: "verify" };
  if (path === "/download") return { name: "download" };
  if (path === "/workspace" || path === "/studio") {
    const tab = parsed.searchParams.get("tab") ?? undefined;
    return { name: "workspace", ...(tab ? { subtab: tab } : {}) };
  }
  if (path === "/webmaster" || path === "/admin") {
    return { name: "webmaster" };
  }
  if (path === "/login" || path === "/auth") {
    return {
      name: "auth",
      authMode: "login",
      ...(safeRedirect ? { redirect: safeRedirect } : {})
    };
  }
  if (path === "/register") {
    return {
      name: "auth",
      authMode: "register",
      ...(safeRedirect ? { redirect: safeRedirect } : {})
    };
  }
  if (path === "/forgot-password") {
    return {
      name: "auth",
      authMode: "forgot",
      ...(safeRedirect ? { redirect: safeRedirect } : {})
    };
  }
  const expertMatch = /^\/experts\/([^/]+)$/u.exec(path);
  if (expertMatch?.[1]) {
    return { name: "expert-detail", param: decodeURIComponent(expertMatch[1]) };
  }
  return { name: "home" };
});
