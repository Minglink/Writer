import { DEFAULT_LONG_AGENTS_MD } from "@writer/contracts";
import { describe, expect, it } from "vitest";
import {
  canonicalizeMeasureToken,
  checkBodyWriteHardBlocks,
  checkReplacementConservation,
  compileAndGuardHandoff,
  extractBodyConstraintContext,
  extractPovGuardLinesFromCard,
  extractProtectedMeasures,
  lintProseBody,
  verifyPureBareSandboxInput
} from "./index";
import {
  documentExecutor,
  fixtureIndex,
  longChapterBodyFileId,
  longChapterCardFileId,
  longTools,
  resultText
} from "../long-agent-tools.test-support";
import {
  buildShortWorkspaceTools,
  createShortWorkspaceToolSharedState
} from "../short-agent-tools";
import { writingSubagentContext } from "../writing-subagent-context";
import {
  expertSection,
  shortProfile,
  shortWorkspace
} from "../short-agent-tools.test-support";
import { assembleLongChapterEvidence } from "../long-chapter-evidence-assembler";
import {
  createSyntheticLongBook,
  createSyntheticLongCommandExecutor,
  createSyntheticLongProfile,
  createSyntheticRuntimeContext
} from "../long-memory-eval/synthetic-book";

describe("prose hard-gate linter", () => {
  it("produces zero false positives on valid Chinese attributives and idioms", () => {
    const clean = [
      "走廊尽头露出一张苍白的人脸，窗外是静静的河水。",
      "站在门口铁青的他没有说话，盘子里红的很少。",
      "这一局对方毫无作为，反而把底牌先亮了出来。"
    ].join("\n\n");
    const report = lintProseBody(clean);
    expect(report.hardBlocks).toEqual([]);
    expect(report.softNotices).toEqual([]);
  });

  it("catches genuine 的/地/得 misuse, AI clichés, and high em-dash density as soft notices", () => {
    const noisy = [
      "他眼中闪过一丝冷意，心里一沉，空气仿佛凝固。",
      "她疼的厉害，慢慢的走过来，猛的抬头。",
      "走廊里很安静——灯管闪了一下——远处传来脚步声——门锁咔哒响了一声——".repeat(
        10
      )
    ].join("\n\n");
    const report = lintProseBody(noisy);
    expect(report.hardBlocks).toEqual([]);
    const kinds = report.softNotices.map((n) => n.kind);
    expect(kinds).toContain("ai_slop");
    expect(kinds).toContain("de_typo");
    expect(kinds).toContain("em_dash_density");
  });

  it("hard-blocks unbalanced single-paragraph Chinese quotes and meta leaks", () => {
    const bad = "“把账本放下，林默说。\n\n字数统计：2100字";
    const blocks = checkBodyWriteHardBlocks("", bad, false);
    expect(blocks.map((b) => b.kind)).toEqual([
      "unbalanced_quotes",
      "meta_leak"
    ]);
  });

  it("relaxes consecutive '我' paragraph openings in first-person POV mode", () => {
    const fourWo = [
      "我推开铁门。",
      "我摸了摸口袋。",
      "我听见楼上脚步声。",
      "我退回阴影里。"
    ].join("\n\n");
    expect(
      lintProseBody(fourWo, { firstPersonPov: false }).softNotices.some(
        (n) => n.kind === "same_lead_run"
      )
    ).toBe(true);
    expect(
      lintProseBody(fourWo, { firstPersonPov: true }).softNotices.some(
        (n) => n.kind === "same_lead_run"
      )
    ).toBe(false);
  });
});

