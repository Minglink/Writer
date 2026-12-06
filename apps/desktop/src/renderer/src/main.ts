import { installZodErrorMap } from "@writer/contracts/renderer";
import { installNativeTextContextMenu } from "./composables/nativeTextContextMenu";
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { i18n, locale, setAppLanguage } from "./i18n";
import {
  loadActiveMessageCatalog,
  preloadOtherMessageCatalogs
} from "./i18n/load-messages";
import StartupFailure from "./i18n/StartupFailure.vue";
import { initializeAppLanguage } from "./i18n/bootstrap";
import "./styles.css";

installZodErrorMap();

const platform = /Mac|Macintosh/.test(navigator.userAgent) ? "darwin" : "other";
document.documentElement.dataset.platform = platform;

if (window.writer?.textContextMenu) {
  const dispose = installNativeTextContextMenu(window.writer.textContextMenu);
  import.meta.hot?.dispose(dispose);
}

async function mountApplication(): Promise<void> {
  setAppLanguage("auto", navigator.language);
  const app = createApp(App).use(createPinia()).use(i18n);
  // Start fetching the async shell chunk now so it streams while settings
  // and the language catalog load, instead of after them.
  void import("./WorkspaceShell.vue").catch((error: unknown) => {
    console.error("Workspace shell preload failed.", error);
  });
  const guessedLanguage = locale.value;
  const catalogReady = loadActiveMessageCatalog(guessedLanguage);
  try {
    await initializeAppLanguage(
      window.writer?.generalSettings,
      navigator.language,
      document.documentElement
    );
    const language = locale.value;
    if (language !== guessedLanguage) {
      await loadActiveMessageCatalog(language);
    }
    await catalogReady;
    app.mount("#app");
    preloadOtherMessageCatalogs(language);
  } catch (error) {
    console.error("Application language initialization failed.", error);
    createApp(StartupFailure).use(i18n).mount("#app");
  }
}

void mountApplication();
