import { afterEach, describe, expect, it, vi } from "vitest";
import { messageCatalogKeys } from "../../../localization/message-catalog";
import { messages } from "./messages";
import {
  loadActiveMessageCatalog,
  preloadOtherMessageCatalogs
} from "./load-messages";
import { i18n, setAppLanguage, t } from "./index";

vi.mock("virtual:writer-locale-resources", async () => ({
  default: Object.fromEntries(
    await Promise.all(
      ["zh-CN", "en-US"].map(async (locale) => {
        const shape = new TextEncoder().encode(
          messageCatalogKeys(messages[locale as "zh-CN" | "en-US"]).join("\n")
        );
        const digest = await crypto.subtle.digest("SHA-256", shape);
        return [
          locale,
          {
            url: `file:///application/locales/${locale}.json`,
            schema: [...new Uint8Array(digest)]
              .map((byte) => byte.toString(16).padStart(2, "0"))
              .join("")
          }
        ];
      })
    )
  )
}));

type Response = { status: number; response: unknown } | "network" | "timeout";
const requests: FakeRequest[] = [];
class FakeRequest {
  url = "";
  status = 0;
  response: unknown;
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  open(_method: string, url: string): void {
    this.url = url;
  }
  send(): void {
    requests.push(this);
  }
  finish(result: Response): void {
    if (result === "network") this.onerror?.();
    else if (result === "timeout") this.ontimeout?.();
    else {
      this.status = result.status;
      this.response = result.response;
    }
    this.onload?.();
  }
}
function startLoad(language: "zh-CN" | "en-US"): Promise<void> {
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
  return loadActiveMessageCatalog(language);
}
function finishRequest(index: number, result: Response): void {
  requests[index]!.finish(result);
}
/** Lets fetch → validate → register settle before assertions. */
async function flushLoadChain(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  requests.length = 0;
  setAppLanguage("zh-CN", "zh-CN");
});

describe("language resource loading", () => {
  it("loads only the active catalog before registration", async () => {
    const register = vi.spyOn(i18n.global, "setLocaleMessage");
    const loading = startLoad("zh-CN");
    expect(requests.map((request) => request.url)).toEqual([
      "file:///application/locales/zh-CN.json"
    ]);
    finishRequest(0, { status: 0, response: messages["zh-CN"] });
    await loading;
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith("zh-CN", messages["zh-CN"]);
    expect(t("foundation.language")).toBe("语言");
  });

  it("preloads the other catalog after mount without waiting", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
    const register = vi.spyOn(i18n.global, "setLocaleMessage");
    preloadOtherMessageCatalogs("zh-CN");
    expect(requests.map((request) => request.url)).toEqual([
      "file:///application/locales/en-US.json"
    ]);
    finishRequest(0, { status: 0, response: messages["en-US"] });
    await flushLoadChain();
    expect(register).toHaveBeenCalledWith("en-US", messages["en-US"]);
    setAppLanguage("en-US", "zh-CN");
    expect(t("foundation.language")).toBe("Language");
  });

  it("only warns when the background catalog fails", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    preloadOtherMessageCatalogs("zh-CN");
    finishRequest(0, "network");
    await flushLoadChain();
    expect(warn).toHaveBeenCalledOnce();
  });

  it.each(["network", "timeout"] as const)(
    "rejects %s failures without registering partial catalogs",
    async (failure) => {
      const register = vi.spyOn(i18n.global, "setLocaleMessage");
      const loading = startLoad("zh-CN");
      const rejected = expect(loading).rejects.toThrow("resources");
      finishRequest(0, failure);
      await rejected;
      expect(register).not.toHaveBeenCalled();
    }
  );

  it.each([{}, [], { foundation: { language: "Language" } }])(
    "rejects malformed or incomplete catalogs before registration: %j",
    async (response) => {
      const register = vi.spyOn(i18n.global, "setLocaleMessage");
      const loading = startLoad("zh-CN");
      const rejected = expect(loading).rejects.toThrow("catalog");
      finishRequest(0, { status: 200, response });
      await rejected;
      expect(register).not.toHaveBeenCalled();
    }
  );
});
