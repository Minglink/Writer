# 运行时性能优化（编辑 → 开书 → 冷启动）

## 目标与成功标准

按「先编辑体验、再开书切换、最后冷启动」落地运行时优化，不以体积为目标。成功标准：热路径去掉重复功；长篇打开可测 TTFE；壳上模式专用协调器可延后加载；定向单测与 typecheck 通过。

## 环境

Windows，仓库根目录 Vitest / vue-tsc。基线对照：`test/2026-12-03-release-0.1.9/performance/report.md`（60k 正文短/长输入→首帧 P95 2.10 / 3.10 ms；分栏帧间隔 P95 9.20 / 9.40 ms；进程→FCP 2,041 ms）。本轮未重跑完整 Electron CDP 60k 采样，以热路径单测与代码改动验收。

## 步骤与命令

1. Phase 3：短篇 `stageEditorDraft` 改为 `triggerRef` 就地更新；页脚字数按 section 缓存；长篇 history delta 后跳过全量 watch；`@container`/`cqw` 改为断点属性。
2. Phase 2：TTFE marks；长模块 prefetch；`AgentConversation` lazy；记住 `fileId` 时并行预取正文。
3. Phase 1：短篇 structure / 长&短 conversation 改为 lazy facade；registry 仍 eager。
4. `pnpm exec vitest run` 相关文件；`pnpm exec vue-tsc --noEmit -p apps/desktop/tsconfig.web.json`。

## 结果

| 阶段 | 结果 |
| --- | --- |
| Phase 3 编辑 | 60k 全量 recount 微基准 P95 &lt; 2ms；section 缓存仅重计变更节；长篇 `onCharacterCounted` 跳过重复全扫；断点属性仅在集合变化时写 DOM |
| Phase 2 开书 | `writer.ttfe.*` marks；列表非空/点击时 prefetch `LongWorkspaceModule`；首篇 `readDocument` 可与 index 并行并被 editor 消费 |
| Phase 1 冷启动 | `useLazyShortWorkspaceStructureCoordinator`、`useLazyLong/ShortConversationCoordinator`；空 Writing 仍 sync，短 conversation idle 预热 |
| 验证 | 相关 43 项单测通过；`App.performance.test.ts` 更新为 lazy 符号 |

## 未覆盖与后续

- 未在本轮重采 Electron 60k 打字/分栏帧与冷启动 FCP 绝对值；发版前建议按 `editor-runtime-after.json` 方法复测，并导出 TTFE `open.click→editor.editable` 中位/P95（冷/热 chunk 分列）。
- 预览模式整稿 `serialize()`、Core `getWorkspaceIndex` 瘦身未做。
- 界面截图未跑（本轮无可见布局意图变更以外的功能入口；断点行为与原先 `@container` 等价，窄栏需实机抽查）。
