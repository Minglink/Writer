import {
  CatalogInstallMarketplaceSkillContentResultSchema,
  MarketplaceMaterialInstallResultSchema,
  CatalogSnapshotSchema,
  CommandEnvelopeSchema,
  createEnvelope,
  type CommandEnvelope,
  type CommandResult
} from "@writer/contracts";
import { createId } from "@writer/shared";
import { safeStorage, shell } from "electron";
import { join } from "node:path";
import { createCloudBackupFeature } from "../extras/cloud-backup/create-service";
import { createDesktopDeviceSync } from "../extras/device-sync";
import { createPublishAssistantService } from "../extras/publish-assistant/service";
import { AgentTeamConfigStore } from "./agent-team-config-store";
import { AppAlertStore } from "./app-alert-store";
import { AppearanceService } from "./appearance-service";
import { createExtrasAgentService } from "../extras/agents";
import { AgentTeamMarketplaceClient } from "../extras/agent-team-marketplace";
import { GeneralSettingsStore } from "./general-settings-store";
import { VoiceService } from "./voice/voice-service";
import { ImageService } from "./image/image-service";
import { WebSearchService } from "./web-search/web-search-service";
import { testWebSearch } from "./web-search/web-search-tester";
import { imageSmokeOptions } from "./image/image-smoke-transport";
import { CoverRenderService } from "../extras/book-identity/cover-render-service";
import { voiceSmokeOptions } from "./smoke-voice-transport";
import { modelSmokeOptions } from "./smoke-model-config";
import { AcademicAgentConfigStore } from "./academic-agent-config-store";
import { LibraryAgentConfigStore } from "./library-agent-config-store";
import { LongAgentConfigStore } from "./long-agent-config-store";
import { MysteryAgentConfigStore } from "./mystery-agent-config-store";
import { MarketplaceClient } from "./marketplace-client";
import { ExpertMarketService } from "./expert-market/expert-market-service";
import { ModelConfigStore } from "./model-config-store";
import {
  SubscriptionAccountManager,
  createDefaultSubscriptionRegistry,
  startOAuthLoopbackServer,
  type SubscriptionEventSink
} from "./subscriptions";
import { subscriptionRemoteFetch } from "./subscription-remote-fetch";
import { getNetworkProxyStatus } from "./network-proxy-preference";
import { ModelUsageStore } from "./model-usage-store";
import { SoftwareTokenUsageReporter } from "./software-token-usage-reporter";
import type { StartupLog } from "./startup-log";
import { UpdateService } from "./update-service";
import { WorkspaceAgentConfigStore } from "./workspace-agent-config-store";
import { WorkspaceDirectoryStore } from "./workspace-directory-store";
import { installationDirectory } from "./installation-directory-guard";
import {
  WRITER_EXPERT_MARKET_BASE_URL,
  WRITER_PUBLIC_DATA_API_BASE_URL,
  WRITER_PUBLIC_DATA_API_CONFIGURED
} from "./writer-public-data-config";

interface DesktopServiceOptions {
  userDataPath: string;
  configurationPath?: string;
  appVersion: string;
  command: (command: CommandEnvelope) => Promise<CommandResult>;
  busy: () => boolean;
  installUpdate: () => void;
  confirmUpdateInstall: () => Promise<boolean>;
  showWindow: () => void;
  subscriptionEvents?: SubscriptionEventSink;
}

