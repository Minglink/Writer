import { afterEach, describe, expect, it, vi } from "vitest";
import { WRITER_PROJECT_LINKS } from "@writer/contracts/renderer";
import { locale, setAppLanguage } from "../i18n";
import { getProjectLinkItems, openProjectLink } from "../utils/projectLinks";
import appIconSource from "./AppIcon.vue?raw";
import chatAssistantHomeSource from "../features/chat-assistant/ChatAssistantHome.vue?raw";
import conversationMessageListSource from "./ConversationMessageList.vue?raw";
import generalSettingsPanelSource from "./GeneralSettingsPanel.vue?raw";
import projectLinksStripSource from "./ProjectLinksStrip.vue?raw";
import settingsPageSource from "./SettingsPage.vue?raw";
import sidebarProfileMenuSource from "./SidebarProfileMenu.vue?raw";
import versionUpdateDialogSource from "./VersionUpdateDialog.vue?raw";
import windowHelpDialogSource from "./WindowHelpDialog.vue?raw";
import windowMenuBarSource from "./WindowMenuBar.vue?raw";

const originalLocale = locale.value;

afterEach(() => {
  locale.value = originalLocale;
  vi.unstubAllGlobals();
});

describe("Project promo links", () => {
  it("exports valid HTTPS project and community URLs from contracts", () => {
    for (const url of [
      WRITER_PROJECT_LINKS.githubUrl,
      WRITER_PROJECT_LINKS.releasesUrl,
      WRITER_PROJECT_LINKS.issuesUrl,
      WRITER_PROJECT_LINKS.forumUrl
    ]) {
      const parsed = new URL(url);
      expect(parsed.protocol).toBe("https:");
    }
    expect(WRITER_PROJECT_LINKS.githubDisplay).toBe(
      "github.com/Minglink/Writer"
    );
    expect(WRITER_PROJECT_LINKS.forumDisplay).toBe("openorigin.link");
    expect(appIconSource).toContain("name === 'github'");
  });

  it("localizes primary and secondary link items across zh-CN and en-US", () => {
    setAppLanguage("zh-CN", "en-US");
    const zhPrimary = getProjectLinkItems(false);
    expect(zhPrimary.map((item) => item.id)).toEqual(["github", "forum"]);
    expect(zhPrimary[0]?.label).toBe("GitHub 项目主页");
    expect(zhPrimary[1]?.label).toBe("AI 技术交流论坛");
    expect(getProjectLinkItems(true).map((item) => item.id)).toEqual([
      "github",
      "forum",
      "releases",
      "issues"
    ]);

    setAppLanguage("en-US", "zh-CN");
    const enPrimary = getProjectLinkItems(false);
    expect(enPrimary[0]?.label).toBe("GitHub repository");
    expect(enPrimary[1]?.label).toBe("AI Tech Forum");
  });

  it("opens links safely in a new external context", () => {
    const openSpy = vi.fn();
    vi.stubGlobal("window", { open: openSpy });
    openProjectLink("https://example.test/project");
    expect(openSpy).toHaveBeenCalledWith(
      "https://example.test/project",
      "_blank",
      "noopener,noreferrer"
    );
  });

  it("wires clickable project links across workspace, settings, dialogs, and menu bar", () => {
    expect(projectLinksStripSource).toContain('target="_blank"');
    expect(projectLinksStripSource).toContain('rel="noopener noreferrer"');
    expect(sidebarProfileMenuSource).toContain('class="account-promo-links"');
    expect(sidebarProfileMenuSource).toContain("menuPromoLinks");
    expect(windowHelpDialogSource).toContain("<ProjectLinksStrip");
    expect(windowHelpDialogSource).not.toContain("@keydown.tab.prevent");
    expect(settingsPageSource).toContain("<ProjectLinksStrip");
    expect(generalSettingsPanelSource).toContain('t("projectAndCommunity")');
    expect(versionUpdateDialogSource).toContain("<ProjectLinksStrip");
    expect(conversationMessageListSource).toContain("<ProjectLinksStrip");
    expect(chatAssistantHomeSource).toContain("<ProjectLinksStrip");
    expect(windowMenuBarSource).toContain("project:github");
    expect(windowMenuBarSource).toContain("project:forum");
    expect(windowMenuBarSource).toContain("openProjectLink");
  });
});
