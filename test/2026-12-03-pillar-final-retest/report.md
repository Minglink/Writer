# Writer v0.1.8 按书隔离与总纲修订最终复验

## 总体结论

**需修 P0 后发布。** 两项原始复现路径均通过。补测确认人物剧场还有两条串写路径。无人物卡的目标书沿用上一作品的角色。沉淀读盘期间切书会把新选中作品的舞台写入原目标书。

## 环境和方法

Windows 已安装 Writer 0.1.8.0。EXE 和 `app.asar` 的文件时间均为 2026-12-03 05:20:50（UTC+8），资源 SHA-256 为 `2BE0BF66B7D1A7A21E7B01D6B0F8AAEB594E7CB76938417A9EEF74683E9D4CCA`。使用隔离配置和合成长篇，人物剧场由本机受控模型返回对白并记录请求。截图为安装版暖炭深色、UI 16px、CDP 内容区 1000×680。验收同时核对模型请求、界面状态、文件内容和 SHA-256。[机器可读证据](evidence.json) · [05:02:32 复现基线](../2026-12-03-pillar-fix-retest/report.md)

## 逐项验收

| 验收路径 | 结果 | 实测证据 |
| --- | --- | --- |
| A 演绎完成后从 A 切到已有独立角色的 B | 通过 | B 舞台与洞察为空，沉淀入口隐藏，两书总纲哈希不变。[截图](theater/02-theater-B-empty-stage.png) |
| B 新演绎、沉淀，再切回 A | 通过 | B 模型请求有 B 的角色和总纲标记，未检出 A 的角色、对白、导演指令或总纲标记。B 只沉淀本书内容，83 → 420 字节。A 舞台和洞察逐字恢复，保存 A 后 B 文件哈希保持不变。[B 界面](theater/04-theater-B-saved.png) · [B 磁盘](theater/04-saved-B-B-AGENTS.md) · [恢复 A](theater/05-theater-A-restored.png) |
| 演绎回执尚未返回时尝试换书 | 通过 | 模型受控延迟 4 秒，请求期间鼠标和键盘均无法切换已禁用的作品下拉。回执结束后进入 B，其舞台与洞察逐字一致，两书磁盘哈希不变。[禁用截图](theater/07-theater-A-select-disabled-during-model-request.png) · [回执证据](theater/late-response.json) |
| 提示词体检向被更新的总纲提交过期稿 | 通过 | 另一 Writer 写入路径追加段落后，实测 UI 拒绝写回并提示「写回失败。」。新文件 306 字节、SHA-256 `51551229…` 前后一致。[截图](doctor/02-stale-outline-rejected.png) · [冲突前](doctor/fixture-A-02-concurrent-newer.md) · [冲突后](doctor/fixture-A-03-after-rejected-write.md) |
| 重新载入后写回、在同页改变稿件后再写回 | 通过 | 两次均显示成功，修订 `v1:166:ecd8eabc` → `v1:544:24e2a4e8` → `v1:595:dcf34e61`。两次均保留并发新增段落，另一书总纲的 SHA-256 全程一致。[首次写回](doctor/04-reloaded-outline-written.png) · [同页再写](doctor/05-second-write-without-reload.png) |
| 体检台切到另一书但未载入该书总纲 | 通过 | 写回按钮原生禁用。实际点击后，两书的总纲哈希均不变。[截图](doctor/06-cross-book-outline-guard.png) |
| 有人物卡的 A 切到无人物卡的 B，新演绎后沉淀 | **未通过 · P0** | B 提示暂无人物卡，却沿用 A 的角色卡。B 模型请求携带 A 独有人设 `EDGE-A-PERSONA`，B 总纲 **86 → 423 字节**，新增 A 角色的对白和洞察。A 文件哈希不变，控制台无错误。[界面](theater-edge/04-empty-B-foreign-round-saved.png) · [模型请求](theater-edge/captured-fixture-prompts.jsonl) · [B 写入前](theater-edge/00-initial-B-AGENTS.md) · [B 写入后](theater-edge/04-after-B-AGENTS.md) |
| A 开始沉淀，读盘尚未完成时切到已有舞台的 C | **未通过 · P0** | CDP 按保存后切书顺序调度两个仍启用的 UI 操作，间隔约 0.6ms。成功提示后，A 总纲 **86 → 423 字节**，追加 C 的对白、导演指令与洞察，缺 A 本次对白。C 文件哈希不变，控制台无错误。[界面](theater-edge/race-03-C-selected-save-completed.png) · [动作记录](theater-edge/save-switch-race.json) · [A 写入后](theater-edge/race-03-after-A-AGENTS.md) |

## 缺陷与建议

**P0 无人物卡的目标书沿用上一本的人物卡。** 选有角色沈晷的 A，在酒馆圆桌演绎后切 B。确认 B 已提示暂无人物卡，再为 B 开桌并沉淀。预期应清空或切换到 B 专属阵容，并等待手动添加角色。实际 B 请求包含 A 核心设定，保存内容来自同一残留角色。`applyLoadedCast()` 仅在传入角色非空时更新阵容。建议始终按书替换角色列表和选择状态，并在加载完成前禁用演绎。

**P0 沉淀期间切书写错舞台。** A/C 各先完成独立演绎。选 A 并点沉淀，在读总纲完成前切到 C。预期应将点击时的 A 舞台追加给 A，或暂停换书直至完成。实际 A 的保存目标已固定，`await readAgentsMd()` 后才从可变舞台读取文本。建议在第一次异步等待前捕获书 ID、对白、洞察和模式快照，并继续保留写回时的修订检查。复现使用 CDP 固定控件操作顺序，未模拟磁盘故障。

体检台冲突提示目前为「写回失败。」。可提示总纲已有新版本，并引导点击「载入原设定」。

## 未覆盖

本轮范围为 05:20:50 安装包的剧场隔离和总纲并发写回及直接关联边界。真实模型文质和其余模块全量回归未纳入结论。
