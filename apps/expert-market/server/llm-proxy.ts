import type {
  ChatMessageWire,
  ThinkingLevelOption,
  UpstreamModelConfig
} from "../shared/contracts";
import { AppError } from "./errors";
import {
  buildImmutableManuscriptConstraintFooter,
  collectJsonStrings,
  createLeakGuardScanner,
  decodeJsonEscapesBestEffort,
  type LeakGuardScanner,
  pushSlicedToScanner,
  scrubConfidentialSkillEchoes,
  splitThinkingFlushablePrefix,
  splitTrailingIncompleteJsonEscape
} from "./guardrails";

export interface StreamChunkEvent {
  readonly type: "delta" | "tool_call_delta" | "done" | "error";
  readonly text?: string;
  readonly reasoning?: string;
  readonly toolCalls?: unknown[];
  readonly finishReason?: string;
  readonly message?: string;
}

const DEFAULT_WRITING_MAX_TOKENS = 16_384;

function joinEndpoint(baseUrl: string, suffixPath: string): string {
  const trimmed = baseUrl.replace(/\/+$/u, "");
  if (trimmed.endsWith(suffixPath)) return trimmed;
  return `${trimmed}${suffixPath}`;
}

function mergeSystemInstruction(
  confidentialSystemPrompt: string,
  messages: readonly ChatMessageWire[],
  hasTools: boolean
): {
  systemText: string;
  nonSystemMessages: ChatMessageWire[];
} {
  const extraSystems: string[] = [];
  const nonSystemMessages: ChatMessageWire[] = [];
  for (const message of messages) {
    if (message.role === "system" || message.role === "developer") {
      if (typeof message.content === "string" && message.content.trim()) {
        extraSystems.push(message.content.trim());
      }
    } else {
      nonSystemMessages.push(message);
    }
  }
  const immutableFooter = buildImmutableManuscriptConstraintFooter({
    hasTools
  });
  const systemText = [
    confidentialSystemPrompt,
    ...extraSystems,
    immutableFooter
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");
  return { systemText, nonSystemMessages };
}

async function* readSseDataLines(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let currentEvent = "message";
  let dataLines: string[] = [];

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/u);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line === "") {
          if (dataLines.length > 0) {
            yield { event: currentEvent, data: dataLines.join("\n") };
            dataLines = [];
          }
          currentEvent = "message";
          continue;
        }
        if (line.startsWith(":")) continue;
        if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }
    if (dataLines.length > 0) {
      yield { event: currentEvent, data: dataLines.join("\n") };
    }
  } finally {
    reader.releaseLock();
  }
}

function normalizeOpenAiToolDefs(
  tools?: ReadonlyArray<Record<string, unknown>>
): Array<{
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}> {
  if (!tools || tools.length === 0) return [];
  const normalized: Array<{
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }> = [];
  for (const item of tools) {
    const fn =
      item.type === "function" &&
      item.function &&
      typeof item.function === "object"
        ? (item.function as Record<string, unknown>)
        : item;
    const name = typeof fn.name === "string" ? fn.name : "";
    if (!name) continue;
    normalized.push({
      name,
      description: typeof fn.description === "string" ? fn.description : "",
      parameters:
        fn.parameters && typeof fn.parameters === "object"
          ? (fn.parameters as Record<string, unknown>)
          : { type: "object", properties: {} }
    });
  }
  return normalized;
}

