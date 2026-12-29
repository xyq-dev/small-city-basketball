# LIVEOPS06 · 直播总控设计

2026-12-29 · DONE · MAIN。已通过 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合入主线，见[整合与验收](../handoffs/MATCHDAYINT01.md)。下文保留原阶段记录。

2026-12-28（北京时间） · Codex 负责并集成 · 设计范围 DONE · 独立文档分支，未合并

- 仓库 xyq-dev/small-city-basketball。基线 main `6359f73a35d9bdd544f3e4ac524c1b9280ce85ed`，独立工作树 `/workspace/scratch/e3bee71452ba/scb-live06`，分支 `docs/liveops06-broadcast-controls`。开工时工作树干净。
- 需求为按已确认效果图还原右上角开始和结束按钮，补齐开播前检查、直播中、结束二次确认及异常恢复。保持原四机位视图和官方端操作边界。
- 允许修改现有 Figma 主画布新增分区、`docs/design/LIVEOPS06/`、设计索引、任务看板与本任务记录。仅同步文档并开 PR。保留原设计和 #124、#125、#126，不改业务、不合并、不部署、不触发真实直播。
- 开工已核对主线和既有稿，保存 Figma 设计前版本。中间检查完成四路画面复用、组件与分路确认，修正卡片描边遮挡。
- 完成 29 张画板、79 个主组件、98 条交互，交付 13 张截图。验收覆盖两种核对顺序、取消、异常恢复及超时查询。未验证真实平台和账单。

[设计说明与原型](../design/LIVEOPS06/README.md) · [验收记录](../handoffs/LIVEOPS06.md)
