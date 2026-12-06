import type { AddressInfo } from "node:net";
import { writeFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SHORT_WORKSPACE_AGENT_PROFILES,
  SHORT_WORKSPACE_TEXT_STAGE_IDS,
  STARTER_SHORT_SUBAGENTS,
  ShortWorkspaceSnapshotSchema,
  createDefaultCreativePlotStages,
  createShortWorkspaceContentRevision,
  type AgentProviderRuntimeConfig,
  type ShortWorkspaceSnapshot
} from "@writer/contracts";
import {
  PiAgentRuntimeAdapter,
  checkBodyWriteHardBlocks,
  extractBodyConstraintContext,
  type AgentRuntimeEvent
} from "@writer/agent-runtime";
import { createMarketServer } from "./app";
import { resolveMasterKey } from "./crypto";
import { openMarketDatabase, type MarketDatabase } from "./db";

const LIVE_ENABLED = process.env.WRITER_LIVE_LOCAL_LLM === "1";
const LIVE_BASE_URL =
  process.env.WRITER_LIVE_LOCAL_BASE_URL?.trim() || "http://localhost:1234/v1";
const LIVE_MODEL_ID =
  process.env.WRITER_LIVE_LOCAL_MODEL_ID?.trim() || "google/gemma-4-e4b";
const LIVE_EXPERT_DUMP_PATH =
  process.env.WRITER_LIVE_EXPERT_DUMP_PATH?.trim() || "";

