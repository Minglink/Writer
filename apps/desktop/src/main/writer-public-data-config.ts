const UNCONFIGURED_PUBLIC_DATA_ORIGIN = "https://writer-public-data.invalid";
const DEFAULT_EXPERT_MARKET_ORIGIN = "https://aisup.lat";

function configuredValue(name: keyof ImportMetaEnv): string {
  const bundledValue = import.meta.env[name];
  if (typeof bundledValue === "string" && bundledValue.trim()) {
    return bundledValue.trim();
  }
  const runtimeValue = process.env[name];
  return typeof runtimeValue === "string" ? runtimeValue.trim() : "";
}

function normalizeBaseUrl(rawValue: string): string {
  if (!rawValue) return UNCONFIGURED_PUBLIC_DATA_ORIGIN;

  let parsed: URL;
  try {
    parsed = new URL(rawValue);
  } catch {
    return UNCONFIGURED_PUBLIC_DATA_ORIGIN;
  }
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    return UNCONFIGURED_PUBLIC_DATA_ORIGIN;
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/u, "")}`;
}

export const WRITER_PUBLIC_DATA_API_BASE_URL = normalizeBaseUrl(
  configuredValue("MAIN_VITE_WRITER_PUBLIC_DATA_API_BASE_URL")
);

export const WRITER_PUBLIC_DATA_API_CONFIGURED =
  WRITER_PUBLIC_DATA_API_BASE_URL !== UNCONFIGURED_PUBLIC_DATA_ORIGIN &&
  configuredValue("MAIN_VITE_WRITER_PUBLIC_DATA_API_KEY") !== "";

export const WRITER_EXPERT_MARKET_BASE_URL = normalizeBaseUrl(
  configuredValue("MAIN_VITE_WRITER_EXPERT_MARKET_BASE_URL") ||
    configuredValue("MAIN_VITE_WRITER_PUBLIC_DATA_API_BASE_URL") ||
    DEFAULT_EXPERT_MARKET_ORIGIN
);

export const WRITER_EXPERT_MARKET_CONFIGURED =
  WRITER_EXPERT_MARKET_BASE_URL !== UNCONFIGURED_PUBLIC_DATA_ORIGIN;

export function deepWritePublicDataUrl(
  fileName: "MODEL.json" | "MODELWRITER.json" | "ALERT.json"
): string {
  return `${WRITER_PUBLIC_DATA_API_BASE_URL}/writer/v1/${fileName}`;
}

export function deepWriteSoftwareTokenUsageUrl(): string {
  return `${WRITER_PUBLIC_DATA_API_BASE_URL}/writer/v1/software-token-usage`;
}

export function deepWritePublicDataHeaders(additional?: HeadersInit): Headers {
  const headers = new Headers(additional);
  const apiKey = configuredValue("MAIN_VITE_WRITER_PUBLIC_DATA_API_KEY");
  if (apiKey) {
    headers.set("Authorization", `Bearer ${apiKey}`);
  }
  return headers;
}
