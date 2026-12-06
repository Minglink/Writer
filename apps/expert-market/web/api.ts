import type { ExpertStreamRunInput } from "../shared/contracts";

const LEGACY_TOKEN_KEY = "writer_expert_market_token";
const USER_TOKEN_KEY = "writer_user_session_token";
const ADMIN_TOKEN_KEY = "writer_webmaster_session_token";

try {
  window.localStorage.removeItem(LEGACY_TOKEN_KEY);
} catch {
  // Ignore private-browsing storage restrictions.
}

export function getStoredToken(): string | null {
  try {
    return (
      window.sessionStorage.getItem(USER_TOKEN_KEY) ??
      window.localStorage.getItem(USER_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null, remember = true): void {
  try {
    window.sessionStorage.removeItem(USER_TOKEN_KEY);
    window.localStorage.removeItem(USER_TOKEN_KEY);
    if (token) {
      if (remember) {
        window.localStorage.setItem(USER_TOKEN_KEY, token);
      } else {
        window.sessionStorage.setItem(USER_TOKEN_KEY, token);
      }
    }
  } catch {
    // Ignore private-browsing storage restrictions.
  }
}

export function getStoredAdminToken(): string | null {
  try {
    return window.sessionStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    }
  } catch {
    // Ignore storage restrictions.
  }
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "include",
    headers,
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {})
  });

  const payload = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new Error(payload.error?.message ?? `请求失败（${response.status}）`);
  }
  return payload.data as T;
}

export async function adminApiFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getStoredAdminToken();
  if (token) {
    headers["X-Webmaster-Token"] = token;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "include",
    headers,
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {})
  });

  const payload = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new Error(payload.error?.message ?? `请求失败（${response.status}）`);
  }
  return payload.data as T;
}

export async function streamSandboxRun(options: {
  expertIdOrSlug: string;
  input: ExpertStreamRunInput;
  signal: AbortSignal;
  onDelta: (delta: { text?: string; reasoning?: string }) => void;
  onError: (message: string) => void;
}): Promise<void> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(
    `/api/v1/experts/${encodeURIComponent(options.expertIdOrSlug)}/sandbox`,
    {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify(options.input),
      signal: options.signal
    }
  );

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(
      errPayload.error?.message ?? `试笔请求失败（HTTP ${response.status}）`
    );
  }

  if (!response.body) {
    throw new Error("未收到流式响应数据。");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let eventType = "message";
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
            dispatchEvent(eventType, dataLines.join("\n"), options);
            dataLines = [];
          }
          eventType = "message";
          continue;
        }
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function dispatchEvent(
  eventType: string,
  rawData: string,
  options: {
    onDelta: (delta: { text?: string; reasoning?: string }) => void;
    onError: (message: string) => void;
  }
): void {
  try {
    const parsed = JSON.parse(rawData) as Record<string, unknown>;
    if (eventType === "delta") {
      options.onDelta({
        ...(typeof parsed.text === "string" ? { text: parsed.text } : {}),
        ...(typeof parsed.reasoning === "string"
          ? { reasoning: parsed.reasoning }
          : {})
      });
    } else if (eventType === "error") {
      options.onError(
        typeof parsed.message === "string" ? parsed.message : "流式生成中断。"
      );
    }
  } catch {
    // Ignore malformed SSE comment/heartbeat frames.
  }
}
