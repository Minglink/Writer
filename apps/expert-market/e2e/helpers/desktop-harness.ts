import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CommandEnvelopeSchema,
  DEFAULT_LONG_AGENT_PROFILES,
  DEFAULT_SHORT_WORKSPACE_AGENT_PROFILES,
  LONG_BOOK_LINE_FILE_ID,
  LongWorkspaceIndexSnapshotSchema,
  LongWorkspaceRuntimeContextSchema,
  createEnvelope,
  createLongWorkspaceNavigationSnapshot,
  type AgentProviderRuntimeConfig,
  type AgentTeamCatalogSnapshot,
  type CommandEnvelope,
  type CommandResult,
  type ExpertMarketListFilter,
  type ExpertMarketSnapshot,
  type LongWorkspaceRuntimeContext,
  type ShortWorkspaceSnapshot
} from "@writer/contracts";
import {
  DEFAULT_SCRIPT_WORKSPACE_AGENT_PROFILES,
  createDefaultCreativePlotStages,
  createShortWorkspaceContentRevision,
  SHORT_WORKSPACE_TEXT_STAGE_IDS
} from "@writer/contracts";
import { ssrContextKey, h } from "vue";
import { createI18n } from "vue-i18n";
import { renderToString } from "vue/server-renderer";
import { AgentTeamConfigStore } from "../../../desktop/src/main/agent-team-config-store";
import { ExpertMarketService } from "../../../desktop/src/main/expert-market/expert-market-service";
import { registerExpertMarketIpc } from "../../../desktop/src/main/ipc/expert-market-ipc";
import { handleSessionCommands } from "../../../desktop/src/main/ipc/session-commands";
import type { IpcCommandContext } from "../../../desktop/src/main/ipc/command-types";
import { expertMarket as preloadExpertMarketApi } from "../../../desktop/src/preload/expert-market-api";
import { activeCloudExpert } from "../../../desktop/src/renderer/src/stores/activeCloudExpert";
import ExpertMarketPanel from "../../../desktop/src/renderer/src/components/expert-market/ExpertMarketPanel.vue";
import {
  getDefaultStubWebContents,
  resetElectronStub,
  safeStorage,
  setStubSender
} from "./electron-stub";
import { createTestDomRenderer, flushUi, TestNode } from "./web-ui-harness";
import { TEST_API_TOKEN, TEST_EXAMPLE_UPSTREAM_BASE } from "./market-harness";

const originalFetch = globalThis.fetch;

export function installExampleTestFetchRouter(
  mockLlmOrigin: string
): () => void {
  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit
  ) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (rawUrl.startsWith("https://api.example.test")) {
      const target = rawUrl.replace("https://api.example.test", mockLlmOrigin);
      return originalFetch(target, init);
    }
    return originalFetch(input, init);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = originalFetch;
  };
}

export function buildExampleRuntimeConfig(
  overrides: Partial<AgentProviderRuntimeConfig> = {}
): AgentProviderRuntimeConfig {
  return {
    id: "e2e_example_model",
    label: "E2E Example Model",
    provider: "custom",
    modelId: "writer-e2e-model",
    api: "openai-completions",
    baseUrl: TEST_EXAMPLE_UPSTREAM_BASE,
    apiKey: TEST_API_TOKEN,
    reasoning: false,
    defaultThinkingLevel: "off",
    thinkingLevelOptions: ["low", "medium", "high"],
    temperatureOptions: [0.1, 0.7, 1],
    contextWindow: 32_768,
    maxTokens: 4_096,
    ...overrides
  };
}