describe("patch numeric and quantifier conservation guard", () => {
  it("exempts numeric idioms, reduplicated classifiers, figurative phrases, and room codes B1/B2", () => {
    const text =
      "千钧一发之际，他一步步退进B1和B2之间的通道，四周一片漆黑，他深吸一口气，一把抓住扶手，一石二鸟，半斤八两。";
    expect(extractProtectedMeasures(text)).toEqual([]);
  });

  it("normalizes Arabic/Chinese clocks, compound durations, negative temps, and cross-genre currencies", () => {
    expect(canonicalizeMeasureToken("22:35")).toBe("TIME:22:35");
    expect(canonicalizeMeasureToken("二十二点三十五分")).toBe("TIME:22:35");
    expect(canonicalizeMeasureToken("十一点半")).toBe("TIME:11:30");
    expect(canonicalizeMeasureToken("一小时五十五分")).toBe("DUR:115m");
    expect(canonicalizeMeasureToken("1小时55分")).toBe("DUR:115m");
    expect(canonicalizeMeasureToken("半个时辰")).toBe("DUR:60m");
    expect(canonicalizeMeasureToken("60分钟")).toBe("DUR:60m");
    expect(canonicalizeMeasureToken("零下三十度")).toBe("-30度");
    expect(canonicalizeMeasureToken("-30℃")).toBe("-30度");
    expect(canonicalizeMeasureToken("五十两银子")).toBe("50两");
    expect(canonicalizeMeasureToken("三亿两千万灵石")).toBe("320000000灵石");
    expect(canonicalizeMeasureToken("百分之五")).toBe("5%");
    expect(canonicalizeMeasureToken("零八二四")).toBe("CODE:0824");
  });

  it("passes equivalent notation rewrites and blocks silent anchor deletion", () => {
    const equivalent = checkReplacementConservation({
      original_text:
        "表盘停在22:35，室外零下三十度，包里还剩五十两银子和三亿两千万灵石。",
      new_text:
        "表盘停在二十二点三十五分，室外-30℃，包里还剩50两和320000000灵石。"
    });
    expect(equivalent.ok).toBe(true);

    const dropped = checkReplacementConservation({
      original_text: "他眼中闪过一丝冷意，表盘停在22:35，电量只剩5%。",
      new_text: "他垂下眼皮，表盘停在22:35。"
    });
    expect(dropped.ok).toBe(false);
    if (!dropped.ok) {
      expect(dropped.reason).toBe("numeric_conservation_violation");
      expect(dropped.missingMeasures).toEqual(["5%"]);
    }
  });

  it("allows single-family numeric edits under allow_numeric_change while blocking collateral family wipeout", () => {
    const sameFamily = checkReplacementConservation({
      original_text: "电量只剩5%。",
      new_text: "电量只剩4%。",
      allow_numeric_change: true
    });
    expect(sameFamily.ok).toBe(true);

    const collateralWipe = checkReplacementConservation({
      original_text: "表盘停在22:35，电量只剩5%。",
      new_text: "电量只剩4%。",
      allow_numeric_change: true
    });
    expect(collateralWipe.ok).toBe(false);
    if (!collateralWipe.ok) {
      expect(collateralWipe.reason).toBe("collateral_measure_deletion");
      expect(collateralWipe.wipedUnitFamilies).toEqual(["TIME"]);
    }

    const explicitAllow = checkReplacementConservation({
      original_text: "表盘停在22:35，电量只剩5%。",
      new_text: "电量只剩4%。",
      allow_numeric_change: true,
      allowed_removed_measures: ["22:35"]
    });
    expect(explicitAllow.ok).toBe(true);
  });
});