/** Construction has no network dependency; optional refreshes start separately. */
export function createDesktopServices(options: DesktopServiceOptions) {
  const { userDataPath, command } = options;
  const configurationPath = options.configurationPath ?? userDataPath;
  const subscriptionAccountManager = new SubscriptionAccountManager(
    configurationPath,
    {
      registry: createDefaultSubscriptionRegistry({
        fetcher: subscriptionRemoteFetch,
        startLoopback: (optionsForLogin) =>
          startOAuthLoopbackServer({
            ...optionsForLogin,
            onReturnToWriter: options.showWindow
          })
      }),
      secureStorage: safeStorage,
      openExternalUrl: (url) => shell.openExternal(url),
      fetcher: subscriptionRemoteFetch,
      getProxyStatus: getNetworkProxyStatus,
      ...(options.subscriptionEvents
        ? { events: options.subscriptionEvents }
        : {})
    }
  );
  const modelConfigStore = new ModelConfigStore(configurationPath, {
    appVersion: options.appVersion,
    subscriptionCatalog: subscriptionAccountManager,
    ...modelSmokeOptions()
  });
  subscriptionAccountManager.attachModelStoreSync(modelConfigStore);
  const modelUsageStore = new ModelUsageStore(userDataPath);
  const workspaceDirectoryStore = new WorkspaceDirectoryStore(
    configurationPath,
    installationDirectory(process.execPath)
  );
  const workspaceDirectory = async () =>
    (await workspaceDirectoryStore.list()).path;
  const imageService = new ImageService(configurationPath, {
    usageDataPath: userDataPath,
    ...(process.env.WRITER_SMOKE === "1" ? imageSmokeOptions() : {})
  });
  const webSearchService = new WebSearchService(configurationPath, {
    secureStorage: safeStorage,
    keySources: modelConfigStore,
    tester: testWebSearch
  });
  const agentTeamConfigStore = new AgentTeamConfigStore(configurationPath);
  const marketplaceClient = new MarketplaceClient(configurationPath, {
    baseUrl: WRITER_PUBLIC_DATA_API_CONFIGURED
      ? WRITER_PUBLIC_DATA_API_BASE_URL
      : WRITER_EXPERT_MARKET_BASE_URL,
    loadCatalogSnapshot: async () => {
      const id = createId("cmd_marketplace_snapshot");
      const result = await command(
        CommandEnvelopeSchema.parse(
          createEnvelope("catalog.snapshot", {}, { id, correlationId: id })
        )
      );
      if (result.status === "rejected") throw new Error(result.error.message);
      return CatalogSnapshotSchema.parse(result.payload);
    },
    installPackage: async (input) => {
      const id = createId("cmd_marketplace_install");
      const result = await command(
        CommandEnvelopeSchema.parse(
          createEnvelope("catalog.installMarketplaceSkillContent", input, {
            id,
            correlationId: id
          })
        )
      );
      if (result.status === "rejected") throw new Error(result.error.message);
      return CatalogInstallMarketplaceSkillContentResultSchema.parse(
        result.payload
      );
    },
    installMaterial: async (input) => {
      const id = createId("cmd_marketplace_material_install");
      const result = await command(
        CommandEnvelopeSchema.parse(
          createEnvelope("catalog.installMarketplaceMaterial", input, {
            id,
            correlationId: id
          })
        )
      );
      if (result.status === "rejected") throw new Error(result.error.message);
      return MarketplaceMaterialInstallResultSchema.parse(result.payload);
    }
  });
  return {
    imageService,
    webSearchService,
    coverRenderService: new CoverRenderService(command, imageService),
    modelConfigStore,
    subscriptionAccountManager,
    modelUsageStore,
    softwareTokenUsageReporter: new SoftwareTokenUsageReporter(
      userDataPath,
      modelUsageStore
    ),
    workspaceAgentConfigStore: new WorkspaceAgentConfigStore(configurationPath),
    agentTeamConfigStore,
    libraryAgentConfigStore: new LibraryAgentConfigStore(configurationPath),
    longAgentConfigStore: new LongAgentConfigStore(configurationPath),
    academicAgentConfigStore: new AcademicAgentConfigStore(configurationPath),
    mysteryAgentConfigStore: new MysteryAgentConfigStore(configurationPath),
    extrasAgentService: createExtrasAgentService(configurationPath),
    workspaceDirectoryStore,
    appearanceService: new AppearanceService(configurationPath),
    generalSettingsStore: new GeneralSettingsStore(configurationPath),
    voiceService: new VoiceService(configurationPath, {
      usageDataPath: userDataPath,
      ...(process.env.WRITER_SMOKE === "1" ? voiceSmokeOptions() : {})
    }),
    updateService: new UpdateService(options.installUpdate, {
      installMarkerPath: join(userDataPath, "update-install.json"),
      confirmInstall: options.confirmUpdateInstall
    }),
    appAlertStore: new AppAlertStore(userDataPath),
    cloudBackupService: createCloudBackupFeature(
      userDataPath,
      workspaceDirectory,
      command,
      marketplaceClient.fetchBackup.bind(marketplaceClient)
    ),
    deviceSyncService: createDesktopDeviceSync(userDataPath, {
      workspaceDirectory,
      command,
      busy: options.busy,
      models: modelConfigStore
    }),
    publishAssistantService: createPublishAssistantService({
      userDataPath,
      command
    }),
    marketplaceClient,
    expertMarketService: new ExpertMarketService(configurationPath, {
      agentTeamConfigStore
    }),
    agentTeamMarketplaceClient: new AgentTeamMarketplaceClient(
      marketplaceClient,
      agentTeamConfigStore
    )
  };
}

export function refreshDesktopServices(
  services: ReturnType<typeof createDesktopServices>,
  log: StartupLog
): void {
  void services.softwareTokenUsageReporter
    .reportAtStartup()
    .catch((error: unknown) => {
      log.write("usage-report.failed", { error });
    });
  void services.modelConfigStore.initialize().catch((error: unknown) => {
    log.write("model-config.failed", { error });
  });
  void services.modelConfigStore
    .list()
    .then((settings) =>
      services.modelUsageStore.syncConfiguredModels(settings.models)
    )
    .catch((error: unknown) => {
      log.write("model-usage.failed", { error });
    });
}
