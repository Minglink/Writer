import { compileClientRender } from "../../../../test-utils/vueClientRender.mjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  h,
  nextTick,
  ref,
  ssrContextKey
} from "vue";
import {
  AGENT_TEAM_PROFILE_NAME_MAX_LENGTH,
  AgentTeamCatalogSnapshotSchema,
  AgentTeamProfileCreateInputSchema,
  AgentTeamProfileSaveInputSchema,
  DEFAULT_LONG_AGENT_TEAM_SETTINGS,
  STARTER_LONG_AI_WRITING_TEAM_ID,
  defaultBuiltinSubagentSettings,
  withAgentTeamEnabled,
  type AgentTeamCatalogSnapshot,
  type AgentTeamProfileCreateInput,
  type AgentTeamProfileSaveInput,
  type AgentTeamProfileSetEnabledInput
} from "@writer/contracts";
import {
  AgentTeamProfileSchema,
  DEFAULT_ACADEMIC_AGENT_TEAM_SETTINGS,
  DEFAULT_MYSTERY_AGENT_TEAM_SETTINGS,
  STARTER_WRITING_AGENT_TEAM_PROFILES
} from "../../../../../../../packages/contracts/src/index";
import MarketplacePage from "../MarketplacePage.vue";
import ExpertMarketPanel from "./ExpertMarketPanel.vue";
import ExpertMarketTeamPresetsView from "./ExpertMarketTeamPresetsView.vue";
import {
  GENRE_TEAM_PRESETS,
  findInstalledPresetTeam,
  isPresetTeamEnabled,
  resolveUniquePresetTeamName
} from "./genreTeamPresets";

const { toastSuccess, toastInfo, toastError } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastInfo: vi.fn(),
  toastError: vi.fn()
}));

vi.mock("vue-i18n", async () => {
  const { ref: vueRef } = await import("vue");
  return {
    useI18n: () => ({ locale: vueRef("zh-CN") })
  };
});

vi.mock("../../ui-feedback", () => ({
  uiMessage: {
    success: toastSuccess,
    info: toastInfo,
    error: toastError
  }
}));

vi.mock("../AppIcon.vue", () => ({
  default: defineComponent({ render: () => h("svg") })
}));

vi.mock("../PopupSelect.vue", () => ({
  default: defineComponent({ render: () => h("button") })
}));

vi.mock("./ExpertMarketTeamPresetsView.vue", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("./ExpertMarketTeamPresetsView.vue")>();
  return {
    default: Object.assign({}, mod.default, {
      render: compileClientRender(
        new URL("./ExpertMarketTeamPresetsView.vue", import.meta.url)
      )
    })
  };
});

vi.mock("./ExpertMarketPanel.vue", async (importOriginal) => {
  const mod = await importOriginal<typeof import("./ExpertMarketPanel.vue")>();
  return {
    default: Object.assign({}, mod.default, {
      render: compileClientRender(
        new URL("./ExpertMarketPanel.vue", import.meta.url)
      )
    })
  };
});

const CompiledMarketplacePage = Object.assign({}, MarketplacePage, {
  render: compileClientRender(
    new URL("../MarketplacePage.vue", import.meta.url)
  )
});

class TestNode {
  parent: TestNode | null = null;
  children: TestNode[] = [];
  props: Record<string, unknown> = {};
  text = "";
  value = "";
  checked = false;
  style = { display: "" };
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
  constructor(readonly tag: string) {}
}

function removeTestNode(node: TestNode): void {
  if (node.parent) {
    const idx = node.parent.children.indexOf(node);
    if (idx >= 0) node.parent.children.splice(idx, 1);
    node.parent = null;
  }
}

function nodeText(node: TestNode): string {
  if (node.tag === "#text") return node.text;
  if (node.tag === "#comment") return "";
  return node.children.map(nodeText).join("");
}