export function buildShortWorkspaceFixture(
  overrides: Partial<ShortWorkspaceSnapshot> = {}
): ShortWorkspaceSnapshot {
  const bodyText =
    "冷雨敲在青砖瓦上，沈砚指节扣住腰间短刃，怀里只剩二枚寒玉丹与三两碎银。";
  return {
    id: "short_e2e_01",
    title: "雨夜渡口",
    categories: ["武侠"],
    activeStageId: "draft",
    activeSectionId: "sec_1",
    activeAgentId: "short",
    agentsMd: [
      "- 视角：第三人称有限视角（紧贴沈砚）",
      "- 禁止透露：陆青瓷实为密探统领"
    ].join("\n"),
    characterStructure: { format: "text" },
    plotStages: createDefaultCreativePlotStages(),
    expertDraft: {
      id: "draft",
      title: "正文",
      revision: createShortWorkspaceContentRevision("draft"),
      sections: [
        {
          id: "sec_1",
          title: "第一章 雨夜渡口",
          wordCountRequirement: "300-800字",
          body: {
            documentId: "draft:sec_1:body",
            title: "第一章 雨夜渡口",
            content: bodyText,
            revision: createShortWorkspaceContentRevision(bodyText)
          },
          characterState: {
            documentId: "draft:sec_1:state",
            title: "第一章 雨夜渡口 · 状态",
            content: "寒玉丹：2枚；碎银：3两。",
            revision:
              createShortWorkspaceContentRevision("寒玉丹：2枚；碎银：3两。")
          }
        }
      ]
    },
    stages: SHORT_WORKSPACE_TEXT_STAGE_IDS.map((stageId) => ({
      stageId,
      title: stageId,
      content: stageId === "plot_design" ? "沈砚夜探渡口。" : "",
      revision: createShortWorkspaceContentRevision(
        stageId === "plot_design" ? "沈砚夜探渡口。" : ""
      )
    })),
    ...overrides
  };
}

export function buildLongWorkspaceFixture(): LongWorkspaceRuntimeContext {
  const now = "2026-07-26T10:00:00.000Z";
  const index = LongWorkspaceIndexSnapshotSchema.parse({
    schemaVersion: 1,
    bookId: "longbook_e2e_01",
    updatedAt: now,
    bookLine: {
      id: LONG_BOOK_LINE_FILE_ID,
      path: "long/plot/book-line.md",
      updatedAt: now
    },
    worldbuilding: [],
    characters: [],
    characterFiles: [],
    plot: {
      volumes: [],
      arcs: [],
      chapterCards: [],
      storyEvents: [],
      storyPlots: [],
      eventConnections: [],
      narrativePlacements: [],
      foreshadowing: []
    },
    chapters: [],
    ledger: {
      committedThroughChapterId: null,
      commits: []
    }
  });
  return LongWorkspaceRuntimeContextSchema.parse({
    bookId: index.bookId,
    title: "青冥问剑录",
    activeRoot: "draft",
    activeAgentId: "long",
    navigation: createLongWorkspaceNavigationSnapshot(index),
    agentsMd: "- 视角：第三人称主视角（林长风）\n- 禁止透露：青铜匣内藏星图"
  });
}

export interface DesktopMarketEnv {
  readonly userDataDir: string;
  readonly teamStore: AgentTeamConfigStore;
  readonly service: ExpertMarketService;
  readonly preloadApi: typeof preloadExpertMarketApi;
  readonly capturedAgentPrompts: Array<Record<string, unknown>>;
  recreateService(options?: {
    now?: () => number;
    baseUrl?: string;
  }): ExpertMarketService;
  dispatchSessionPrompt(
    payload: Record<string, unknown>,
    options?: {
      runtimeConfig?: AgentProviderRuntimeConfig;
      modelStoreResolve?: (
        id?: string
      ) => Promise<AgentProviderRuntimeConfig | undefined>;
      serviceOverride?: ExpertMarketService;
    }
  ): Promise<{
    result: CommandResult | undefined;
    agentPayload: Record<string, unknown> | undefined;
  }>;
  cleanup(): void;
}

