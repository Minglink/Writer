# 长篇整书拆解实机复验

`--decomposition-only` 退出码为 0。使用 0.1.9 候选源码的隔离 evaluation 产物、独立资料和 Electron 本机固定回执。

| 检查 | 结果 |
| --- | --- |
| 续写模式 | 6 个阶段包、20 个单元 |
| 素材模式 | 5 个阶段包、18 个单元，打开的素材库实际 ID 匹配写入目标 |
| 写入与任务事件 | 29 条目标写入、29 条输出、261 条子任务事件 |
| 预设保护 | 短篇拆书、长篇拆书、长篇整书拆解均通过 |
| 创建任务 | 浅色 14px，1200×780。[截图](writer-decomposition-setup.png) |
| 任务进度 | 深色 14px，1200×780。[截图](writer-decomposition-progress.png) |
| 人物名册 | 浅色 24px，1120×700。弹层无遮挡，人物层级更改带版本递增并持久化。[截图](writer-decomposition-registry.png) |
| 删除确认 | 深色 10px，1120×700。对比与边距断言通过。[截图](writer-decomposition-modal.png) |

首轮探针在已保存任务的详情页等待「方案管理」，直到超时。修正后，探针先用「新任务」返回创建视图，再验收预设的新增、误关闭保护、校验失败保留、取消、保存和恢复默认。

[结构化证据](evidence.json) · [成功日志](smoke.log) · [首轮探针失败日志](initial-probe-failure.log)
