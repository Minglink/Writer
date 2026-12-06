import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { AppError } from "./errors";

const CAPTCHA_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CAPTCHA_TTL_MS = 5 * 60 * 1000;

export interface CaptchaChallenge {
  readonly captchaToken: string;
  readonly svgDataUrl: string;
  readonly expiresInSeconds: number;
}

export class CaptchaService {
  private readonly consumedNonces = new Map<string, number>();

  constructor(private readonly secretKey: Buffer) {}

  issueChallenge(): CaptchaChallenge {
    this.pruneConsumed();
    const bytes = randomBytes(4);
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += CAPTCHA_ALPHABET[(bytes[i] ?? 0) % CAPTCHA_ALPHABET.length]!;
    }

    const nonce = randomBytes(12).toString("hex");
    const expiresAt = Date.now() + CAPTCHA_TTL_MS;
    const signature = this.sign(nonce, expiresAt, code);
    const captchaToken = `${nonce}.${expiresAt}.${signature}`;
    const svg = renderLiteraryCaptchaSvg(code, bytes);
    const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;

    return {
      captchaToken,
      svgDataUrl,
      expiresInSeconds: Math.floor(CAPTCHA_TTL_MS / 1000)
    };
  }

  assertValid(
    captchaToken: string | undefined,
    captchaAnswer: string | undefined
  ): void {
    this.pruneConsumed();
    if (!captchaToken?.trim() || !captchaAnswer?.trim()) {
      throw new AppError(
        400,
        "captcha_required",
        "请输入右侧图片中的 4 位图形验证码。"
      );
    }

    const parts = captchaToken.trim().split(".");
    if (parts.length !== 3) {
      throw new AppError(
        400,
        "captcha_invalid",
        "图形验证码已失效，请点击图片刷新重试。"
      );
    }
    const [nonce, expiresRaw, providedSig] = parts;
    const expiresAt = Number(expiresRaw);
    if (
      !nonce ||
      !providedSig ||
      !Number.isFinite(expiresAt) ||
      Date.now() > expiresAt
    ) {
      throw new AppError(
        400,
        "captcha_expired",
        "图形验证码已过期，请点击图片刷新后再试。"
      );
    }
    if (this.consumedNonces.has(nonce)) {
      throw new AppError(
        400,
        "captcha_replayed",
        "该验证码已核验过，请刷新获取新验证码。"
      );
    }

    const normalizedAnswer = captchaAnswer
      .trim()
      .toUpperCase()
      .replace(/\s+/gu, "");
    const expectedSig = this.sign(nonce, expiresAt, normalizedAnswer);
    const expectedBuf = Buffer.from(expectedSig, "hex");
    const providedBuf = Buffer.from(providedSig, "hex");

    if (
      expectedBuf.length !== providedBuf.length ||
      !timingSafeEqual(expectedBuf, providedBuf)
    ) {
      this.consumedNonces.set(nonce, expiresAt);
      throw new AppError(
        400,
        "captcha_mismatch",
        "图形验证码输入不正确，已为您刷新验证码。"
      );
    }

    this.consumedNonces.set(nonce, expiresAt);
  }

  private sign(nonce: string, expiresAt: number, code: string): string {
    return createHmac("sha256", this.secretKey)
      .update(`captcha:${nonce}:${expiresAt}:${code}`, "utf8")
      .digest("hex");
  }

  private pruneConsumed(): void {
    const now = Date.now();
    for (const [nonce, exp] of this.consumedNonces) {
      if (exp <= now) this.consumedNonces.delete(nonce);
    }
    while (this.consumedNonces.size > 4_096) {
      const oldest = this.consumedNonces.keys().next().value;
      if (oldest === undefined) break;
      this.consumedNonces.delete(oldest);
    }
  }
}

function renderLiteraryCaptchaSvg(code: string, seed: Buffer): string {
  const s0 = seed[0] ?? 17;
  const s1 = seed[1] ?? 89;
  const s2 = seed[2] ?? 143;
  const s3 = seed[3] ?? 211;

  const charsSvg = Array.from(code)
    .map((ch, idx) => {
      const s = seed[idx] ?? 50;
      const x = 22 + idx * 26 + ((s % 5) - 2);
      const y = 29 + (((s >> 2) % 7) - 3);
      const rot = ((s % 23) - 11).toFixed(1);
      const fill = idx % 2 === 0 ? "#24211c" : "#8f3228";
      return `<text x="${x}" y="${y}" fill="${fill}" font-family="Georgia, 'Times New Roman', monospace" font-size="22" font-weight="700" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="42" viewBox="0 0 128 42">
  <rect width="128" height="42" rx="6" fill="#efe9dc" stroke="#d4cbba" stroke-width="1"/>
  <path d="M8 ${12 + (s0 % 18)} Q 64 ${6 + (s1 % 28)}, 120 ${14 + (s2 % 18)}" fill="none" stroke="#b9ab94" stroke-width="1.2" opacity="0.7"/>
  <path d="M12 ${28 - (s2 % 14)} Q 58 ${34 - (s3 % 20)}, 118 ${18 + (s0 % 16)}" fill="none" stroke="#c89a90" stroke-width="1.1" opacity="0.65"/>
  <circle cx="${18 + (s0 % 90)}" cy="${8 + (s1 % 26)}" r="1.5" fill="#9c8f7a" opacity="0.6"/>
  <circle cx="${24 + (s2 % 85)}" cy="${10 + (s3 % 24)}" r="1.4" fill="#a6382e" opacity="0.45"/>
  ${charsSvg}
</svg>`;
}