export function createDesktopMarketEnv(
  marketUrl: string,
  options: { now?: () => number } = {}
): DesktopMarketEnv {
  resetElectronStub();
  const userDataDir = mkdtempSync(join(tmpdir(), "writer-desk-e2e-"));
  const teamStore = new AgentTeamConfigStore(userDataDir);
  let activeService = new ExpertMarketService(userDataDir, {
    baseUrl: marketUrl,
    secureStorage: safeStorage,
    agentTeamConfigStore: teamStore,
    fetcher: (input, init) => globalThis.fetch(input, init),
    ...(options.now ? { now: options.now } : {})
  });

  const webContents = getDefaultStubWebContents();
  setStubSender(webContents);

  registerExpertMarketIpc({
    getMainWindow: () =>
      ({
        isDestroyed: () => false,
        webContents
      }) as never,
    getExpertMarketService: () => activeService
  });

  const capturedAgentPrompts: Array<Record<string, unknown>> = [];

  return {
    userDataDir,
    teamStore,
    get service() {
      return activeService;
    },
    preloadApi: preloadExpertMarketApi,
    capturedAgentPrompts,
    recreateService(reOpts = {}) {
      activeService = new ExpertMarketService(userDataDir, {
        baseUrl: reOpts.baseUrl ?? marketUrl,
        secureStorage: safeStorage,
        agentTeamConfigStore: teamStore,
        fetcher: (input, init) => globalThis.fetch(input, init),
        ...(reOpts.now ? { now: reOpts.now } : {})
      });
      return activeService;
    },
    async dispatchSessionPrompt(payload, dispatchOpts = {}) {
      const defaultModel =
        dispatchOpts.runtimeConfig ?? buildExampleRuntimeConfig();
      let lastAgentPayload: Record<string, unknown> | undefined;

      const requestCommand = async (
        worker: string,
        command: CommandEnvelope
      ): Promise<CommandResult> => {
        if (worker === "core") {
          return {
            status: "accepted",
            requestId: command.id,
            payload: { status: "ok", entries: [], total: 0, notices: [] }
          };
        }
        if (command.type === "agent.prompt") {
          const p = command.payload as Record<string, unknown>;
          lastAgentPayload = p;
          capturedAgentPrompts.push(p);
          return {
            status: "accepted",
            requestId: command.id,
            payload: {
              sessionId: String(p.sessionId ?? "sess_e2e"),
              runId: `run_e2e_${Date.now()}`,
              runtime: {
                mode: "provider",
                provider: defaultModel.provider,
                model: defaultModel.modelId
              },
              acceptedAt: new Date().toISOString()
            }
          };
        }
        return {
          status: "accepted",
          requestId: command.id,
          payload: {}
        };
      };

      const ctx = {
        activeRuns: new Map(),
        terminalRuns: new Set(),
        pendingUsageContexts: new Map(),
        supervisor: { requestCommand },
        requireModelConfigStore: () => ({
          resolve: dispatchOpts.modelStoreResolve ?? (async () => defaultModel)
        }),
        requireWorkspaceAgentConfigStore: () => ({
          resolveForWorkspace: async (
            _ws: unknown,
            type: "short" | "script"
          ) =>
            type === "script"
              ? DEFAULT_SCRIPT_WORKSPACE_AGENT_PROFILES[0]!
              : DEFAULT_SHORT_WORKSPACE_AGENT_PROFILES[0]!
        }),
        requireLongAgentConfigStore: () => ({
          resolve: async () => DEFAULT_LONG_AGENT_PROFILES[0]!
        }),
        requireAcademicAgentConfigStore: () => ({
          resolve: async () => undefined
        }),
        requireAgentTeamConfigStore: () => teamStore,
        requireLibraryAgentConfigStore: () => ({
          resolve: async () => undefined
        }),
        requireGeneralSettingsStore: () => ({
          list: async () => ({
            settings: {
              contextCompaction: { enabled: false, budgetTokens: 64_000 }
            }
          })
        }),
        getExpertMarketService: () =>
          dispatchOpts.serviceOverride ?? activeService
      } as unknown as IpcCommandContext;

      const sessionId = String(payload.sessionId ?? "sess_e2e");
      const envelope = CommandEnvelopeSchema.parse(
        createEnvelope(
          "session.prompt",
          {
            sessionId,
            message: "请协助润色当前段落。",
            modelId: defaultModel.id,
            ...payload
          },
          {
            id: `cmd_e2e_${Date.now()}`,
            context: { sessionId }
          }
        )
      );

      const result = await handleSessionCommands(ctx, envelope);
      return { result, agentPayload: lastAgentPayload };
    },
    cleanup() {
      resetElectronStub();
      rmSync(userDataDir, { recursive: true, force: true });
    }
  };
}

