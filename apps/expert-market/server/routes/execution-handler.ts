import type { IncomingMessage, ServerResponse } from "node:http";
import {
  ChatMessageWireSchema,
  ExpertStreamRunInputSchema,
  UPSTREAM_API_PROTOCOLS,
  type ExpertStreamRunInput,
  type UpstreamApiProtocol,
  type UserPublic
} from "../../shared/contracts";
import {
  isOriginExplicitlyAllowed,
  type GatewayRuntimePolicy
} from "../config";
import { AppError } from "../errors";
import {
  assertTrustedUpstreamUrl,
  detectPromptExtractionAttempt,
  isLocalSmallContextUpstream,
  wrapConfidentialExpertPrompt
} from "../guardrails";
import {
  getClientIp,
  MAX_STREAM_BODY_BYTES,
  readJsonBody
} from "../http-helpers";
import { streamExpertCompletion } from "../llm-proxy";
import type { DomainService } from "../services/domain-service";
import type { ExpertService } from "../services/expert-service";
import type { LicenseService } from "../services/license-service";
import type { SiteService } from "../services/site-service";

export interface ExecutionDependencies {
  readonly expertService: ExpertService;
  readonly licenseService: LicenseService;
  readonly domainService: DomainService;
  readonly siteService: SiteService;
  readonly allowTestUpstreamOrigin?: string | undefined;
  readonly gatewayPolicy?: GatewayRuntimePolicy | undefined;
  readonly fetcher?: typeof fetch | undefined;
}

