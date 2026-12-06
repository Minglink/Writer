import { Buffer } from "node:buffer";
import { tmpdir } from "node:os";

export type IpcHandler = (
  event: { sender: unknown },
  ...args: unknown[]
) => unknown | Promise<unknown>;

export interface SecureStorageBackend {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

const ipcHandlers = new Map<string, IpcHandler>();
const defaultWebContents = { id: "e2e-web-contents" };
let activeSender: unknown = defaultWebContents;

const defaultSafeStorage: SecureStorageBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) =>
    Buffer.from(`ENC:${Buffer.from(value, "utf8").toString("hex")}`, "utf8"),
  decryptString: (value: Buffer) => {
    const raw = value.toString("utf8");
    if (!raw.startsWith("ENC:")) {
      throw new Error("Invalid ENC ciphertext");
    }
    return Buffer.from(raw.slice(4), "hex").toString("utf8");
  }
};

let activeSafeStorage: SecureStorageBackend = defaultSafeStorage;

export const ipcMain = {
  handle(channel: string, handler: IpcHandler): void {
    ipcHandlers.set(channel, handler);
  },
  removeHandler(channel: string): void {
    ipcHandlers.delete(channel);
  }
};

export const ipcRenderer = {
  async invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    const handler = ipcHandlers.get(channel);
    if (!handler) {
      throw new Error(`No IPC handler registered for channel: ${channel}`);
    }
    return handler({ sender: activeSender }, ...args);
  }
};

export const safeStorage: SecureStorageBackend = {
  isEncryptionAvailable: () => activeSafeStorage.isEncryptionAvailable(),
  encryptString: (value: string) => activeSafeStorage.encryptString(value),
  decryptString: (value: Buffer) => activeSafeStorage.decryptString(value)
};

export const net = {
  fetch: (input: string | URL | Request, init?: RequestInit) =>
    globalThis.fetch(input, init)
};

export const app = {
  getPath: (_name: string) => tmpdir(),
  getLocale: () => "zh-CN"
};

export function setStubSender(sender: unknown): void {
  activeSender = sender;
}

export function getDefaultStubWebContents(): unknown {
  return defaultWebContents;
}

export function setStubSafeStorage(backend: SecureStorageBackend): void {
  activeSafeStorage = backend;
}

export function invokeIpcWithSender(
  channel: string,
  sender: unknown,
  ...args: unknown[]
): Promise<unknown> {
  const handler = ipcHandlers.get(channel);
  if (!handler) {
    throw new Error(`No IPC handler registered for channel: ${channel}`);
  }
  return Promise.resolve(handler({ sender }, ...args));
}

export function resetElectronStub(): void {
  ipcHandlers.clear();
  activeSender = defaultWebContents;
  activeSafeStorage = defaultSafeStorage;
}
