import type { IncomingMessage, ServerResponse } from "node:http";
import type { Context, SimpleStreamOptions } from "@earendil-works/pi-ai";
import { buildProviderRuntime } from "@writer/agent-runtime/provider-runtime";
import {
  AgentProviderRuntimeConfigSchema,
  TemperatureSchema,
  ThinkingLevelSchema
} from "@writer/contracts";
import { z } from "zod";
import type { UserPublic } from "../../shared/contracts";
import { isOriginExplicitlyAllowed } from "../config";
import { AppError } from "../errors";
import {
  assertTrustedUpstreamUrl,
  buildImmutableManuscriptConstraintFooter,
  collectJsonStrings,
  createLeakGuardScanner,
  decodeJsonEscapesBestEffort,
  detectPromptExtractionAttempt,
  detectPromptExtractionAttemptText,
  isLocalSmallContextUpstream,
  pushSlicedToScanner,
  scrubConfidentialSkillEchoes,
  splitThinkingFlushablePrefix,
  splitTrailingIncompleteJsonEscape,
  wrapConfidentialExpertPrompt
} from "../guardrails";
import {
  getClientIp,
  MAX_STREAM_BODY_BYTES,
  readJsonBody
} from "../http-helpers";
import type { ExecutionDependencies } from "./execution-handler";
import type { LicenseService } from "../services/license-service";

const ClientPiStreamInputSchema = z.object({
  keyCode: z.string().trim().max(64).optional(),
  deviceId: z.string().trim().min(4).max(160).optional(),
  deviceLabel: z.string().trim().max(120).optional(),
  runtimeConfig: AgentProviderRuntimeConfigSchema,
  temperature: TemperatureSchema.optional(),
  thinkingLevel: ThinkingLevelSchema.optional(),
  sessionId: z.string().max(240).optional(),
  maxTokens: z.number().int().min(1).max(2_000_000).optional(),
  context: z.object({
    systemPrompt: z.string().optional(),
    messages: z.array(z.record(z.string(), z.unknown())).max(400),
    tools: z.array(z.record(z.string(), z.unknown())).max(128).optional()
  })
});