export interface DesktopRendererWriterDouble {
  expertMarket: {
    snapshot(filter?: ExpertMarketListFilter): Promise<ExpertMarketSnapshot>;
    list(
      filter?: ExpertMarketListFilter
    ): Promise<ExpertMarketSnapshot["items"]>;
    detail(idOrSlug: string): Promise<unknown>;
    inspectKey(keyCode: string): Promise<unknown>;
    addKey(input: {
      keyCode: string;
      activateNow?: boolean;
    }): Promise<ExpertMarketSnapshot>;
    removeKey(licenseId: string): Promise<ExpertMarketSnapshot>;
    setActiveExpert(expertId: string | null): Promise<ExpertMarketSnapshot>;
    mountToTeam(input: { expertId: string }): Promise<unknown>;
  };
  agentTeams: {
    list(): Promise<AgentTeamCatalogSnapshot>;
  };
}

export async function mountDesktopExpertMarketPanel(options: {
  writerApi: DesktopRendererWriterDouble;
  locale?: "zh-CN" | "en-US";
}): Promise<{
  root: TestNode;
  i18n: ReturnType<typeof createI18n>;
  catalogEvents: AgentTeamCatalogSnapshot[];
  renderHtml(): Promise<string>;
  unmount(): void;
}> {
  activeCloudExpert.value = null;
  const catalogEvents: AgentTeamCatalogSnapshot[] = [];
  const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, "window");
  const prevWindow =
    typeof globalThis.window === "object" && globalThis.window !== null
      ? globalThis.window
      : undefined;

  Object.defineProperty(globalThis, "window", {
    value: {
      ...prevWindow,
      writer: options.writerApi,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis)
    },
    configurable: true,
    writable: true
  });

  const i18n = createI18n({
    legacy: false,
    globalInjection: false,
    locale: options.locale ?? "zh-CN",
    fallbackLocale: "zh-CN",
    messages: { "zh-CN": {}, "en-US": {} }
  });

  const root = new TestNode("div");
  const renderer = createTestDomRenderer(root);
  const app = renderer.createApp({
    render: () =>
      h(ExpertMarketPanel, {
        onCatalogChange: (catalog: AgentTeamCatalogSnapshot) => {
          catalogEvents.push(catalog);
        }
      })
  });
  app.provide(ssrContextKey, { modules: new Set() });
  app.use(i18n);
  app.mount(root);

  await flushUi(5, 15);
  let unmounted = false;

  return {
    root,
    i18n,
    catalogEvents,
    async renderHtml() {
      const { createSSRApp } = await import("vue");
      const htmlApp = createSSRApp({
        render: () => h(ExpertMarketPanel)
      });
      htmlApp.use(i18n);
      await flushUi(5, 15);
      return renderToString(htmlApp);
    },
    unmount() {
      if (unmounted) return;
      unmounted = true;
      app.unmount();
      activeCloudExpert.value = null;
      if (origWindowDesc) {
        Object.defineProperty(globalThis, "window", origWindowDesc);
      } else {
        Reflect.deleteProperty(globalThis, "window");
      }
    }
  };
}
