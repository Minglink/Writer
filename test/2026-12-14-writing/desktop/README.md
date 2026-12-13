# 桌面全书搜索实机回归

2026-12-14 在 Windows 上运行旧版 Writer 0.2.5 与新版 0.2.6 的 Electron 构建。每次启动都使用独立配置和临时作品目录。通过应用的作品接口创建三章测试书《雪落星桥》，再用鼠标与键盘操作界面。未读取用户书稿或登录外部服务。

新版开发构建与 Windows x64 安装包内的 `Writer.exe` 各通过 13 组测试。四组主流程覆盖浅色与深色、1200 × 800 常规布局，以及 1000 × 680、18 px 字号、两侧栏均打开的紧凑布局。另有两组即时搜索、两组手动保存、两组特殊字符与长段落、两组 Windows 换行符定位、连续十轮跨章返回。

| 场景 | 复测结果 | 截图 |
| --- | --- | --- |
| 关键词前有两个表情符号 | 打开原文后选中“初雪”，编辑器的 UTF-16 选区为 29 至 31 | [旧版](before/light-04-open-original.png) · [新版](after/light-04-open-original.png) |
| 表情符号与两个 Windows 换行符 | 用作品接口落盘并确认原文保留 CRLF。跨章和同章检索都选中“初雪”，编辑器选区为 12 至 14，检索前后文件内容一致 | [旧版](before/light-28-crlf-selection.png) · [新版](after/light-28-crlf-selection.png) |
| 从“初雪”切换到“星桥边” | 原预览立即清空，只显示新的命中 | [旧版](before/dark-06-query-changed.png) · [新版](after/dark-06-query-changed.png) |
| 57 条“风铃” | 首批 50 条、下一页 7 条，能回到上一页、切换范围。键盘可选中并打开最后一条 | [旧版](before/light-07-first-page.png) · [第二页](after/light-08-next-page.png) · [最后一条](after/light-13-open-last.png) |
| 恰好 50 条“木檐” | 后续文档未再命中时，点击下一页会保留 50 条及预览并移除翻页入口 | [结果](after/dark-11-exact-50.png) |
| 输入“孤鹜浮波”立即检索 | 自动保存开启时首次查询即命中。改为“归舟无迹”后，旧词消失，新词可定位 | [旧版](before/light-17-saved-search.png) · [新版](after/light-17-saved-search.png) · [替换后](after/light-20-new-match-selected.png) |
| 自动保存关闭 | 明确提示先保存，重试不写入磁盘。手动保存后重试可定位 | [提示](after/light-21-unsaved-search.png) · [重试](after/light-22-manual-retry.png) · [定位](after/light-23-manual-selection.png) |
| 窄窗口及特殊字符 | 长段落中部的命中、组合重音字符和正则形式的字面量均有可见高亮，打开原文选区正确 | [旧版](before/compact-light-24-middle.png) · [新版](after/compact-light-24-middle.png) · [组合重音](after/compact-light-25-accent.png) · [字面量](after/compact-light-26-literal.png) |

连续十轮测试把起始光标依次放在第 6 至 15 个 UTF-16 偏移位置，跨章打开“初雪”后用 Alt + ← 返回，每轮均恢复原位。两次 Esc 可依次关闭预览和检索面板。窄窗口内结果和预览纵向排列，未测出横向溢出。

包内运行时检查、首次启动与再次启动通过后，直接运行 `win-unpacked/Writer.exe` 0.2.6，按相同流程逐组验证。未在用户的安装目录覆盖已有版本。包内结果包括 [刚输入即检索](packaged/light-17-saved-search.png)、[Windows 换行定位](packaged/light-28-crlf-selection.png)、[第 57 条结果](packaged/light-13-open-last.png)、[窄屏预览](packaged/compact-light-24-middle.png)。

以上记录覆盖桌面全书搜索及其保存、导航联动。`before` 保存 44 张旧版对照图，`after` 保存 86 张新版流程图，`packaged` 保存 86 张包内流程图。`after` 中的 Windows 换行符测试使用生产构建，其余使用评估构建。
