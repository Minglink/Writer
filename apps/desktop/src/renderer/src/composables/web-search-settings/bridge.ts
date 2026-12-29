import type { WebSearchProviderId } from "@writer/contracts/renderer";
import { createScopedTranslator } from "../../i18n";

export const webSearchT = createScopedTranslator(
  "components.webSearchSettings"
);

export interface WebSearchDraft {
  activeProviderId: WebSearchProviderId;
  maxResults: number;
  baseUrl?: string;
  perRunCallLimit: number;
  /** A key typed but not saved yet; blank keeps the saved one. */
  apiKey: string;
  clearKey: boolean;
}

export function webSearchApi() {
  const bridge = window.writer;
  if (!bridge) throw new Error(webSearchT("bridgeNotReady"));
  return bridge.webSearch;
}

type MessageKey = Parameters<typeof webSearchT>[0];

/** A new provider adds its messages and one entry to each table. */
const PROVIDER_LABEL_KEYS: Record<WebSearchProviderId, MessageKey> = {
  writer: "providerWriter",
  deepseek: "providerDeepseek",
  tavily: "providerTavily",
  exa: "providerExa",
  brave: "providerBrave",
  serper: "providerSerper",
  serpapi: "providerSerpapi",
  searchapi: "providerSearchapi",
  bocha: "providerBocha",
  zhipu: "providerZhipu",
  search1api: "providerSearch1api",
  searxng: "providerSearxng"
};
const PROVIDER_NAME_KEYS: Record<WebSearchProviderId, MessageKey> = {
  writer: "providerNameWriter",
  deepseek: "providerNameDeepseek",
  tavily: "providerNameTavily",
  exa: "providerNameExa",
  brave: "providerNameBrave",
  serper: "providerNameSerper",
  serpapi: "providerNameSerpapi",
  searchapi: "providerNameSearchapi",
  bocha: "providerNameBocha",
  zhipu: "providerNameZhipu",
  search1api: "providerNameSearch1api",
  searxng: "providerNameSearxng"
};

/** Full name, as in the provider list. */
export function webSearchProviderLabel(id: WebSearchProviderId): string {
  return webSearchT(PROVIDER_LABEL_KEYS[id]);
}

/** Short name for use inside sentences and button labels. */
export function webSearchProviderName(id: WebSearchProviderId): string {
  return webSearchT(PROVIDER_NAME_KEYS[id]);
}
