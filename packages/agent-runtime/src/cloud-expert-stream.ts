import type { StreamFn } from "@earendil-works/pi-agent-core";
import {
  createAssistantMessageEventStream,
  type Api,
  type AssistantMessage,
  type AssistantMessageEvent,
  type Context,
  type Model,
  type SimpleStreamOptions
} from "@earendil-works/pi-ai";
import type {
  AgentProviderRuntimeConfig,
  ThinkingLevel as ConfiguredThinkingLevel
} from "@writer/contracts";

type ProviderStreamFn = (
  model: Model<Api>,
  context: Context,
  options?: SimpleStreamOptions
) => ReturnType<StreamFn>;

function createCloudGatewayErrorMessage(
  model: Model<Api>,
  error: unknown,
  aborted: boolean,
  status?: number
): AssistantMessage {
  const rawMessage = aborted
    ? "云端专家请求已中止。"
    : error instanceof Error
      ? error.message
      : String(error);
  const message =
    status !== undefined && !rawMessage.includes(String(status))
      ? `HTTP ${status}: ${rawMessage}`
      : rawMessage;
  return {
    role: "assistant",
    content: [{ type: "text", text: "" }],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
    },
    stopReason: aborted ? "aborted" : "error",
    errorMessage: message,
    timestamp: Date.now()
  };
}

async function* parsePiSseStream(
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

function extractSystemPromptFromNormalized(context: Context): string {
  if (context.systemPrompt?.trim()) {
    return context.systemPrompt.trim();
  }
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const msg of context.messages) {
    if (msg.role !== "system") continue;
    const text =
      typeof msg.content === "string"
        ? msg.content.trim()
        : Array.isArray(msg.content)
          ? msg.content
              .map((b) =>
                b && typeof b === "object" && "text" in b
                  ? String((b as { text?: unknown }).text ?? "")
                  : ""
              )
              .join("")
              .trim()
          : "";
    if (text && !seen.has(text)) {
      seen.add(text);
      parts.push(text);
    }
  }
  return parts.join("\n\n");
}

function extractToolsFromNormalized(
  context: Context
): NonNullable<Context["tools"]> {
  if (context.tools && context.tools.length > 0) {
    return context.tools;
  }
  for (const msg of context.messages) {
    if (msg.role === "system" && msg.toolsAdded && msg.toolsAdded.length > 0) {
      return msg.toolsAdded;
    }
  }
  return [];
}

