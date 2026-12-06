# Writer 0.1.9 新功能专项验收

环境为仓库 0.1.9 候选源码启动的 Electron 开发版。截图使用暖炭深色、UI 16px 和 1000×680 渲染区。测试使用独立用户资料、合成作品和本机受控模型回执。

## 修复复验

| 模块 | 修复与实测证据 |
| --- | --- |
| 提示词体检 | 12,965 字角色档案只读出首 12,000 字时，旧版可执行写回并丢失唯一尾段。修复后提示到长篇编辑器查看完整档案，写回禁用，磁盘前后 SHA-256 均为 `047a75b9…`。[修前证据](doctor/baseline.json) · [修后截图](doctor/03-legacy-partial-write-disabled.png) |
| 优化稿与档案并发 | 移除相互矛盾的第一人称原句，保留角色设定。写回旧档案提示「档案已被修改，请重新载入原设定后再写回」，较新稿 SHA-256 不变。重新载入后可写回。[中文冲突截图](features/07-doctor-conflict-cn.png) · [成功截图](features/08-doctor-normal-write.png) |
| 长短篇成稿体检 | 建议替换、直接删除和清单自定义替换均实点通过。两编辑器滚动保持 611px，光标按实际长度变化移动 −1、−2、0，三步分别可用 Ctrl+Z 撤销，重做并保存后重新读取正文一致。[数据](audit/evidence.json) · [短篇](audit/short-01-rhythm-and-highlights.png) · [长篇](audit/long-01-rhythm-and-highlights.png) |

## 其他功能

| 模块 | 实测结果 |
| --- | --- |
| 开箱、专家与官方预设 | 两模式在页面重载后保持，团队入口跟随显隐。四预设可见赛道、频道、题材、节奏和标签联动，仿写入口分别匹配长短篇。[预设截图](features/03-preset-1.png) |
| 人物剧场 | 独白、扮演点名、小剧场动作与潜台词、圆桌下章洞察均生成。剧本复制实际读到两条对白，清空及总纲追加通过。[圆桌](features/04-theater-4.png) · [总纲沉淀](features/04-theater-save.png) |
| 图谱与雪花 | 示例 6 节点，作品 4 节点，伏笔线虚线 `5 3`，真实指针拖动变换位置，筛选刷新详情。雪花五层可编辑并复制 Markdown。[图谱](features/05-graph-real-node.png) · [雪花](features/06-snowflake-five-layers.png) |
| 脑洞工坊 | 4 骨架填充、三个模式各自输出、以此继续加码、创建短篇导语并重新读取均通过。输出结构由本机回执控制。[骨架](features/09-brain-four-skeletons.png) · [导语落盘](features/11-brain-create-short.png) |

原始数据见 [扩展功能证据](features/evidence.json)。提示词与体检定向测试 8/8，专项源文件 Prettier 检查通过。

长篇整书拆解的独立 evaluation 冒烟已通过。[拆解报告与实机截图](decomposition/report.md)。
