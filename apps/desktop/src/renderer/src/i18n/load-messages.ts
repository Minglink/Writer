import { messageCatalogKeys } from "../../../localization/message-catalog";
import resources from "virtual:writer-locale-resources";
import type { AppLocale } from "../../../localization/locale";
import type { MessageSchema } from "./messages";
import { registerMessageCatalog } from "./index";

/** XHR supports packaged file:// assets as well as the Vite development server. */
function readCatalog(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("GET", url);
    request.responseType = "json";
    request.timeout = 15_000;
    request.onload = () => {
      if (
        (request.status === 0 || request.status === 200) &&
        request.response &&
        typeof request.response === "object"
      ) {
        resolve(request.response);
      } else
        reject(
          new Error("The application language resources could not be read.")
        );
    };
    request.onerror = () =>
      reject(
        new Error("The application language resources could not be loaded.")
      );
    request.ontimeout = () =>
      reject(
        new Error("Loading the application language resources timed out.")
      );
    request.send();
  });
}

async function loadCatalog(language: AppLocale): Promise<MessageSchema> {
  const resource = resources[language]!;
  const messages = await readCatalog(resource.url);
  const shape = new TextEncoder().encode(
    messageCatalogKeys(messages).join("\n")
  );
  const digest = await crypto.subtle.digest("SHA-256", shape);
  const schema = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  if (schema !== resource.schema) {
    throw new Error("The application language catalog is incomplete.");
  }
  return messages as MessageSchema;
}

/**
 * Loads only the active language, so mounting does not wait for catalogs the
 * first screen never renders. A failure rejects, so the caller can show the
 * startup failure instead of mounting with partial strings.
 */
export async function loadActiveMessageCatalog(
  language: AppLocale
): Promise<void> {
  registerMessageCatalog(language, await loadCatalog(language));
}

/**
 * Loads the remaining language after mount, so a later switch has its catalog
 * ready instead of flashing the fallback. The active one already succeeded,
 * so these files read fine; a failure only warns and a switch falls back.
 */
export function preloadOtherMessageCatalogs(active: AppLocale): void {
  for (const [language] of Object.entries(resources) as [
    AppLocale,
    unknown
  ][]) {
    if (language === active) continue;
    void loadCatalog(language)
      .then((messages) => registerMessageCatalog(language, messages))
      .catch((error: unknown) => {
        console.warn("Other language catalog preload failed.", error);
      });
  }
}