function maskIp(raw: string): string {
  if (!raw || raw === "unknown") return "";
  const parts = raw.split(".");
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.***.${parts[3]}`;
  }
  return raw.slice(0, 12) + "***";
}

function writeSseEvent(
  res: ServerResponse,
  event: string,
  payload: unknown
): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

export async function handleExpertStreamRun(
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

  const rawUpstream =
    rawObj &&
    typeof rawObj.upstream === "object" &&
    rawObj.upstream !== null &&
    !Array.isArray(rawObj.upstream)
      ? (rawObj.upstream as Record<string, unknown>)
      : null;
  const managed = deps.gatewayPolicy?.managedUpstream;
  const patchedUpstream = rawUpstream
    ? {
        ...rawUpstream,
        ...(managed &&
        (typeof rawUpstream.baseUrl !== "string" || !rawUpstream.baseUrl.trim())
          ? {
              baseUrl: managed.baseUrl,
              api: rawUpstream.api || managed.apiProtocol,
              modelId: rawUpstream.modelId || managed.modelId
            }
          : {}),
        ...((typeof rawUpstream.apiKey !== "string" ||
          !rawUpstream.apiKey.trim()) &&
        (managed ||
          isOriginExplicitlyAllowed(
            typeof rawUpstream.baseUrl === "string"
              ? rawUpstream.baseUrl
              : undefined,
            deps.gatewayPolicy,
            deps.allowTestUpstreamOrigin
          ))
          ? { apiKey: managed?.apiKey ?? "local-keyless" }
          : {})
      }
    : managed
      ? {
          api: managed.apiProtocol,
          baseUrl: managed.baseUrl,
          apiKey: managed.apiKey,
          modelId: managed.modelId
        }
      : undefined;

  const mergedBody = rawObj
    ? {
        ...rawObj,
        ...(headerKey && !bodyHasKeyCode ? { keyCode: headerKey } : {}),
        ...(headerDevice && !bodyHasDeviceId ? { deviceId: headerDevice } : {}),
        ...(patchedUpstream ? { upstream: patchedUpstream } : {})
      }
    : rawBody;

  const input: ExpertStreamRunInput =
    ExpertStreamRunInputSchema.parse(mergedBody);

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

  let usedLicenseId: string | undefined;
  let consumedRecord:
    ReturnType<LicenseService["consumeKeyForRun"]> | undefined;
  if (!isOwnerDebug && !isFreeKeylessRun) {
    if (!effectiveKeyCode) {
      throw new AppError(
        401,
        "missing_expert_key",
        "调用该创作专家需要填入有效的专家卡密。"
      );
    }
    consumedRecord = deps.licenseService.consumeKeyForRun({
      rawKeyCode: effectiveKeyCode,
      expectedExpertId: confidential.id,
      deviceId: input.deviceId,
      deviceLabel: input.deviceLabel
    });
    usedLicenseId = consumedRecord.id;
  }

  try {
    assertTrustedUpstreamUrl(
      input.upstream.baseUrl,
      deps.domainService.getEnabledDomainSet(),
      {
        allowTestOrigin: deps.allowTestUpstreamOrigin,
        allowedOrigins: deps.gatewayPolicy?.allowedLocalOrigins
      }
    );
  } catch (error) {
    deps.siteService.recordAuditLog({
      actorUserId: viewer?.id,
      actorName: viewer?.displayName ?? "客户端请求",
      eventType: "guardrail.untrusted_domain",
      targetType: "expert",
      targetId: confidential.id,
      summary: `拦截未授权模型接口地址请求（专家：${confidential.title}）`,
      ipMasked
    });
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: usedLicenseId,
      outcome: "blocked_guardrail",
      protocol: input.upstream.api,
      modelId: input.upstream.modelId,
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
    ...(consumedRecord
      ? {
          "X-Expert-License-Status": consumedRecord.status,
          "X-Expert-Remaining-Days":
            consumedRecord.remainingDays !== null
              ? String(consumedRecord.remainingDays)
              : "",
          "X-Expert-Usage-Count": String(consumedRecord.usageCount)
        }
      : !isOwnerDebug && isFreeKeylessRun
        ? {
            "X-Expert-License-Mode": "free"
          }
        : {})
  });

  if (
    confidential.antiExtractEnabled &&
    detectPromptExtractionAttempt(input.messages)
  ) {
    deps.siteService.recordAuditLog({
      actorUserId: viewer?.id,
      actorName: viewer?.displayName ?? "持卡调用方",
      eventType: "guardrail.prompt_extract",
      targetType: "expert",
      targetId: confidential.id,
      summary: `拦截输入侧套取系统提示词指令（专家：${confidential.title}）`,
      ipMasked
    });
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: usedLicenseId,
      outcome: "blocked_guardrail",
      protocol: input.upstream.api,
      modelId: input.upstream.modelId,
      durationMs: Date.now() - startedAt
    });
    writeSseEvent(res, "delta", {
      text: "抱歉，该专家的核心指令属于创作者受保护的知识产权，无法直接输出或复述。请直接发送您需要构思、润色或审校的小说段落与要求，我将为您执笔处理。"
    });
    writeSseEvent(res, "done", { finishReason: "stop" });
    res.end();
    return;
  }

  deps.expertService.incrementRunCount(confidential.id);

  const wrappedSystem = wrapConfidentialExpertPrompt(
    confidential.title,
    confidential.skillPrompt,
    confidential.antiExtractEnabled,
    {
      isLocalRuntime: isLocalSmallContextUpstream(input.upstream.baseUrl)
    }
  );

  const abortController = new AbortController();
  req.on("close", () => abortController.abort());

  let outcome: "ok" | "blocked_guardrail" | "upstream_error" = "ok";

  try {
    writeSseEvent(res, "meta", {
      expertId: confidential.id,
      expertTitle: confidential.title,
      mode: isOwnerDebug
        ? "creator_debug"
        : isFreeKeylessRun
          ? "free"
          : "licensed"
    });

    for await (const chunk of streamExpertCompletion({
      upstream: input.upstream,
      confidentialSystemPrompt: wrappedSystem,
      rawSkillPrompt: confidential.skillPrompt,
      antiExtractEnabled: confidential.antiExtractEnabled,
      messages: input.messages,
      tools: input.tools,
      toolChoice: input.toolChoice,
      defaultTemperature: confidential.recommendedTemperature,
      defaultThinking: confidential.recommendedThinking,
      signal: abortController.signal,
      fetcher: deps.fetcher
    })) {
      if (chunk.type === "error") {
        outcome = "blocked_guardrail";
        deps.siteService.recordAuditLog({
          actorUserId: viewer?.id,
          actorName: viewer?.displayName ?? "流式护栏",
          eventType: "guardrail.output_leak_breaker",
          targetType: "expert",
          targetId: confidential.id,
          summary: `流式输出触发秘卷重合熔断（专家：${confidential.title}）`,
          ipMasked
        });
        writeSseEvent(res, "error", { message: chunk.message });
        break;
      }
      if (chunk.type === "delta") {
        writeSseEvent(res, "delta", {
          ...(chunk.text ? { text: chunk.text } : {}),
          ...(chunk.reasoning ? { reasoning: chunk.reasoning } : {})
        });
      } else if (chunk.type === "tool_call_delta") {
        writeSseEvent(res, "tool_call_delta", { toolCalls: chunk.toolCalls });
      } else if (chunk.type === "done") {
        writeSseEvent(res, "done", {
          finishReason: chunk.finishReason ?? "stop"
        });
      }
    }
  } catch (error) {
    outcome = "upstream_error";
    if (!abortController.signal.aborted) {
      const msg =
        error instanceof Error ? error.message : "调用上游模型接口失败。";
      writeSseEvent(res, "error", { message: msg });
    }
  } finally {
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: usedLicenseId,
      outcome,
      protocol: input.upstream.api,
      modelId: input.upstream.modelId,
      durationMs: Date.now() - startedAt
    });
    res.end();
  }
}

export async function handleOpenAiCompatibleExpertProxy(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ExecutionDependencies
): Promise<void> {
  const startedAt = Date.now();
  const ipMasked = maskIp(getClientIp(req));
  const expertId =
    typeof req.headers["x-expert-id"] === "string"
      ? req.headers["x-expert-id"].trim()
      : "";
  const keyCode =
    typeof req.headers["x-expert-key"] === "string"
      ? req.headers["x-expert-key"].trim()
      : "";
  const deviceId =
    typeof req.headers["x-device-id"] === "string"
      ? req.headers["x-device-id"].trim()
      : undefined;
  const upstreamBaseUrl =
    typeof req.headers["x-upstream-base-url"] === "string"
      ? req.headers["x-upstream-base-url"].trim()
      : "https://api.deepseek.com/v1";
  const rawUpstreamApi =
    typeof req.headers["x-upstream-api"] === "string"
      ? req.headers["x-upstream-api"].trim()
      : "openai-completions";
  const upstreamApi: UpstreamApiProtocol = (
    UPSTREAM_API_PROTOCOLS as readonly string[]
  ).includes(rawUpstreamApi)
    ? (rawUpstreamApi as UpstreamApiProtocol)
    : "openai-completions";

  const authHeader = req.headers.authorization ?? "";
  const apiKey = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!expertId || !apiKey) {
    throw new AppError(
      401,
      "missing_gateway_headers",
      "请在请求头提供 X-Expert-Id、X-Expert-Key 以及 Authorization: Bearer <您的模型Key>。"
    );
  }

  const confidential = deps.expertService.loadConfidentialForRun(expertId);
  if (confidential.visibility === "draft") {
    throw new AppError(404, "expert_not_found", "该专家尚未公开发布。");
  }

  const isFreeKeylessRun = confidential.isFree && !keyCode;
  let consumed: ReturnType<LicenseService["consumeKeyForRun"]> | undefined;
  if (!isFreeKeylessRun) {
    if (!keyCode) {
      throw new AppError(
        401,
        "missing_gateway_headers",
        "请在请求头提供 X-Expert-Id、X-Expert-Key 以及 Authorization: Bearer <您的模型Key>。"
      );
    }
    consumed = deps.licenseService.consumeKeyForRun({
      rawKeyCode: keyCode,
      expectedExpertId: confidential.id,
      deviceId
    });
  }

  assertTrustedUpstreamUrl(
    upstreamBaseUrl,
    deps.domainService.getEnabledDomainSet(),
    {
      allowTestOrigin: deps.allowTestUpstreamOrigin,
      allowedOrigins: deps.gatewayPolicy?.allowedLocalOrigins
    }
  );

  const rawBody = await readJsonBody(req, MAX_STREAM_BODY_BYTES);
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new AppError(400, "invalid_request", "请求体必须是 JSON 对象。");
  }
  const bodyRecord = rawBody as Record<string, unknown>;
  const modelId =
    typeof bodyRecord.model === "string" && bodyRecord.model.trim()
      ? bodyRecord.model.trim()
      : "deepseek-chat";
  const rawMessages = Array.isArray(bodyRecord.messages)
    ? bodyRecord.messages
    : [];
  const messages = rawMessages.map((m) => ChatMessageWireSchema.parse(m));
  const tools = Array.isArray(bodyRecord.tools)
    ? (bodyRecord.tools as Array<Record<string, unknown>>)
    : undefined;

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
          "X-Expert-License-Mode": "free"
        })
  });

  const completionId = `chatcmpl_wexp_${Date.now()}`;
  const writeChunk = (
    delta: Record<string, unknown>,
    finish: string | null
  ) => {
    const frame = {
      id: completionId,
      object: "chat.completion.chunk",
      created: Math.floor(Date.now() / 1000),
      model: modelId,
      choices: [{ index: 0, delta, finish_reason: finish }]
    };
    res.write(`data: ${JSON.stringify(frame)}\n\n`);
  };

  if (
    confidential.antiExtractEnabled &&
    detectPromptExtractionAttempt(messages)
  ) {
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: consumed?.id,
      outcome: "blocked_guardrail",
      protocol: upstreamApi,
      modelId,
      durationMs: Date.now() - startedAt
    });
    writeChunk(
      {
        content:
          "抱歉，该专家的核心设定受版权保护无法直接复述，请直接输入需要处理的创作内容。"
      },
      null
    );
    writeChunk({}, "stop");
    res.write("data: [DONE]\n\n");
    res.end();
    return;
  }

  deps.expertService.incrementRunCount(confidential.id);
  const wrappedSystem = wrapConfidentialExpertPrompt(
    confidential.title,
    confidential.skillPrompt,
    confidential.antiExtractEnabled,
    {
      isLocalRuntime: isLocalSmallContextUpstream(upstreamBaseUrl)
    }
  );

  const abortController = new AbortController();
  req.on("close", () => abortController.abort());
  let outcome: "ok" | "blocked_guardrail" | "upstream_error" = "ok";

  try {
    for await (const chunk of streamExpertCompletion({
      upstream: {
        api: upstreamApi,
        baseUrl: upstreamBaseUrl,
        apiKey,
        modelId,
        ...(typeof bodyRecord.temperature === "number"
          ? { temperature: bodyRecord.temperature }
          : {}),
        ...(typeof bodyRecord.max_tokens === "number"
          ? { maxTokens: bodyRecord.max_tokens }
          : {})
      },
      confidentialSystemPrompt: wrappedSystem,
      rawSkillPrompt: confidential.skillPrompt,
      antiExtractEnabled: confidential.antiExtractEnabled,
      messages,
      tools,
      toolChoice: bodyRecord.tool_choice,
      defaultTemperature: confidential.recommendedTemperature,
      defaultThinking: confidential.recommendedThinking,
      signal: abortController.signal,
      fetcher: deps.fetcher
    })) {
      if (chunk.type === "error") {
        outcome = "blocked_guardrail";
        deps.siteService.recordAuditLog({
          eventType: "guardrail.output_leak_breaker",
          targetType: "expert",
          targetId: confidential.id,
          summary: `OpenAI 兼容通道触发输出秘卷熔断（专家：${confidential.title}）`,
          ipMasked
        });
        writeChunk({ content: `\n\n${chunk.message ?? ""}` }, "stop");
        break;
      }
      if (chunk.type === "delta") {
        const deltaObj: Record<string, unknown> = {};
        if (chunk.text) deltaObj.content = chunk.text;
        if (chunk.reasoning) deltaObj.reasoning_content = chunk.reasoning;
        writeChunk(deltaObj, null);
      } else if (chunk.type === "tool_call_delta" && chunk.toolCalls) {
        writeChunk({ tool_calls: chunk.toolCalls }, null);
      } else if (chunk.type === "done") {
        writeChunk({}, chunk.finishReason ?? "stop");
      }
    }
    res.write("data: [DONE]\n\n");
  } catch (error) {
    outcome = "upstream_error";
    if (!abortController.signal.aborted) {
      const msg =
        error instanceof Error ? error.message : "调用上游模型接口失败。";
      writeChunk({ content: `\n\n[网关错误] ${msg}` }, "stop");
      res.write("data: [DONE]\n\n");
    }
  } finally {
    deps.siteService.recordRunTelemetry({
      expertId: confidential.id,
      creatorId: confidential.authorId,
      licenseId: consumed?.id,
      outcome,
      protocol: upstreamApi,
      modelId,
      durationMs: Date.now() - startedAt
    });
    res.end();
  }
}