function findAll(
  parent: TestNode,
  match: (node: TestNode) => boolean
): TestNode[] {
  const out: TestNode[] = [];
  for (const child of parent.children) {
    if (match(child)) out.push(child);
    out.push(...findAll(child, match));
  }
  return out;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function createDefaultCatalog(): AgentTeamCatalogSnapshot {
  return AgentTeamCatalogSnapshotSchema.parse({
    enabledTeamIds: {
      short: "team_starter_ai_writing_short",
      script: "team_starter_ai_writing_script",
      long: "team_starter_ai_writing_long"
    },
    builtinSubagents: defaultBuiltinSubagentSettings(),
    teams: [
      ...structuredClone(STARTER_WRITING_AGENT_TEAM_PROFILES),
      {
        id: "team_default_academic",
        name: "默认学术团队",
        workspaceType: "academic",
        settings: structuredClone(DEFAULT_ACADEMIC_AGENT_TEAM_SETTINGS)
      },
      {
        id: "team_default_mystery",
        name: "默认剧本杀团队",
        workspaceType: "mystery",
        settings: structuredClone(DEFAULT_MYSTERY_AGENT_TEAM_SETTINGS)
      }
    ]
  });
}

describe("genreTeamPresets", () => {
  it("provides 9 complete, strictly schema-valid team presets across all 5 workspaces with explicit runtime boundaries", () => {
    expect(GENRE_TEAM_PRESETS).toHaveLength(9);

    const countsByWorkspace: Record<string, number> = {};
    const presetIds = new Set<string>();
    const presetNames = new Set<string>();

    const builtinIds = new Set<string>([
      ...STARTER_WRITING_AGENT_TEAM_PROFILES.flatMap((p) =>
        p.settings.teams[0]!.subagents.map((s) => s.id)
      ),
      ...DEFAULT_LONG_AGENT_TEAM_SETTINGS.teams[0]!.subagents.map((s) => s.id),
      ...DEFAULT_ACADEMIC_AGENT_TEAM_SETTINGS.teams[0]!.subagents.map(
        (s) => s.id
      ),
      ...DEFAULT_MYSTERY_AGENT_TEAM_SETTINGS.teams[0]!.subagents.map(
        (s) => s.id
      )
    ]);

    for (const preset of GENRE_TEAM_PRESETS) {
      expect(presetIds.has(preset.id)).toBe(false);
      presetIds.add(preset.id);

      const normalizedTeamName = preset.profile.name.toLocaleLowerCase();
      expect(presetNames.has(normalizedTeamName)).toBe(false);
      presetNames.add(normalizedTeamName);

      const parsedProfile = AgentTeamProfileSchema.parse(preset.profile);
      expect(parsedProfile.workspaceType).toBe(preset.workspaceType);

      const parsedSaveInput = AgentTeamProfileSaveInputSchema.parse({
        teamId: preset.profile.id,
        settings: preset.profile.settings
      });
      expect(parsedSaveInput.settings.workspaceType).toBe(preset.workspaceType);

      countsByWorkspace[preset.workspaceType] =
        (countsByWorkspace[preset.workspaceType] ?? 0) + 1;

      const subagents = preset.profile.settings.teams[0]?.subagents ?? [];
      expect(subagents.length).toBeGreaterThanOrEqual(4);
      expect(subagents.length).toBeLessThanOrEqual(5);
      expect(preset.workflowSteps).toHaveLength(subagents.length);

      const memberIds = new Set<string>();
      const memberNames = new Set<string>();
      for (const [idx, member] of subagents.entries()) {
        expect(member.enabled).toBe(true);
        expect(memberIds.has(member.id)).toBe(false);
        expect(builtinIds.has(member.id)).toBe(false);
        memberIds.add(member.id);

        const normName = member.name.toLocaleLowerCase();
        expect(memberNames.has(normName)).toBe(false);
        memberNames.add(normName);

        expect(member.systemPrompt).toContain("【运行与交接硬性边界】");
        expect(preset.workflowSteps[idx]?.subagentId).toBe(member.id);
        expect(preset.workflowSteps[idx]?.agentMode).toBe(member.agentMode);
      }
    }

    expect(countsByWorkspace).toEqual({
      long: 4,
      short: 2,
      script: 1,
      academic: 1,
      mystery: 1
    });
  });

  it("enforces pure-bare and pure-read isolation modes on designated blind-actor and auditor roles", () => {
    const suspense = GENRE_TEAM_PRESETS.find(
      (p) => p.id === "team_preset_long_suspense_infinite"
    )!;
    const suspenseSubs = suspense.profile.settings.teams[0]!.subagents;
    expect(
      suspenseSubs.find((s) => s.name === "对手/NPC纯盲演演员")?.agentMode
    ).toBe("pure-bare");
    expect(
      suspenseSubs.find((s) => s.name === "逻辑漏洞与认知穿帮审校官")?.agentMode
    ).toBe("pure-read");

    const academic = GENRE_TEAM_PRESETS.find(
      (p) => p.id === "team_preset_academic_rigorous"
    )!;
    const acadSubs = academic.profile.settings.teams[0]!.subagents;
    expect(acadSubs.find((s) => s.name === "论证结构审稿人")?.agentMode).toBe(
      "pure-read"
    );
    expect(acadSubs.find((s) => s.name === "引用与术语核查员")?.agentMode).toBe(
      "pure-read"
    );

    const mystery = GENRE_TEAM_PRESETS.find(
      (p) => p.id === "team_preset_mystery_multipov_lock"
    )!;
    const mysSubs = mystery.profile.settings.teams[0]!.subagents;
    expect(
      mysSubs.find((s) => s.name === "纯盲演公测推土机玩家")?.agentMode
    ).toBe("pure-bare");
    expect(
      mysSubs.find((s) => s.name === "线索卡与复盘手册审校官")?.agentMode
    ).toBe("pure-read");
  });

  it("detects installed presets accurately without mistaking starter/default teams and resolves unique (2) names safely", () => {
    const catalog = createDefaultCatalog();
    for (const preset of GENRE_TEAM_PRESETS) {
      expect(findInstalledPresetTeam(catalog, preset)).toBeNull();
    }

    const xuanhuan = GENRE_TEAM_PRESETS[0]!;
    // Simulate a cross-workspace team occupying the exact preset name
    catalog.teams.push({
      id: "team_custom_short_same_name",
      name: xuanhuan.profile.name,
      workspaceType: "short",
      settings: structuredClone(
        STARTER_WRITING_AGENT_TEAM_PROFILES[0]!.settings
      ) as never
    });
    expect(findInstalledPresetTeam(catalog, xuanhuan)).toBeNull();

    // Simulate an untouched default-initialized shell in the SAME workspace with colliding name (e.g. interrupted create)
    catalog.teams.push({
      id: "team_orphan_default_shell",
      name: "悬疑诡秘/无限流盲演推演团",
      workspaceType: "long",
      settings: structuredClone(DEFAULT_LONG_AGENT_TEAM_SETTINGS)
    });
    const suspense = GENRE_TEAM_PRESETS.find(
      (p) => p.id === "team_preset_long_suspense_infinite"
    )!;
    expect(findInstalledPresetTeam(catalog, suspense)).toBeNull();
    expect(resolveUniquePresetTeamName(catalog, suspense.profile.name)).toBe(
      "悬疑诡秘/无限流盲演推演团 (2)"
    );

    const uniqueName = resolveUniquePresetTeamName(
      catalog,
      xuanhuan.profile.name
    );
    expect(uniqueName).toBe(`${xuanhuan.profile.name} (2)`);

    // Install preset under suffixed name (2)
    const installedCopy = AgentTeamProfileSchema.parse({
      ...structuredClone(xuanhuan.profile),
      id: "team_installed_xuanhuan_2",
      name: uniqueName
    });
    catalog.teams.push(installedCopy);

    const detected = findInstalledPresetTeam(catalog, xuanhuan);
    expect(detected?.id).toBe("team_installed_xuanhuan_2");
    expect(isPresetTeamEnabled(catalog, detected)).toBe(false);

    catalog.enabledTeamIds.long = "team_installed_xuanhuan_2";
    expect(isPresetTeamEnabled(catalog, detected)).toBe(true);

    // Boundary check: 80-char max name still appends suffix within schema limit
    const maxLenName = "A".repeat(AGENT_TEAM_PROFILE_NAME_MAX_LENGTH);
    catalog.teams.push({
      ...structuredClone(xuanhuan.profile),
      id: "team_max_len",
      name: maxLenName
    });
    const suffixedMax = resolveUniquePresetTeamName(catalog, maxLenName);
    expect(suffixedMax.length).toBeLessThanOrEqual(
      AGENT_TEAM_PROFILE_NAME_MAX_LENGTH
    );
    expect(suffixedMax.endsWith(" (2)")).toBe(true);
    expect(() =>
      AgentTeamProfileCreateInputSchema.parse({
        name: suffixedMax,
        workspaceType: "long"
      })
    ).not.toThrow();
  });

  it("mounts MarketplacePage -> ExpertMarketPanel -> ExpertMarketTeamPresetsView, filters workspaces, inspects roles, and installs/toggles presets non-destructively", async () => {
    void ExpertMarketPanel;
    void ExpertMarketTeamPresetsView;

    let liveCatalog = createDefaultCatalog();
    // Occupy "男频玄幻/升级爽文团" in short workspace to verify (2) collision handling in UI flow
    liveCatalog.teams.push({
      id: "team_short_occupied",
      name: "男频玄幻/升级爽文团",
      workspaceType: "short",
      settings: structuredClone(
        STARTER_WRITING_AGENT_TEAM_PROFILES[0]!.settings
      ) as never
    });

    let seq = 1;
    const createSpy = vi.fn(async (input: AgentTeamProfileCreateInput) => {
      const parsed = AgentTeamProfileCreateInputSchema.parse(input);
      const id = `team_created_${seq++}`;
      const fallbackSettings =
        parsed.workspaceType === "long"
          ? structuredClone(DEFAULT_LONG_AGENT_TEAM_SETTINGS)
          : parsed.workspaceType === "academic"
            ? structuredClone(DEFAULT_ACADEMIC_AGENT_TEAM_SETTINGS)
            : parsed.workspaceType === "mystery"
              ? structuredClone(DEFAULT_MYSTERY_AGENT_TEAM_SETTINGS)
              : structuredClone(
                  STARTER_WRITING_AGENT_TEAM_PROFILES.find(
                    (p) => p.workspaceType === parsed.workspaceType
                  )!.settings
                );
      liveCatalog = AgentTeamCatalogSnapshotSchema.parse({
        ...structuredClone(liveCatalog),
        teams: [
          ...structuredClone(liveCatalog.teams),
          {
            id,
            name: parsed.name,
            workspaceType: parsed.workspaceType,
            settings: fallbackSettings
          }
        ]
      });
      return liveCatalog;
    });
    const saveSpy = vi.fn(async (input: AgentTeamProfileSaveInput) => {
      const parsed = AgentTeamProfileSaveInputSchema.parse(input);
      const next = structuredClone(liveCatalog);
      const target = next.teams.find((t) => t.id === parsed.teamId)!;
      target.settings = parsed.settings as never;
      liveCatalog = AgentTeamCatalogSnapshotSchema.parse(next);
      return liveCatalog;
    });
    const setEnabledSpy = vi.fn(
      async (input: AgentTeamProfileSetEnabledInput) => {
        const next = structuredClone(liveCatalog);
        const target = next.teams.find((t) => t.id === input.teamId)!;
        next.enabledTeamIds = withAgentTeamEnabled(
          next.enabledTeamIds,
          target,
          input.enabled
        );
        liveCatalog = AgentTeamCatalogSnapshotSchema.parse(next);
        return liveCatalog;
      }
    );

    vi.stubGlobal("document", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal("window", {
      writer: {
        expertMarket: {
          snapshot: vi.fn(async () => ({
            configured: true,
            connected: true,
            portalUrl: "https://market.example.test",
            allowLocalUpstream: true,
            latencyMs: 12,
            siteTitle: "作家 · 专家市场",
            announcementText: "",
            account: { authenticated: false, user: null, expiresAt: null },
            favoriteExpertIds: [],
            myExperts: [],
            activeExpert: null,
            vaultItems: [],
            items: []
          }))
        },
        agentTeams: {
          list: vi.fn(async () => liveCatalog),
          create: createSpy,
          save: saveSpy,
          setEnabled: setEnabledSpy
        }
      }
    });

    const teleportBody = new TestNode("body");
    const root = new TestNode("root");
    const renderer = createRenderer<TestNode, TestNode>({
      patchProp: (node, key, _prev, value) => {
        node.props[key] = value;
      },
      insert(node, parent, anchor) {
        removeTestNode(node);
        node.parent = parent;
        parent.children.splice(
          anchor ? parent.children.indexOf(anchor) : parent.children.length,
          0,
          node
        );
      },
      remove: removeTestNode,
      createElement: (tag) => new TestNode(tag),
      createText: (text) => {
        const n = new TestNode("#text");
        n.text = text;
        return n;
      },
      createComment: () => new TestNode("#comment"),
      setText: (node, text) => {
        node.text = text;
      },
      setElementText: (node, text) => {
        node.children = [];
        const child = new TestNode("#text");
        child.text = text;
        child.parent = node;
        node.children.push(child);
      },
      parentNode: (node) => node.parent,
      nextSibling: (node) =>
        node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
      querySelector: () => teleportBody
    });

    const catalogRef = ref<AgentTeamCatalogSnapshot | null>(liveCatalog);
    const catalogEvents: AgentTeamCatalogSnapshot[] = [];
    const app = renderer.createApp({
      render: () =>
        h(CompiledMarketplacePage, {
          initialTab: "teams",
          catalog: catalogRef.value,
          onCatalogChange: (next: AgentTeamCatalogSnapshot) => {
            catalogEvents.push(next);
            catalogRef.value = next;
          }
        })
    });
    app.provide(ssrContextKey, { modules: new Set() });
    app.mount(root);
    await nextTick();
    await nextTick();

    // Verify initialTab="teams" rendered all 9 preset cards immediately
    const allCards = () =>
      findAll(
        root,
        (n) =>
          typeof n.props.class === "string" &&
          n.props.class.includes("em-team-card") &&
          !n.props.class.includes("em-team-card-top")
      );
    expect(allCards()).toHaveLength(9);

    // Filter by "剧本杀" -> 1 card
    const mysteryPill = findAll(
      root,
      (n) => n.tag === "button" && nodeText(n).includes("剧本杀")
    )[0]!;
    await (mysteryPill.props.onClick as () => void)();
    await nextTick();
    expect(allCards()).toHaveLength(1);
    expect(nodeText(allCards()[0]!)).toContain("剧本杀多视角锁本团");

    // Open role detail drawer -> teleports into teleportBody
    const inspectBtn = findAll(
      allCards()[0]!,
      (n) => n.tag === "button" && nodeText(n).includes("查看成员分工")
    )[0]!;
    await (inspectBtn.props.onClick as () => void)();
    await nextTick();
    expect(nodeText(teleportBody)).toContain("纯盲演公测推土机玩家");
    expect(nodeText(teleportBody)).toContain("纯盲演隔离");

    // Reset back to "全部"
    const allPill = findAll(
      root,
      (n) =>
        n.tag === "button" &&
        typeof n.props.class === "string" &&
        n.props.class.includes("em-team-pill") &&
        nodeText(n).includes("全部")
    )[0]!;
    await (allPill.props.onClick as () => void)();
    await nextTick();
    expect(allCards()).toHaveLength(9);

    // Click "一键安装并启用" on first card ("男频玄幻/升级爽文团") -> resolves " (2)" collision without touching starter team
    const firstCard = allCards()[0]!;
    const installEnableBtn = findAll(
      firstCard,
      (n) => n.tag === "button" && nodeText(n).includes("一键安装并启用")
    )[0]!;
    await (installEnableBtn.props.onClick as () => Promise<void>)();
    await nextTick();

    expect(createSpy).toHaveBeenCalledWith({
      name: "男频玄幻/升级爽文团 (2)",
      workspaceType: "long"
    });
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(setEnabledSpy).toHaveBeenCalledWith({
      teamId: "team_created_1",
      enabled: true
    });
    expect(catalogEvents.length).toBeGreaterThanOrEqual(1);
    expect(toastSuccess).toHaveBeenCalled();

    // Starter long team remains untouched
    const starterLong = liveCatalog.teams.find(
      (t) => t.id === STARTER_LONG_AI_WRITING_TEAM_ID
    )!;
    expect(starterLong.name).toBe("通用写文团·长篇");
    expect(
      starterLong.settings.teams[0]!.subagents.every((s) => s.enabled)
    ).toBe(true);

    // First card now shows "已启用" toggle button; clicking toggles to "已安装 · 立即启用"
    expect(nodeText(allCards()[0]!)).toContain("已启用");
    const toggleBtn = findAll(
      allCards()[0]!,
      (n) => n.tag === "button" && nodeText(n).includes("已启用")
    )[0]!;
    await (toggleBtn.props.onClick as () => Promise<void>)();
    await nextTick();
    expect(nodeText(allCards()[0]!)).toContain("已安装 · 立即启用");

    app.unmount();
  });

  it("defaults to skills tab, switches via tab click / ArrowRight / dynamic initialTab, rolls back partial create on save failure, and extracts IPC ErrorPayload messages", async () => {
    let liveCatalog = createDefaultCatalog();
    let failNextCreate = true;
    let failNextSave = true;
    let createSeq = 1;
    const createSpy = vi.fn(async (input: AgentTeamProfileCreateInput) => {
      if (failNextCreate) {
        failNextCreate = false;
        // Real preload invokeCommand throws a plain ErrorPayload object (not instanceof Error)
        const ipcPayloadError: unknown = {
          code: "agent_teams.command_failed",
          message: "磁盘忙碌，请重试",
          retryable: true
        };
        throw ipcPayloadError;
      }
      liveCatalog = AgentTeamCatalogSnapshotSchema.parse({
        ...structuredClone(liveCatalog),
        teams: [
          ...structuredClone(liveCatalog.teams),
          {
            id: `team_only_${createSeq++}`,
            name: input.name,
            workspaceType: input.workspaceType,
            settings: structuredClone(DEFAULT_ACADEMIC_AGENT_TEAM_SETTINGS)
          }
        ]
      });
      return liveCatalog;
    });
    const deleteSpy = vi.fn(async (input: { teamId: string }) => {
      liveCatalog = AgentTeamCatalogSnapshotSchema.parse({
        ...structuredClone(liveCatalog),
        teams: structuredClone(liveCatalog.teams).filter(
          (t) => t.id !== input.teamId
        )
      });
      return liveCatalog;
    });
    const saveSpy = vi.fn(async (input: AgentTeamProfileSaveInput) => {
      if (failNextSave) {
        failNextSave = false;
        const ipcSaveError: unknown = {
          code: "agent_teams.save_failed",
          message: "配置写入失败，已自动回滚",
          retryable: true
        };
        throw ipcSaveError;
      }
      const next = structuredClone(liveCatalog);
      next.teams.find((t) => t.id === input.teamId)!.settings =
        input.settings as never;
      liveCatalog = AgentTeamCatalogSnapshotSchema.parse(next);
      return liveCatalog;
    });
    const setEnabledSpy = vi.fn();

    vi.stubGlobal("document", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      getElementById: vi.fn(() => null)
    });
    vi.stubGlobal("window", {
      writer: {
        expertMarket: {
          snapshot: vi.fn(async () => ({
            configured: true,
            connected: true,
            portalUrl: "https://market.example.test",
            allowLocalUpstream: true,
            latencyMs: 9,
            siteTitle: "作家 · 专家市场",
            announcementText: "",
            account: { authenticated: false, user: null, expiresAt: null },
            favoriteExpertIds: [],
            myExperts: [],
            activeExpert: null,
            vaultItems: [],
            items: []
          }))
        },
        agentTeams: {
          list: vi.fn(async () => liveCatalog),
          create: createSpy,
          delete: deleteSpy,
          save: saveSpy,
          setEnabled: setEnabledSpy
        }
      }
    });

    const teleportBody = new TestNode("body");
    const root = new TestNode("root");
    const renderer = createRenderer<TestNode, TestNode>({
      patchProp: (node, key, _prev, value) => {
        node.props[key] = value;
      },
      insert(node, parent, anchor) {
        removeTestNode(node);
        node.parent = parent;
        parent.children.splice(
          anchor ? parent.children.indexOf(anchor) : parent.children.length,
          0,
          node
        );
      },
      remove: removeTestNode,
      createElement: (tag) => new TestNode(tag),
      createText: (text) => {
        const n = new TestNode("#text");
        n.text = text;
        return n;
      },
      createComment: () => new TestNode("#comment"),
      setText: (node, text) => {
        node.text = text;
      },
      setElementText: (node, text) => {
        node.children = [];
        const child = new TestNode("#text");
        child.text = text;
        child.parent = node;
        node.children.push(child);
      },
      parentNode: (node) => node.parent,
      nextSibling: (node) =>
        node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
      querySelector: () => teleportBody
    });

    const tabProp = ref<"skills" | "teams" | undefined>(undefined);
    const catalogEvents: AgentTeamCatalogSnapshot[] = [];
    const app = renderer.createApp({
      render: () =>
        h(CompiledMarketplacePage, {
          initialTab: tabProp.value,
          onCatalogChange: (next: AgentTeamCatalogSnapshot) => {
            catalogEvents.push(next);
          }
        })
    });
    app.provide(ssrContextKey, { modules: new Set() });
    app.mount(root);
    await nextTick();
    await nextTick();

    // Default tab is "skills": no preset cards rendered and NO spurious catalogChange emitted on mount
    const presetCards = () =>
      findAll(
        root,
        (n) =>
          typeof n.props.class === "string" &&
          n.props.class.includes("em-team-card") &&
          !n.props.class.includes("em-team-card-top")
      );
    expect(presetCards()).toHaveLength(0);
    expect(catalogEvents).toHaveLength(0);

    // Keyboard ArrowRight on tablist switches to "teams"
    const tablist = findAll(
      root,
      (n) => n.tag === "nav" && n.props.role === "tablist"
    )[0]!;
    (tablist.props.onKeydown as (e: Partial<KeyboardEvent>) => void)({
      key: "ArrowRight",
      preventDefault: vi.fn()
    });
    await nextTick();
    await nextTick();
    expect(presetCards()).toHaveLength(9);

    // Reactive initialTab change back to "skills" and then "teams" works without remounting
    tabProp.value = "skills";
    await nextTick();
    expect(presetCards()).toHaveLength(0);
    tabProp.value = "teams";
    await nextTick();
    expect(presetCards()).toHaveLength(9);

    // Filter to "学术论文" -> 1 card ("严谨学术论文协作团")
    const acadPill = findAll(
      root,
      (n) => n.tag === "button" && nodeText(n).includes("学术论文")
    )[0]!;
    await (acadPill.props.onClick as () => void)();
    await nextTick();
    expect(presetCards()).toHaveLength(1);

    // 1st attempt: create rejects with plain IPC ErrorPayload -> extracts message (NOT "云端服务暂未连通")
    const installOnlyBtn = () =>
      findAll(
        presetCards()[0]!,
        (n) => n.tag === "button" && nodeText(n).includes("仅安装到我的团队")
      )[0]!;
    await (installOnlyBtn().props.onClick as () => Promise<void>)();
    await nextTick();
    expect(toastError).toHaveBeenCalledWith("磁盘忙碌，请重试");
    expect(installOnlyBtn().props.disabled).toBe(false);

    // 2nd attempt: create succeeds ("team_only_1"), save rejects -> rolls back via delete("team_only_1") so no orphan shell remains
    await (installOnlyBtn().props.onClick as () => Promise<void>)();
    await nextTick();
    expect(deleteSpy).toHaveBeenCalledWith({ teamId: "team_only_1" });
    expect(
      liveCatalog.teams.find((t) => t.id === "team_only_1")
    ).toBeUndefined();
    expect(toastError).toHaveBeenCalledWith("配置写入失败，已自动回滚");

    // 3rd attempt: succeeds cleanly -> creates + saves WITHOUT calling setEnabled
    await (installOnlyBtn().props.onClick as () => Promise<void>)();
    await nextTick();
    expect(saveSpy).toHaveBeenCalledTimes(2);
    expect(setEnabledSpy).not.toHaveBeenCalled();
    expect(catalogEvents).toHaveLength(1);
    expect(nodeText(presetCards()[0]!)).toContain("已安装 · 立即启用");

    app.unmount();
  });
});
