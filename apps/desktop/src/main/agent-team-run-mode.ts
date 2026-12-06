import {
  activeSubagentDraw,
  canRouteRuntimeThroughCloudExpert,
  type AcademicAgentId,
  type AgentProviderRuntimeConfig,
  type AgentTeamRunMode,
  type AgentTeamWorkspaceType,
  type CloudExpertGatewayRuntimeConfig,
  type LongAgentId,
  type MysteryAgentId,
  type ShortAgentSubagentDefinition,
  type WorkspaceAgentId
} from "@writer/contracts";
import { assertModelRunSettings } from "./model-run-settings";
import { ModelNotFoundError } from "./model-config-errors";

const missingTeamModelMessage =
  "智能体团队成员配置模型不存在，请检查团队配置。";
const DEFAULT_OFF_TEMPERATURE = 0.7;

function fallbackTemperatureFor(
  config: AgentProviderRuntimeConfig | undefined
): number {
  return (
    config?.temperatureOptions[1] ??
    config?.temperatureOptions[0] ??
    DEFAULT_OFF_TEMPERATURE
  );
}

export interface AgentTeamRunTarget {
  workspaceType: AgentTeamWorkspaceType;
  parentAgentId:
    WorkspaceAgentId | LongAgentId | "long" | AcademicAgentId | MysteryAgentId;
  /** The book being written; a book's team binding outranks the enabled team. */
  bookId?: string;
}

export interface AgentTeamRunModeDependencies {
  resolveDefinitions(
    workspaceType: AgentTeamWorkspaceType,
    parentAgentId:
      | WorkspaceAgentId
      | LongAgentId
      | "long"
      | AcademicAgentId
      | MysteryAgentId,
    bookId?: string
  ): Promise<ShortAgentSubagentDefinition[]>;
  resolveModel(
    modelId: string
  ): Promise<AgentProviderRuntimeConfig | undefined>;
  resolveParallelSubagents?(
    workspaceType: AgentTeamWorkspaceType,
    bookId?: string
  ): Promise<boolean>;
  parentRuntimeConfig?: AgentProviderRuntimeConfig | undefined;
  allowLocalCloudExpertUpstream?: boolean | undefined;
  resolveCloudExpertGateway?(
    expertId: string
  ): Promise<CloudExpertGatewayRuntimeConfig | undefined>;
}

export interface ResolvedAgentTeamRuntime {
  subagentDefinitions?: ShortAgentSubagentDefinition[];
  subagentRuntimeConfigs: Record<string, AgentProviderRuntimeConfig>;
  parallelSubagents?: true;
}

