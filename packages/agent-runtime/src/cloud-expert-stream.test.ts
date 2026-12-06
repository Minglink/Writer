import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import type { AssistantMessage, Context } from "@earendil-works/pi-ai";
import type { AgentProviderRuntimeConfig } from "@writer/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { createCloudExpertPiStreamFn } from "./cloud-expert-stream";
import { buildWorkspaceProviderRuntimes } from "./provider-runtime";

interface CapturedRequest {
  url: string;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown>;
}

function makeAssistantMessage(text: string): AssistantMessage {
  return {
    role: "assistant",
    content: [{ type: "text", text }],
    api: "openai-completions",
    provider: "custom",
    model: "test-model",
    usage: {
      input: 10,
      output: 5,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 15,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
    },
    stopReason: "stop",
    timestamp: Date.now()
  };
}

async function startMockCloudServer(
  mode: "sse" | "unauthorized" = "sse"
): Promise<{
  baseUrl: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
}> {
  const requests: CapturedRequest[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      requests.push({
        url: req.url ?? "",
        headers: req.headers,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
      });

      if (mode === "unauthorized") {
        res.statusCode = 401;
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            error: {
              code: "missing_expert_key",
              message: "缺少有效的专家卡密。"
            }
          })
        );
        return;
      }

      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      const partial = makeAssistantMessage("");
      const finalMessage = makeAssistantMessage("云端执笔完成。");
      const frames = [
        { type: "start", partial },
        { type: "text_start", contentIndex: 0, partial },
        {
          type: "text_delta",
          contentIndex: 0,
          delta: "云端执笔完成。",
          partial: finalMessage
        },
        {
          type: "text_end",
          contentIndex: 0,
          content: "云端执笔完成。",
          partial: finalMessage
        },
        { type: "done", reason: "stop", message: finalMessage }
      ];
      for (const frame of frames) {
        res.write(`event: pi\ndata: ${JSON.stringify(frame)}\n\n`);
      }
      res.end();
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      )
  };
}

function makeBaseConfig(
  marketBaseUrl: string,
  cloudOverrides: Partial<
    NonNullable<AgentProviderRuntimeConfig["cloudExpert"]>
  >
): AgentProviderRuntimeConfig {
  return {
    id: "custom-model",
    label: "Custom Model",
    provider: "custom",
    modelId: "test-model",
    api: "openai-completions",
    baseUrl: "https://api.example.test/v1",
    reasoning: false,
    defaultThinkingLevel: "off",
    thinkingLevelOptions: ["off", "low", "medium", "high"],
    temperatureOptions: [0.2, 0.7, 1.0],
    apiKey: "invalid-upstream-test-key",
    cloudExpert: {
      baseUrl: marketBaseUrl,
      expertId: "exp_free_1",
      expertTitle: "开源开篇专家",
      isFree: true,
      deviceId: "wdev_test_device",
      deviceLabel: "Writer Desktop",
      ...cloudOverrides
    }
  };
}

const sampleContext: Context = {
  systemPrompt: "请辅助修改开篇。",
  messages: [{ role: "user", content: "润色第一段", timestamp: Date.now() }]
};

