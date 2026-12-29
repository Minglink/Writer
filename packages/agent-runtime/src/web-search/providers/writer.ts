import { WEB_SEARCH_PROVIDERS } from "@writer/contracts";
import {
  WebSearchProviderError,
  type WebFetchCapability,
  type WebSearchHit,
  type WebSearchProviderClient
} from "../types";
import { failureFor, httpUrl, isRecord, requestJson } from "./http";

const SEARCH_PATH = "/api/v1/web-search";
const FETCH_PATH = "/api/v1/web-fetch";
const SEARCH_LIMIT_BYTES = 2 * 1024 * 1024;
const FETCH_LIMIT_BYTES = 4 * 1024 * 1024;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toHit(raw: unknown): WebSearchHit[] {
  if (!isRecord(raw)) return [];
  const title = text(raw.title);
  const url = typeof raw.url === "string" ? httpUrl(raw.url) : undefined;
  if (!title || !url) return [];
  const snippet = text(raw.snippet);
  const summary = text(raw.summary) || snippet;
  const siteName = text(raw.siteName);
  const date = text(raw.publishedAt);
  return [
    {
      title,
      url,
      snippet,
      summary,
      ...(siteName ? { siteName } : {}),
      ...(date && !Number.isNaN(Date.parse(date))
        ? { publishedAt: new Date(date).toISOString() }
        : {})
    }
  ];
}

function fetchFailure(response: Response): WebSearchProviderError | undefined {
  if (response.status === 403)
    return new WebSearchProviderError("blocked", false);
  if (response.status === 404)
    return new WebSearchProviderError("no_content", false);
  return failureFor(response);
}

const writerWebFetch: WebFetchCapability = {
  maxQps: 2,
  async page(request, context) {
    if (request.url.length > WEB_SEARCH_PROVIDERS.writer.fetchUrlMaxChars)
      throw new WebSearchProviderError("bad_request", false);
    const body = await requestJson(FETCH_PATH, { url: request.url }, context, {
      limitBytes: FETCH_LIMIT_BYTES,
      headers: context.apiKey
        ? { authorization: `Bearer ${context.apiKey}` }
        : {},
      statusFailure: fetchFailure
    });
    if (!isRecord(body) || typeof body.content !== "string")
      throw new WebSearchProviderError("invalid_response", false);
    const content = body.content.trim();
    if (!content) throw new WebSearchProviderError("no_content", false);
    return {
      title: typeof body.title === "string" ? body.title.trim() : "",
      url: request.url,
      content
    };
  }
};

export const writerWebSearchClient: WebSearchProviderClient = {
  id: "writer",
  maxQps: 2,
  fetch: writerWebFetch,
  queryHint: "使用简明的公开关键词或自然语言问题搜索。",
  async search(request, context) {
    const descriptor = WEB_SEARCH_PROVIDERS.writer;
    if (
      !request.query.trim() ||
      [...request.query].length > descriptor.queryMaxChars
    )
      throw new WebSearchProviderError("bad_request", false);
    const count = Math.min(
      Math.max(1, request.count),
      descriptor.maxResultsCap
    );
    const body = await requestJson(
      SEARCH_PATH,
      { query: request.query, count },
      context,
      {
        limitBytes: SEARCH_LIMIT_BYTES,
        headers: context.apiKey
          ? { authorization: `Bearer ${context.apiKey}` }
          : {}
      }
    );
    if (!isRecord(body) || !Array.isArray(body.results))
      throw new WebSearchProviderError("invalid_response", false);
    return body.results.flatMap((raw) => toHit(raw)).slice(0, count);
  }
};
