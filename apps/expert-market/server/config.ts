import {
  UPSTREAM_API_PROTOCOLS,
  type UpstreamApiProtocol
} from "../shared/contracts";

export interface ManagedUpstreamConfig {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly modelId: string;
  readonly apiProtocol: UpstreamApiProtocol;
}

export interface GatewayRuntimePolicy {
  readonly allowedLocalOrigins: ReadonlySet<string>;
  readonly managedUpstream?: ManagedUpstreamConfig | undefined;
}

export function resolveGatewayRuntimePolicyFromEnv(
  env: NodeJS.ProcessEnv = process.env
): GatewayRuntimePolicy {
  const rawOrigins = env.ALLOWED_LOCAL_UPSTREAM_ORIGINS?.trim() ?? "";
  const origins = new Set<string>();
  if (rawOrigins) {
    for (const part of rawOrigins.split(",")) {
      const candidate = part.trim();
      if (!candidate) continue;
      try {
        const parsed = new URL(candidate);
        origins.add(parsed.origin);
      } catch {
        // Ignore malformed entries.
      }
    }
  }

  const managedUrl = env.MANAGED_UPSTREAM_BASE_URL?.trim();
  const managedModel = env.MANAGED_UPSTREAM_MODEL?.trim();
  let managedUpstream: ManagedUpstreamConfig | undefined;
  if (managedUrl && managedModel) {
    try {
      const parsed = new URL(managedUrl);
      origins.add(parsed.origin);
      const rawProto = env.MANAGED_UPSTREAM_API_PROTOCOL?.trim() ?? "";
      const apiProtocol: UpstreamApiProtocol = (
        UPSTREAM_API_PROTOCOLS as readonly string[]
      ).includes(rawProto)
        ? (rawProto as UpstreamApiProtocol)
        : "openai-completions";
      managedUpstream = {
        baseUrl: managedUrl.replace(/\/+$/u, ""),
        apiKey: env.MANAGED_UPSTREAM_API_KEY?.trim() || "local-keyless",
        modelId: managedModel,
        apiProtocol
      };
    } catch {
      // Ignore malformed managed upstream URL.
    }
  }

  return {
    allowedLocalOrigins: origins,
    ...(managedUpstream ? { managedUpstream } : {})
  };
}

export function isOriginExplicitlyAllowed(
  rawUrl: string | undefined,
  policy?: GatewayRuntimePolicy | undefined,
  allowTestOrigin?: string | undefined
): boolean {
  if (!rawUrl) return false;
  try {
    const origin = new URL(rawUrl).origin;
    if (allowTestOrigin && origin === allowTestOrigin) return true;
    return Boolean(policy?.allowedLocalOrigins.has(origin));
  } catch {
    return false;
  }
}