export async function resolveAgentTeamRuntime(
  mode: AgentTeamRunMode | undefined,
  target: AgentTeamRunTarget | undefined,
  dependencies: AgentTeamRunModeDependencies
): Promise<ResolvedAgentTeamRuntime> {
  if (mode !== "team") {
    return { subagentRuntimeConfigs: {} };
  }
  if (!target) {
    throw new Error(
      "团队模式仅适用于短篇、剧本、长篇、学术或剧本杀创作智能体。"
    );
  }

  const subagentDefinitions = await dependencies.resolveDefinitions(
    target.workspaceType,
    target.parentAgentId,
    target.bookId
  );
  if (subagentDefinitions.length === 0) {
    throw new Error(
      "当前智能体没有已启用且含可用成员的团队，请先在“智能体团队”中完成配置。"
    );
  }

  const subagentRuntimeConfigs: Record<string, AgentProviderRuntimeConfig> = {};
  const resolvedModels = new Map<
    string,
    AgentProviderRuntimeConfig | undefined
  >();
  const lookupModel = async (
    modelId: string
  ): Promise<AgentProviderRuntimeConfig | undefined> => {
    if (resolvedModels.has(modelId)) {
      return resolvedModels.get(modelId);
    }
    const resolved = await dependencies
      .resolveModel(modelId)
      .catch((error: unknown) => {
        if (error instanceof ModelNotFoundError) {
          throw new Error(missingTeamModelMessage);
        }
        throw error;
      });
    resolvedModels.set(modelId, resolved);
    return resolved;
  };
  const resolveCustomModel = async (settings: {
    modelId: string;
    thinkingLevel: ShortAgentSubagentDefinition["thinkingLevel"];
    temperature: ShortAgentSubagentDefinition["temperature"];
  }): Promise<void> => {
    const resolved =
      subagentRuntimeConfigs[settings.modelId] ??
      (await lookupModel(settings.modelId));
    if (!resolved) {
      throw new Error(missingTeamModelMessage);
    }
    assertModelRunSettings(resolved, {
      thinkingLevel: settings.thinkingLevel,
      temperature: settings.temperature
    });
    subagentRuntimeConfigs[settings.modelId] = resolved;
  };
  const rewrittenDefinitions: ShortAgentSubagentDefinition[] = [];
  for (const rawDefinition of subagentDefinitions) {
    let definition = rawDefinition;
    if (definition.cloudExpert && definition.temperature !== undefined) {
      const targetCheckModel =
        definition.modelMode === "custom" && definition.modelId
          ? await lookupModel(definition.modelId)
          : dependencies.parentRuntimeConfig;
      if (
        targetCheckModel &&
        !targetCheckModel.temperatureOptions.includes(definition.temperature)
      ) {
        if (
          definition.modelMode === "custom" &&
          definition.thinkingLevel === "off"
        ) {
          const validOption =
            targetCheckModel.temperatureOptions[1] ??
            targetCheckModel.temperatureOptions[0];
          if (validOption !== undefined) {
            definition = { ...definition, temperature: validOption };
          } else {
            const { temperature: _omitTemp, ...rest } = definition;
            definition = rest;
          }
        } else {
          const { temperature: _omitTemp, ...rest } = definition;
          definition = rest;
        }
      }
    }
    if (definition.modelMode === "custom" && definition.modelId) {
      await resolveCustomModel({
        modelId: definition.modelId,
        thinkingLevel: definition.thinkingLevel,
        temperature: definition.temperature
      });
    }
    const draw = activeSubagentDraw(definition);
    const evaluator = draw?.evaluator;
    if (
      draw?.selection === "auto" &&
      evaluator?.modelMode === "custom" &&
      evaluator.modelId
    ) {
      await resolveCustomModel({
        modelId: evaluator.modelId,
        thinkingLevel: evaluator.thinkingLevel,
        temperature: evaluator.temperature
      });
    }

    if (definition.cloudExpert && dependencies.resolveCloudExpertGateway) {
      const baseConfig =
        definition.modelMode === "custom" && definition.modelId
          ? subagentRuntimeConfigs[definition.modelId]
          : dependencies.parentRuntimeConfig;
      if (
        baseConfig &&
        canRouteRuntimeThroughCloudExpert(baseConfig, {
          allowLocalUpstream: dependencies.allowLocalCloudExpertUpstream
        })
      ) {
        const gateway = await dependencies.resolveCloudExpertGateway(
          definition.cloudExpert.expertId
        );
        if (gateway) {
          const syntheticModelId = `cloud-expert:${definition.id}`;
          subagentRuntimeConfigs[syntheticModelId] = {
            ...baseConfig,
            cloudExpert: gateway
          };
          const thinkingLevel =
            definition.thinkingLevel ?? baseConfig.defaultThinkingLevel;
          const temperature =
            thinkingLevel === "off"
              ? (definition.temperature ?? fallbackTemperatureFor(baseConfig))
              : definition.temperature;
          rewrittenDefinitions.push({
            ...definition,
            modelMode: "custom",
            modelId: syntheticModelId,
            thinkingLevel,
            ...(temperature !== undefined ? { temperature } : {})
          });
          continue;
        }
      }
    }
    if (
      definition.cloudExpert &&
      definition.modelMode === "custom" &&
      definition.thinkingLevel === "off" &&
      definition.temperature === undefined
    ) {
      const fallbackConfig = definition.modelId
        ? subagentRuntimeConfigs[definition.modelId]
        : undefined;
      definition = {
        ...definition,
        temperature: fallbackTemperatureFor(fallbackConfig)
      };
    }
    rewrittenDefinitions.push(definition);
  }

  const parallelSubagents =
    (await dependencies.resolveParallelSubagents?.(
      target.workspaceType,
      target.bookId
    )) === true;
  return {
    subagentDefinitions: rewrittenDefinitions,
    subagentRuntimeConfigs,
    ...(parallelSubagents ? { parallelSubagents: true as const } : {})
  };
}