describe("handoff and POV sandbox guards", () => {
  it("extracts native POV guard lines and scrubs pure-bare sandbox leaks longest-first", () => {
    const card = [
      "## 写作上下文",
      "- 视角：陈屿（第三人称有限视角）",
      "- 禁止透露：应急罗盘、罗盘、地下密室密码",
      "- 不能写破：周明远早已调包账本",
      "- 知情边界：仅知晓前院失火"
    ].join("\n");
    const extracted = extractPovGuardLinesFromCard(card);
    expect(extracted.hasPovGuard).toBe(true);
    expect(extracted.guardLines).toHaveLength(4);
    expect(extracted.derivedSecretPhrases).toContain("应急罗盘");

    const audit = verifyPureBareSandboxInput(
      "对手怀疑主角藏了应急罗盘和地下密室密码。",
      extracted.derivedSecretPhrases
    );
    expect(audit.clean).toBe(false);
    expect(audit.sanitizedInput).not.toContain("应急罗盘");
    expect(audit.sanitizedInput).not.toContain("地下密室密码");
  });

  it("compiles inverted-pyramid handoff within <=1,000 chars while preserving mandatory auditor hazards", () => {
    const res = compileAndGuardHandoff(
      {
        chapterNum: 12,
        immediateAnchor: [
          "时间：22:35，地点：B1 阀门间，陈屿手按铁门尚未推开。"
        ],
        hardLedger: Array.from(
          { length: 14 },
          (_, i) =>
            `物资条目${i + 1}：详细记录说明文字用于测试超长裁剪行为与账本保留逻辑。`
        ),
        mustResolve: Array.from(
          { length: 10 },
          (_, i) => `普通待办${i + 1}：下章可顺手交代的次要细节。`
        )
      },
      ["第11章提到的人质王伯必须在本章给出明确下落，严禁悬空。"],
      1_000
    );
    expect(res.withinBudget).toBe(true);
    expect(res.writer1200Safe).toBe(true);
    expect(res.charCount).toBeLessThanOrEqual(1_000);
    expect(res.injectedHazardCount).toBe(1);
    expect(res.handoffMarkdown).toContain("[审稿必圆锁]");
    expect(res.handoffMarkdown).toContain("人质王伯");
  });
});

