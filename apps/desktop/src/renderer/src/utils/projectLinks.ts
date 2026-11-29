import { WRITER_PROJECT_LINKS } from "@writer/contracts/renderer";
import { createScopedTranslator } from "../i18n";
import type { IconName } from "../types/workspace";

const t = createScopedTranslator("foundation");

export interface ProjectLinkItem {
  id: "github" | "forum" | "releases" | "issues";
  label: string;
  shortLabel: string;
  hint: string;
  url: string;
  displayUrl: string;
  icon: IconName;
  primary: boolean;
}

export function getProjectLinkItems(
  includeSecondary = false
): ProjectLinkItem[] {
  const items: ProjectLinkItem[] = [
    {
      id: "github",
      label: t("projectGithub"),
      shortLabel: t("starOnGithub"),
      hint: t("projectGithubHint"),
      url: WRITER_PROJECT_LINKS.githubUrl,
      displayUrl: WRITER_PROJECT_LINKS.githubDisplay,
      icon: "github",
      primary: true
    },
    {
      id: "forum",
      label: t("projectForum"),
      shortLabel: t("projectForum"),
      hint: t("projectForumHint"),
      url: WRITER_PROJECT_LINKS.forumUrl,
      displayUrl: WRITER_PROJECT_LINKS.forumDisplay,
      icon: "globe",
      primary: true
    }
  ];
  if (includeSecondary) {
    items.push(
      {
        id: "releases",
        label: t("projectReleases"),
        shortLabel: t("projectReleases"),
        hint: t("projectReleasesIssuesHint"),
        url: WRITER_PROJECT_LINKS.releasesUrl,
        displayUrl: `${WRITER_PROJECT_LINKS.githubDisplay}/releases`,
        icon: "download",
        primary: false
      },
      {
        id: "issues",
        label: t("projectIssues"),
        shortLabel: t("projectIssues"),
        hint: t("projectReleasesIssuesHint"),
        url: WRITER_PROJECT_LINKS.issuesUrl,
        displayUrl: `${WRITER_PROJECT_LINKS.githubDisplay}/issues`,
        icon: "message",
        primary: false
      }
    );
  }
  return items;
}

export function openProjectLink(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}