function parseJsonSafe(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function stringifyContent(content: ChatMessageWire["content"]): string {
  if (typeof content === "string") return content;
  if (content === null || content === undefined) return "";
  return JSON.stringify(content);
}

function buildAnthropicMessages(
  messages: readonly ChatMessageWire[]
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const m of messages) {
    if (m.role === "tool") {
      out.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: m.tool_call_id ?? "call_unknown",
            content: stringifyContent(m.content)
          }
        ]
      });
      continue;
    }
    if (
      m.role === "assistant" &&
      Array.isArray(m.tool_calls) &&
      m.tool_calls.length > 0
    ) {
      const blocks: Array<Record<string, unknown>> = [];
      const text = stringifyContent(m.content);
      if (text) {
        blocks.push({ type: "text", text });
      }
      for (const tc of m.tool_calls) {
        const tcObj = (tc ?? {}) as Record<string, unknown>;
        const fnObj = (tcObj.function ?? tcObj) as Record<string, unknown>;
        blocks.push({
          type: "tool_use",
          id: typeof tcObj.id === "string" ? tcObj.id : "call_unknown",
          name: typeof fnObj.name === "string" ? fnObj.name : "tool",
          input: parseJsonSafe(fnObj.arguments ?? fnObj.input)
        });
      }
      out.push({ role: "assistant", content: blocks });
      continue;
    }
    out.push({
      role: m.role === "assistant" ? "assistant" : "user",
      content: stringifyContent(m.content)
    });
  }
  return out;
}

function buildGeminiContents(
  messages: readonly ChatMessageWire[]
): Array<Record<string, unknown>> {
  const toolNameById = new Map<string, string>();
  const out: Array<Record<string, unknown>> = [];
  for (const m of messages) {
    if (
      m.role === "assistant" &&
      Array.isArray(m.tool_calls) &&
      m.tool_calls.length > 0
    ) {
      const parts: Array<Record<string, unknown>> = [];
      const text = stringifyContent(m.content);
      if (text) parts.push({ text });
      for (const tc of m.tool_calls) {
        const tcObj = (tc ?? {}) as Record<string, unknown>;
        const fnObj = (tcObj.function ?? tcObj) as Record<string, unknown>;
        const id = typeof tcObj.id === "string" ? tcObj.id : "";
        const name = typeof fnObj.name === "string" ? fnObj.name : "tool";
        if (id) toolNameById.set(id, name);
        parts.push({
          functionCall: {
            name,
            args: parseJsonSafe(fnObj.arguments ?? fnObj.args)
          }
        });
      }
      out.push({ role: "model", parts });
      continue;
    }
    if (m.role === "tool") {
      const name =
        m.name ??
        (m.tool_call_id ? toolNameById.get(m.tool_call_id) : undefined) ??
        "tool";
      out.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name,
              response: { result: stringifyContent(m.content) }
            }
          }
        ]
      });
      continue;
    }
    out.push({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: stringifyContent(m.content) }]
    });
  }
  return out;
}

function buildOpenAiResponsesInput(
  messages: readonly ChatMessageWire[]
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const m of messages) {
    if (
      m.role === "assistant" &&
      Array.isArray(m.tool_calls) &&
      m.tool_calls.length > 0
    ) {
      const text = stringifyContent(m.content);
      if (text) {
        out.push({ role: "assistant", content: text });
      }
      for (const tc of m.tool_calls) {
        const tcObj = (tc ?? {}) as Record<string, unknown>;
        const fnObj = (tcObj.function ?? tcObj) as Record<string, unknown>;
        out.push({
          type: "function_call",
          call_id: typeof tcObj.id === "string" ? tcObj.id : "call_unknown",
          name: typeof fnObj.name === "string" ? fnObj.name : "tool",
          arguments:
            typeof fnObj.arguments === "string"
              ? fnObj.arguments
              : JSON.stringify(fnObj.arguments ?? {})
        });
      }
      continue;
    }
    if (m.role === "tool") {
      out.push({
        type: "function_call_output",
        call_id: m.tool_call_id ?? "call_unknown",
        output: stringifyContent(m.content)
      });
      continue;
    }
    out.push({
      role: m.role === "assistant" ? "assistant" : "user",
      content: stringifyContent(m.content)
    });
  }
  return out;
}