describe("cloud-expert-stream", () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      await closers.pop()!();
    }
  });

  it("omits X-Expert-Key header and keyCode body field when keyCode is undefined", async () => {
    const server = await startMockCloudServer("sse");
    closers.push(server.close);

    const config = makeBaseConfig(server.baseUrl, {
      keyCode: undefined,
      isFree: true
    });
    const { model } = buildWorkspaceProviderRuntimes(config, 0.7, "off");
    const streamFn = createCloudExpertPiStreamFn(
      config,
      0.7,
      "off",
      (ctx) => ctx
    );

    const stream = await streamFn(model, sampleContext);
    const result = await stream.result();

    expect(result.stopReason).toBe("stop");
    expect(result.content[0]).toMatchObject({
      type: "text",
      text: "云端执笔完成。"
    });
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]?.headers["x-expert-key"]).toBeUndefined();
    expect("keyCode" in (server.requests[0]?.body ?? {})).toBe(false);
    expect(server.requests[0]?.body.deviceId).toBe("wdev_test_device");
  });

  it("omits X-Expert-Key header and keyCode body field when keyCode is whitespace-only", async () => {
    const server = await startMockCloudServer("sse");
    closers.push(server.close);

    const config = makeBaseConfig(server.baseUrl, {
      keyCode: "   ",
      isFree: true
    });
    const { model } = buildWorkspaceProviderRuntimes(config, 0.7, "off");
    const streamFn = createCloudExpertPiStreamFn(
      config,
      0.7,
      "off",
      (ctx) => ctx
    );

    const stream = await streamFn(model, sampleContext);
    const result = await stream.result();

    expect(result.stopReason).toBe("stop");
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]?.headers["x-expert-key"]).toBeUndefined();
    expect("keyCode" in (server.requests[0]?.body ?? {})).toBe(false);
  });

  it("sends trimmed X-Expert-Key header and keyCode body field for paid experts", async () => {
    const server = await startMockCloudServer("sse");
    closers.push(server.close);

    const config = makeBaseConfig(server.baseUrl, {
      expertId: "exp_paid_1",
      expertTitle: "付费专家",
      isFree: false,
      keyCode: " WEXP-TEST-1111-2222 "
    });
    const { model } = buildWorkspaceProviderRuntimes(config, 0.7, "off");
    const streamFn = createCloudExpertPiStreamFn(
      config,
      0.7,
      "off",
      (ctx) => ctx
    );

    const stream = await streamFn(model, sampleContext);
    const result = await stream.result();

    expect(result.stopReason).toBe("stop");
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]?.headers["x-expert-key"]).toBe(
      "WEXP-TEST-1111-2222"
    );
    expect(server.requests[0]?.body.keyCode).toBe("WEXP-TEST-1111-2222");
  });

  it("forwards HTTP 401 structured errors from the cloud gateway", async () => {
    const server = await startMockCloudServer("unauthorized");
    closers.push(server.close);

    const config = makeBaseConfig(server.baseUrl, {
      expertId: "exp_paid_1",
      isFree: false,
      keyCode: undefined
    });
    const { model } = buildWorkspaceProviderRuntimes(config, 0.7, "off");
    const streamFn = createCloudExpertPiStreamFn(
      config,
      0.7,
      "off",
      (ctx) => ctx
    );

    const stream = await streamFn(model, sampleContext);
    const result = await stream.result();

    expect(result.stopReason).toBe("error");
    expect(result.errorMessage).toContain("401");
    expect(result.errorMessage).toContain("缺少有效的专家卡密");
  });

  it("keeps keyless cloudExpert on streamFn while stripping cloudExpert on spawnStreamFn", async () => {
    const marketServer = await startMockCloudServer("sse");
    closers.push(marketServer.close);

    const config = makeBaseConfig(marketServer.baseUrl, {
      keyCode: undefined,
      isFree: true
    });
    const { model, streamFn, spawnStreamFn } = buildWorkspaceProviderRuntimes(
      config,
      0.7,
      "off"
    );

    const mainStream = await streamFn(model, sampleContext);
    const mainResult = await mainStream.result();
    expect(mainResult.stopReason).toBe("stop");
    expect(marketServer.requests).toHaveLength(1);
    expect(marketServer.requests[0]?.headers["x-expert-key"]).toBeUndefined();

    let capturedSpawnPayload = false;
    const spawnStream = await spawnStreamFn(model, sampleContext, {
      onPayload: () => {
        capturedSpawnPayload = true;
        throw new Error("spawn payload captured");
      }
    });
    await spawnStream.result();
    expect(capturedSpawnPayload).toBe(true);
    expect(marketServer.requests).toHaveLength(1);
  });
});