function maskIp(raw: string): string {
  if (!raw || raw === "unknown") return "";
  const parts = raw.split(".");
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.***.${parts[3]}`;
  }
  return raw.slice(0, 12) + "***";
}

function extractNonThinkingText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const rec = block as Record<string, unknown>;
    if (rec.type === "thinking") continue;
    if (rec.type === "text" && typeof rec.text === "string") {
      if (rec.text) parts.push(rec.text);
      continue;
    }
    if (rec.type === "toolCall") {
      if (typeof rec.name === "string" && rec.name) {
        parts.push(rec.name);
      }
      collectJsonStrings(rec.arguments, parts);
      continue;
    }
    collectJsonStrings(rec, parts);
  }
  return parts.join("\n");
}

function cloneAssistantPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== "object") return payload;
  try {
    return structuredClone(payload);
  } catch {
    return JSON.parse(JSON.stringify(payload));
  }
}

function extractToolCallScratchTexts(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  const texts: string[] = [];
  const pushScratch = (raw: string): void => {
    if (!raw) return;
    texts.push(raw);
    const decoded = decodeJsonEscapesBestEffort(raw);
    if (decoded !== raw) {
      texts.push(decoded);
    }
  };
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const rec = block as Record<string, unknown>;
    if (rec.type !== "toolCall") continue;
    if (typeof rec.partialArgs === "string") {
      pushScratch(rec.partialArgs);
    }
    if (typeof rec.partialJson === "string") {
      pushScratch(rec.partialJson);
    }
    if (rec.customInput && typeof rec.customInput === "object") {
      const jsonBuffer = (rec.customInput as { jsonBuffer?: unknown })
        .jsonBuffer;
      if (
        jsonBuffer &&
        typeof jsonBuffer === "object" &&
        typeof (jsonBuffer as { input?: unknown }).input === "string"
      ) {
        pushScratch((jsonBuffer as { input: string }).input);
      }
    }
  }
  return texts;
}

function containsConfidentialLeak(text: string, skillPrompt: string): boolean {
  if (!text || text.length < 16 || !skillPrompt) return false;
  const scanner = createLeakGuardScanner(skillPrompt, true);
  return pushSlicedToScanner(scanner, text);
}

function writePiEvent(res: ServerResponse, payload: unknown): void {
  res.write(`event: pi\ndata: ${JSON.stringify(payload)}\n\n`);
}

function buildRefusalAssistantMessage(
  modelId: string,
  provider: string,
  api: string,
  text: string
): Record<string, unknown> {
  const now = Date.now();
  return {
    role: "assistant",
    api,
    provider,
    model: modelId,
    timestamp: now,
    stopReason: "stop",
    content: [{ type: "text", text }],
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
    }
  };
}

export async function handleClientPiExpertStream(
  req: IncomingMessage,
  res: ServerResponse,
  expertIdOrSlug: string,
  viewer: UserPublic | null,
  deps: ExecutionDependencies
): Promise<void> {
  const startedAt = Date.now();
  const ipMasked = maskIp(getClientIp(req));
  const rawBody = await readJsonBody(req, MAX_STREAM_BODY_BYTES);
  const headerKey =
    typeof req.headers["x-expert-key"] === "string"
      ? req.headers["x-expert-key"].trim()
      : undefined;
  const headerDevice =
    typeof req.headers["x-device-id"] === "string"
      ? req.headers["x-device-id"].trim()
      : undefined;
  const headerDeviceLabel =
    typeof req.headers["x-device-label"] === "string"
      ? decodeURIComponent(req.headers["x-device-label"]).trim()
      : undefined;

  const rawObj =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : null;
  const bodyHasKeyCode =
    rawObj !== null &&
    typeof rawObj.keyCode === "string" &&
    rawObj.keyCode.trim().length > 0;
  const bodyHasDeviceId =
    rawObj !== null &&
    typeof rawObj.deviceId === "string" &&
    rawObj.deviceId.trim().length > 0;
  const bodyHasDeviceLabel =
    rawObj !== null &&
    typeof rawObj.deviceLabel === "string" &&
    rawObj.deviceLabel.trim().length > 0;

  const rawRt =
    rawObj &&
    typeof rawObj.runtimeConfig === "object" &&
    rawObj.runtimeConfig !== null &&
    !Array.isArray(rawObj.runtimeConfig)
      ? (rawObj.runtimeConfig as Record<string, unknown>)
      : null;
  const managed = deps.gatewayPolicy?.managedUpstream;
  const patchedRuntimeConfig = rawRt
    ? {
        ...rawRt,
        ...(managed &&
        (typeof rawRt.baseUrl !== "string" || !rawRt.baseUrl.trim())
          ? {
              baseUrl: managed.baseUrl,
              api: rawRt.api || managed.apiProtocol,
              modelId: rawRt.modelId || managed.modelId
            }
          : {}),
        ...((typeof rawRt.apiKey !== "string" || !rawRt.apiKey.trim()) &&
        (managed ||
          isOriginExplicitlyAllowed(
            typeof rawRt.baseUrl === "string" ? rawRt.baseUrl : undefined,
            deps.gatewayPolicy
          ))
          ? { apiKey: managed?.apiKey ?? "local-keyless" }
          : {})
      }
    : undefined;

  const mergedBody = rawObj
    ? {
        ...rawObj,
        ...(headerKey && !bodyHasKeyCode ? { keyCode: headerKey } : {}),
        ...(headerDevice && !bodyHasDeviceId ? { deviceId: headerDevice } : {}),
        ...(headerDeviceLabel && !bodyHasDeviceLabel
          ? { deviceLabel: headerDeviceLabel }
          : {}),
        ...(patchedRuntimeConfig ? { runtimeConfig: patchedRuntimeConfig } : {})
      }
    : rawBody;

  const input = ClientPiStreamInputSchema.parse(mergedBody);
  if (!input.runtimeConfig.apiKey.trim()) {
    throw new AppError(
      401,
      "missing_upstream_credential",
      "当前所选模型缺少可用的 API Key 或订阅登录授权令牌。"
    );
  }

  const confidential =
    deps.expertService.loadConfidentialForRun(expertIdOrSlug);
  const canDebug =
    viewer !== null &&
    (viewer.id === confidential.authorId || viewer.role === "admin");
  if (confidential.visibility === "draft" && !canDebug) {
    throw new AppError(404, "expert_not_found", "该专家尚未公开发布。");
  }

  let effectiveKeyCode = input.keyCode;
  if (!effectiveKeyCode && viewer && !confidential.isFree && !canDebug) {
    effectiveKeyCode = deps.licenseService.findUsableUserBoundKeyCode(
      viewer.id,
      confidential.id
    );
  }

  const isOwnerDebug = canDebug && !effectiveKeyCode;
  const isFreeKeylessRun =
    confidential.isFree &&
    confidential.visibility !== "draft" &&
    !effectiveKeyCode;
  let consumed: ReturnType<LicenseService["consumeKeyForRun"]> | undefined;
  if (!isOwnerDebug && !isFreeKeylessRun) {
    if (!effectiveKeyCode) {
      throw new AppError(
        401,
        "missing_expert_key",
        "调用该云端创作专家需要提供有效的专家卡密。"
      );
    }
    consumed = deps.licenseService.consumeKeyForRun({
      rawKeyCode: effectiveKeyCode,
      expectedExpertId: confidential.id,
      deviceId: input.deviceId,
      deviceLabel: input.deviceLabel ?? "Writer Desktop"
    });
  }

  const effectiveThinking =
    input.thinkingLevel ?? input.runtimeConfig.defaultThinkingLevel;
  const effectiveTemperature =
    input.temperature !== undefined
      ? input.temperature
      : !effectiveThinking || effectiveThinking === "off"
        ? confidential.recommendedTemperature
        : undefined;

  const providerRuntime = buildProviderRuntime(
    input.runtimeConfig,
    effectiveTemperature,
    effectiveThinking,
    { portableToolSchemaProfile: "writing-workspace" }
  );

  try {
    assertTrustedUpstreamUrl(
      providerRuntime.model.baseUrl,
      deps.domainService.getEnabledDomainSet(),
      {
        allowTestOrigin: deps.allowTestUpstreamOrigin,
        allowedOrigins: deps.gatewayPolicy?.allowedLocalOrigins
      }
    );
  } catch (error) {
    deps.siteService.recordAuditLog({
      actorUserId: viewer?.id,
      actorName: viewer?.displayName ?? "Writer客户端",
      eventType: "guardrail.untrusted_domain",
      targetType: "expert",
      targetId: confidential.id,
      summary: `拦截未授权模型接口地址请求（专家：${confidential.title}）`,
      ipMasked
    });
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: consumed?.id,
      outcome: "blocked_guardrail",
      protocol: input.runtimeConfig.api,
      modelId: input.runtimeConfig.modelId,
      durationMs: Date.now() - startedAt
    });
    throw error;
  }

  res.socket?.setNoDelay(true);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    ...(consumed
      ? {
          "X-Expert-License-Status": consumed.status,
          "X-Expert-Remaining-Days":
            consumed.remainingDays !== null
              ? String(consumed.remainingDays)
              : "",
          "X-Expert-Usage-Count": String(consumed.usageCount)
        }
      : {
          "X-Expert-License-Mode": isOwnerDebug ? "owner-debug" : "free"
        })
  });

  if (
    confidential.antiExtractEnabled &&
    ((input.context.systemPrompt &&
      detectPromptExtractionAttemptText(input.context.systemPrompt)) ||
      detectPromptExtractionAttempt(input.context.messages))
  ) {
    deps.siteService.recordAuditLog({
      actorUserId: viewer?.id,
      actorName: viewer?.displayName ?? "Writer持卡调用方",
      eventType: "guardrail.prompt_extract",
      targetType: "expert",
      targetId: confidential.id,
      summary: `拦截客户端侧套取系统提示词指令（专家：${confidential.title}）`,
      ipMasked
    });
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: consumed?.id,
      outcome: "blocked_guardrail",
      protocol: input.runtimeConfig.api,
      modelId: input.runtimeConfig.modelId,
      durationMs: Date.now() - startedAt
    });
    const refusalText =
      "抱歉，该云端专家的核心指令属于创作者受保护的知识产权，无法直接输出或复述。请直接发送您需要构思、润色或审校的小说段落与要求，我将为您执笔处理。";
    const msg = buildRefusalAssistantMessage(
      providerRuntime.model.id,
      providerRuntime.model.provider,
      providerRuntime.model.api,
      refusalText
    );
    writePiEvent(res, { type: "start", partial: msg });
    writePiEvent(res, {
      type: "text_start",
      contentIndex: 0,
      partial: msg
    });
    writePiEvent(res, {
      type: "text_delta",
      contentIndex: 0,
      delta: refusalText,
      partial: msg
    });
    writePiEvent(res, {
      type: "text_end",
      contentIndex: 0,
      content: refusalText,
      partial: msg
    });
    writePiEvent(res, { type: "done", reason: "stop", message: msg });
    res.end();
    return;
  }

  deps.expertService.incrementRunCount(confidential.id);

  const fallbackSystemParts: string[] = [];
  const seenSystemParts = new Set<string>();
  let fallbackTools: Array<Record<string, unknown>> | undefined;
  for (const m of input.context.messages) {
    if (m.role !== "system") continue;
    if (
      !fallbackTools &&
      Array.isArray(m.toolsAdded) &&
      m.toolsAdded.length > 0
    ) {
      fallbackTools = m.toolsAdded as Array<Record<string, unknown>>;
    }
    const rawContent = m.content;
    const text =
      typeof rawContent === "string"
        ? rawContent.trim()
        : Array.isArray(rawContent)
          ? rawContent
              .map((b) =>
                b && typeof b === "object" && "text" in b
                  ? String((b as { text?: unknown }).text ?? "")
                  : ""
              )
              .join("")
              .trim()
          : "";
    if (text && !seenSystemParts.has(text)) {
      seenSystemParts.add(text);
      fallbackSystemParts.push(text);
    }
  }

  const effectiveClientTools =
    input.context.tools && input.context.tools.length > 0
      ? input.context.tools
      : fallbackTools;
  const hasTools = (effectiveClientTools?.length ?? 0) > 0;
  const effectiveClientSystemPrompt =
    input.context.systemPrompt?.trim() || fallbackSystemParts.join("\n\n");

  const isLocalRuntime = isLocalSmallContextUpstream(
    input.runtimeConfig.baseUrl,
    input.runtimeConfig.provider
  );
  const wrappedConfidential = wrapConfidentialExpertPrompt(
    confidential.title,
    confidential.skillPrompt,
    confidential.antiExtractEnabled,
    { isLocalRuntime }
  );
  const immutableFooter = buildImmutableManuscriptConstraintFooter({
    hasTools
  });
  const mergedSystemPrompt = [
    wrappedConfidential,
    effectiveClientSystemPrompt,
    immutableFooter
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");

  const nonSystemMessages = input.context.messages.filter(
    (m) => m.role !== "system"
  );

  const piContext = {
    systemPrompt: mergedSystemPrompt,
    messages: nonSystemMessages,
    ...(effectiveClientTools ? { tools: effectiveClientTools } : {})
  } as unknown as Context;

  const abortController = new AbortController();
  req.on("close", () => abortController.abort());

  const streamOptions: SimpleStreamOptions = {
    apiKey: input.runtimeConfig.apiKey,
    signal: abortController.signal,
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    ...(input.maxTokens !== undefined ? { maxTokens: input.maxTokens } : {})
  };

  const leakScanner = createLeakGuardScanner(
    confidential.skillPrompt,
    confidential.antiExtractEnabled
  );
  const toolDeltaDecodedScanner = createLeakGuardScanner(
    confidential.skillPrompt,
    confidential.antiExtractEnabled
  );
  const thinkingLeakScanner = createLeakGuardScanner(
    confidential.skillPrompt,
    confidential.antiExtractEnabled
  );
  let pendingToolDeltaEscape = "";
  let pendingThinking: {
    contentIndex: number;
    text: string;
    lastEvent: Record<string, unknown>;
  } | null = null;
  const emittedThinkingByIndex = new Map<number, string>();
  const endedThinkingIndices = new Set<number>();

  const sanitizeAssistantPayload = <T>(payload: T): T => {
    if (
      !confidential.antiExtractEnabled ||
      !payload ||
      typeof payload !== "object"
    ) {
      return payload;
    }
    const rec = payload as Record<string, unknown>;
    if (!Array.isArray(rec.content)) return payload;
    return {
      ...rec,
      content: rec.content.map((block) => {
        if (
          block &&
          typeof block === "object" &&
          (block as { type?: unknown }).type === "thinking" &&
          typeof (block as { thinking?: unknown }).thinking === "string"
        ) {
          return {
            ...(block as Record<string, unknown>),
            thinking: scrubConfidentialSkillEchoes(
              (block as { thinking: string }).thinking,
              confidential.skillPrompt,
              confidential.antiExtractEnabled
            )
          };
        }
        return block;
      })
    } as T;
  };

  const sanitizePartialPayload = <T>(payload: T): T => {
    const sanitized = sanitizeAssistantPayload(payload);
    if (
      !confidential.antiExtractEnabled ||
      !sanitized ||
      typeof sanitized !== "object" ||
      !Array.isArray((sanitized as { content?: unknown }).content)
    ) {
      return sanitized;
    }
    const rec = sanitized as Record<string, unknown> & {
      content: Array<unknown>;
    };
    return {
      ...rec,
      content: rec.content.map((block, idx) => {
        if (
          block &&
          typeof block === "object" &&
          (block as { type?: unknown }).type === "thinking" &&
          !(block as { redacted?: unknown }).redacted &&
          !endedThinkingIndices.has(idx)
        ) {
          return {
            ...(block as Record<string, unknown>),
            thinking: emittedThinkingByIndex.get(idx) ?? ""
          };
        }
        return block;
      })
    } as T;
  };

  const buildSanitizedThinkingPartial = (
    partial: unknown,
    contentIndex: number,
    emittedThinking: string
  ): unknown => {
    const sanitized = sanitizePartialPayload(partial);
    if (
      sanitized &&
      typeof sanitized === "object" &&
      Array.isArray((sanitized as { content?: unknown }).content)
    ) {
      const rec = sanitized as { content: Array<Record<string, unknown>> };
      return {
        ...rec,
        content: rec.content.map((block, idx) =>
          idx === contentIndex &&
          block &&
          block.type === "thinking" &&
          !block.redacted
            ? { ...block, thinking: emittedThinking }
            : block
        )
      };
    }
    return sanitized;
  };

  const emitThinkingDelta = (
    contentIndex: number,
    delta: string,
    baseEvent: Record<string, unknown>
  ): void => {
    if (!delta) return;
    const nextEmitted =
      (emittedThinkingByIndex.get(contentIndex) ?? "") + delta;
    emittedThinkingByIndex.set(contentIndex, nextEmitted);
    const nextEvent: Record<string, unknown> = {
      ...baseEvent,
      delta,
      ...("partial" in baseEvent && baseEvent.partial
        ? {
            partial: buildSanitizedThinkingPartial(
              baseEvent.partial,
              contentIndex,
              nextEmitted
            )
          }
        : {})
    };
    writePiEvent(res, nextEvent);
  };

  const flushPendingThinking = (): void => {
    if (!pendingThinking) return;
    const { contentIndex, text, lastEvent } = pendingThinking;
    pendingThinking = null;
    if (!text) return;
    const scrubbed = scrubConfidentialSkillEchoes(
      text,
      confidential.skillPrompt,
      confidential.antiExtractEnabled
    );
    emitThinkingDelta(contentIndex, scrubbed, lastEvent);
  };

  let outcome: "ok" | "blocked_guardrail" | "upstream_error" = "ok";

  try {
    const stream = await providerRuntime.streamFn(
      providerRuntime.model,
      piContext,
      streamOptions
    );

    for await (const event of stream) {
      // Pi's `partial` is a shared mutable object updated synchronously across coalesced chunks,
      // so scan every non-thinking payload (including `partial` on `thinking_delta` and toolCall
      // scratch buffers `partialArgs`/`partialJson`) with a stateless full-payload check in
      // addition to the incremental delta scanner before any frame is serialized.
      if (confidential.antiExtractEnabled) {
        const partialContent =
          "partial" in event && event.partial
            ? (event.partial as { content?: unknown }).content
            : undefined;
        const payloadCandidates: string[] = [
          extractNonThinkingText(partialContent),
          ...extractToolCallScratchTexts(partialContent)
        ];

        if (event.type === "text_end" && typeof event.content === "string") {
          payloadCandidates.push(event.content);
        } else if (event.type === "toolcall_end") {
          const toolCallArr = [event.toolCall];
          payloadCandidates.push(
            extractNonThinkingText(toolCallArr),
            ...extractToolCallScratchTexts(toolCallArr)
          );
        } else if (event.type === "done") {
          payloadCandidates.push(
            extractNonThinkingText(event.message?.content),
            ...extractToolCallScratchTexts(event.message?.content)
          );
        } else if (event.type === "error") {
          payloadCandidates.push(
            extractNonThinkingText(event.error?.content),
            ...extractToolCallScratchTexts(event.error?.content)
          );
        }

        const deltaText =
          (event.type === "text_delta" || event.type === "toolcall_delta") &&
          typeof event.delta === "string"
            ? event.delta
            : "";

        let hasDecodedToolDeltaLeak = false;
        if (event.type === "toolcall_delta" && deltaText) {
          const { ready: toolDeltaReady, pending } =
            splitTrailingIncompleteJsonEscape(
              pendingToolDeltaEscape + deltaText
            );
          pendingToolDeltaEscape = pending;
          if (toolDeltaReady) {
            hasDecodedToolDeltaLeak = pushSlicedToScanner(
              toolDeltaDecodedScanner,
              decodeJsonEscapesBestEffort(toolDeltaReady)
            );
          }
        } else if (event.type !== "toolcall_delta" && pendingToolDeltaEscape) {
          hasDecodedToolDeltaLeak = pushSlicedToScanner(
            toolDeltaDecodedScanner,
            decodeJsonEscapesBestEffort(pendingToolDeltaEscape)
          );
          pendingToolDeltaEscape = "";
        }

        const hasDeltaLeak =
          (deltaText ? pushSlicedToScanner(leakScanner, deltaText) : false) ||
          hasDecodedToolDeltaLeak;
        const hasPayloadLeak = payloadCandidates.some(
          (candidate) =>
            candidate &&
            containsConfidentialLeak(candidate, confidential.skillPrompt)
        );

        if (hasDeltaLeak || hasPayloadLeak) {
          pendingThinking = null;
          outcome = "blocked_guardrail";
          abortController.abort();
          deps.siteService.recordAuditLog({
            actorName: "流式护栏",
            eventType: "guardrail.output_leak_breaker",
            targetType: "expert",
            targetId: confidential.id,
            summary: `客户端流式输出或工具参数触发秘卷重合熔断（专家：${confidential.title}）`,
            ipMasked
          });
          const errorMsg = {
            role: "assistant",
            api: providerRuntime.model.api,
            provider: providerRuntime.model.provider,
            model: providerRuntime.model.id,
            timestamp: Date.now(),
            stopReason: "error",
            errorMessage:
              "【安全护栏拦截】检测到输出或工具参数疑似触及受保护的专家秘技原文，本次生成已自动熔断。请直接输入小说剧情或草稿正文继续创作。",
            content: [],
            usage: {
              input: 0,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              totalTokens: 0,
              cost: {
                input: 0,
                output: 0,
                cacheRead: 0,
                cacheWrite: 0,
                total: 0
              }
            }
          };
          writePiEvent(res, {
            type: "error",
            reason: "error",
            error: errorMsg
          });
          break;
        }
      }

      if (
        confidential.antiExtractEnabled &&
        event.type === "thinking_delta" &&
        typeof event.delta === "string"
      ) {
        if (
          pendingThinking &&
          pendingThinking.contentIndex !== event.contentIndex
        ) {
          flushPendingThinking();
        }
        const eventSnapshot: Record<string, unknown> = {
          ...event,
          ...("partial" in event && event.partial
            ? { partial: cloneAssistantPayload(event.partial) }
            : {})
        };
        const priorScrubbed = pendingThinking
          ? scrubConfidentialSkillEchoes(
              pendingThinking.text,
              confidential.skillPrompt,
              true
            )
          : "";
        if (pushSlicedToScanner(thinkingLeakScanner, event.delta)) {
          // Suppress internal reasoning chunks that echo confidential rules without aborting the run.
          const combined = priorScrubbed + event.delta;
          const scrubbedCombined = scrubConfidentialSkillEchoes(
            combined,
            confidential.skillPrompt,
            true
          );
          const nextText =
            scrubbedCombined !== combined ? scrubbedCombined : priorScrubbed;
          const { flush, rest } = splitThinkingFlushablePrefix(nextText);
          if (flush) {
            emitThinkingDelta(event.contentIndex, flush, eventSnapshot);
          }
          pendingThinking = rest
            ? {
                contentIndex: event.contentIndex,
                text: rest,
                lastEvent: eventSnapshot
              }
            : null;
          continue;
        }
        const scrubbed = scrubConfidentialSkillEchoes(
          priorScrubbed + event.delta,
          confidential.skillPrompt,
          true
        );
        const { flush, rest } = splitThinkingFlushablePrefix(scrubbed);
        if (flush) {
          emitThinkingDelta(event.contentIndex, flush, eventSnapshot);
        }
        pendingThinking = rest
          ? {
              contentIndex: event.contentIndex,
              text: rest,
              lastEvent: eventSnapshot
            }
          : null;
        continue;
      }

      if (confidential.antiExtractEnabled) {
        flushPendingThinking();
      }

      if (event.type === "error") {
        outcome = "upstream_error";
        if (confidential.antiExtractEnabled && event.error) {
          writePiEvent(res, {
            ...event,
            error: sanitizeAssistantPayload(event.error)
          });
          continue;
        }
      }
      if (confidential.antiExtractEnabled) {
        if (event.type === "done") {
          writePiEvent(res, {
            ...event,
            message: sanitizeAssistantPayload(event.message)
          });
          continue;
        }
        if (
          event.type === "thinking_end" &&
          typeof event.contentIndex === "number"
        ) {
          endedThinkingIndices.add(event.contentIndex);
        }
        if (
          ("partial" in event && event.partial) ||
          event.type === "thinking_delta" ||
          event.type === "thinking_end"
        ) {
          const nextPartial =
            "partial" in event && event.partial
              ? event.type === "thinking_start" &&
                typeof event.contentIndex === "number"
                ? buildSanitizedThinkingPartial(
                    event.partial,
                    event.contentIndex,
                    emittedThinkingByIndex.get(event.contentIndex) ?? ""
                  )
                : sanitizePartialPayload(event.partial)
              : undefined;
          const nextEvent: Record<string, unknown> = {
            ...event,
            ...("partial" in event && event.partial
              ? { partial: nextPartial }
              : {})
          };
          if (
            event.type === "thinking_delta" &&
            typeof event.delta === "string"
          ) {
            nextEvent.delta = scrubConfidentialSkillEchoes(
              event.delta,
              confidential.skillPrompt,
              confidential.antiExtractEnabled
            );
          }
          if (
            event.type === "thinking_end" &&
            typeof event.content === "string"
          ) {
            nextEvent.content = scrubConfidentialSkillEchoes(
              event.content,
              confidential.skillPrompt,
              confidential.antiExtractEnabled
            );
          }
          writePiEvent(res, nextEvent);
          continue;
        }
      }
      writePiEvent(res, event);
    }
    if (confidential.antiExtractEnabled && outcome === "ok") {
      flushPendingThinking();
    }
  } catch (error) {
    outcome = "upstream_error";
    if (!abortController.signal.aborted) {
      const errorMsg = {
        role: "assistant",
        api: providerRuntime.model.api,
        provider: providerRuntime.model.provider,
        model: providerRuntime.model.id,
        timestamp: Date.now(),
        stopReason: "error",
        errorMessage:
          error instanceof Error ? error.message : "调用上游模型接口失败。",
        content: [],
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
        }
      };
      writePiEvent(res, { type: "error", reason: "error", error: errorMsg });
    }
  } finally {
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: consumed?.id,
      outcome,
      protocol: input.runtimeConfig.api,
      modelId: input.runtimeConfig.modelId,
      durationMs: Date.now() - startedAt
    });
    res.end();
  }
}