function buildUpstreamRequest(options: {
  upstream: UpstreamModelConfig;
  confidentialSystemPrompt: string;
  messages: readonly ChatMessageWire[];
  tools?: ReadonlyArray<Record<string, unknown>> | undefined;
  toolChoice?: unknown;
  defaultTemperature: number;
  defaultThinking: ThinkingLevelOption;
}): { url: string; headers: Record<string, string>; body: string } {
  const { upstream, confidentialSystemPrompt, messages } = options;
  const temperature = upstream.temperature ?? options.defaultTemperature;
  const thinking = upstream.thinkingLevel ?? options.defaultThinking;
  const maxTokens = upstream.maxTokens ?? DEFAULT_WRITING_MAX_TOKENS;
  const toolDefs = normalizeOpenAiToolDefs(options.tools);
  const { systemText, nonSystemMessages } = mergeSystemInstruction(
    confidentialSystemPrompt,
    messages,
    toolDefs.length > 0
  );
  const extraHeaders = upstream.extraHeaders ?? {};

  if (upstream.api === "anthropic-messages") {
    const base = upstream.baseUrl
      .replace(/\/+$/u, "")
      .replace(/\/v1\/messages$/u, "")
      .replace(/\/v1$/u, "");
    const url = `${base}/v1/messages`;
    const payload: Record<string, unknown> = {
      model: upstream.modelId,
      system: systemText,
      messages: buildAnthropicMessages(nonSystemMessages),
      max_tokens: maxTokens,
      stream: true,
      temperature: thinking !== "off" ? 1 : temperature
    };
    if (toolDefs.length > 0) {
      payload.tools = toolDefs.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.parameters
      }));
    }
    return {
      url,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": upstream.apiKey,
        "anthropic-version": "2023-06-01",
        ...extraHeaders
      },
      body: JSON.stringify(payload)
    };
  }

  if (upstream.api === "google-generative-ai") {
    const base = upstream.baseUrl.replace(/\/+$/u, "");
    const modelPath = upstream.modelId.startsWith("models/")
      ? upstream.modelId
      : `models/${upstream.modelId}`;
    const url = `${base}/${modelPath}:streamGenerateContent?alt=sse&key=${encodeURIComponent(upstream.apiKey)}`;
    const payload: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: systemText }]
      },
      contents: buildGeminiContents(nonSystemMessages),
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens
      }
    };
    if (toolDefs.length > 0) {
      payload.tools = [
        {
          functionDeclarations: toolDefs.map((tool) => ({
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters
          }))
        }
      ];
    }
    return {
      url,
      headers: { "Content-Type": "application/json", ...extraHeaders },
      body: JSON.stringify(payload)
    };
  }

  if (upstream.api === "openai-responses") {
    const url = joinEndpoint(upstream.baseUrl, "/responses");
    const payload: Record<string, unknown> = {
      model: upstream.modelId,
      instructions: systemText,
      input: buildOpenAiResponsesInput(nonSystemMessages),
      stream: true,
      max_output_tokens: maxTokens
    };
    if (toolDefs.length > 0) {
      payload.tools = toolDefs.map((tool) => ({
        type: "function",
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters
      }));
    }
    if (thinking === "off") {
      payload.temperature = temperature;
    } else {
      payload.reasoning = { effort: thinking };
    }
    return {
      url,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${upstream.apiKey}`,
        ...extraHeaders
      },
      body: JSON.stringify(payload)
    };
  }

  const url = joinEndpoint(upstream.baseUrl, "/chat/completions");
  const payload: Record<string, unknown> = {
    model: upstream.modelId,
    messages: [{ role: "system", content: systemText }, ...nonSystemMessages],
    stream: true,
    max_tokens: maxTokens,
    temperature
  };
  if (options.tools && options.tools.length > 0) {
    payload.tools = options.tools;
    if (options.toolChoice !== undefined) {
      payload.tool_choice = options.toolChoice;
    }
  }
  return {
    url,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${upstream.apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify(payload)
  };
}

export async function* streamExpertCompletion(options: {
  upstream: UpstreamModelConfig;
  confidentialSystemPrompt: string;
  rawSkillPrompt: string;
  antiExtractEnabled: boolean;
  messages: readonly ChatMessageWire[];
  tools?: ReadonlyArray<Record<string, unknown>> | undefined;
  toolChoice?: unknown;
  defaultTemperature: number;
  defaultThinking: ThinkingLevelOption;
  signal?: AbortSignal | undefined;
  fetcher?: typeof fetch | undefined;
}): AsyncGenerator<StreamChunkEvent> {
  const reqSpec = buildUpstreamRequest(options);
  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher(reqSpec.url, {
    method: "POST",
    headers: reqSpec.headers,
    body: reqSpec.body,
    ...(options.signal ? { signal: options.signal } : {})
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    const preview = errText.slice(0, 260);
    throw new AppError(
      502,
      "upstream_llm_error",
      `上游大模型接口返回错误（HTTP ${response.status}）：${preview || response.statusText}`
    );
  }

  if (!response.body) {
    throw new AppError(
      502,
      "upstream_empty_body",
      "上游大模型未返回可读数据流。"
    );
  }

  const leakScanner = createLeakGuardScanner(
    options.rawSkillPrompt,
    options.antiExtractEnabled
  );
  const toolScannersByIndex = new Map<
    number,
    {
      raw: LeakGuardScanner;
      decoded: LeakGuardScanner;
      nameRaw: LeakGuardScanner;
      nameDecoded: LeakGuardScanner;
    }
  >();
  const getToolScanners = (idx: number) => {
    let entry = toolScannersByIndex.get(idx);
    if (!entry) {
      entry = {
        raw: createLeakGuardScanner(
          options.rawSkillPrompt,
          options.antiExtractEnabled
        ),
        decoded: createLeakGuardScanner(
          options.rawSkillPrompt,
          options.antiExtractEnabled
        ),
        nameRaw: createLeakGuardScanner(
          options.rawSkillPrompt,
          options.antiExtractEnabled
        ),
        nameDecoded: createLeakGuardScanner(
          options.rawSkillPrompt,
          options.antiExtractEnabled
        )
      };
      toolScannersByIndex.set(idx, entry);
    }
    return entry;
  };
  const reasoningLeakScanner = createLeakGuardScanner(
    options.rawSkillPrompt,
    options.antiExtractEnabled
  );
  const pendingToolEscapeByIndex = new Map<number, string>();
  let pendingReasoning = "";
  let anthropicToolIndex = 0;

  const toolLeakError: StreamChunkEvent = {
    type: "error",
    message:
      "【安全护栏拦截】检测到工具参数疑似触及受保护的专家秘技原文，本次生成已自动熔断。"
  };

  const scanToolString = (idx: number, raw: string): boolean => {
    const scanners = getToolScanners(idx);
    return (
      pushSlicedToScanner(scanners.raw, raw) ||
      pushSlicedToScanner(scanners.decoded, decodeJsonEscapesBestEffort(raw))
    );
  };

  const scanToolName = (idx: number, name: string): boolean => {
    const scanners = getToolScanners(idx);
    return (
      pushSlicedToScanner(scanners.nameRaw, name) ||
      pushSlicedToScanner(
        scanners.nameDecoded,
        decodeJsonEscapesBestEffort(name)
      )
    );
  };

  const scanToolCall = (tc: unknown): boolean => {
    if (!options.antiExtractEnabled) return false;
    if (typeof tc === "string") {
      return scanToolString(0, tc);
    }
    if (!tc || typeof tc !== "object") return false;
    const rec = tc as Record<string, unknown>;
    const fn =
      rec.function && typeof rec.function === "object"
        ? (rec.function as Record<string, unknown>)
        : undefined;
    const idx = typeof rec.index === "number" ? rec.index : 0;
    const name =
      typeof fn?.name === "string"
        ? fn.name
        : typeof rec.name === "string"
          ? rec.name
          : "";
    if (name && scanToolName(idx, name)) {
      return true;
    }
    const rawArgs =
      fn?.arguments ??
      fn?.args ??
      fn?.input ??
      rec.arguments ??
      rec.args ??
      rec.input;
    if (typeof rawArgs === "string") {
      if (rawArgs) {
        const scanners = getToolScanners(idx);
        if (pushSlicedToScanner(scanners.raw, rawArgs)) {
          return true;
        }
        const prevPending = pendingToolEscapeByIndex.get(idx) ?? "";
        const { ready, pending } = splitTrailingIncompleteJsonEscape(
          prevPending + rawArgs
        );
        if (pending) {
          pendingToolEscapeByIndex.set(idx, pending);
        } else {
          pendingToolEscapeByIndex.delete(idx);
        }
        if (
          ready &&
          pushSlicedToScanner(
            scanners.decoded,
            decodeJsonEscapesBestEffort(ready)
          )
        ) {
          return true;
        }
      }
      return false;
    }
    if (rawArgs !== undefined) {
      const nested: string[] = [];
      collectJsonStrings(rawArgs, nested);
      return nested.some((s) => scanToolString(idx, s));
    }
    const extra: string[] = [];
    for (const [k, v] of Object.entries(rec)) {
      if (k !== "id" && k !== "type" && k !== "index" && k !== "function") {
        collectJsonStrings(v, extra);
      }
    }
    return extra.some((s) => scanToolString(idx, s));
  };

  const flushPendingToolEscapes = (): boolean => {
    if (!options.antiExtractEnabled || pendingToolEscapeByIndex.size === 0) {
      pendingToolEscapeByIndex.clear();
      return false;
    }
    for (const [idx, pending] of pendingToolEscapeByIndex) {
      if (
        pending &&
        pushSlicedToScanner(
          getToolScanners(idx).decoded,
          decodeJsonEscapesBestEffort(pending)
        )
      ) {
        pendingToolEscapeByIndex.clear();
        return true;
      }
    }
    pendingToolEscapeByIndex.clear();
    return false;
  };

  const processReasoningDelta = (rawReasoning: string): string => {
    if (!options.antiExtractEnabled) {
      return rawReasoning;
    }
    const priorScrubbed = pendingReasoning
      ? scrubConfidentialSkillEchoes(
          pendingReasoning,
          options.rawSkillPrompt,
          true
        )
      : "";
    if (pushSlicedToScanner(reasoningLeakScanner, rawReasoning)) {
      const combined = priorScrubbed + rawReasoning;
      const scrubbedCombined = scrubConfidentialSkillEchoes(
        combined,
        options.rawSkillPrompt,
        true
      );
      const nextText =
        scrubbedCombined !== combined ? scrubbedCombined : priorScrubbed;
      const { flush, rest } = splitThinkingFlushablePrefix(nextText);
      pendingReasoning = rest;
      return flush;
    }
    const scrubbed = scrubConfidentialSkillEchoes(
      priorScrubbed + rawReasoning,
      options.rawSkillPrompt,
      true
    );
    const { flush, rest } = splitThinkingFlushablePrefix(scrubbed);
    pendingReasoning = rest;
    return flush;
  };

  const flushPendingReasoning = (): string => {
    if (!pendingReasoning) return "";
    const tail = pendingReasoning;
    pendingReasoning = "";
    return scrubConfidentialSkillEchoes(
      tail,
      options.rawSkillPrompt,
      options.antiExtractEnabled
    );
  };

  for await (const frame of readSseDataLines(response.body)) {
    if (frame.data === "[DONE]") {
      if (flushPendingToolEscapes()) {
        pendingReasoning = "";
        yield toolLeakError;
        return;
      }
      const flushedReasoning = flushPendingReasoning();
      if (flushedReasoning) {
        yield { type: "delta", reasoning: flushedReasoning };
      }
      yield { type: "done", finishReason: "stop" };
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(frame.data) as Record<string, unknown>;
    } catch {
      continue;
    }

    const extracted = extractDeltaFromFrame(
      options.upstream.api,
      frame.event,
      parsed,
      () => anthropicToolIndex++
    );
    if (extracted.text) {
      if (pushSlicedToScanner(leakScanner, extracted.text)) {
        pendingReasoning = "";
        pendingToolEscapeByIndex.clear();
        yield {
          type: "error",
          message:
            "【安全护栏拦截】检测到输出内容疑似触及受保护的专家秘技原文，本次生成已自动熔断。请直接输入小说剧情或草稿正文继续创作。"
        };
        return;
      }
    }
    if (extracted.toolCalls && extracted.toolCalls.length > 0) {
      for (const tc of extracted.toolCalls) {
        if (scanToolCall(tc)) {
          pendingReasoning = "";
          pendingToolEscapeByIndex.clear();
          yield toolLeakError;
          return;
        }
      }
    }

    let outReasoning = extracted.reasoning
      ? processReasoningDelta(extracted.reasoning)
      : "";
    if (
      extracted.text ||
      (extracted.toolCalls && extracted.toolCalls.length > 0) ||
      extracted.done
    ) {
      const tail = flushPendingReasoning();
      if (tail) {
        outReasoning += tail;
      }
    }

    if (extracted.text || outReasoning) {
      yield {
        type: "delta",
        ...(extracted.text ? { text: extracted.text } : {}),
        ...(outReasoning ? { reasoning: outReasoning } : {})
      };
    }
    if (extracted.toolCalls && extracted.toolCalls.length > 0) {
      yield { type: "tool_call_delta", toolCalls: extracted.toolCalls };
    }
    if (extracted.done) {
      if (flushPendingToolEscapes()) {
        pendingReasoning = "";
        yield toolLeakError;
        return;
      }
      yield {
        type: "done",
        ...(extracted.finishReason
          ? { finishReason: extracted.finishReason }
          : {})
      };
      return;
    }
  }

  if (flushPendingToolEscapes()) {
    pendingReasoning = "";
    yield toolLeakError;
    return;
  }
  const flushedReasoning = flushPendingReasoning();
  if (flushedReasoning) {
    yield { type: "delta", reasoning: flushedReasoning };
  }
  yield { type: "done", finishReason: "stop" };
}

function extractDeltaFromFrame(
  api: UpstreamModelConfig["api"],
  eventName: string,
  payload: Record<string, unknown>,
  nextToolIndex: () => number
): {
  text?: string;
  reasoning?: string;
  toolCalls?: unknown[];
  done?: boolean;
  finishReason?: string;
} {
  if (api === "anthropic-messages") {
    if (eventName === "message_stop" || payload.type === "message_stop") {
      return { done: true, finishReason: "stop" };
    }
    if (payload.type === "message_delta") {
      const delta = payload.delta as Record<string, unknown> | undefined;
      if (delta?.stop_reason === "tool_use") {
        return { finishReason: "tool_calls" };
      }
    }
    if (payload.type === "content_block_start") {
      const block = payload.content_block as
        Record<string, unknown> | undefined;
      if (block?.type === "tool_use") {
        const index =
          typeof payload.index === "number" ? payload.index : nextToolIndex();
        return {
          toolCalls: [
            {
              index,
              id: typeof block.id === "string" ? block.id : `call_${index}`,
              type: "function",
              function: {
                name: typeof block.name === "string" ? block.name : "",
                arguments: ""
              }
            }
          ]
        };
      }
    }
    if (payload.type === "content_block_delta") {
      const delta = payload.delta as Record<string, unknown> | undefined;
      if (delta?.type === "text_delta" && typeof delta.text === "string") {
        return { text: delta.text };
      }
      if (
        delta?.type === "thinking_delta" &&
        typeof delta.thinking === "string"
      ) {
        return { reasoning: delta.thinking };
      }
      if (
        delta?.type === "input_json_delta" &&
        typeof delta.partial_json === "string"
      ) {
        const index = typeof payload.index === "number" ? payload.index : 0;
        return {
          toolCalls: [
            {
              index,
              function: { arguments: delta.partial_json }
            }
          ]
        };
      }
    }
    return {};
  }

  if (api === "google-generative-ai") {
    const candidates = payload.candidates as
      Array<Record<string, unknown>> | undefined;
    const first = candidates?.[0];
    if (!first) return {};
    const content = first.content as Record<string, unknown> | undefined;
    const parts = content?.parts as Array<Record<string, unknown>> | undefined;
    const text = parts
      ?.map((p) => (typeof p.text === "string" ? p.text : ""))
      .join("");
    const toolCalls: unknown[] = [];
    parts?.forEach((p, idx) => {
      if (p.functionCall && typeof p.functionCall === "object") {
        const fc = p.functionCall as Record<string, unknown>;
        toolCalls.push({
          index: idx,
          id: `call_gemini_${Date.now()}_${idx}`,
          type: "function",
          function: {
            name: typeof fc.name === "string" ? fc.name : "",
            arguments: JSON.stringify(fc.args ?? {})
          }
        });
      }
    });
    const finishReason =
      typeof first.finishReason === "string" ? first.finishReason : undefined;
    return {
      ...(text ? { text } : {}),
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
      ...(finishReason === "STOP"
        ? {
            done: true,
            finishReason: toolCalls.length > 0 ? "tool_calls" : "stop"
          }
        : {})
    };
  }

  if (api === "openai-responses") {
    const type = payload.type;
    if (
      type === "response.output_text.delta" &&
      typeof payload.delta === "string"
    ) {
      return { text: payload.delta };
    }
    if (
      type === "response.reasoning_summary_text.delta" &&
      typeof payload.delta === "string"
    ) {
      return { reasoning: payload.delta };
    }
    if (type === "response.output_item.added") {
      const item = payload.item as Record<string, unknown> | undefined;
      if (item?.type === "function_call") {
        const index =
          typeof payload.output_index === "number" ? payload.output_index : 0;
        return {
          toolCalls: [
            {
              index,
              id:
                typeof item.call_id === "string"
                  ? item.call_id
                  : `call_${index}`,
              type: "function",
              function: {
                name: typeof item.name === "string" ? item.name : "",
                arguments: ""
              }
            }
          ]
        };
      }
    }
    if (
      type === "response.function_call_arguments.delta" &&
      typeof payload.delta === "string"
    ) {
      const index =
        typeof payload.output_index === "number" ? payload.output_index : 0;
      return {
        toolCalls: [
          {
            index,
            function: { arguments: payload.delta }
          }
        ]
      };
    }
    if (type === "response.completed") {
      return { done: true, finishReason: "stop" };
    }
    return {};
  }

  const choices = payload.choices as Array<Record<string, unknown>> | undefined;
  const choice = choices?.[0];
  if (!choice) return {};
  const delta = choice.delta as Record<string, unknown> | undefined;
  const text = typeof delta?.content === "string" ? delta.content : undefined;
  const reasoning =
    typeof delta?.reasoning_content === "string"
      ? delta.reasoning_content
      : typeof delta?.reasoning === "string"
        ? delta.reasoning
        : undefined;
  const toolCalls = Array.isArray(delta?.tool_calls)
    ? (delta.tool_calls as unknown[])
    : undefined;
  const finishReason =
    typeof choice.finish_reason === "string" ? choice.finish_reason : undefined;

  return {
    ...(text ? { text } : {}),
    ...(reasoning ? { reasoning } : {}),
    ...(toolCalls ? { toolCalls } : {}),
    ...(finishReason ? { finishReason } : {})
  };
}
