import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { safeStorage } from "electron";
import {
  CloudExpertRefSchema,
  ExpertMarketAccountUserSchema,
  ExpertMarketAddKeyInputSchema,
  ExpertMarketAuthResultSchema,
  ExpertMarketCaptchaSchema,
  ExpertMarketDetailSchema,
  ExpertMarketInspectResultSchema,
  ExpertMarketLicenseInspectionSchema,
  ExpertMarketListFilterSchema,
  ExpertMarketLoginInputSchema,
  ExpertMarketMountToTeamInputSchema,
  ExpertMarketMountToTeamResultSchema,
  ExpertMarketRegisterInputSchema,
  ExpertMarketSnapshotSchema,
  ExpertMarketSummarySchema,
  ExpertMarketToggleFavoriteInputSchema,
  ExpertMarketVaultItemSchema,
  isStarterWritingTeamId,
  type AgentTeamProfile,
  type AgentTeamWorkspaceType,
  type CloudExpertGatewayRuntimeConfig,
  type CloudExpertRef,
  type ExpertMarketAccountSession,
  type ExpertMarketAccountUser,
  type ExpertMarketAddKeyInput,
  type ExpertMarketAuthResult,
  type ExpertMarketCaptcha,
  type ExpertMarketDetail,
  type ExpertMarketInspectResult,
  type ExpertMarketLicenseInspection,
  type ExpertMarketListFilter,
  type ExpertMarketLoginInput,
  type ExpertMarketMountToTeamInput,
  type ExpertMarketMountToTeamResult,
  type ExpertMarketRegisterInput,
  type ExpertMarketSnapshot,
  type ExpertMarketSummary,
  type ExpertMarketToggleFavoriteInput,
  type ExpertMarketVaultItem,
  type ShortAgentSubagentDefinition
} from "@writer/contracts";
import type { AgentTeamConfigStore } from "../agent-team-config-store";
import { electronRemoteFetch } from "../electron-remote-fetch";
import type {
  MarketplaceFetcher,
  SecureStorageLike
} from "../marketplace-client-options";
import {
  WRITER_EXPERT_MARKET_BASE_URL,
  WRITER_EXPERT_MARKET_CONFIGURED
} from "../writer-public-data-config";

const VAULT_FILE_VERSION = 1;
const REQUEST_TIMEOUT_MS = 8_500;
const SYNC_TTL_MS = 60_000;

interface StoredVaultEntry extends ExpertMarketVaultItem {
  encryptedKeyCode: string;
  plainFallback?: boolean;
}

function parseStoredVaultEntry(candidate: unknown): StoredVaultEntry | null {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }
  const rec = candidate as Record<string, unknown>;
  if (
    typeof rec.encryptedKeyCode !== "string" ||
    rec.encryptedKeyCode.length === 0
  ) {
    return null;
  }
  if (
    rec.plainFallback !== undefined &&
    typeof rec.plainFallback !== "boolean"
  ) {
    return null;
  }
  const itemResult = ExpertMarketVaultItemSchema.safeParse(candidate);
  if (!itemResult.success) {
    return null;
  }
  return {
    ...itemResult.data,
    encryptedKeyCode: rec.encryptedKeyCode,
    ...(rec.plainFallback !== undefined
      ? { plainFallback: rec.plainFallback }
      : {})
  };
}

class MarketplaceHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MarketplaceHttpError";
    this.status = status;
  }
}

interface StoredAccountSession {
  encryptedSessionToken: string;
  plainFallback?: boolean;
  expiresAt: string | null;
  user: ExpertMarketAccountUser;
}

interface StoredVaultFile {
  version: 1;
  deviceId: string;
  activeExpert: CloudExpertRef | null;
  entries: StoredVaultEntry[];
  freeExperts?: Record<string, CloudExpertRef>;
  accountSession?: StoredAccountSession | null;
  favoriteExpertIds?: string[];
  myExperts?: ExpertMarketSummary[];
}

export interface ExpertMarketServiceOptions {
  baseUrl?: string;
  fetcher?: MarketplaceFetcher;
  secureStorage?: SecureStorageLike;
  agentTeamConfigStore?: AgentTeamConfigStore;
  now?: () => number;
}

function maskKeyCode(rawCode: string): string {
  const clean = rawCode.trim().toUpperCase();
  const parts = clean.split("-");
  if (parts.length >= 4) {
    return `${parts[0]}-${parts[1]}-****-${parts[parts.length - 1]}`;
  }
  if (clean.length <= 8) return "WEXP-****";
  return `${clean.slice(0, 6)}****${clean.slice(-4)}`;
}

function mapExpertWorkspaceToClient(
  expertWs: string,
  preferred?: AgentTeamWorkspaceType
): AgentTeamWorkspaceType {
  if (preferred) return preferred;
  if (expertWs === "long-male" || expertWs === "long-female") return "long";
  if (expertWs === "short-viral") return "short";
  if (expertWs === "script") return "script";
  return "long";
}

const CUSTOM_EXPERT_WRITING_TEAM_NAMES: Readonly<
  Record<AgentTeamWorkspaceType, string>
> = {
  long: "专家定制写文团·长篇",
  short: "专家定制写文团·短篇",
  script: "专家定制写文团·短剧",
  academic: "专家定制写文团·学术",
  mystery: "专家定制写文团·剧本杀"
};

function isCustomExpertWritingTeam(
  team: Pick<AgentTeamProfile, "id" | "name" | "workspaceType">
): boolean {
  if (isStarterWritingTeamId(team.id)) return false;
  const expected =
    CUSTOM_EXPERT_WRITING_TEAM_NAMES[team.workspaceType].toLocaleLowerCase();
  const actual = team.name.toLocaleLowerCase();
  return actual === expected || actual.startsWith(`${expected} (`);
}

const STARTER_STAGE_OVERLAP_SUBAGENT_IDS: Readonly<
  Record<string, ReadonlySet<string>>
> = {
  worldbuilding: new Set([
    "outline_architect",
    "short_structure_planner",
    "drama_hook_planner"
  ]),
  "chapter-outline": new Set([
    "outline_architect",
    "short_structure_planner",
    "drama_hook_planner"
  ]),
  "opening-hook": new Set([
    "chapter_craftsman",
    "short_scene_writer",
    "drama_episode_writer"
  ]),
  "draft-writing": new Set([
    "chapter_craftsman",
    "short_scene_writer",
    "drama_episode_writer"
  ]),
  "polish-deai": new Set([
    "deai_voice_polisher",
    "short_deai_editor",
    "drama_script_polisher"
  ]),
  "continuity-audit": new Set(["continuity_guardian"])
};

function stageLabelOf(stageTag: string): string {
  switch (stageTag) {
    case "opening-hook":
      return "黄金三章·开篇";
    case "worldbuilding":
      return "世界观·人设";
    case "chapter-outline":
      return "章卡·细纲";
    case "draft-writing":
      return "正文执笔";
    case "polish-deai":
      return "去AI味·润色";
    case "continuity-audit":
      return "审稿·防吃书";
    default:
      return "专项执笔";
  }
}

export class ExpertMarketService {
  private readonly baseUrl: string;
  private readonly configured: boolean;
  private readonly fetcher: MarketplaceFetcher;
  private readonly storage: SecureStorageLike;
  private readonly teamStore: AgentTeamConfigStore | undefined;
  private readonly now: () => number;
  private readonly vaultPath: string;
  private statePromise: Promise<StoredVaultFile> | undefined;
  private readonly cachedExperts = new Map<string, ExpertMarketSummary>();
  private lastSyncAt = 0;
  private cachedSiteTitle = "作家 · 专家市场";
  private cachedAnnouncement = "";
  private cachedLatencyMs: number | null = null;
  private cachedConnected = false;
  private cachedAllowLocalUpstream = false;

