import type { Api, Context, Model } from "@earendil-works/pi-ai";
import { describe, expect, it, vi } from "vitest";
import {
  GOOGLE_ANTIGRAVITY_DEFAULT_BASE_URL,
  googleAntigravityApi
} from "./google-antigravity";

function createAntigravityModel(
  baseUrl = GOOGLE_ANTIGRAVITY_DEFAULT_BASE_URL
): Model<Api> {
  return {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    api: "google-antigravity" as Api,
    provider: "google-antigravity",
    baseUrl,
    reasoning: true,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 524_288,
    maxTokens: 65_536
  } as Model<Api>;
}

function createSseOk(text: string): Response {
  const chunk = {
    response: {
      candidates: [
        {
          content: { parts: [{ text }] },
          finishReason: "STOP"
        }
      ]
    }
  };
  const body = `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" }
  });
}

describe("googleAntigravityApi multi-endpoint failover", () => {
  it("fails over from daily-cloudcode-pa to cloudcode-pa on HTTP 503", async () => {
    const calledUrls: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      calledUrls.push(url);
      if (url.startsWith("https://daily-cloudcode-pa.googleapis.com")) {
        return new Response("upstream unavailable", { status: 503 });
      }
      return createSseOk("hello from fallback");
    });

    const api = googleAntigravityApi(fetcher);
    const context: Context = {
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: "hi" }],
          timestamp: Date.now()
        }
      ]
    };
    const stream = api.streamSimple(
      createAntigravityModel(),
      context as unknown as Parameters<typeof api.streamSimple>[1],
      {
        apiKey: "ya29.placeholder"
      }
    );
    const result = await stream.result();
    expect(result.stopReason).toBe("stop");
    expect(result.content.find((block) => block.type === "text")?.text).toBe(
      "hello from fallback"
    );
    expect(calledUrls).toEqual([
      "https://daily-cloudcode-pa.googleapis.com/v1internal:streamGenerateContent?alt=sse",
      "https://cloudcode-pa.googleapis.com/v1internal:streamGenerateContent?alt=sse"
    ]);
  });

  it("does not fall back to official endpoints when a custom baseUrl is configured", async () => {
    const calledUrls: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      calledUrls.push(url);
      return new Response("gateway down", { status: 503 });
    });

    const api = googleAntigravityApi(fetcher);
    const context: Context = {
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: "hi" }],
          timestamp: Date.now()
        }
      ]
    };
    const stream = api.streamSimple(
      createAntigravityModel("https://custom-proxy.example.test"),
      context as unknown as Parameters<typeof api.streamSimple>[1],
      { apiKey: "ya29.placeholder" }
    );
    const result = await stream.result();
    expect(result.stopReason).toBe("error");
    expect(calledUrls).toEqual([
      "https://custom-proxy.example.test/v1internal:streamGenerateContent?alt=sse"
    ]);
  });
});
