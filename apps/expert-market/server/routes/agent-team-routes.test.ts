import { describe, expect, it } from "vitest";
import {
  AgentTeamMarketplaceSettingsSchema,
  AgentTeamPackageManifestSchema
} from "@writer/contracts";
import {
  CURATED_AGENT_TEAMS,
  countTeamMembers
} from "../curation/teams/curated-teams";
import { buildDownloadableTeamPackageJson } from "./agent-team-routes";

describe("Curated Open-Source Agent Team Plaza", () => {
  it("validates all 18 curated agent teams against Writer AgentTeamMarketplaceSettingsSchema & package manifest", () => {
    expect(CURATED_AGENT_TEAMS).toHaveLength(18);
    const ids = new Set<string>();
    const slugs = new Set<string>();
    const workspaces = new Set<string>();

    for (const item of CURATED_AGENT_TEAMS) {
      expect(ids.has(item.id)).toBe(false);
      expect(slugs.has(item.slug)).toBe(false);
      ids.add(item.id);
      slugs.add(item.slug);
      workspaces.add(item.workspaceType);

      expect(["MIT", "Apache-2.0"]).toContain(item.sourceLicense);
      expect(countTeamMembers(item.team)).toBeGreaterThanOrEqual(4);

      const parsedSettings = AgentTeamMarketplaceSettingsSchema.parse(
        item.team
      );
      expect(parsedSettings.workspaceType).toBe(item.workspaceType);

      const pkg = JSON.parse(buildDownloadableTeamPackageJson(item));
      const parsedPkg = AgentTeamPackageManifestSchema.parse(pkg);
      expect(parsedPkg.team.workspaceType).toBe(item.workspaceType);
      expect(parsedPkg.team.name).toBe(item.title);
    }

    expect(workspaces).toEqual(
      new Set(["long", "short", "script", "mystery", "academic"])
    );
  });
});
