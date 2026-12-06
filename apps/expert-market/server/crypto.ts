import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

const KEY_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export interface EncryptedPayload {
  readonly ciphertext: string;
  readonly iv: string;
  readonly authTag: string;
}

export function resolveMasterKey(rawSecret: string | undefined): Buffer {
  const trimmed = rawSecret?.trim() ?? "";
  if (/^[0-9a-fA-F]{64}$/u.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  if (trimmed.length >= 32) {
    return createHash("sha256").update(trimmed, "utf8").digest();
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "EXPERT_MASTER_KEY must be configured (at least 32 characters or 64 hex chars) in production."
    );
  }
  return createHash("sha256")
    .update("writer-expert-market-dev-only-key", "utf8")
    .digest();
}

export function encryptExpertPrompt(
  plainText: string,
  masterKey: Buffer
): EncryptedPayload {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64")
  };
}

export function decryptExpertPrompt(
  payload: EncryptedPayload,
  masterKey: Buffer
): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    masterKey,
    Buffer.from(payload.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const saltHex = parts[1];
  const expectedHex = parts[2];
  if (!saltHex || !expectedHex) return false;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(expectedHex, "hex");
  const derived = (await scrypt(password, salt, expected.length)) as Buffer;
  return (
    derived.length === expected.length && timingSafeEqual(derived, expected)
  );
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function generateId(prefix: string): string {
  return `${prefix}_${randomBytes(10).toString("hex")}`;
}

export function normalizeKeyCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/gu, "");
}

export function generateLicenseKeyCode(): string {
  const bytes = randomBytes(12);
  let chars = "";
  for (let i = 0; i < 12; i++) {
    const byte = bytes[i] ?? 0;
    chars += KEY_ALPHABET[byte % KEY_ALPHABET.length]!;
  }
  return `WEXP-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function generateRecoveryCode(): string {
  const bytes = randomBytes(16);
  let chars = "";
  for (let i = 0; i < 16; i++) {
    const byte = bytes[i] ?? 0;
    chars += KEY_ALPHABET[byte % KEY_ALPHABET.length]!;
  }
  return `WREC-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}
