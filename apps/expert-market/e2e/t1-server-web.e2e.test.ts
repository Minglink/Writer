// @vitest-environment e2e-client
import { afterEach, describe, expect, it } from "vitest";
import {
  startMarketHarness,
  TEST_API_TOKEN,
  type MarketHarness
} from "./helpers/market-harness";
import {
  clickNode,
  createWebUiHarness,
  findByClass,
  findById,
  findByTag,
  findButtonByText,
  findNodes,
  flushUi,
  nodeText,
  setCheckboxValue,
  setInputValue,
  submitFormNode,
  type WebUiHarness
} from "./helpers/web-ui-harness";

const SECRET_MARKER = "E2E_FREE_PROMPT_MARKER_7319";

describe("Tier 1: F3 Server Keyless Execution & F4 Web UI", () => {
  let market: MarketHarness | undefined;
  let webUi: WebUiHarness | undefined;

  afterEach(async () => {
    webUi?.cleanup();
    webUi = undefined;
    if (market) {
      await market.cleanup();
      market = undefined;
    }
  });

  describe("F3: Server Keyless Free Execution", () => {
    it("T1-F3-01: GET /api/v1/experts?pricing=free|paid|all filters accurately and detail hides confidential prompt", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f3_list" });
      const freeExp = await market.createExpert(creator.token, {
        title: "开源免费润色专家",
        isFree: true,
        sourceRepoUrl: "https://github.com/example-org/free-polish",
        sourceLicense: "MIT",
        sourceAuthor: "Open Author",
        sourceFileUrl:
          "https://github.com/example-org/free-polish/blob/main/SKILL.md",
        skillPrompt: `你是开源润色专家【${SECRET_MARKER}】，请删除冗余修饰词并保留动作描写。`
      });
      const paidExp = await market.createExpert(creator.token, {
        title: "付费专属大纲师",
        isFree: false
      });

      const freeList = await market.apiJson<{
        items: Array<{ id: string; isFree: boolean; sourceLicense?: string }>;
      }>("/api/v1/experts?pricing=free");
      expect(freeList.status).toBe(200);
      expect(freeList.payload.data?.items.map((i) => i.id)).toEqual([
        freeExp.id
      ]);
      expect(freeList.payload.data?.items[0]?.isFree).toBe(true);

      const paidList = await market.apiJson<{
        items: Array<{ id: string; isFree: boolean }>;
      }>("/api/v1/experts?pricing=paid");
      expect(paidList.status).toBe(200);
      expect(paidList.payload.data?.items.map((i) => i.id)).toEqual([
        paidExp.id
      ]);

      const allList = await market.apiJson<{ items: Array<{ id: string }> }>(
        "/api/v1/experts?pricing=all"
      );
      expect(allList.status).toBe(200);
      expect(allList.payload.data?.items.length).toBe(2);

      const detail = await market.apiJson<{
        expert: {
          id: string;
          isFree: boolean;
          sourceRepoUrl: string;
          sourceLicense: string;
          sourceAuthor: string;
          sourceFileUrl: string;
        };
      }>(`/api/v1/experts/${freeExp.slug}`);
      expect(detail.status).toBe(200);
      expect(detail.payload.data?.expert.isFree).toBe(true);
      expect(detail.payload.data?.expert.sourceLicense).toBe("MIT");
      expect(detail.payload.data?.expert.sourceAuthor).toBe("Open Author");
      const raw = JSON.stringify(detail.payload);
      expect(raw).not.toContain(SECRET_MARKER);
      expect(raw).not.toContain("skillPrompt");
      expect(raw).not.toContain("encrypted_prompt");
    });

    it("T1-F3-02: POST /sandbox on free expert runs keyless without login, emits mode='free', increments runCount", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f3_sandbox" });
      const freeExp = await market.createExpert(creator.token, {
        title: "免费试笔台专家",
        isFree: true,
        skillPrompt: `你是免费试笔台专家【${SECRET_MARKER}】，请强化动作张力。`
      });

      market.mockLlm.queueResponse({
        reasoning: "先看动作切入……",
        text: "刀锋擦过青砖溅起几点火星。"
      });

      const sse = await market.ssePost(
        `/api/v1/experts/${freeExp.id}/sandbox`,
        {
          body: {
            deviceId: "web_guest_01",
            upstream: {
              api: "openai-completions",
              baseUrl: market.mockLlm.baseUrl,
              apiKey: TEST_API_TOKEN,
              modelId: "mock-writer-model"
            },
            messages: [{ role: "user", content: "请改写拔刀场景。" }]
          }
        }
      );

      expect(sse.status).toBe(200);
      expect(sse.headers.get("content-type")).toContain("text/event-stream");
      const meta = sse.events.find((e) => e.event === "meta");
      expect(meta?.data).toMatchObject({
        expertId: freeExp.id,
        mode: "free"
      });
      const deltaText = sse.events
        .filter((e) => e.event === "delta")
        .map((e) => (e.data as { text?: string }).text ?? "")
        .join("");
      expect(deltaText).toContain("青砖");
      expect(sse.events.some((e) => e.event === "done")).toBe(true);

      const detail = await market.apiJson<{ expert: { runCount: number } }>(
        `/api/v1/experts/${freeExp.id}`
      );
      expect(detail.payload.data?.expert.runCount).toBe(1);
    });

    it("T1-F3-03: POST /client/experts/:id/stream on free expert works keyless with tool_call_delta", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f3_stream" });
      const freeExp = await market.createExpert(creator.token, {
        title: "免费客户端流式专家",
        isFree: true
      });

      market.mockLlm.queueResponse({
        text: "已定位待改段落。",
        toolCalls: [
          {
            id: "call_edit_1",
            name: "edit_manuscript",
            arguments: { sectionId: "sec_1", newText: "风雪拍窗。" }
          }
        ]
      });

      const sse = await market.ssePost(
        `/api/v1/client/experts/${freeExp.id}/stream`,
        {
          body: {
            deviceId: "desktop_free_01",
            upstream: {
              api: "openai-completions",
              baseUrl: market.mockLlm.baseUrl,
              apiKey: TEST_API_TOKEN,
              modelId: "mock-writer-model"
            },
            tools: [
              {
                type: "function",
                function: {
                  name: "edit_manuscript",
                  parameters: { type: "object", properties: {} }
                }
              }
            ],
            messages: [{ role: "user", content: "请润色第一节。" }]
          }
        }
      );

      expect(sse.status).toBe(200);
      expect(sse.events.some((e) => e.event === "delta")).toBe(true);
      expect(sse.events.some((e) => e.event === "tool_call_delta")).toBe(true);
      expect(sse.events.some((e) => e.event === "done")).toBe(true);
    });

    it("T1-F3-04: POST /client/experts/:id/pi-stream runs keyless for free expert and logs license_id=NULL", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({
        username: "f3_pistream"
      });
      const freeExp = await market.createExpert(creator.token, {
        title: "免费 Pi 流式专家",
        isFree: true,
        skillPrompt: `你是 Pi 免费专家【${SECRET_MARKER}】，精简修辞并调用工具提案。`
      });

      market.mockLlm.queueResponse({
        text: "开始起草提案。",
        toolCalls: [
          {
            id: "call_propose_1",
            name: "propose_write",
            arguments: { content: "长夜将尽，残烛爆出一朵灯花。" }
          }
        ]
      });

      const sse = await market.ssePost(
        `/api/v1/client/experts/${freeExp.id}/pi-stream`,
        {
          body: {
            deviceId: "wdev_pi_free_01",
            runtimeConfig: {
              id: "cfg_mock",
              label: "Mock",
              provider: "custom",
              modelId: "mock-writer-model",
              api: "openai-completions",
              baseUrl: market.mockLlm.baseUrl,
              apiKey: TEST_API_TOKEN,
              reasoning: false,
              defaultThinkingLevel: "off",
              thinkingLevelOptions: ["low", "medium"],
              temperatureOptions: [0.1, 0.7, 1],
              contextWindow: 32_768,
              maxTokens: 4_096
            },
            context: {
              systemPrompt: "请严守人物设定。",
              messages: [{ role: "user", content: "请续写开篇。" }],
              tools: [
                {
                  name: "propose_write",
                  description: "Propose text",
                  parameters: {
                    type: "object",
                    properties: { content: { type: "string" } }
                  }
                }
              ]
            }
          }
        }
      );

      expect(sse.status).toBe(200);
      expect(sse.headers.get("x-expert-usage-count")).toBeNull();
      const piEvents = sse.events
        .filter((e) => e.event === "pi")
        .map((e) => e.data as { type?: string });
      expect(piEvents.some((p) => p.type === "toolcall_end")).toBe(true);
      expect(piEvents.some((p) => p.type === "done")).toBe(true);

      const runLog = market.database.sqlite
        .prepare(
          "SELECT license_id, outcome FROM expert_run_logs WHERE expert_id = ? ORDER BY created_at DESC LIMIT 1"
        )
        .get(freeExp.id) as
        { license_id: string | null; outcome: string } | undefined;
      expect(runLog).toBeDefined();
      expect(runLog?.license_id).toBeNull();
      expect(runLog?.outcome).toBe("ok");
    });

    it("T1-F3-05: POST /v1/expert/chat/completions proxies free expert keyless in OpenAI SSE format", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f3_oai" });
      const freeExp = await market.createExpert(creator.token, {
        title: "免费 OpenAI 兼容专家",
        isFree: true
      });

      market.mockLlm.queueResponse({
        text: "马蹄踏碎积雪，火把照亮城门。"
      });

      const sse = await market.ssePost("/v1/expert/chat/completions", {
        token: TEST_API_TOKEN,
        headers: {
          "X-Expert-Id": freeExp.id,
          "X-Upstream-Base-Url": market.mockLlm.baseUrl,
          "X-Upstream-Api": "openai-completions"
        },
        body: {
          model: "mock-writer-model",
          messages: [{ role: "user", content: "写一句城门入场。" }]
        }
      });

      expect(sse.status).toBe(200);
      expect(sse.rawText).toContain("chat.completion.chunk");
      expect(sse.rawText).toContain("马蹄踏碎积雪");
      expect(sse.rawText).toContain("data: [DONE]");
    });
  });

  describe("F4: Web UI Free Browsing, Attribution & Keyless Sandbox", () => {
    it("T1-F4-01: GalleryView loads experts and pricing pills issue real ?pricing= requests", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f4_gallery" });
      await market.createExpert(creator.token, {
        title: "免费开源大纲师",
        isFree: true
      });
      await market.createExpert(creator.token, {
        title: "付费进阶润色师",
        isFree: false
      });

      webUi = createWebUiHarness(market.marketUrl);
      const { default: GalleryView } =
        await import("../web/views/GalleryView.vue");
      const { root } = webUi.mountView(GalleryView);
      await flushUi(8, 25);

      expect(nodeText(root)).toContain("免费开源大纲师");
      expect(nodeText(root)).toContain("付费进阶润色师");

      const freePill =
        findButtonByText(root, "免费开源") ?? findButtonByText(root, "免费");
      expect(freePill).toBeDefined();
      await clickNode(freePill!);
      await flushUi(8, 25);

      expect(
        webUi.recordedFetches.some((r) => r.url.includes("pricing=free"))
      ).toBe(true);
      expect(nodeText(root)).toContain("免费开源大纲师");
      expect(nodeText(root)).not.toContain("付费进阶润色师");

      const paidPill =
        findButtonByText(root, "付费卡密") ?? findButtonByText(root, "付费");
      expect(paidPill).toBeDefined();
      await clickNode(paidPill!);
      await flushUi(8, 25);

      expect(
        webUi.recordedFetches.some((r) => r.url.includes("pricing=paid"))
      ).toBe(true);
      expect(nodeText(root)).toContain("付费进阶润色师");
      expect(nodeText(root)).not.toContain("免费开源大纲师");
    });

    it("T1-F4-02: GalleryView renders distinct free badge and attribution on free cards vs paid cards", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f4_badges" });
      await market.createExpert(creator.token, {
        title: "剧情节奏构建师",
        isFree: true,
        sourceRepoUrl: "https://github.com/example-org/plot-craft",
        sourceLicense: "MIT",
        sourceAuthor: "Jane Doe",
        sourceFileUrl:
          "https://github.com/example-org/plot-craft/blob/main/SKILL.md"
      });
      await market.createExpert(creator.token, {
        title: "卡密专享剧情师",
        isFree: false
      });

      webUi = createWebUiHarness(market.marketUrl);
      const { default: GalleryView } =
        await import("../web/views/GalleryView.vue");
      const { root } = webUi.mountView(GalleryView);
      await flushUi(8, 25);

      const cards = findByClass(root, "expert-card");
      expect(cards.length).toBe(2);
      const freeCard = cards.find((c) =>
        nodeText(c).includes("剧情节奏构建师")
      );
      const paidCard = cards.find((c) =>
        nodeText(c).includes("卡密专享剧情师")
      );
      expect(freeCard).toBeDefined();
      expect(paidCard).toBeDefined();

      expect(nodeText(freeCard!)).toMatch(/免费|开源/u);
      expect(nodeText(freeCard!)).toContain("MIT");
      expect(nodeText(paidCard!)).not.toContain("MIT");
    });

    it("T1-F4-03: ExpertDetailView renders sourceAuthor, sourceLicense, sourceRepoUrl/FileUrl and free usage box", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f4_detail" });
      const freeExp = await market.createExpert(creator.token, {
        title: "开源长篇校对官",
        isFree: true,
        sourceRepoUrl: "https://github.com/example-org/novel-audit",
        sourceLicense: "Apache-2.0",
        sourceAuthor: "OpenNovel Team",
        sourceFileUrl:
          "https://github.com/example-org/novel-audit/blob/main/audit.md"
      });

      webUi = createWebUiHarness(market.marketUrl);
      const { default: ExpertDetailView } =
        await import("../web/views/ExpertDetailView.vue");
      const { root } = webUi.mountView(ExpertDetailView, {
        slugOrId: freeExp.slug
      });
      await flushUi(8, 25);

      const text = nodeText(root);
      expect(text).toContain("OpenNovel Team");
      expect(text).toContain("Apache-2.0");
      const links = findByTag(root, "a").map((a) => String(a.props.href ?? ""));
      expect(
        links.some((href) =>
          href.includes("https://github.com/example-org/novel-audit")
        )
      ).toBe(true);
      expect(text).toMatch(/免费|开源|无需卡密/u);
    });

    it("T1-F4-04: ExpertSandboxPanel executes free expert keyless and renders streamed output in .output-body", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f4_sandbox" });
      const freeExp = await market.createExpert(creator.token, {
        title: "网页无密试笔专家",
        isFree: true
      });
      const detailRes = await market.apiJson<{
        expert: Record<string, unknown>;
      }>(`/api/v1/experts/${freeExp.id}`);
      market.mockLlm.queueResponse({
        text: "雪夜孤灯下，他缓缓拭净剑锋上的霜痕。"
      });

      webUi = createWebUiHarness(market.marketUrl);
      const { default: ExpertSandboxPanel } =
        await import("../web/components/ExpertSandboxPanel.vue");
      const { root } = webUi.mountView(ExpertSandboxPanel, {
        expert: detailRes.payload.data!.expert
      });
      await flushUi(4, 15);

      expect(findById(root, "sandbox-key")).toBeUndefined();

      const toggleAdv = findButtonByText(root, "自定义接口");
      expect(toggleAdv).toBeDefined();
      await clickNode(toggleAdv!);

      const urlInput = findByTag(root, "input").find(
        (n) => n.props.type === "url"
      );
      expect(urlInput).toBeDefined();
      await setInputValue(urlInput!, market.mockLlm.baseUrl);
      await setInputValue(findById(root, "sandbox-apikey")!, TEST_API_TOKEN);
      await setInputValue(
        findById(root, "sandbox-prompt")!,
        "请润色雪夜拭剑段落。"
      );

      const runBtn = findButtonByText(root, "请专家执笔推演");
      expect(runBtn).toBeDefined();
      await clickNode(runBtn!);
      await flushUi(12, 30);

      const outputBodies = findByClass(root, "output-body");
      expect(outputBodies.length).toBeGreaterThan(0);
      expect(nodeText(outputBodies[0]!)).toContain("剑锋上的霜痕");
    });

    it("T1-F4-05: ExpertEditorModal toggles isFree and saves source attribution via POST /api/v1/studio/experts", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f4_editor" });

      webUi = createWebUiHarness(market.marketUrl);
      webUi.setUserToken(creator.token);
      const { default: ExpertEditorModal } =
        await import("../web/components/ExpertEditorModal.vue");
      const { root } = webUi.mountView(ExpertEditorModal, {
        editingExpertId: null,
        defaultContactCard: "creator@example.test"
      });
      await flushUi(4, 15);

      await setInputValue(findById(root, "exp-title")!, "开源世界观建构师");
      await setInputValue(
        findById(root, "exp-tagline")!,
        "基于开源设定集模板构建自洽体系"
      );
      await setInputValue(
        findById(root, "exp-overview")!,
        "用于校验创作者编辑器对开源免费与归属字段的保存持久化。"
      );
      await setInputValue(
        findByClass(root, "vault-textarea")[0]!,
        "请从地理、历法与经济秩序三层检查设定自洽性，指出任何冲突细节。"
      );

      const freeCheckbox = findNodes(
        root,
        (n) =>
          n.tag === "input" &&
          n.props.type === "checkbox" &&
          /free|开源|免费/iu.test(
            `${String(n.props.id ?? "")} ${nodeText(n.parent ?? n)}`
          )
      )[0];
      expect(freeCheckbox).toBeDefined();
      await setCheckboxValue(freeCheckbox!, true);

      const repoInput = findNodes(
        root,
        (n) =>
          n.tag === "input" &&
          /repo|github\.com/iu.test(
            `${String(n.props.id ?? "")} ${String(n.props.placeholder ?? "")}`
          )
      )[0];
      const licenseInput = findNodes(
        root,
        (n) =>
          n.tag === "input" &&
          /license|mit|apache/iu.test(
            `${String(n.props.id ?? "")} ${String(n.props.placeholder ?? "")}`
          )
      )[0];
      const authorInput = findNodes(
        root,
        (n) =>
          n.tag === "input" &&
          /source.*author|原作者|author/iu.test(
            `${String(n.props.id ?? "")} ${String(n.props.placeholder ?? "")}`
          )
      )[0];
      const fileUrlInput = findNodes(
        root,
        (n) =>
          n.tag === "input" &&
          /file|blob|skill\.md/iu.test(
            `${String(n.props.id ?? "")} ${String(n.props.placeholder ?? "")}`
          )
      )[0];

      expect(repoInput).toBeDefined();
      expect(licenseInput).toBeDefined();
      expect(authorInput).toBeDefined();
      expect(fileUrlInput).toBeDefined();

      await setInputValue(
        repoInput!,
        "https://github.com/example-org/worldbuilding-skills"
      );
      await setInputValue(licenseInput!, "MIT");
      await setInputValue(authorInput!, "Worldbuilder Guild");
      await setInputValue(
        fileUrlInput!,
        "https://github.com/example-org/worldbuilding-skills/blob/main/SKILL.md"
      );

      const form = findByTag(root, "form")[0];
      expect(form).toBeDefined();
      await submitFormNode(form!);
      await flushUi(8, 25);

      const listRes = await market.apiJson<{
        items: Array<{
          title: string;
          isFree: boolean;
          sourceLicense: string;
          sourceRepoUrl: string;
          sourceAuthor: string;
          sourceFileUrl: string;
        }>;
      }>("/api/v1/experts?pricing=free");
      const saved = listRes.payload.data?.items.find(
        (i) => i.title === "开源世界观建构师"
      );
      expect(saved).toBeDefined();
      expect(saved?.isFree).toBe(true);
      expect(saved?.sourceLicense).toBe("MIT");
      expect(saved?.sourceAuthor).toBe("Worldbuilder Guild");
      expect(saved?.sourceRepoUrl).toBe(
        "https://github.com/example-org/worldbuilding-skills"
      );
      expect(saved?.sourceFileUrl).toBe(
        "https://github.com/example-org/worldbuilding-skills/blob/main/SKILL.md"
      );
    });
  });
});
