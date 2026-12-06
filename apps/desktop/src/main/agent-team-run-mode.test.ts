import { describe, expect, it, vi } from "vitest";
import {
  ShortAgentSubagentDefinitionSchema,
  isCloudExpertCompatibleWithWorkspace,
  type AgentProviderRuntimeConfig,
  type ShortAgentSubagentDefinition
} from "@writer/contracts";
import { resolveAgentTeamRuntime } from "./agent-team-run-mode";
import { ModelNotFoundError } from "./model-config-errors";

const inheritedMember: ShortAgentSubagentDefinition = {
  id: "researcher",
  name: "资料员",
  description: "查找资料",
  systemPrompt: "只整理与任务有关的资料。",
  enabled: true,
  agentMode: "standard",
  modelMode: "inherit"
};

const runtimeConfig: AgentProviderRuntimeConfig = {
  id: "reviewer-model",
  label: "Reviewer",
  provider: "custom",
  modelId: "reviewer-model",
  api: "openai-responses",
  baseUrl: "https://api.example.test/v1",
  reasoning: true,
  defaultThinkingLevel: "medium",
  thinkingLevelOptions: ["low", "medium", "high"],
  temperatureOptions: [0.2, 0.7, 1.2],
  apiKey: "invalid-test-key"
};

describe("agent team run mode", () => {
  it("does not resolve team configuration in normal mode", async () => {
    const resolveDefinitions = vi.fn(async () => [inheritedMember]);
    const resolveModel = vi.fn(async () => runtimeConfig);

    await expect(
      resolveAgentTeamRuntime(
        "normal",
        { workspaceType: "short", parentAgentId: "short" },
        { resolveDefinitions, resolveModel }
      )
    ).resolves.toEqual({ subagentRuntimeConfigs: {} });
    expect(resolveDefinitions).not.toHaveBeenCalled();
    expect(resolveModel).not.toHaveBeenCalled();
  });

  it("resolves enabled members and custom model runtimes in team mode", async () => {
    const customMember: ShortAgentSubagentDefinition = {
      ...inheritedMember,
      id: "reviewer",
      name: "审阅员",
      modelMode: "custom",
      modelId: runtimeConfig.id,
      thinkingLevel: "high"
    };
    const resolveDefinitions = vi.fn(async () => [
      inheritedMember,
      customMember
    ]);
    const resolveModel = vi.fn(async () => runtimeConfig);

    await expect(
      resolveAgentTeamRuntime(
        "team",
        { workspaceType: "short", parentAgentId: "short" },
        { resolveDefinitions, resolveModel }
      )
    ).resolves.toEqual({
      subagentDefinitions: [inheritedMember, customMember],
      subagentRuntimeConfigs: { [runtimeConfig.id]: runtimeConfig }
    });
    expect(resolveDefinitions).toHaveBeenCalledWith(
      "short",
      "short",
      undefined
    );
    expect(resolveModel).toHaveBeenCalledWith(runtimeConfig.id);
  });

  it("resolves members and parallelism for the book being written", async () => {
    const resolveDefinitions = vi.fn(async () => [inheritedMember]);
    const resolveParallelSubagents = vi.fn(async () => false);

    await resolveAgentTeamRuntime(
      "team",
      { workspaceType: "long", parentAgentId: "long", bookId: "book-1" },
      {
        resolveDefinitions,
        resolveModel: async () => undefined,
        resolveParallelSubagents
      }
    );

    expect(resolveDefinitions).toHaveBeenCalledWith("long", "long", "book-1");
    expect(resolveParallelSubagents).toHaveBeenCalledWith("long", "book-1");
  });

  it("passes the enabled team's parallel switch only in team mode", async () => {
    const resolveParallelSubagents = vi.fn(async () => true);
    await expect(
      resolveAgentTeamRuntime(
        "team",
        { workspaceType: "script", parentAgentId: "script" },
        {
          resolveDefinitions: async () => [inheritedMember],
          resolveModel: async () => undefined,
          resolveParallelSubagents
        }
      )
    ).resolves.toEqual({
      subagentDefinitions: [inheritedMember],
      subagentRuntimeConfigs: {},
      parallelSubagents: true
    });
    expect(resolveParallelSubagents).toHaveBeenCalledWith("script", undefined);

    await expect(
      resolveAgentTeamRuntime(
        "team",
        { workspaceType: "short", parentAgentId: "short" },
        {
          resolveDefinitions: async () => [inheritedMember],
          resolveModel: async () => undefined,
          resolveParallelSubagents: async () => false
        }
      )
    ).resolves.toEqual({
      subagentDefinitions: [inheritedMember],
      subagentRuntimeConfigs: {}
    });

    resolveParallelSubagents.mockClear();
    await resolveAgentTeamRuntime(
      "normal",
      { workspaceType: "short", parentAgentId: "short" },
      {
        resolveDefinitions: async () => [inheritedMember],
        resolveModel: async () => undefined,
        resolveParallelSubagents
      }
    );
    expect(resolveParallelSubagents).not.toHaveBeenCalled();
  });

  it("rejects team mode when the current agent has no enabled members", async () => {
    await expect(
      resolveAgentTeamRuntime(
        "team",
        { workspaceType: "long", parentAgentId: "long" },
        {
          resolveDefinitions: async () => [],
          resolveModel: async () => undefined
        }
      )
    ).rejects.toThrow("没有已启用且含可用成员的团队");
  });

  it.each(["missing", "rejected"])(
    "points to team settings when a member model is %s",
    async (result) => {
      await expect(
        resolveAgentTeamRuntime(
          "team",
          { workspaceType: "long", parentAgentId: "long" },
          {
            resolveDefinitions: async () => [
              {
                ...inheritedMember,
                modelMode: "custom",
                modelId: "deleted-model"
              }
            ],
            resolveModel: async () => {
              if (result === "rejected") throw new ModelNotFoundError();
              return undefined;
            }
          }
        )
      ).rejects.toThrow("智能体团队成员配置模型不存在，请检查团队配置。");
    }
  );

  it("preserves model resolution errors unrelated to a missing model", async () => {
    const error = new Error(
      "模型 API Key 解密失败，请在模型配置中重新填写并保存。"
    );
    await expect(
      resolveAgentTeamRuntime(
        "team",
        { workspaceType: "long", parentAgentId: "long" },
        {
          resolveDefinitions: async () => [
            { ...inheritedMember, modelMode: "custom", modelId: "model" }
          ],
          resolveModel: async () => {
            throw error;
          }
        }
      )
    ).rejects.toBe(error);
  });

  it("routes cloudExpert subagents via gateway for HTTPS API models and falls back gracefully on local endpoints", async () => {
    const cloudMember: ShortAgentSubagentDefinition = {
      ...inheritedMember,
      id: "cloud_polisher",
      name: "云端·润色师",
      temperature: 0.6,
      cloudExpert: {
        expertId: "exp_polish",
        expertTitle: "润色师",
        workspaceType: "long-male",
        stageTag: "polish-deai"
      }
    };
    const resolveGateway = vi.fn(async () => ({
      baseUrl: "https://market.example.test",
      expertId: "exp_polish",
      expertTitle: "润色师",
      keyCode: "WEXP-TEST-0000-1111",
      deviceId: "wdev_test"
    }));

    const remoteResolved = await resolveAgentTeamRuntime(
      "team",
      { workspaceType: "long", parentAgentId: "long" },
      {
        resolveDefinitions: async () => [cloudMember],
        resolveModel: async () => runtimeConfig,
        parentRuntimeConfig: runtimeConfig,
        resolveCloudExpertGateway: resolveGateway
      }
    );
    expect(remoteResolved.subagentDefinitions?.[0]?.modelId).toBe(
      "cloud-expert:cloud_polisher"
    );
    expect(
      remoteResolved.subagentDefinitions?.[0]?.temperature
    ).toBeUndefined();
    expect(
      remoteResolved.subagentRuntimeConfigs["cloud-expert:cloud_polisher"]
        ?.cloudExpert?.expertId
    ).toBe("exp_polish");

    resolveGateway.mockClear();
    const localParent: AgentProviderRuntimeConfig = {
      ...runtimeConfig,
      provider: "custom",
      baseUrl: "http://localhost:1234/v1",
      apiKey: ""
    };
    const localResolved = await resolveAgentTeamRuntime(
      "team",
      { workspaceType: "long", parentAgentId: "long" },
      {
        resolveDefinitions: async () => [cloudMember],
        resolveModel: async () => localParent,
        parentRuntimeConfig: localParent,
        resolveCloudExpertGateway: resolveGateway
      }
    );
    expect(resolveGateway).not.toHaveBeenCalled();
    expect(localResolved.subagentDefinitions?.[0]?.modelMode).toBe("inherit");
    expect(localResolved.subagentDefinitions?.[0]?.temperature).toBeUndefined();
    expect(localResolved.subagentRuntimeConfigs).toEqual({});

    expect(isCloudExpertCompatibleWithWorkspace("long-male", "long")).toBe(
      true
    );
    expect(isCloudExpertCompatibleWithWorkspace("long-male", "script")).toBe(
      false
    );
    expect(isCloudExpertCompatibleWithWorkspace("script", "script")).toBe(true);
    expect(isCloudExpertCompatibleWithWorkspace("script", "long")).toBe(false);
    expect(isCloudExpertCompatibleWithWorkspace("general", "script")).toBe(
      true
    );
    expect(isCloudExpertCompatibleWithWorkspace("general", "academic")).toBe(
      false
    );
    expect(
      isCloudExpertCompatibleWithWorkspace("general", "subagent-authoring")
    ).toBe(false);
  });

  it("routes keyless free cloudExpert subagents via cloud-expert gateway without keyCode", async () => {
    const freeCloudMember: ShortAgentSubagentDefinition = {
      ...inheritedMember,
      id: "cloud_free_opener",
      name: "云端·开源开篇",
      cloudExpert: {
        expertId: "exp_free_1",
        expertTitle: "开源开篇",
        workspaceType: "long-male",
        stageTag: "opening-hook",
        isFree: true
      }
    };
    const resolveGateway = vi.fn(async () => ({
      baseUrl: "https://market.example.test",
      expertId: "exp_free_1",
      expertTitle: "开源开篇",
      isFree: true,
      deviceId: "wdev_test"
    }));

    const resolved = await resolveAgentTeamRuntime(
      "team",
      { workspaceType: "long", parentAgentId: "long" },
      {
        resolveDefinitions: async () => [freeCloudMember],
        resolveModel: async () => runtimeConfig,
        parentRuntimeConfig: runtimeConfig,
        resolveCloudExpertGateway: resolveGateway
      }
    );

    expect(resolveGateway).toHaveBeenCalledWith("exp_free_1");
    expect(resolved.subagentDefinitions?.[0]?.modelId).toBe(
      "cloud-expert:cloud_free_opener"
    );
    const subConfig =
      resolved.subagentRuntimeConfigs["cloud-expert:cloud_free_opener"];
    expect(subConfig?.cloudExpert).toMatchObject({
      expertId: "exp_free_1",
      isFree: true
    });
    expect(subConfig?.cloudExpert?.keyCode).toBeUndefined();
    expect(() =>
      ShortAgentSubagentDefinitionSchema.parse(
        resolved.subagentDefinitions?.[0]
      )
    ).not.toThrow();

    const offParent: AgentProviderRuntimeConfig = {
      ...runtimeConfig,
      reasoning: false,
      defaultThinkingLevel: "off"
    };
    const resolvedOff = await resolveAgentTeamRuntime(
      "team",
      { workspaceType: "long", parentAgentId: "long" },
      {
        resolveDefinitions: async () => [freeCloudMember],
        resolveModel: async () => offParent,
        parentRuntimeConfig: offParent,
        resolveCloudExpertGateway: resolveGateway
      }
    );
    const parsedOff = ShortAgentSubagentDefinitionSchema.parse(
      resolvedOff.subagentDefinitions?.[0]
    );
    expect(parsedOff.thinkingLevel).toBe("off");
    expect(parsedOff.temperature).toBe(offParent.temperatureOptions[1]);
  });

  it("keeps a valid fallback temperature when a custom off-thinking cloudExpert has an incompatible temperature on non-gateway fallback paths", async () => {
    const localModel: AgentProviderRuntimeConfig = {
      ...runtimeConfig,
      id: "local-off-model",
      baseUrl: "http://localhost:1234/v1",
      apiKey: "",
      reasoning: false,
      defaultThinkingLevel: "off",
      temperatureOptions: [0.1, 0.7, 1]
    };
    const remoteOffModel: AgentProviderRuntimeConfig = {
      ...runtimeConfig,
      id: "remote-off-model",
      reasoning: false,
      defaultThinkingLevel: "off",
      temperatureOptions: [0.1, 0.7, 1]
    };
    const customOffCloudMember: ShortAgentSubagentDefinition = {
      ...inheritedMember,
      id: "cloud_custom_off",
      name: "云端·自定义关思考",
      modelMode: "custom",
      modelId: localModel.id,
      thinkingLevel: "off",
      temperature: 0.5,
      cloudExpert: {
        expertId: "exp_custom_off",
        expertTitle: "自定义关思考",
        workspaceType: "long-male",
        stageTag: "polish-deai",
        isFree: true
      }
    };

    const resolveGatewayLocal = vi.fn(async () => ({
      baseUrl: "https://market.example.test",
      expertId: "exp_custom_off",
      expertTitle: "自定义关思考",
      isFree: true,
      deviceId: "wdev_test"
    }));
    const localResolved = await resolveAgentTeamRuntime(
      "team",
      { workspaceType: "long", parentAgentId: "long" },
      {
        resolveDefinitions: async () => [customOffCloudMember],
        resolveModel: async () => localModel,
        parentRuntimeConfig: localModel,
        resolveCloudExpertGateway: resolveGatewayLocal
      }
    );
    expect(resolveGatewayLocal).not.toHaveBeenCalled();
    const parsedLocal = ShortAgentSubagentDefinitionSchema.parse(
      localResolved.subagentDefinitions?.[0]
    );
    expect(parsedLocal.modelMode).toBe("custom");
    expect(parsedLocal.modelId).toBe(localModel.id);
    expect(parsedLocal.thinkingLevel).toBe("off");
    expect(parsedLocal.temperature).toBe(0.7);
    expect(localResolved.subagentRuntimeConfigs[localModel.id]).toEqual(
      localModel
    );

    const resolveGatewayUndefined = vi.fn(async () => undefined);
    const remoteNoGatewayMember: ShortAgentSubagentDefinition = {
      ...customOffCloudMember,
      modelId: remoteOffModel.id
    };
    const noGatewayResolved = await resolveAgentTeamRuntime(
      "team",
      { workspaceType: "long", parentAgentId: "long" },
      {
        resolveDefinitions: async () => [remoteNoGatewayMember],
        resolveModel: async () => remoteOffModel,
        parentRuntimeConfig: remoteOffModel,
        resolveCloudExpertGateway: resolveGatewayUndefined
      }
    );
    expect(resolveGatewayUndefined).toHaveBeenCalledWith("exp_custom_off");
    const parsedNoGateway = ShortAgentSubagentDefinitionSchema.parse(
      noGatewayResolved.subagentDefinitions?.[0]
    );
    expect(parsedNoGateway.modelMode).toBe("custom");
    expect(parsedNoGateway.modelId).toBe(remoteOffModel.id);
    expect(parsedNoGateway.thinkingLevel).toBe("off");
    expect(parsedNoGateway.temperature).toBe(0.7);
  });

  it("produces schema-valid subagent definitions across all cloudExpert modelMode, thinkingLevel, temperatureOptions, and gateway combinations", async () => {
    const modelModes = ["inherit", "custom"] as const;
    const baseThinks = ["off", "low", "medium", "high"] as const;
    const tempOptionVariants = [[], [0.7], [0.4, 0.7], [0.1, 0.7, 1]] as const;
    const defThinks = [undefined, "off", "medium", "high"] as const;
    const defTemps = [undefined, 0.7, 0.5] as const;
    const gatewayModes = [
      "gateway+https",
      "noGateway+https",
      "gateway+localhost"
    ] as const;

    let checkedCount = 0;
    for (const modelMode of modelModes) {
      for (const defaultThinkingLevel of baseThinks) {
        for (const temperatureOptions of tempOptionVariants) {
          for (const defThinkingLevel of defThinks) {
            for (const defTemperature of defTemps) {
              const candidateDef = {
                ...inheritedMember,
                id: "cloud_matrix_member",
                name: "云端·组合测试",
                modelMode,
                ...(modelMode === "custom" ? { modelId: "matrix-model" } : {}),
                ...(defThinkingLevel !== undefined
                  ? { thinkingLevel: defThinkingLevel }
                  : {}),
                ...(defTemperature !== undefined
                  ? { temperature: defTemperature }
                  : {}),
                cloudExpert: {
                  expertId: "exp_matrix",
                  expertTitle: "组合测试",
                  workspaceType: "long-male" as const,
                  stageTag: "polish-deai",
                  isFree: true
                }
              };
              const validInput =
                ShortAgentSubagentDefinitionSchema.safeParse(candidateDef);
              if (!validInput.success) continue;

              for (const gatewayMode of gatewayModes) {
                const config = {
                  ...runtimeConfig,
                  id: "matrix-model",
                  baseUrl:
                    gatewayMode === "gateway+localhost"
                      ? "http://localhost:1234/v1"
                      : "https://api.example.test/v1",
                  apiKey:
                    gatewayMode === "gateway+localhost"
                      ? ""
                      : "invalid-test-key",
                  reasoning: defaultThinkingLevel !== "off",
                  defaultThinkingLevel,
                  temperatureOptions: [...temperatureOptions]
                } as unknown as AgentProviderRuntimeConfig;

                const resolved = await resolveAgentTeamRuntime(
                  "team",
                  { workspaceType: "long", parentAgentId: "long" },
                  {
                    resolveDefinitions: async () => [validInput.data],
                    resolveModel: async () => config,
                    parentRuntimeConfig: config,
                    resolveCloudExpertGateway: async () =>
                      gatewayMode === "noGateway+https"
                        ? undefined
                        : {
                            baseUrl: "https://market.example.test",
                            expertId: "exp_matrix",
                            expertTitle: "组合测试",
                            isFree: true,
                            deviceId: "wdev_test"
                          }
                  }
                );
                expect(() =>
                  ShortAgentSubagentDefinitionSchema.parse(
                    resolved.subagentDefinitions?.[0]
                  )
                ).not.toThrow();
                checkedCount += 1;
              }
            }
          }
        }
      }
    }
    expect(checkedCount).toBeGreaterThan(900);
  });
});