describe("long and short edit tool body guard integration", () => {
  it("blocks numeric loss and unbalanced quotes on long chapter body while leaving chapter card unblocked", async () => {
    const tools = longTools({
      activeRoot: "draft",
      activeChapterCardId: "chapter_one",
      executor: documentExecutor(fixtureIndex(), {
        [longChapterBodyFileId("chapter_one")]:
          "他眼中闪过一丝冷意，表盘停在22:35，水壶里还剩500ml。",
        [longChapterCardFileId("chapter_one")]: "初始章卡。"
      })
    });
    const read = tools.find((t) => t.name === "read")!;
    const edit = tools.find((t) => t.name === "edit")!;

    await read.execute("read-body", { id: "chapter_one", document: "body" });

    const blockedConservation = resultText(
      await edit.execute("edit-drop-num", {
        id: "chapter_one",
        document: "body",
        replacements: [
          {
            original_text:
              "他眼中闪过一丝冷意，表盘停在22:35，水壶里还剩500ml。",
            new_text: "他垂下眼皮，表盘停在22:35。"
          }
        ]
      })
    );
    expect(blockedConservation).toContain("守恒锁");
    expect(blockedConservation).toContain("500ml");

    const blockedQuote = resultText(
      await edit.execute("edit-bad-quote", {
        id: "chapter_one",
        document: "body",
        replacements: [
          {
            original_text:
              "他眼中闪过一丝冷意，表盘停在22:35，水壶里还剩500ml。",
            new_text: "“走吧，表盘停在二十二点三十五分，水壶还剩500毫升。"
          }
        ]
      })
    );
    expect(blockedQuote).toContain("未在单自然段内成对闭合");

    const okBody = resultText(
      await edit.execute("edit-ok-body", {
        id: "chapter_one",
        document: "body",
        replacements: [
          {
            original_text:
              "他眼中闪过一丝冷意，表盘停在22:35，水壶里还剩500ml。",
            new_text: "他垂下眼皮，表盘停在二十二点三十五分，水壶还剩500毫升。"
          }
        ]
      })
    );
    expect(okBody).toContain("已形成");

    // Non-body document (card) must NOT be blocked by body conservation/quote locks
    await read.execute("read-card", { id: "chapter_one", document: "card" });
    const cardEdit = resultText(
      await edit.execute("edit-card", {
        id: "chapter_one",
        document: "card",
        content: "## 写作上下文\n- 视角：陈屿\n- 禁止透露：地下密室密码",
        overwrite_mode: "replace_all"
      })
    );
    expect(cardEdit).toContain("已形成");
  });

  it("enforces conservation lock on short draft_section body while ignoring state document", async () => {
    const ws = shortWorkspace("draft");
    ws.expertDraft.sections = [
      expertSection(
        "section-1",
        "第一节",
        "门禁锁死在22:35，他口袋里还有50两银子。",
        "时间：22:35，银子：50两。"
      )
    ];
    const tools = buildShortWorkspaceTools({
      workspace: ws,
      profile: shortProfile()
    });
    const read = tools.find((t) => t.name === "read")!;
    const edit = tools.find((t) => t.name === "edit")!;

    await read.execute("short-read-body", {
      kind: "draft_section",
      id: "section-1",
      document: "body"
    });
    const blocked = resultText(
      await edit.execute("short-edit-drop", {
        kind: "draft_section",
        id: "section-1",
        document: "body",
        replacements: [
          {
            original_text: "门禁锁死在22:35，他口袋里还有50两银子。",
            new_text: "门禁锁死在22:35。"
          }
        ]
      })
    );
    expect(blocked).toContain("守恒锁");
    expect(blocked).toContain("50两银子");

    await read.execute("short-read-state", {
      kind: "draft_section",
      id: "section-1",
      document: "state"
    });
    const stateEdit = resultText(
      await edit.execute("short-edit-state", {
        kind: "draft_section",
        id: "section-1",
        document: "state",
        replacements: [
          {
            original_text: "时间：22:35，银子：50两。",
            new_text: "时间：22:35，银子已结清。"
          }
        ]
      })
    );
    expect(stateEdit).not.toContain("守恒锁");
  });

  it("emits a truncation warning gap when checkpoint handoff exceeds HANDOFF_MAX_CHARS (1,200)", async () => {
    const book = createSyntheticLongBook();
    const ch17 = book.index.chapters.find(
      (c) => c.chapterCardId === "chapter_17"
    )!;
    const existing = book.files.get(ch17.handoff.id);
    if (existing) {
      book.files.set(ch17.handoff.id, {
        ...existing,
        content: `${existing.content}\n${"冗长前情流水账。".repeat(200)}`
      });
    }
    const profile = createSyntheticLongProfile();
    const executor = createSyntheticLongCommandExecutor(book);
    const assembled = await assembleLongChapterEvidence({
      runId: "run_handoff_warn",
      sessionId: "session_handoff_warn",
      prompt: "开始起稿第19章",
      thinkingLevel: "off",
      longAgentProfile: profile,
      longCommandExecutor: executor,
      workspaceContext: {
        longWorkspace: createSyntheticRuntimeContext(book, {
          activeRoot: "draft",
          activeChapterCardId: "chapter_19",
          profile
        })
      }
    });
    expect(assembled?.kind).toBe("evidence");
    expect(
      assembled?.gaps.some((gap) => gap.includes("超过 1200 字自动取证上限"))
    ).toBe(true);
  });

  it("blocks POV secret leaks, narrator POV person slips, classical anachronisms, and wrapper headers", () => {
    const constraints = extractBodyConstraintContext({
      cardContent:
        "## 写作上下文\n- 视角：第三人称有限视角（沈砚）\n- 禁止透露：掌柜是当年的铁衣卫统领",
      agentsMd:
        "- 语域：古典/仙侠语域：严锁现代职场黑话与科技出戏词\n- 禁用词：眸光微冷"
    });

    expect(constraints.povMode).toBe("third");
    expect(constraints.strictClassicalRegister).toBe(true);
    expect(constraints.forbiddenPhrases).toContain("掌柜是当年的铁衣卫统领");
    expect(constraints.forbiddenPhrases).toContain("眸光微冷");

    const cleanDialogueWithWoAndNi =
      "沈砚按住刀柄。“我今夜不走，你也不必劝，”他对老掌柜说，“你店里的账还没算清。”";
    expect(
      checkBodyWriteHardBlocks("", cleanDialogueWithWoAndNi, false, constraints)
    ).toEqual([]);

    const secondPersonAndTailLeakDraft = [
      "（正文开始）",
      "沈砚站在茶寮门外。你身形一僵，你侧身躲开追兵的长刀，摔在水泥地上。",
      "（本章正文完）",
      "[状态记录：]"
    ].join("\n\n");
    const secondBlocks = checkBodyWriteHardBlocks(
      "",
      secondPersonAndTailLeakDraft,
      false,
      constraints
    );
    expect(secondBlocks.map((b) => b.kind)).toEqual(
      expect.arrayContaining([
        "meta_leak",
        "pov_person_mismatch",
        "anachronism_leak"
      ])
    );

    const dirtyDraft = [
      "# 第1章 冷雨当铺",
      "【精修正文】",
      "我推开当铺木门。我看见掌柜是当年的铁衣卫统领，肾上腺素飙升，觉得这事不太OK。"
    ].join("\n\n");
    const blocks = checkBodyWriteHardBlocks("", dirtyDraft, false, constraints);
    const kinds = blocks.map((b) => b.kind);
    expect(kinds).toContain("meta_leak");
    expect(kinds).toContain("pov_secret_leak");
    expect(kinds).toContain("pov_person_mismatch");
    expect(kinds).toContain("anachronism_leak");
  });

  it("handles Markdown-bold POV/secret keys, negated POV clauses, 3rd-person idioms, figurative cliché deletion, and create() hard gates", async () => {
    const mdBoldConstraints = extractBodyConstraintContext({
      cardContent: [
        "## 写作上下文",
        "- **视角：** 第三人称有限视角（紧贴沈砚）",
        "- **禁止透露**：不可点破陆青瓷是“暗桩统领”，严禁提前揭晓铜模印鉴的下落"
      ].join("\n"),
      agentsMd: [
        "- **视角**：第三人称有限视角（严禁出现叙述旁白第一人称“我”）",
        "- **禁用词：** 眸光微冷"
      ].join("\n")
    });
    expect(mdBoldConstraints.povMode).toBe("third");
    expect(mdBoldConstraints.forbiddenPhrases).toEqual(
      expect.arrayContaining(["暗桩统领", "铜模印鉴", "眸光微冷"])
    );

    const agentsOnlyNegated = extractBodyConstraintContext({
      agentsMd:
        "- 视角：第三人称有限视角（紧贴主角沈砚，严禁出现叙述旁白第一人称“我”）"
    });
    expect(agentsOnlyNegated.povMode).toBe("third");

    // 3rd-person reciprocal idioms must NOT trigger false-positive 2nd-person narrator blocks
    const validWuxiaIdioms =
      "两人刀光交错，你来我往，杀得难解难分；岸边两派弟子更是你死我活，寸步不让。";
    expect(
      checkBodyWriteHardBlocks("", validWuxiaIdioms, false, mdBoldConstraints)
    ).toEqual([]);

    // Post-comma unquoted 1st-person narrator slips MUST be caught
    const postCommaFirstPersonSlip =
      "夜风吹过芦苇荡，我握紧了刀柄，慢慢退向渡口。沈砚屏住呼吸，我却听见身后脚步声逼近。";
    expect(
      checkBodyWriteHardBlocks(
        "",
        postCommaFirstPersonSlip,
        false,
        mdBoldConstraints
      ).map((b) => b.kind)
    ).toContain("pov_person_mismatch");

    // Figurative AI clichés (一道寒芒 / 死寂一片) must not trip numeric conservation when polished out
    expect(
      checkReplacementConservation({
        original_text:
          "他眼中闪过一道寒芒，屋内死寂一片，怀里还揣着二枚寒玉丹。",
        new_text:
          "他拇指抵开刀镡半寸，屋内只剩炭火噼啪声，怀里还揣着2枚寒玉丹。"
      })
    ).toEqual({ ok: true });

    // Short/Script create(kind="draft_section", content=...) must also enforce hard gates
    const ws = shortWorkspace("draft");
    ws.agentsMd =
      "- 视角：第三人称有限视角（紧贴沈砚，严禁第一人称“我”）\n- 禁止透露：暗桩统领";
    ws.expertDraft.sections = [
      expertSection(
        "sec_1",
        "第1节 茶寮",
        "冷雨夜沈砚推门入座。",
        "碎银剩余3两。"
      )
    ];
    const sharedState = createShortWorkspaceToolSharedState(ws);
    const tools = buildShortWorkspaceTools({
      workspace: ws,
      profile: shortProfile(),
      sharedState
    });
    const createTool = tools.find((t) => t.name === "create")!;

    const dirtyCreate = resultText(
      await createTool.execute("short-create-dirty", {
        kind: "draft_section",
        meta: { title: "第2节 暗渠" },
        content: "【精修正文】\n陆青瓷身为暗桩统领，冷冷看着沈砚。"
      })
    );
    expect(dirtyCreate).toContain("未修改：正文确定性门禁拦截");
    expect(sharedState.expertSectionOrder).toEqual(["sec_1"]);

    // writingSubagentContext must attach sec_1 preceding continuity when delegating creation of new Episode/Section 2
    const subCtx = writingSubagentContext(
      {
        runId: "run_sub",
        sessionId: "sess_sub",
        prompt: "写第2节",
        agentProfile: shortProfile(),
        workspaceContext: { shortWorkspace: ws }
      },
      sharedState
    );
    const augmented = await subCtx.augmentChildTask!(
      {
        id: "short_scene_writer",
        name: "强钩子正文主笔",
        description: "",
        systemPrompt: "",
        enabled: true,
        modelMode: "inherit"
      },
      "请新建并撰写《第2节 暗渠》正文"
    );
    expect(augmented).toContain("前序衔接（第1节 茶寮）");
    expect(augmented).toContain("碎银剩余3两");
  });

  it("prioritizes author redlines after DEFAULT_LONG_AGENTS_MD and scrubs character profile secrets in chapter evidence", async () => {
    const book = createSyntheticLongBook();
    const ch19 = book.index.chapters.find(
      (c) => c.chapterCardId === "chapter_19"
    )!;
    const existingCard = book.files.get(ch19.card.id)!;
    const charName = book.index.characters[0]!.name;
    const firstCharFiles = book.index.characterFiles.find(
      (f) => f.characterId === book.index.characters[0]!.id
    )!;
    const existingProfile = book.files.get(firstCharFiles.coreProfile.id);
    book.files.set(firstCharFiles.coreProfile.id, {
      ref: existingProfile?.ref ?? firstCharFiles.coreProfile,
      content: `姓名：${charName}\n隐藏底牌：真实身份是铁衣卫统领。`
    });
    book.files.set(ch19.card.id, {
      ...existingCard,
      content: [
        "# 第19章 暗渡",
        `- 出场：${charName}`,
        "## 写作上下文",
        "- **视角**：第三人称有限视角",
        "- **禁止透露**：铁衣卫统领"
      ].join("\n")
    });

    const fullAgentsMd = [
      DEFAULT_LONG_AGENTS_MD,
      "",
      "## 作者硬性红线",
      "- 禁用词：眸光微冷、瞳孔地震",
      "- 单章篇幅：每章约 700-1000 字"
    ].join("\n");

    const profile = createSyntheticLongProfile();
    const executor = createSyntheticLongCommandExecutor(book);
    const runtimeCtx = createSyntheticRuntimeContext(book, {
      activeRoot: "draft",
      activeChapterCardId: "chapter_19",
      profile
    });
    const assembled = await assembleLongChapterEvidence({
      runId: "run_redline_scrub",
      sessionId: "sess_redline_scrub",
      prompt: "起稿第19章正文",
      thinkingLevel: "off",
      longAgentProfile: profile,
      longCommandExecutor: executor,
      workspaceContext: {
        longWorkspace: {
          ...runtimeCtx,
          agentsMd: fullAgentsMd
        }
      }
    });
    expect(assembled?.kind).toBe("evidence");
    expect(assembled?.text).toContain("眸光微冷、瞳孔地震");
    expect(assembled?.text).toContain("700-1000 字");
    expect(assembled?.text).not.toContain("3000-5000字最佳");
    expect(assembled?.text).toContain("【未知底牌】");
  });
});