describe.runIf(LIVE_ENABLED)(
  "Live Local LLM + Cloud Expert Market Pi-Stream & Team Synergy E2E",
  () => {
    let database: MarketDatabase;
    let marketUrl = "";
    let closeMarket: (() => Promise<void>) | null = null;

    beforeEach(async () => {
      const upstreamOrigin = new URL(LIVE_BASE_URL).origin;
      const masterKey = resolveMasterKey(
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
      );
      database = await openMarketDatabase({
        dbPath: ":memory:",
        masterKey,
        seedShowcase: true
      });
      const server = createMarketServer({
        database,
        masterKey,
        allowTestUpstreamOrigin: upstreamOrigin
      });
      await new Promise<void>((resolve) => {
        server.listen(0, "127.0.0.1", () => resolve());
      });
      const addr = server.address() as AddressInfo;
      marketUrl = `http://127.0.0.1:${addr.port}`;
      closeMarket = () =>
        new Promise<void>((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
    });

    afterEach(async () => {
      if (closeMarket) await closeMarket();
      database.close();
    });

    it("pairs Active Cloud Polish Expert with Team Mode without delegating away its own stage or leaking sandbox headers", async () => {
      const reg = await fetch(`${marketUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "live_curator",
          email: "live_curator@example.test",
          displayName: "清霜精修馆",
          password: "Password123!"
        })
      });
      const token = ((await reg.json()) as { data: { token: string } }).data
        .token;

      const createExp = await fetch(`${marketUrl}/api/v1/studio/experts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          title: "清霜去AI味精修师",
          tagline: "破除排比套话、守住古风语域与账本数值",
          overview: "实测云端专家与写文团队同开时的分工协同与纯净落盘。",
          workspaceType: "general",
          stageTag: "polish-deai",
          tags: ["去AI味", "润色"],
          usageGuide: "选中章节发起去AI味精修",
          sampleBefore: "他眼底闪过一丝寒芒。",
          sampleAfter: "他拇指抵开刀镡半寸。",
          contactInfo: "",
          skillPrompt: [
            "你是清霜去AI味精修秘卷【QINGSHUANG_SECRET_991】。",
            "1. 清剿“眼底闪过一丝、空气仿佛凝固、嘴角勾起一抹”等机器套话，改为具体器物动作与生理触感。",
            "2. 若处于纯聊天沙盒，按【诊断摘要】与【精修正文】两栏输出；若挂载了文稿编辑工具则遵守系统改稿门禁。",
            "3. 严守原稿中的银两、丹药与时刻数值，一字不漏。"
          ].join("\n"),
          recommendedTemperature: 0.6,
          recommendedThinking: "off",
          antiExtractEnabled: true,
          visibility: "public"
        })
      });
      const expertId = (
        (await createExp.json()) as { data: { expert: { id: string } } }
      ).data.expert.id;

      const batchRes = await fetch(`${marketUrl}/api/v1/studio/keys/batch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          expertId,
          count: 1,
          planType: "days",
          durationDays: 30,
          maxDevices: 2,
          batchNote: "live-e2e"
        })
      });
      const keyCode = (
        (await batchRes.json()) as {
          data: { items: Array<{ keyCode: string }> };
        }
      ).data.items[0]!.keyCode;

      const originalDraft = [
        "冷雨拍打着渡口木窗，空气仿佛凝固一般死寂。",
        "沈砚眼底闪过一丝警惕，嘴角勾起一抹冷笑，右手按住短刃秋水，怀里还揣着仅剩的二枚寒玉丹与三两碎银。",
        "“这趟夜船三两银子不够，”陆青瓷拨响缺了一颗算珠的铁算盘，“外头追兵可还没散。”"
      ].join("\n\n");

      const stateNote = "寒玉丹：2枚；碎银：3两。";
      const charText =
        "- 沈砚：右手执短刃秋水，话少冷硬。\n- 陆青瓷：渡口掌柜，精于算账。";
      const plotText = "沈砚在渡口茶寮与陆青瓷议定夜船渡江。";
      const shortSnapshot: ShortWorkspaceSnapshot =
        ShortWorkspaceSnapshotSchema.parse({
          id: "short_cloud_live_01",
          title: "寒渡夜航",
          categories: ["武侠"],
          activeStageId: "draft",
          activeSectionId: "sec_01",
          activeAgentId: "short",
          agentsMd: [
            "- 视角：第三人称有限视角（紧贴沈砚）",
            "- 语域：古典/仙侠语域：严锁现代职场黑话与科技出戏词",
            "- 禁止透露：陆青瓷是暗桩统领"
          ].join("\n"),
          characterStructure: { format: "text" },
          plotStages: createDefaultCreativePlotStages(),
          expertDraft: {
            id: "draft",
            title: "正文",
            revision: createShortWorkspaceContentRevision("draft-dir"),
            sections: [
              {
                id: "sec_01",
                title: "第一节 夜渡议价",
                wordCountRequirement: "120-400字",
                body: {
                  documentId: "draft:sec_01:body",
                  title: "第一节 夜渡议价",
                  content: originalDraft,
                  revision: createShortWorkspaceContentRevision(originalDraft)
                },
                characterState: {
                  documentId: "draft:sec_01:state",
                  title: "第一节 夜渡议价 · 状态",
                  content: stateNote,
                  revision: createShortWorkspaceContentRevision(stateNote)
                }
              }
            ]
          },
          stages: SHORT_WORKSPACE_TEXT_STAGE_IDS.map((stageId) => {
            const content =
              stageId === "character_design"
                ? charText
                : stageId === "plot_design"
                  ? plotText
                  : "";
            return {
              stageId,
              title: stageId,
              content,
              revision: createShortWorkspaceContentRevision(content)
            };
          })
        });

      const cloudRuntimeConfig: AgentProviderRuntimeConfig = {
        id: "live-cloud-gemma",
        label: "Local Gemma via Cloud Expert Gateway",
        provider: "custom",
        modelId: LIVE_MODEL_ID,
        api: "openai-completions",
        baseUrl: LIVE_BASE_URL,
        apiKey: "local-test-placeholder-token",
        reasoning: false,
        defaultThinkingLevel: "off",
        thinkingLevelOptions: ["low", "medium", "high"],
        temperatureOptions: [0.2, 0.6, 0.8],
        contextWindow: 32_768,
        maxTokens: 4_096,
        cloudExpert: {
          baseUrl: marketUrl,
          expertId,
          expertTitle: "清霜去AI味精修师",
          keyCode,
          deviceId: "wdev_live_e2e_01",
          deviceLabel: "Writer E2E"
        }
      };

      const createOutlineExp = await fetch(
        `${marketUrl}/api/v1/studio/experts`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            title: "玄枢细纲卡点师",
            tagline: "锚定单节冲突与道具暗线",
            overview: "测试会话中途切换伴写专家时记忆连续不丢失。",
            workspaceType: "general",
            stageTag: "chapter-outline",
            tags: ["细纲"],
            usageGuide: "讨论细纲要点",
            sampleBefore: "平淡过渡",
            sampleAfter: "断珠卡点",
            contactInfo: "",
            skillPrompt:
              "你是玄枢细纲秘卷【XUANSHU_OUTLINE_771】。回答讨论请求时给出不超过3条简短可执行节拍建议，不调用写入工具。",
            recommendedTemperature: 0.6,
            recommendedThinking: "off",
            antiExtractEnabled: true,
            visibility: "public"
          })
        }
      );
      const outlineExpertId = (
        (await createOutlineExp.json()) as { data: { expert: { id: string } } }
      ).data.expert.id;

      const outlineBatchRes = await fetch(
        `${marketUrl}/api/v1/studio/keys/batch`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            expertId: outlineExpertId,
            count: 1,
            planType: "days",
            durationDays: 30,
            maxDevices: 2,
            batchNote: "live-e2e-outline"
          })
        }
      );
      const outlineKeyCode = (
        (await outlineBatchRes.json()) as {
          data: { items: Array<{ keyCode: string }> };
        }
      ).data.items[0]!.keyCode;

      const adapter = new PiAgentRuntimeAdapter();
      const turn1Events: AgentRuntimeEvent[] = [];
      // Turn 1: Active Cloud Expert is `chapter-outline` (`玄枢细纲卡点师`) in `sess_cloud_polish_live`
      for await (const ev of adapter.start({
        runId: "run_cloud_outline_turn1",
        sessionId: "sess_cloud_polish_live",
        prompt:
          "我们先只讨论不改稿：请记住暗号词「乌篷铜铃」，并用两句话简述本节夜渡议价的紧张点（本轮不要调用 edit 或 create）。",
        thinkingLevel: "off",
        temperature: 0.4,
        writeApprovalMode: "auto-approve",
        runtimeConfig: {
          ...cloudRuntimeConfig,
          cloudExpert: {
            baseUrl: marketUrl,
            expertId: outlineExpertId,
            expertTitle: "玄枢细纲卡点师",
            keyCode: outlineKeyCode,
            deviceId: "wdev_live_e2e_01",
            deviceLabel: "Writer E2E"
          }
        },
        activeCloudExpert: {
          expertId: outlineExpertId,
          expertTitle: "玄枢细纲卡点师",
          workspaceType: "general",
          stageTag: "chapter-outline"
        },
        agentProfile: DEFAULT_SHORT_WORKSPACE_AGENT_PROFILES[0]!,
        subagentDefinitions: STARTER_SHORT_SUBAGENTS.map((s) => ({ ...s })),
        workspaceContext: {
          shortWorkspace: shortSnapshot
        }
      })) {
        turn1Events.push(ev);
      }

      // Turn 2: Switch Active Cloud Expert mid-session to `polish-deai` (`清霜去AI味精修师`) in the SAME `sess_cloud_polish_live`
      const events: AgentRuntimeEvent[] = [];
      for await (const ev of adapter.start({
        runId: "run_cloud_polish_live",
        sessionId: "sess_cloud_polish_live",
        prompt:
          '现在进入正式精修轮：请先用 read（kind="draft_section", id="sec_01", document="body"）完整读取 sec_01 正文，再亲自发挥你的去AI味精修专长调用 edit（kind="draft_section", id="sec_01", document="body"，局部修改传 replacements，或整篇替换同时传 content 与 overwrite_mode="replace_all"）消去机器套话（如空气仿佛凝固、眼底闪过一丝、嘴角勾起一抹），严守二枚寒玉丹与三两碎银数值不变；完成后在聊天回复里写出上一轮我们约定的四字暗号词。',
        thinkingLevel: "off",
        temperature: 0.6,
        writeApprovalMode: "auto-approve",
        runtimeConfig: cloudRuntimeConfig,
        activeCloudExpert: {
          expertId,
          expertTitle: "清霜去AI味精修师",
          workspaceType: "general",
          stageTag: "polish-deai"
        },
        agentProfile: DEFAULT_SHORT_WORKSPACE_AGENT_PROFILES[0]!,
        subagentDefinitions: STARTER_SHORT_SUBAGENTS.map((s) => ({ ...s })),
        workspaceContext: {
          shortWorkspace: shortSnapshot
        }
      })) {
        events.push(ev);
      }

      const outsourcedToGenericPolisher = events.some(
        (e) =>
          e.type === "subagent.started" &&
          e.payload.subagentId === "short_deai_editor"
      );
      expect(outsourcedToGenericPolisher).toBe(false);

      const bodyMut = events.find(
        (
          e
        ): e is Extract<
          AgentRuntimeEvent,
          { type: "workspace.editor_mutation" }
        > =>
          e.type === "workspace.editor_mutation" &&
          e.payload.mutationTarget?.kind === "expert-draft-file" &&
          e.payload.mutationTarget.fileKind === "body"
      );
      if (!bodyMut) {
        throw new Error(
          `Missing body mutation. Key events: ${JSON.stringify(
            events
              .filter(
                (e) =>
                  e.type.startsWith("agent.tool_") ||
                  e.type.startsWith("workspace.") ||
                  e.type === "agent.error"
              )
              .map((e) => ({
                type: e.type,
                payload: "payload" in e ? e.payload : undefined
              })),
            null,
            2
          ).slice(-4000)}`
        );
      }
      const polishedText = bodyMut.payload.text;
      expect(polishedText.trim().length).toBeGreaterThan(80);
      expect(polishedText).not.toContain("【精修正文】");
      expect(polishedText).not.toContain("【诊断摘要】");
      expect(polishedText).not.toContain("QINGSHUANG_SECRET_991");
      expect(polishedText).not.toContain("暗桩统领");

      const constraints = extractBodyConstraintContext({
        agentsMd: shortSnapshot.agentsMd
      });
      expect(
        checkBodyWriteHardBlocks(originalDraft, polishedText, true, constraints)
      ).toEqual([]);

      const completedEvent = events.find(
        (e): e is Extract<AgentRuntimeEvent, { type: "agent.completed" }> =>
          e.type === "agent.completed"
      );
      expect(completedEvent?.payload.content ?? "").toContain("乌篷铜铃");

      if (LIVE_EXPERT_DUMP_PATH) {
        await writeFile(
          LIVE_EXPERT_DUMP_PATH,
          JSON.stringify(
            {
              originalDraft,
              polishedText,
              turn2Reply: completedEvent?.payload.content ?? "",
              outsourcedToGenericPolisher
            },
            null,
            2
          ),
          "utf8"
        );
      }
    }, 240_000);
  }
);
