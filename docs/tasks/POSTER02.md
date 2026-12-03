# POSTER02 · 海报工具UI与功能文档重排

- 日期：2026-12-03 Asia/Shanghai；负责人/集成人Codex `/root`。
- 当前状态：REVIEW / BRANCH_ONLY；设计预览待用户确认，业务实施TODO。
- 实际目录：`/workspace/scratch/7ac4ead1fd7e/scb-poster-redesign`；远端`https://github.com/xyq-dev/small-city-basketball.git`。
- 基线：开工最新main `1640a63b9cd045400843652603d86944846c7440`；分支`docs/poster-studio-redesign`，独立worktree，创建时干净。
- 原`scb-password-policy`仍在`docs/user-permissions-design`/`c58ce791`且未改，USER01与其他UI分支未接管。
- 授权：按用户要求参考workflow-ui-library重新设计海报工具并重排UI/功能文档；本批文档/概念图提交同步GitHub与PR，未确认视觉前不改业务代码、不合并设计为已确认、不pack/部署/执行Migration/付费或操作生产。
- 允许路径：`docs/design/poster02/**`、`docs/POSTER_STUDIO.md`、本卡/交接、root单写的CURRENT_STATUS/TASKS本任务索引；旧Figma、历史证据、应用源代码/依赖/API/数据库/部署文件均保持。

## 目标与成果

单一海报编辑工作区；保留12模板、字段、草稿、背景、提示词、受控AI、排赛/抽签/导出，明确本地/正式和结构/成图/视频文本边界。设计与功能/页面/来源文档分开，便于读者先看效果再查规则。

[UI V2](../design/poster02/README.md) · [功能映射](../design/poster02/FUNCTIONS.md) · [页面交接](../design/poster02/PAGES.md) · [来源与人工检查](../design/poster02/REFERENCES_AND_REVIEW.md) · [当前功能手册](../POSTER_STUDIO.md)。

## 验证与检查点

已核对最新源码、路由、依赖、主题与UIR设计；已读取设计库固定提交5010f570及其锁定上游相关资料。功能只读协作者完成独立盘点，root独立整合；生成桌面/手机概念图并修正手机AI说明，未以图替代实际功能。

已完成：新增文档格式、链接/UTF-8、PNG签名/尺寸/hash、候选色对计算及独立功能规则复核；修正TS02既有点选交换/顺序按钮的记录。首批远端分支与PR已创建；最终head和main变化需在补记后回读。未执行应用/浏览器/数据库测试、未连接新Figma、未运行Impeccable/搜索检测器、未生产或付费调用。Migration未编写/未执行。

首批提交`c1e6ecd9321fb2be5df93ae4e1cc525615ac187e`已同步并创建[PR67](https://github.com/xyq-dev/small-city-basketball/pull/67)（base=main、open、非Draft、未合并）。发布期间main新增`b523f22`的UIR02范围文档，应用代码未变；本分支正常整合该提交并保留两条任务索引，不覆盖并发记录。此补记最终提交以PR head为准。下一步审阅设计；待用户确认视觉再建立可编辑Figma和后续实现任务。见[交接](../handoffs/POSTER02.md)。
