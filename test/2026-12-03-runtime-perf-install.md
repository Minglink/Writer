# 运行时性能改动：本机覆盖安装与实机验收

## 目标与成功标准

将最新 `Writer-0.1.9-win-x64.exe` **覆盖安装**到本机 Programs\Writer，校验二进制与 `win-unpacked` 一致后，走通长篇编辑、更多功能、独立聊天、新建书籍入口。

## 环境

- 安装包：`apps/desktop/release/Writer-0.1.9-win-x64.exe`（约 102 MB）
- 安装位置：`C:\Users\Administrator\AppData\Local\Programs\Writer\Writer.exe`
- 覆盖方式：结束全部 Writer → `Uninstall Writer.exe /S` → `Writer-0.1.9-win-x64.exe /S /D=…\Programs\Writer`
- 校验：安装版与 `release\win-unpacked\Writer.exe` SHA256 均为 `E422EE8DAC9B32A81F89C26C233B9076D8080F173C9EC274B3FF9BBE473EA447`
- 打包：`pnpm pack:win --skip-verify`
- 窗口：常规桌面窗口；浅色主题

## 步骤与命令

1. 结束占用进程后重打/确认安装包。
2. 卸载旧安装后静默覆盖安装到 Programs\Writer，对比 SHA256。
3. 启动安装版 → 打开「我在明朝末年当土匪」→ 正文写入「实机性能覆盖安装验证。」→ 展开「更多功能」→ 打开「聊天」→ `Ctrl+N` 新建书籍对话框。

## 结果

| 项 | 结果 |
| --- | --- |
| 覆盖安装 | 先卸后装；安装版与 win-unpacked 哈希一致 |
| 开长篇 | 目录与第一章可编辑；页脚「本章 16 字」、自动保存「已保存」 |
| 打字 | 正文「实机性能覆盖安装验证。能测试段落。」 |
| 更多功能 | 侧栏菜单展开，列出聊天/资源广场/拆书/仿写等入口 |
| 独立聊天 | 「新聊天」浮层出现，输入框与模型标签正常 |
| 新建书籍 | `Ctrl+N` 打开对话框，含短篇/剧本/长篇等创作类型 |

截图：
[01 空状态](2026-12-03-runtime-perf-install/01-入口-空状态.webp) ·
[02 长篇可编辑](2026-12-03-runtime-perf-install/02-结果-长篇可编辑.webp) ·
[03 更多功能](2026-12-03-runtime-perf-install/03-覆盖安装-长篇与更多功能.webp) ·
[04 独立聊天](2026-12-03-runtime-perf-install/04-覆盖安装-独立聊天.webp) ·
[05 新建书籍](2026-12-03-runtime-perf-install/05-覆盖安装-新建书籍.webp)

## 未覆盖与后续

- 未在安装版上重采 60k 打字/分栏帧 P95 与 TTFE 冷热分列。
- 外栏拖动本次命中不稳，未作为通过项。
- 未实际新建短篇作品（对话框内短篇类型可见，未落盘创建）。
