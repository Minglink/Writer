import { describe, expect, it } from "vitest";
import { writerWebSearchClient } from "./providers/writer";

describe("writer built-in free web search client", () => {
  it("searches without requiring an API key and parses hits", async () => {
    let capturedHeaders: Record<string, string> = {};
    const mockFetch: typeof fetch = async (_input, init) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          results: [
            {
              title: "写作节奏参考",
              url: "https://docs.example.test/pacing",
              snippet: "节奏与冲突控制。",
              summary: "节奏与冲突控制。",
              siteName: "docs.example.test"
            }
          ]
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const hits = await writerWebSearchClient.search(
      { query: "小说节奏", count: 5 },
      {
        baseUrl: "https://search.example.test",
        apiKey: "",
        fetch: mockFetch,
        signal: new AbortController().signal
      }
    );

    expect(capturedHeaders.authorization).toBeUndefined();
    expect(hits).toEqual([
      {
        title: "写作节奏参考",
        url: "https://docs.example.test/pacing",
        snippet: "节奏与冲突控制。",
        summary: "节奏与冲突控制。",
        siteName: "docs.example.test"
      }
    ]);
  });

  it("fetches readable page content via /api/v1/web-fetch", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          title: "示例正文",
          url: "https://docs.example.test/article",
          content: "完整正文内容。"
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );

    const page = await writerWebSearchClient.fetch!.page(
      { url: "https://docs.example.test/article" },
      {
        baseUrl: "https://search.example.test",
        apiKey: "",
        fetch: mockFetch,
        signal: new AbortController().signal
      }
    );

    expect(page).toEqual({
      title: "示例正文",
      url: "https://docs.example.test/article",
      content: "完整正文内容。"
    });
  });
});