  allowsLocalUpstream(): boolean {
    return this.cachedAllowLocalUpstream;
  }

  private rememberExpertMetadata(expert: ExpertMarketSummary): void {
    this.cachedExperts.set(expert.id, expert);
  }

  constructor(userDataPath: string, options: ExpertMarketServiceOptions = {}) {
    const rawUrl =
      options.baseUrl?.trim() ||
      process.env.WRITER_EXPERT_MARKET_BASE_URL?.trim();
    if (rawUrl) {
      this.baseUrl = rawUrl.replace(/\/+$/u, "");
      this.configured = !this.baseUrl.includes(".invalid");
    } else {
      this.baseUrl = WRITER_EXPERT_MARKET_BASE_URL;
      this.configured = WRITER_EXPERT_MARKET_CONFIGURED;
    }
    this.fetcher = options.fetcher ?? electronRemoteFetch;
    this.storage = options.secureStorage ?? safeStorage;
    this.teamStore = options.agentTeamConfigStore;
    this.now = options.now ?? Date.now;
    this.vaultPath = join(userDataPath, "config", "expert-market-vault.json");
  }

  private encryptSecret(plain: string): {
    encryptedKeyCode: string;
    plainFallback?: boolean;
  } {
    if (this.storage.isEncryptionAvailable()) {
      return {
        encryptedKeyCode: this.storage.encryptString(plain).toString("base64")
      };
    }
    return {
      encryptedKeyCode: Buffer.from(plain, "utf8").toString("base64"),
      plainFallback: true
    };
  }

  private decryptRawSecret(
    encryptedBase64: string,
    plainFallback?: boolean
  ): string | null {
    try {
      const buf = Buffer.from(encryptedBase64, "base64");
      if (plainFallback) {
        return buf.toString("utf8");
      }
      if (!this.storage.isEncryptionAvailable()) return null;
      return this.storage.decryptString(buf);
    } catch {
      return null;
    }
  }

  private decryptSecret(entry: StoredVaultEntry): string | null {
    return this.decryptRawSecret(entry.encryptedKeyCode, entry.plainFallback);
  }

  private getActiveSessionToken(state: StoredVaultFile): string | undefined {
    const sess = state.accountSession;
    if (!sess) return undefined;
    if (sess.expiresAt) {
      const exp = Date.parse(sess.expiresAt);
      if (Number.isFinite(exp) && exp <= this.now()) {
        return undefined;
      }
    }
    const token = this.decryptRawSecret(
      sess.encryptedSessionToken,
      sess.plainFallback
    )?.trim();
    return token || undefined;
  }

  private toAccountSession(state: StoredVaultFile): ExpertMarketAccountSession {
    const token = this.getActiveSessionToken(state);
    if (!token || !state.accountSession?.user) {
      return {
        authenticated: false,
        user: null,
        expiresAt: null
      };
    }
    return {
      authenticated: true,
      user: state.accountSession.user,
      expiresAt: state.accountSession.expiresAt
    };
  }

  private isOwnedByActiveUser(
    state: StoredVaultFile,
    expertId: string,
    authorId?: string
  ): boolean {
    const token = this.getActiveSessionToken(state);
    const user = state.accountSession?.user;
    if (!token || !user) return false;
    if (user.role === "admin") return true;
    if (authorId && authorId === user.id) return true;
    return Boolean(state.myExperts?.some((e) => e.id === expertId));
  }

  private async loadState(): Promise<StoredVaultFile> {
    if (!this.statePromise) {
      this.statePromise = (async () => {
        try {
          const raw = JSON.parse(
            await readFile(this.vaultPath, "utf8")
          ) as Partial<StoredVaultFile>;
          if (
            raw.version === VAULT_FILE_VERSION &&
            typeof raw.deviceId === "string" &&
            raw.deviceId.length >= 8 &&
            Array.isArray(raw.entries)
          ) {
            const parsedFreeExperts: Record<string, CloudExpertRef> = {};
            if (
              raw.freeExperts &&
              typeof raw.freeExperts === "object" &&
              !Array.isArray(raw.freeExperts)
            ) {
              for (const [id, candidate] of Object.entries(raw.freeExperts)) {
                const parsedRef = CloudExpertRefSchema.safeParse(candidate);
                if (
                  parsedRef.success &&
                  parsedRef.data.isFree === true &&
                  parsedRef.data.expertId === id
                ) {
                  parsedFreeExperts[id] = parsedRef.data;
                }
              }
            }
            let parsedActiveExpert: CloudExpertRef | null = null;
            if (raw.activeExpert !== null && raw.activeExpert !== undefined) {
              const activeResult = CloudExpertRefSchema.safeParse(
                raw.activeExpert
              );
              if (activeResult.success) {
                parsedActiveExpert = activeResult.data;
              }
            }
            const parsedEntries: StoredVaultEntry[] = [];
            for (const candidate of raw.entries) {
              const entry = parseStoredVaultEntry(candidate);
              if (entry) {
                parsedEntries.push(entry);
              }
            }
            let parsedAccountSession: StoredAccountSession | null = null;
            if (
              raw.accountSession &&
              typeof raw.accountSession === "object" &&
              !Array.isArray(raw.accountSession) &&
              typeof raw.accountSession.encryptedSessionToken === "string" &&
              raw.accountSession.encryptedSessionToken.length >= 4
            ) {
              const userRes = ExpertMarketAccountUserSchema.safeParse(
                raw.accountSession.user
              );
              if (userRes.success) {
                parsedAccountSession = {
                  encryptedSessionToken:
                    raw.accountSession.encryptedSessionToken,
                  ...(raw.accountSession.plainFallback !== undefined
                    ? {
                        plainFallback: Boolean(raw.accountSession.plainFallback)
                      }
                    : {}),
                  expiresAt:
                    typeof raw.accountSession.expiresAt === "string"
                      ? raw.accountSession.expiresAt
                      : null,
                  user: userRes.data
                };
              }
            }
            const parsedFavorites = Array.isArray(raw.favoriteExpertIds)
              ? raw.favoriteExpertIds.filter(
                  (id): id is string => typeof id === "string" && id.length > 0
                )
              : [];
            const parsedMyExperts = Array.isArray(raw.myExperts)
              ? raw.myExperts.flatMap((item) => {
                  const res = ExpertMarketSummarySchema.safeParse(item);
                  return res.success ? [res.data] : [];
                })
              : [];
            for (const item of parsedMyExperts) {
              this.rememberExpertMetadata(item);
            }
            return {
              version: VAULT_FILE_VERSION,
              deviceId: raw.deviceId,
              activeExpert: parsedActiveExpert,
              entries: parsedEntries,
              ...(Object.keys(parsedFreeExperts).length > 0
                ? { freeExperts: parsedFreeExperts }
                : {}),
              ...(parsedAccountSession
                ? { accountSession: parsedAccountSession }
                : {}),
              ...(parsedFavorites.length > 0
                ? { favoriteExpertIds: parsedFavorites }
                : {}),
              ...(parsedMyExperts.length > 0
                ? { myExperts: parsedMyExperts }
                : {})
            };
          }
        } catch {
          // Initialize fresh vault file on first launch.
        }
        const initial: StoredVaultFile = {
          version: VAULT_FILE_VERSION,
          deviceId: `wdev_${randomBytes(12).toString("hex")}`,
          activeExpert: null,
          entries: []
        };
        await this.persistState(initial);
        return initial;
      })();
    }
    return this.statePromise;
  }

