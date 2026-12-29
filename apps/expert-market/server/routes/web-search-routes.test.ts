import { describe, expect, it } from "vitest";
import {
  extractReadablePage,
  parseBingRssItems,
  parseDuckDuckGoHtml,
  runFreeWebSearch
} from "./web-search-routes";

const SAMPLE_BING_RSS = `<?xml version="1.0" encoding="utf-8" ?>
<rss version="2.0"><channel>
  <item>
    <title>网文写作指南 &amp; 章节节奏</title>
    <link>https://guide.example.test/novel-pacing</link>
    <description>详解黄金三章与章节断章钩子。</description>
    <pubDate>Tue, 01 Dec 2026 08:00:00 GMT</pubDate>
  </item>
  <item>
    <title>重复链接忽略</title>
    <link>https://guide.example.test/novel-pacing</link>
    <description>duplicate</description>
  </item>
</channel></rss>`;

const SAMPLE_DDG_HTML = `<html><body>
  <div class="result">
    <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fdocs.example.test%2Fcraft">故事结构手册</a>
    <a class="result__snippet">系统拆解三幕剧与情绪弧光。</a>
  </div>
</body></html>`;

describe("Free official web search gateway", () => {
  it("parses Bing RSS items and deduplicates links", () => {
    const hits = parseBingRssItems(SAMPLE_BING_RSS, 8);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      title: "网文写作指南 & 章节节奏",
      url: "https://guide.example.test/novel-pacing",
      snippet: "详解黄金三章与章节断章钩子。",
      siteName: "guide.example.test"
    });
    expect(hits[0]?.publishedAt).toBe("2026-12-01T08:00:00.000Z");
  });

  it("parses DuckDuckGo HTML and decodes uddg redirects", () => {
    const hits = parseDuckDuckGoHtml(SAMPLE_DDG_HTML, 8);
    expect(hits).toEqual([
      {
        title: "故事结构手册",
        url: "https://docs.example.test/craft",
        snippet: "系统拆解三幕剧与情绪弧光。",
        summary: "系统拆解三幕剧与情绪弧光。",
        siteName: "docs.example.test"
      }
    ]);
  });

  it("uses DuckDuckGo primary and falls back to Bing RSS when DuckDuckGo returns empty", async () => {
    const calls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const href = String(input);
      calls.push(href);
      if (href.includes("duckduckgo.com")) {
        return new Response("<html></html>", { status: 200 });
      }
      return new Response(SAMPLE_BING_RSS, { status: 200 });
    };
    const hits = await runFreeWebSearch("三幕剧", 5, mockFetch);
    expect(calls).toHaveLength(2);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.url).toBe("https://guide.example.test/novel-pacing");
  });

  it("extracts readable text while stripping script and nav chrome", () => {
    const page = extractReadablePage(
      `<html><head><title>测试文章</title><style>.a{}</style></head>
       <body><nav>导航</nav><script>alert(1)</script><p>第一段正文。</p><p>第二段正文。</p><footer>页脚</footer></body></html>`
    );
    expect(page.title).toBe("测试文章");
    expect(page.content).toBe("第一段正文。\n第二段正文。");
  });
});