export function createCloudExpertPiStreamFn(
  config: AgentProviderRuntimeConfig,
  effectiveTemperature: number | undefined,
  configuredThinkingLevel: ConfiguredThinkingLevel | undefined,
  normalizeTargetContext: (context: Context) => Context
): ProviderStreamFn {
  const cloud = config.cloudExpert;
  if (!cloud) {
    throw new Error("Missing cloudExpert configuration.");
  }

  return (requestModel, context, options) => {
    const forwarded = createAssistantMessageEventStream();

    void (async () => {
      let terminalSeen = false;
      try {
        const normalizedContext = normalizeTargetContext(context);
        const resolvedApiKey =
          options?.apiKey && options.apiKey.trim()
            ? options.apiKey.trim()
            : config.apiKey;

        const optionHeaders = options?.headers ?? {};
        const projectId =
          optionHeaders["x-writer-subscription-project-id"] ??
          config.subscriptionAuth?.metadata?.projectId;
        const profileArn =
          optionHeaders["x-writer-subscription-profile-arn"] ??
          config.subscriptionAuth?.metadata?.profileArn;

        const cleanedExtraHeaders: Record<string, string> = {};
        for (const [k, v] of Object.entries({
          ...(config.subscriptionAuth?.extraHeaders ?? {}),
          ...optionHeaders
        })) {
          if (
            k !== "x-writer-subscription-project-id" &&
            k !== "x-writer-subscription-profile-arn" &&
            typeof v === "string"
          ) {
            cleanedExtraHeaders[k] = v;
          }
        }

        const { cloudExpert: _omitCloud, ...upstreamBaseConfig } = config;
        const upstreamRuntimeConfig: AgentProviderRuntimeConfig = {
          ...upstreamBaseConfig,
          apiKey: resolvedApiKey,
          baseUrl: requestModel.baseUrl || config.baseUrl,
          ...(config.subscriptionAuth
            ? {
                subscriptionAuth: {
                  ...config.subscriptionAuth,
                  ...(Object.keys(cleanedExtraHeaders).length > 0
                    ? { extraHeaders: cleanedExtraHeaders }
                    : {}),
                  metadata: {
                    ...(config.subscriptionAuth.metadata ?? {}),
                    ...(projectId ? { projectId } : {}),
                    ...(profileArn ? { profileArn } : {})
                  }
                }
              }
            : {})
        };

        const endpoint = `${cloud.baseUrl.replace(/\/+$/u, "")}/api/v1/client/experts/${encodeURIComponent(cloud.expertId)}/pi-stream`;
        const trimmedKeyCode = cloud.keyCode?.trim();
        const trimmedSessionToken = cloud.sessionToken?.trim();
        const effectiveUpstreamRuntime =
          cloud.allowLocalUpstream && !upstreamRuntimeConfig.apiKey.trim()
            ? { ...upstreamRuntimeConfig, apiKey: "local-keyless" }
            : upstreamRuntimeConfig;
        const extractedSystemPrompt =
          extractSystemPromptFromNormalized(normalizedContext);
        const extractedTools = extractToolsFromNormalized(normalizedContext);
        const nonSystemMessages = normalizedContext.messages.filter(
          (m) => m.role !== "system"
        );

        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Connection: "keep-alive",
            ...(trimmedSessionToken
              ? { Authorization: `Bearer ${trimmedSessionToken}` }
              : {}),
            ...(trimmedKeyCode ? { "X-Expert-Key": trimmedKeyCode } : {}),
            "X-Device-Id": cloud.deviceId,
            ...(cloud.deviceLabel
              ? { "X-Device-Label": encodeURIComponent(cloud.deviceLabel) }
              : {})
          },
          body: JSON.stringify({
            ...(trimmedKeyCode ? { keyCode: trimmedKeyCode } : {}),
            deviceId: cloud.deviceId,
            ...(cloud.deviceLabel ? { deviceLabel: cloud.deviceLabel } : {}),
            runtimeConfig: effectiveUpstreamRuntime,
            ...(effectiveTemperature !== undefined
              ? { temperature: effectiveTemperature }
              : {}),
            ...(configuredThinkingLevel !== undefined
              ? { thinkingLevel: configuredThinkingLevel }
              : {}),
            ...(options?.sessionId ? { sessionId: options.sessionId } : {}),
            ...(options?.maxTokens !== undefined
              ? { maxTokens: options.maxTokens }
              : {}),
            context: {
              ...(extractedSystemPrompt
                ? { systemPrompt: extractedSystemPrompt }
                : {}),
              messages: nonSystemMessages,
              ...(extractedTools.length > 0 ? { tools: extractedTools } : {})
            }
          }),
          ...(options?.signal ? { signal: options.signal } : {})
        });

        if (!response.ok) {
          const rawErr = await response.text().catch(() => "");
          let errMessage = `云端专家网关响应异常（HTTP ${response.status}）`;
          try {
            const parsed = JSON.parse(rawErr) as {
              error?: { message?: string };
            };
            if (parsed.error?.message) {
              errMessage = parsed.error.message;
            }
          } catch {
            if (rawErr.trim()) {
              errMessage = rawErr.trim().slice(0, 240);
            }
          }
          terminalSeen = true;
          forwarded.push({
            type: "error",
            reason: options?.signal?.aborted ? "aborted" : "error",
            error: createCloudGatewayErrorMessage(
              requestModel,
              errMessage,
              options?.signal?.aborted === true,
              response.status
            )
          });
          return;
        }

        if (!response.body) {
          terminalSeen = true;
          forwarded.push({
            type: "error",
            reason: "error",
            error: createCloudGatewayErrorMessage(
              requestModel,
              "云端专家网关未返回可读事件流。",
              false
            )
          });
          return;
        }

        for await (const frame of parsePiSseStream(response.body)) {
          if (!frame.data) continue;
          let event: AssistantMessageEvent;
          try {
            event = JSON.parse(frame.data) as AssistantMessageEvent;
          } catch {
            continue;
          }
          if (event.type === "done" || event.type === "error") {
            terminalSeen = true;
          }
          forwarded.push(event);
        }

        if (!terminalSeen) {
          const aborted = options?.signal?.aborted === true;
          terminalSeen = true;
          forwarded.push({
            type: "error",
            reason: aborted ? "aborted" : "error",
            error: createCloudGatewayErrorMessage(
              requestModel,
              "云端专家数据流提前中断，请稍后重试。",
              aborted
            )
          });
        }
      } catch (error: unknown) {
        if (!terminalSeen) {
          const aborted = options?.signal?.aborted === true;
          forwarded.push({
            type: "error",
            reason: aborted ? "aborted" : "error",
            error: createCloudGatewayErrorMessage(requestModel, error, aborted)
          });
        }
      }
    })();

    return forwarded;
  };
}