  private async persistState(state: StoredVaultFile): Promise<void> {
    await mkdir(dirname(this.vaultPath), { recursive: true });
    const tmpPath = `${this.vaultPath}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(tmpPath, JSON.stringify(state, null, 2) + "\n", "utf8");
    await rename(tmpPath, this.vaultPath);
  }

  private toPublicVaultItems(
    entries: readonly StoredVaultEntry[]
  ): ExpertMarketVaultItem[] {
    return entries.map(
      ({ encryptedKeyCode: _enc, plainFallback: _fb, ...publicFields }) =>
        publicFields
    );
  }

  private async requestJson<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    explicitAuthToken?: string | null
  ): Promise<T> {
    if (!this.configured) {
      throw new Error("专家市场服务端地址尚未配置。");
    }
    let bearerToken: string | undefined;
    if (explicitAuthToken !== undefined) {
      bearerToken = explicitAuthToken ?? undefined;
    } else {
      const state = await this.loadState();
      bearerToken = this.getActiveSessionToken(state);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetcher(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Accept: "application/json",
          Connection: "keep-alive",
          "User-Agent": "WriterDesktop/0.2.0 (Windows)",
          ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
          ...(body !== undefined ? { "Content-Type": "application/json" } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal
      });
      const text = await response.text();
      let parsed: { data?: T; error?: { code?: string; message?: string } } =
        {};
      if (text) {
        try {
          parsed = JSON.parse(text) as typeof parsed;
        } catch {
          throw new Error("专家市场返回了非预期的响应格式。");
        }
      }
      if (!response.ok) {
        throw new MarketplaceHttpError(
          parsed.error?.message ||
            `请求专家市场失败（HTTP ${response.status}）。`,
          response.status
        );
      }
      return parsed.data as T;
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("连接专家市场超时，请检查当前网络后重试。");
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private normalizeLicense(
    raw: Record<string, unknown>
  ): ExpertMarketLicenseInspection {
    const keyCodeRaw =
      typeof raw.keyCode === "string" ? raw.keyCode : "WEXP-****";
    return ExpertMarketLicenseInspectionSchema.parse({
      ...raw,
      keyCodeMasked: maskKeyCode(keyCodeRaw)
    });
  }

  private reconcileActivePaidExpert(
    state: StoredVaultFile,
    expertId: string
  ): boolean {
    if (
      state.activeExpert?.expertId !== expertId ||
      !state.activeExpert.isFree
    ) {
      return false;
    }
    const hasValidKey = state.entries.some(
      (e) =>
        e.expertId === expertId &&
        (e.status === "unused" || e.status === "active")
    );
    if (!hasValidKey) {
      state.activeExpert = null;
    } else {
      const { isFree: _omitIsFree, ...rest } = state.activeExpert;
      state.activeExpert = rest;
    }
    return true;
  }

  private async syncTeamStoreExperts(
    liveExperts: ReadonlyMap<string, ExpertMarketSummary>
  ): Promise<void> {
    if (
      liveExperts.size === 0 ||
      !this.teamStore ||
      typeof this.teamStore.save !== "function"
    ) {
      return;
    }
    const catalog = await this.teamStore.list().catch(() => null);
    if (!catalog) return;
    for (const team of catalog.teams) {
      let teamChanged = false;
      const clonedSettings = structuredClone(team.settings) as {
        workspaceType: AgentTeamWorkspaceType;
        teams: Array<{ subagents: ShortAgentSubagentDefinition[] }>;
      };
      for (const group of clonedSettings.teams) {
        for (const member of group.subagents) {
          const current = member.cloudExpert;
          if (!current) continue;
          const live = liveExperts.get(current.expertId);
          if (!live) continue;
          const nextIsFree = live.isFree ? true : undefined;
          if (
            current.expertTitle !== live.title ||
            current.workspaceType !== live.workspaceType ||
            current.stageTag !== live.stageTag ||
            current.isFree !== nextIsFree
          ) {
            member.cloudExpert = {
              expertId: live.id,
              expertTitle: live.title,
              workspaceType: live.workspaceType,
              stageTag: live.stageTag,
              ...(nextIsFree ? { isFree: true } : {})
            };
            teamChanged = true;
          }
        }
      }
      if (teamChanged) {
        await this.teamStore
          .save({
            teamId: team.id,
            settings: clonedSettings as never
          })
          .catch(() => undefined);
      }
    }
  }

  private async clearTeamStoreFreeFlag(expertId: string): Promise<void> {
    if (!this.teamStore || typeof this.teamStore.save !== "function") return;
    const catalog = await this.teamStore.list().catch(() => null);
    if (!catalog) return;
    for (const team of catalog.teams) {
      let teamChanged = false;
      const clonedSettings = structuredClone(team.settings) as {
        workspaceType: AgentTeamWorkspaceType;
        teams: Array<{ subagents: ShortAgentSubagentDefinition[] }>;
      };
      for (const group of clonedSettings.teams) {
        for (const member of group.subagents) {
          if (
            member.cloudExpert?.expertId === expertId &&
            member.cloudExpert.isFree !== undefined
          ) {
            const { isFree: _omitIsFree, ...restCloudExpert } =
              member.cloudExpert;
            member.cloudExpert = restCloudExpert;
            teamChanged = true;
          }
        }
      }
      if (teamChanged) {
        await this.teamStore
          .save({
            teamId: team.id,
            settings: clonedSettings as never
          })
          .catch(() => undefined);
      }
    }
  }

  private async syncVaultIfNeeded(
    state: StoredVaultFile,
    force = false
  ): Promise<void> {
    if (!this.configured || state.entries.length === 0) return;
    if (!force && this.now() - this.lastSyncAt < SYNC_TTL_MS) return;

    const plainCodes: string[] = [];
    const queriedEntryIds = new Set<string>();
    const byPlainCode = new Map<string, StoredVaultEntry[]>();
    for (const entry of state.entries) {
      const plain = this.decryptSecret(entry);
      if (plain) {
        const normalized = plain.trim().toUpperCase();
        const existingTargets = byPlainCode.get(normalized);
        if (existingTargets) {
          existingTargets.push(entry);
        } else {
          plainCodes.push(normalized);
          byPlainCode.set(normalized, [entry]);
        }
        queriedEntryIds.add(entry.id);
      }
    }
    if (plainCodes.length === 0) return;

    try {
      const allItems: Array<{
        license: Record<string, unknown>;
        expert: Record<string, unknown>;
      }> = [];
      for (let offset = 0; offset < plainCodes.length; offset += 100) {
        const chunk = plainCodes.slice(offset, offset + 100);
        const data = await this.requestJson<{
          items: Array<{
            license: Record<string, unknown>;
            expert: Record<string, unknown>;
          }>;
        }>("POST", "/api/v1/client/experts/unlocked", {
          keyCodes: chunk,
          deviceId: state.deviceId
        });

        if (!data || !Array.isArray(data.items)) return;
        allItems.push(...data.items);
      }

      const liveIds = new Set<string>();
      for (const item of allItems) {
        const rawCode =
          typeof item.license?.keyCode === "string"
            ? item.license.keyCode.trim().toUpperCase()
            : "";
        const targets = byPlainCode.get(rawCode);
        if (!targets) continue;
        const normalized = this.normalizeLicense(item.license);
        for (const target of targets) {
          Object.assign(target, normalized);
          liveIds.add(target.id);
        }
      }
      for (const entry of state.entries) {
        if (queriedEntryIds.has(entry.id) && !liveIds.has(entry.id)) {
          entry.status = entry.status === "expired" ? "expired" : "revoked";
          entry.remainingDays = 0;
        }
      }
      if (
        state.activeExpert &&
        !state.activeExpert.isFree &&
        !state.entries.some(
          (e) =>
            e.expertId === state.activeExpert?.expertId &&
            (e.status === "unused" || e.status === "active")
        )
      ) {
        state.activeExpert = null;
      }
      this.lastSyncAt = this.now();
      await this.persistState(state);
    } catch {
      // Keep local cached vault metadata when offline.
    }
  }

  async snapshot(
    filter: ExpertMarketListFilter = {}
  ): Promise<ExpertMarketSnapshot> {
    const parsedFilter = ExpertMarketListFilterSchema.parse(filter);
    const state = await this.loadState();

    if (!this.configured) {
      return ExpertMarketSnapshotSchema.parse({
        configured: false,
        connected: false,
        portalUrl: "",
        allowLocalUpstream: false,
        latencyMs: null,
        siteTitle: this.cachedSiteTitle,
        announcementText: "",
        errorMessage: "当前构建未配置专家市场服务地址。",
        account: this.toAccountSession(state),
        favoriteExpertIds: state.favoriteExpertIds ?? [],
        myExperts: state.myExperts ?? [],
        activeExpert: state.activeExpert,
        vaultItems: this.toPublicVaultItems(state.entries),
        items: []
      });
    }

    const started = this.now();
    try {
      const [bootstrap, items] = await Promise.all([
        this.requestJson<{
          settings?: { siteTitle?: string; announcementText?: string };
          gatewayCapabilities?: {
            allowLocalUpstream?: boolean;
            hasManagedUpstream?: boolean;
          };
        }>("GET", "/api/v1/site/bootstrap"),
        this.list(parsedFilter)
      ]);
      this.cachedLatencyMs = Math.max(1, this.now() - started);
      this.cachedConnected = true;
      if (bootstrap?.settings?.siteTitle) {
        this.cachedSiteTitle = bootstrap.settings.siteTitle;
      }
      this.cachedAnnouncement = bootstrap?.settings?.announcementText ?? "";
      this.cachedAllowLocalUpstream = Boolean(
        bootstrap?.gatewayCapabilities?.allowLocalUpstream
      );

      await this.syncVaultIfNeeded(state);
      if (this.getActiveSessionToken(state)) {
        await this.syncAccountStateQuietly(state);
      }

      const itemById = new Map(items.map((item) => [item.id, item]));
      let stateChanged = false;
      if (state.freeExperts) {
        for (const [id, ref] of Object.entries(state.freeExperts)) {
          const liveItem = itemById.get(id);
          if (!liveItem) continue;
          if (!liveItem.isFree) {
            delete state.freeExperts[id];
            stateChanged = true;
          } else if (
            ref.expertTitle !== liveItem.title ||
            ref.workspaceType !== liveItem.workspaceType ||
            ref.stageTag !== liveItem.stageTag
          ) {
            state.freeExperts[id] = {
              expertId: liveItem.id,
              expertTitle: liveItem.title,
              workspaceType: liveItem.workspaceType,
              stageTag: liveItem.stageTag,
              isFree: true
            };
            stateChanged = true;
          }
        }
        if (Object.keys(state.freeExperts).length === 0) {
          delete state.freeExperts;
        }
      }
      if (state.activeExpert) {
        const liveActive = itemById.get(state.activeExpert.expertId);
        if (liveActive) {
          if (!liveActive.isFree) {
            const hasValidKey = state.entries.some(
              (e) =>
                e.expertId === state.activeExpert?.expertId &&
                (e.status === "unused" || e.status === "active")
            );
            const isOwner = this.isOwnedByActiveUser(
              state,
              liveActive.id,
              liveActive.authorId
            );
            if (!hasValidKey && !isOwner) {
              state.activeExpert = null;
              stateChanged = true;
            } else if (
              state.activeExpert.isFree ||
              state.activeExpert.isOwnerOwned !==
                (!hasValidKey && isOwner ? true : undefined) ||
              state.activeExpert.expertTitle !== liveActive.title ||
              state.activeExpert.workspaceType !== liveActive.workspaceType ||
              state.activeExpert.stageTag !== liveActive.stageTag
            ) {
              state.activeExpert = {
                expertId: liveActive.id,
                expertTitle: liveActive.title,
                workspaceType: liveActive.workspaceType,
                stageTag: liveActive.stageTag,
                ...(!hasValidKey && isOwner ? { isOwnerOwned: true } : {})
              };
              stateChanged = true;
            }
          } else if (
            state.activeExpert.expertTitle !== liveActive.title ||
            state.activeExpert.workspaceType !== liveActive.workspaceType ||
            state.activeExpert.stageTag !== liveActive.stageTag
          ) {
            state.activeExpert = {
              expertId: liveActive.id,
              expertTitle: liveActive.title,
              workspaceType: liveActive.workspaceType,
              stageTag: liveActive.stageTag,
              ...(state.activeExpert.isFree ? { isFree: true } : {})
            };
            stateChanged = true;
          }
        }
      }
      if (stateChanged) {
        await this.persistState(state);
      }
      await this.syncTeamStoreExperts(itemById);

      const missingFreeIds = new Set<string>();
      if (
        state.activeExpert?.isFree &&
        !itemById.has(state.activeExpert.expertId)
      ) {
        missingFreeIds.add(state.activeExpert.expertId);
      }
      if (state.freeExperts) {
        for (const id of Object.keys(state.freeExperts)) {
          if (!itemById.has(id)) {
            missingFreeIds.add(id);
          }
        }
      }
      const removedFreeIds = new Set<string>();
      let missingFreeChanged = false;
      for (const id of missingFreeIds) {
        try {
          await this.detail(id);
        } catch (err: unknown) {
          const status =
            err instanceof MarketplaceHttpError
              ? err.status
              : typeof (err as { status?: unknown } | null)?.status === "number"
                ? (err as { status: number }).status
                : undefined;
          if (status === 404) {
            if (
              state.freeExperts &&
              Object.prototype.hasOwnProperty.call(state.freeExperts, id)
            ) {
              delete state.freeExperts[id];
              missingFreeChanged = true;
            }
            if (
              state.activeExpert?.expertId === id &&
              state.activeExpert.isFree
            ) {
              state.activeExpert = null;
              missingFreeChanged = true;
            }
            removedFreeIds.add(id);
          }
        }
      }
      if (state.freeExperts && Object.keys(state.freeExperts).length === 0) {
        delete state.freeExperts;
      }
      if (missingFreeChanged) {
        await this.persistState(state);
      }
      for (const id of removedFreeIds) {
        await this.clearTeamStoreFreeFlag(id);
      }

      return ExpertMarketSnapshotSchema.parse({
        configured: true,
        connected: true,
        portalUrl: this.baseUrl,
        allowLocalUpstream: this.allowsLocalUpstream(),
        latencyMs: this.cachedLatencyMs,
        siteTitle: this.cachedSiteTitle,
        announcementText: this.cachedAnnouncement,
        account: this.toAccountSession(state),
        favoriteExpertIds: state.favoriteExpertIds ?? [],
        myExperts: state.myExperts ?? [],
        activeExpert: state.activeExpert,
        vaultItems: this.toPublicVaultItems(state.entries),
        items
      });
    } catch (error: unknown) {
      this.cachedConnected = false;
      return ExpertMarketSnapshotSchema.parse({
        configured: true,
        connected: false,
        portalUrl: this.baseUrl,
        allowLocalUpstream: this.allowsLocalUpstream(),
        latencyMs: null,
        siteTitle: this.cachedSiteTitle,
        announcementText: this.cachedAnnouncement,
        errorMessage:
          error instanceof Error ? error.message : "暂时无法连接专家市场服务。",
        account: this.toAccountSession(state),
        favoriteExpertIds: state.favoriteExpertIds ?? [],
        myExperts: state.myExperts ?? [],
        activeExpert: state.activeExpert,
        vaultItems: this.toPublicVaultItems(state.entries),
        items: []
      });
    }
  }

  async list(
    filter: ExpertMarketListFilter = {}
  ): Promise<ExpertMarketSummary[]> {
    const parsed = ExpertMarketListFilterSchema.parse(filter);
    const params = new URLSearchParams();
    if (parsed.query?.trim()) params.set("q", parsed.query.trim());
    if (parsed.workspaceType?.trim()) {
      params.set("workspaceType", parsed.workspaceType.trim());
    }
    if (parsed.stageTag?.trim()) params.set("stageTag", parsed.stageTag.trim());
    if (parsed.pricing) params.set("pricing", parsed.pricing);
    if (parsed.sort) params.set("sort", parsed.sort);
    const qs = params.toString();
    const data = await this.requestJson<{ items: unknown[] }>(
      "GET",
      `/api/v1/experts${qs ? `?${qs}` : ""}`
    );
    const items = (data.items ?? []).map((item) =>
      ExpertMarketSummarySchema.parse(item)
    );
    for (const item of items) {
      this.rememberExpertMetadata(item);
    }
    return items;
  }

  async detail(idOrSlug: string): Promise<ExpertMarketDetail> {
    const clean = idOrSlug.trim();
    if (!clean) throw new Error("请指定要查看的创作专家。");
    const data = await this.requestJson<{ expert: unknown }>(
      "GET",
      `/api/v1/experts/${encodeURIComponent(clean)}`
    );
    const parsed = ExpertMarketDetailSchema.parse(data.expert);
    this.rememberExpertMetadata(parsed);
    const state = await this.loadState();
    let stateChanged = false;
    if (parsed.isFree === false) {
      if (
        state.freeExperts &&
        Object.prototype.hasOwnProperty.call(state.freeExperts, parsed.id)
      ) {
        delete state.freeExperts[parsed.id];
        if (Object.keys(state.freeExperts).length === 0) {
          delete state.freeExperts;
        }
        stateChanged = true;
      }
      if (this.reconcileActivePaidExpert(state, parsed.id)) {
        stateChanged = true;
      }
    } else if (
      state.freeExperts?.[parsed.id] &&
      (state.freeExperts[parsed.id]!.expertTitle !== parsed.title ||
        state.freeExperts[parsed.id]!.workspaceType !== parsed.workspaceType ||
        state.freeExperts[parsed.id]!.stageTag !== parsed.stageTag)
    ) {
      state.freeExperts[parsed.id] = {
        expertId: parsed.id,
        expertTitle: parsed.title,
        workspaceType: parsed.workspaceType,
        stageTag: parsed.stageTag,
        isFree: true
      };
      stateChanged = true;
    }
    if (
      state.activeExpert?.expertId === parsed.id &&
      (state.activeExpert.expertTitle !== parsed.title ||
        state.activeExpert.workspaceType !== parsed.workspaceType ||
        state.activeExpert.stageTag !== parsed.stageTag)
    ) {
      state.activeExpert = {
        expertId: parsed.id,
        expertTitle: parsed.title,
        workspaceType: parsed.workspaceType,
        stageTag: parsed.stageTag,
        ...(state.activeExpert.isFree ? { isFree: true } : {})
      };
      stateChanged = true;
    }
    if (stateChanged) {
      await this.persistState(state);
    }
    await this.syncTeamStoreExperts(new Map([[parsed.id, parsed]]));
    return parsed;
  }

  async inspectKey(keyCode: string): Promise<ExpertMarketInspectResult> {
    const clean = keyCode.trim();
    if (clean.length < 8) {
      throw new Error("请输入完整的 WEXP 专家卡密。");
    }
    const data = await this.requestJson<{
      license: Record<string, unknown>;
      expert: unknown;
    }>("POST", "/api/v1/keys/inspect", { keyCode: clean });
    return ExpertMarketInspectResultSchema.parse({
      license: this.normalizeLicense(data.license),
      expert: ExpertMarketDetailSchema.parse(data.expert)
    });
  }

  async addKey(
    rawInput: ExpertMarketAddKeyInput
  ): Promise<ExpertMarketSnapshot> {
    const input = ExpertMarketAddKeyInputSchema.parse(rawInput);
    const state = await this.loadState();
    const normalizedCode = input.keyCode.trim().toUpperCase();

    const data = await this.requestJson<{
      license: Record<string, unknown>;
      expert: Record<string, unknown>;
    }>("POST", "/api/v1/client/keys/verify", {
      keyCode: normalizedCode,
      deviceId: state.deviceId,
      deviceLabel: "Writer Desktop",
      activateNow: input.activateNow ?? false
    });

    const license = this.normalizeLicense(data.license);
    const encrypted = this.encryptSecret(normalizedCode);
    const nowIso = new Date(this.now()).toISOString();

    const existingIdx = state.entries.findIndex((e) => e.id === license.id);
    const nextEntry: StoredVaultEntry = {
      ...license,
      addedAt: existingIdx >= 0 ? state.entries[existingIdx]!.addedAt : nowIso,
      ...encrypted
    };
    if (existingIdx >= 0) {
      state.entries[existingIdx] = nextEntry;
    } else {
      state.entries.unshift(nextEntry);
    }
    this.lastSyncAt = this.now();
    await this.persistState(state);
    return this.snapshot();
  }

  private mergeCloudBoundKeys(
    state: StoredVaultFile,
    boundKeys: readonly Record<string, unknown>[]
  ): boolean {
    let changed = false;
    const nowIso = new Date(this.now()).toISOString();
    for (const rawLic of boundKeys) {
      try {
        const rawCode =
          typeof rawLic.keyCode === "string"
            ? rawLic.keyCode.trim().toUpperCase()
            : "";
        const normalized = this.normalizeLicense(rawLic);
        const existingIdx = state.entries.findIndex(
          (e) => e.id === normalized.id
        );
        if (existingIdx >= 0) {
          const prev = state.entries[existingIdx]!;
          state.entries[existingIdx] = {
            ...normalized,
            addedAt: prev.addedAt,
            encryptedKeyCode: prev.encryptedKeyCode,
            ...(prev.plainFallback !== undefined
              ? { plainFallback: prev.plainFallback }
              : {})
          };
          changed = true;
        } else if (rawCode.length >= 8) {
          const encrypted = this.encryptSecret(rawCode);
          state.entries.unshift({
            ...normalized,
            addedAt: nowIso,
            ...encrypted
          });
          changed = true;
        }
      } catch {
        // Skip malformed cloud license row.
      }
    }
    return changed;
  }

  private async syncAccountStateInternal(
    state: StoredVaultFile,
    options?: { pushLocalKeys?: boolean }
  ): Promise<void> {
    const token = this.getActiveSessionToken(state);
    if (!token) return;
    if (options?.pushLocalKeys !== false && state.entries.length > 0) {
      const localCodes: string[] = [];
      for (const entry of state.entries) {
        const plain = this.decryptSecret(entry);
        if (plain && plain.trim().length >= 8) {
          localCodes.push(plain.trim().toUpperCase());
        }
      }
      if (localCodes.length > 0) {
        await this.requestJson(
          "POST",
          "/api/v1/client/account/sync-keys",
          {
            keyCodes: localCodes.slice(0, 200),
            deviceId: state.deviceId,
            deviceLabel: "Writer Desktop"
          },
          token
        ).catch(() => undefined);
      }
    }

    const synced = await this.requestJson<{
      user: unknown;
      boundKeys?: Array<Record<string, unknown>>;
      favoriteExpertIds?: unknown[];
      myExperts?: unknown[];
    }>("GET", "/api/v1/client/account/sync", undefined, token);

    const parsedUser = ExpertMarketAccountUserSchema.parse(synced.user);
    if (state.accountSession) {
      state.accountSession = {
        ...state.accountSession,
        user: parsedUser
      };
    }
    if (Array.isArray(synced.boundKeys)) {
      this.mergeCloudBoundKeys(state, synced.boundKeys);
    }
    const cloudFavorites = Array.isArray(synced.favoriteExpertIds)
      ? synced.favoriteExpertIds.filter(
          (id): id is string => typeof id === "string" && id.length > 0
        )
      : [];
    state.favoriteExpertIds = cloudFavorites;

    const myExperts = Array.isArray(synced.myExperts)
      ? synced.myExperts.flatMap((item) => {
          const res = ExpertMarketSummarySchema.safeParse(item);
          return res.success ? [res.data] : [];
        })
      : [];
    state.myExperts = myExperts;
    for (const item of myExperts) {
      this.rememberExpertMetadata(item);
    }
    await this.persistState(state);
  }

  private async syncAccountStateQuietly(state: StoredVaultFile): Promise<void> {
    try {
      await this.syncAccountStateInternal(state, { pushLocalKeys: false });
    } catch (error: unknown) {
      if (error instanceof MarketplaceHttpError && error.status === 401) {
        delete state.accountSession;
        delete state.myExperts;
        if (state.activeExpert?.isOwnerOwned) {
          state.activeExpert = null;
        }
        await this.persistState(state);
      }
    }
  }

  async captcha(): Promise<ExpertMarketCaptcha> {
    const data = await this.requestJson<unknown>(
      "GET",
      "/api/v1/auth/captcha",
      undefined,
      null
    );
    return ExpertMarketCaptchaSchema.parse(data);
  }

  async login(
    rawInput: ExpertMarketLoginInput
  ): Promise<ExpertMarketAuthResult> {
    const input = ExpertMarketLoginInputSchema.parse(rawInput);
    const state = await this.loadState();
    const data = await this.requestJson<{
      user: unknown;
      token: string;
      expiresAt?: string | null;
    }>(
      "POST",
      "/api/v1/auth/login",
      {
        identifier: input.identifier,
        password: input.password,
        rememberMe: input.rememberMe ?? true,
        ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
        ...(input.captchaAnswer ? { captchaAnswer: input.captchaAnswer } : {})
      },
      null
    );
    const user = ExpertMarketAccountUserSchema.parse(data.user);
    const enc = this.encryptSecret(data.token.trim());
    state.accountSession = {
      encryptedSessionToken: enc.encryptedKeyCode,
      ...(enc.plainFallback !== undefined
        ? { plainFallback: enc.plainFallback }
        : {}),
      expiresAt: data.expiresAt ?? null,
      user
    };
    await this.persistState(state);
    await this.syncAccountStateInternal(state, { pushLocalKeys: true }).catch(
      () => undefined
    );
    const snapshot = await this.snapshot();
    return ExpertMarketAuthResultSchema.parse({ snapshot });
  }

  async register(
    rawInput: ExpertMarketRegisterInput
  ): Promise<ExpertMarketAuthResult> {
    const input = ExpertMarketRegisterInputSchema.parse(rawInput);
    const state = await this.loadState();
    const data = await this.requestJson<{
      user: unknown;
      token: string;
      expiresAt?: string | null;
      recoveryCode?: string;
    }>(
      "POST",
      "/api/v1/auth/register",
      {
        username: input.username,
        email: input.email,
        password: input.password,
        confirmPassword: input.password,
        displayName: input.displayName,
        agreedTerms: input.agreedTerms ?? true,
        ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
        ...(input.captchaAnswer ? { captchaAnswer: input.captchaAnswer } : {})
      },
      null
    );
    const user = ExpertMarketAccountUserSchema.parse(data.user);
    const enc = this.encryptSecret(data.token.trim());
    state.accountSession = {
      encryptedSessionToken: enc.encryptedKeyCode,
      ...(enc.plainFallback !== undefined
        ? { plainFallback: enc.plainFallback }
        : {}),
      expiresAt: data.expiresAt ?? null,
      user
    };
    await this.persistState(state);
    await this.syncAccountStateInternal(state, { pushLocalKeys: true }).catch(
      () => undefined
    );
    const snapshot = await this.snapshot();
    return ExpertMarketAuthResultSchema.parse({
      snapshot,
      ...(data.recoveryCode ? { recoveryCode: data.recoveryCode } : {})
    });
  }

  async logout(): Promise<ExpertMarketSnapshot> {
    const state = await this.loadState();
    const token = this.getActiveSessionToken(state);
    if (token) {
      await this.requestJson("POST", "/api/v1/auth/logout", {}, token).catch(
        () => undefined
      );
    }
    delete state.accountSession;
    delete state.myExperts;
    delete state.favoriteExpertIds;
    if (state.activeExpert?.isOwnerOwned) {
      state.activeExpert = null;
    }
    await this.persistState(state);
    return this.snapshot();
  }

  async syncAccount(): Promise<ExpertMarketSnapshot> {
    const state = await this.loadState();
    if (!this.getActiveSessionToken(state)) {
      throw new Error("请先登录官网作家账号后再执行云端同步。");
    }
    await this.syncAccountStateInternal(state, { pushLocalKeys: true });
    return this.snapshot();
  }

  async toggleFavorite(
    rawInput: ExpertMarketToggleFavoriteInput
  ): Promise<ExpertMarketSnapshot> {
    const input = ExpertMarketToggleFavoriteInputSchema.parse(rawInput);
    const state = await this.loadState();
    const current = new Set(state.favoriteExpertIds ?? []);
    const nextFavorited =
      input.favorited !== undefined
        ? input.favorited
        : !current.has(input.expertId);
    const token = this.getActiveSessionToken(state);
    if (token) {
      const resp = await this.requestJson<{ expertIds?: string[] }>(
        nextFavorited ? "PUT" : "DELETE",
        `/api/v1/me/favorites/${encodeURIComponent(input.expertId)}`,
        nextFavorited ? {} : undefined,
        token
      );
      if (Array.isArray(resp.expertIds)) {
        state.favoriteExpertIds = resp.expertIds;
      } else {
        if (nextFavorited) current.add(input.expertId);
        else current.delete(input.expertId);
        state.favoriteExpertIds = [...current];
      }
    } else {
      if (nextFavorited) current.add(input.expertId);
      else current.delete(input.expertId);
      state.favoriteExpertIds = [...current];
    }
    await this.persistState(state);
    return this.snapshot();
  }

  async removeKey(licenseId: string): Promise<ExpertMarketSnapshot> {
    const state = await this.loadState();
    const removed = state.entries.find((e) => e.id === licenseId);
    state.entries = state.entries.filter((e) => e.id !== licenseId);
    if (
      removed &&
      state.activeExpert?.expertId === removed.expertId &&
      !state.activeExpert.isFree &&
      !state.activeExpert.isOwnerOwned &&
      !state.entries.some(
        (e) =>
          e.expertId === removed.expertId &&
          (e.status === "unused" || e.status === "active")
      )
    ) {
      state.activeExpert = null;
    }
    await this.persistState(state);
    return this.snapshot();
  }

  async setActiveExpert(
    expertId: string | null
  ): Promise<ExpertMarketSnapshot> {
    const state = await this.loadState();
    if (!expertId) {
      state.activeExpert = null;
      await this.persistState(state);
      return this.snapshot();
    }
    const validEntry = state.entries.find(
      (e) =>
        e.expertId === expertId &&
        (e.status === "unused" || e.status === "active")
    );
    if (validEntry) {
      const cached = this.cachedExperts.get(validEntry.expertId);
      state.activeExpert = {
        expertId: validEntry.expertId,
        expertTitle: validEntry.expertTitle,
        workspaceType: validEntry.workspaceType,
        stageTag: validEntry.stageTag,
        ...(cached?.isFree ? { isFree: true } : {})
      };
      await this.persistState(state);
      return this.snapshot();
    }
    const detail = await this.detail(expertId).catch(() => null);
    const myOwned = state.myExperts?.find((e) => e.id === expertId);
    const targetMeta = detail ?? myOwned ?? null;
    if (targetMeta?.isFree) {
      const ref: CloudExpertRef = {
        expertId: targetMeta.id,
        expertTitle: targetMeta.title,
        workspaceType: targetMeta.workspaceType,
        stageTag: targetMeta.stageTag,
        isFree: true
      };
      state.activeExpert = ref;
      state.freeExperts = {
        ...(state.freeExperts ?? {}),
        [targetMeta.id]: ref
      };
      await this.persistState(state);
      return this.snapshot();
    }
    if (
      targetMeta &&
      this.isOwnedByActiveUser(state, targetMeta.id, targetMeta.authorId)
    ) {
      state.activeExpert = {
        expertId: targetMeta.id,
        expertTitle: targetMeta.title,
        workspaceType: targetMeta.workspaceType,
        stageTag: targetMeta.stageTag,
        isOwnerOwned: true
      };
      await this.persistState(state);
      return this.snapshot();
    }
    throw new Error("请先在卡密保管箱中添加该创作专家的有效卡密。");
  }

  async mountToTeam(
    rawInput: ExpertMarketMountToTeamInput
  ): Promise<ExpertMarketMountToTeamResult> {
    const input = ExpertMarketMountToTeamInputSchema.parse(rawInput);
    if (!this.teamStore) {
      throw new Error("智能体团队存储尚未初始化。");
    }
    const state = await this.loadState();
    const validEntry = state.entries.find(
      (e) =>
        e.expertId === input.expertId &&
        (e.status === "unused" || e.status === "active")
    );
    const detail =
      (await this.detail(input.expertId).catch(() => null)) ??
      state.myExperts?.find((e) => e.id === input.expertId) ??
      null;
    const isFreeExpert = detail?.isFree === true;
    const isOwnerOwned = Boolean(
      detail && this.isOwnedByActiveUser(state, detail.id, detail.authorId)
    );
    if (!validEntry && !isFreeExpert && !isOwnerOwned) {
      throw new Error("请先绑定该创作专家的有效卡密后再挂载至写文团队。");
    }

    const expertId = validEntry?.expertId ?? detail!.id;
    const expertTitle = validEntry?.expertTitle ?? detail!.title;
    const expertSlug = validEntry?.expertSlug ?? detail!.slug;
    const expertWorkspaceType =
      validEntry?.workspaceType ?? detail!.workspaceType;
    const stageTag = validEntry?.stageTag ?? detail!.stageTag;
    const usageGuideText =
      detail && "usageGuide" in detail && typeof detail.usageGuide === "string"
        ? detail.usageGuide
        : "";

    const catalog = await this.teamStore.list();
    const targetWs = mapExpertWorkspaceToClient(
      expertWorkspaceType,
      input.workspaceType
    );

    let targetTeam: AgentTeamProfile | undefined;
    if (input.teamId) {
      targetTeam = catalog.teams.find((t) => t.id === input.teamId);
    } else {
      const enabledId = catalog.enabledTeamIds[targetWs];
      targetTeam =
        (enabledId
          ? catalog.teams.find((t) => t.id === enabledId)
          : undefined) ??
        catalog.teams.find((t) => t.workspaceType === targetWs);
    }

    if (!targetTeam) {
      throw new Error("未找到可挂载的智能体团队，请先在智能体团队页创建团队。");
    }

    let shouldActivateCustomClone = false;
    if (isStarterWritingTeamId(targetTeam.id)) {
      const targetWorkspace = targetTeam.workspaceType;
      let customClone = catalog.teams.find(
        (t) =>
          t.workspaceType === targetWorkspace && isCustomExpertWritingTeam(t)
      );
      if (!customClone) {
        const installed = await this.teamStore.installProfile({
          ...structuredClone(targetTeam),
          name: CUSTOM_EXPERT_WRITING_TEAM_NAMES[targetWorkspace]
        });
        customClone = installed.team;
      }
      targetTeam = customClone;
      shouldActivateCustomClone = true;
    }

    const cleanSlug = (expertSlug || expertId)
      .replace(/[^A-Za-z0-9_-]+/gu, "_")
      .replace(/^_+|_+$/gu, "")
      .slice(0, 64);
    const subagentId = `cloud_${cleanSlug || "expert"}`;
    const stageLabel = stageLabelOf(stageTag);
    const baseName = `云端·${expertTitle}`.slice(0, 60);

    const newSubagent: ShortAgentSubagentDefinition = {
      id: subagentId,
      name: baseName,
      description:
        `【云端保密专家 · ${stageLabel}】${detail?.tagline || expertTitle}`.slice(
          0,
          900
        ),
      systemPrompt: [
        `你是挂载自《作家 · 专家市场》的云端创作专家「${expertTitle}」（专攻环节：${stageLabel}）。`,
        usageGuideText
          ? `调用指引：${usageGuideText.slice(0, 600)}`
          : "请结合主控智能体传入的章节上下文与任务目标完成专项推演或改稿提案。",
        "最高协同纪律：作品 AGENTS.md、当前章卡的视角防火墙（禁止透露/不能写破）与连续性硬账本优先级高于一切通用风格模板；调用 create / edit 提交作品修改时，工具参数只允许填入纯正式文稿或设定内容，严禁混入【精修正文】【诊断摘要】或章节标题，简短审校说明仅写在交回摘要中。"
      ].join("\n"),
      enabled: true,
      agentMode: "standard",
      modelMode: "inherit",
      cloudExpert: {
        expertId,
        expertTitle,
        workspaceType: expertWorkspaceType,
        stageTag,
        ...(isFreeExpert ? { isFree: true } : {}),
        ...(isOwnerOwned ? { isOwnerOwned: true } : {})
      }
    };

    const clonedSettings = structuredClone(targetTeam.settings) as {
      workspaceType: AgentTeamWorkspaceType;
      teams: Array<{ subagents: ShortAgentSubagentDefinition[] }>;
    };
    const overlapStarterIds =
      shouldActivateCustomClone || isCustomExpertWritingTeam(targetTeam)
        ? STARTER_STAGE_OVERLAP_SUBAGENT_IDS[stageTag]
        : undefined;
    let resolvedSubagentName = baseName;

    for (const group of clonedSettings.teams) {
      if (overlapStarterIds) {
        for (const member of group.subagents) {
          if (!member.cloudExpert && overlapStarterIds.has(member.id)) {
            member.enabled = false;
          }
        }
      }
      const existingIdx = group.subagents.findIndex(
        (s) => s.id === subagentId || s.cloudExpert?.expertId === expertId
      );
      if (existingIdx >= 0) {
        resolvedSubagentName = group.subagents[existingIdx]!.name;
        group.subagents[existingIdx] = {
          ...newSubagent,
          id: group.subagents[existingIdx]!.id,
          name: resolvedSubagentName
        };
      } else {
        let uniqueName = baseName;
        let suffix = 2;
        while (
          group.subagents.some(
            (s) => s.name.toLocaleLowerCase() === uniqueName.toLocaleLowerCase()
          )
        ) {
          uniqueName = `${baseName.slice(0, 54)}_${suffix++}`;
        }
        resolvedSubagentName = uniqueName;
        group.subagents.push({ ...newSubagent, name: uniqueName });
      }
    }

    await this.teamStore.save({
      teamId: targetTeam.id,
      settings: clonedSettings as never
    });

    if (
      shouldActivateCustomClone
        ? catalog.enabledTeamIds[targetTeam.workspaceType] !== targetTeam.id
        : !catalog.enabledTeamIds[targetTeam.workspaceType]
    ) {
      await this.teamStore.setEnabled({
        teamId: targetTeam.id,
        enabled: true
      });
    }

    if (isFreeExpert) {
      state.freeExperts = {
        ...(state.freeExperts ?? {}),
        [expertId]: {
          expertId,
          expertTitle,
          workspaceType: expertWorkspaceType,
          stageTag,
          isFree: true
        }
      };
      await this.persistState(state);
    }

    return ExpertMarketMountToTeamResultSchema.parse({
      teamId: targetTeam.id,
      teamName: targetTeam.name,
      subagentId,
      subagentName: resolvedSubagentName
    });
  }

  /** Returns active pinned Cloud Expert metadata when backed by a valid vault license, owner session, or free expert flag. */
  async getActiveExpertRef(): Promise<CloudExpertRef | undefined> {
    const state = await this.loadState();
    if (!state.activeExpert) return undefined;
    const validEntry = state.entries.find(
      (e) =>
        e.expertId === state.activeExpert?.expertId &&
        (e.status === "unused" || e.status === "active")
    );
    if (validEntry) return state.activeExpert;
    if (
      state.activeExpert.isOwnerOwned &&
      this.isOwnedByActiveUser(
        state,
        state.activeExpert.expertId,
        this.cachedExperts.get(state.activeExpert.expertId)?.authorId
      )
    ) {
      return state.activeExpert;
    }
    if (state.activeExpert.isFree === true) {
      if (
        this.cachedExperts.get(state.activeExpert.expertId)?.isFree === false
      ) {
        return undefined;
      }
      return state.activeExpert;
    }
    return undefined;
  }

  /** Resolves the active pinned Cloud Expert gateway config for main sessions, if any. */
  async resolveActiveSessionGateway(): Promise<
    CloudExpertGatewayRuntimeConfig | undefined
  > {
    if (!this.configured) return undefined;
    const state = await this.loadState();
    if (!state.activeExpert) return undefined;
    return this.resolveGatewayForExpert(state.activeExpert.expertId);
  }

  /** Resolves decrypted runtime gateway credentials, owner debug token, or keyless free config for a specific Cloud Expert ID. */
  async resolveGatewayForExpert(
    expertId: string
  ): Promise<CloudExpertGatewayRuntimeConfig | undefined> {
    if (!this.configured) return undefined;
    const state = await this.loadState();
    const sessionToken = this.getActiveSessionToken(state);
    const allowLocalUpstream = this.allowsLocalUpstream();
    const entry = state.entries.find(
      (e) =>
        e.expertId === expertId &&
        (e.status === "unused" || e.status === "active")
    );
    if (entry) {
      const keyCode = this.decryptSecret(entry);
      if (keyCode) {
        const cached = this.cachedExperts.get(entry.expertId);
        return {
          baseUrl: this.baseUrl,
          expertId: entry.expertId,
          expertTitle: entry.expertTitle,
          keyCode,
          ...(sessionToken ? { sessionToken } : {}),
          ...(cached?.isFree ? { isFree: true } : {}),
          ...(allowLocalUpstream ? { allowLocalUpstream: true } : {}),
          deviceId: state.deviceId,
          deviceLabel: "Writer Desktop"
        };
      }
    }

    const cached =
      this.cachedExperts.get(expertId) ??
      state.myExperts?.find((e) => e.id === expertId);
    if (
      sessionToken &&
      this.isOwnedByActiveUser(state, expertId, cached?.authorId)
    ) {
      const title =
        cached?.title ??
        (state.activeExpert?.expertId === expertId
          ? state.activeExpert.expertTitle
          : "我发布的云端专家");
      return {
        baseUrl: this.baseUrl,
        expertId,
        expertTitle: title,
        sessionToken,
        isOwnerDebug: true,
        ...(allowLocalUpstream ? { allowLocalUpstream: true } : {}),
        deviceId: state.deviceId,
        deviceLabel: "Writer Desktop"
      };
    }

    if (cached && !cached.isFree) {
      return undefined;
    }

    let freeRef: CloudExpertRef | undefined =
      state.activeExpert?.expertId === expertId && state.activeExpert.isFree
        ? state.activeExpert
        : state.freeExperts?.[expertId];

    if (!freeRef && cached?.isFree) {
      freeRef = {
        expertId: cached.id,
        expertTitle: cached.title,
        workspaceType: cached.workspaceType,
        stageTag: cached.stageTag,
        isFree: true
      };
    }

    if (!freeRef && this.teamStore) {
      const catalog = await this.teamStore.list().catch(() => null);
      if (catalog) {
        for (const team of catalog.teams) {
          for (const group of team.settings.teams) {
            const found = group.subagents.find(
              (s) =>
                s.cloudExpert?.expertId === expertId && s.cloudExpert.isFree
            );
            if (found?.cloudExpert) {
              freeRef = found.cloudExpert;
              break;
            }
          }
          if (freeRef) break;
        }
      }
    }

    if (freeRef && !this.cachedExperts.has(expertId)) {
      const liveDetail = await this.detail(expertId).catch(() => null);
      if (liveDetail && !liveDetail.isFree) {
        await this.clearTeamStoreFreeFlag(expertId);
        return undefined;
      }
    }

    if (!freeRef) {
      const detail = await this.detail(expertId).catch(() => null);
      if (detail?.isFree) {
        freeRef = {
          expertId: detail.id,
          expertTitle: detail.title,
          workspaceType: detail.workspaceType,
          stageTag: detail.stageTag,
          isFree: true
        };
      }
    }

    if (!freeRef) return undefined;

    return {
      baseUrl: this.baseUrl,
      expertId: freeRef.expertId,
      expertTitle: freeRef.expertTitle,
      ...(sessionToken ? { sessionToken } : {}),
      isFree: true,
      ...(allowLocalUpstream ? { allowLocalUpstream: true } : {}),
      deviceId: state.deviceId,
      deviceLabel: "Writer Desktop"
    };
  }
}
