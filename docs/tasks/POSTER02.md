# POSTER02 · 海报工具UI与功能文档重排

- 日期：2026-12-03 Asia/Shanghai；负责人/集成人Codex `/root`。
- 当前状态：IN_PROGRESS / BRANCH_ONLY；2026-12-03用户已明确确认V2视觉并授权可编辑设计、代码、测试、推送/PR、合并main和任务分支清理，最后交付Hermes提示词。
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

## 实施认领（2026-12-03 Asia/Shanghai）

根集成人继续使用docs/poster-studio-redesign和PR67承载整批实施，名称保留不另拆设计PR。实施基线58a9f852，最新main=b523f22已包含。用户授权应用代码与直接相关测试/设计/文档提交、普通推送和审查通过后合并；允许隔离CI验证既有迁移链，不进行生产部署、生产Migration、账号维护或付费调用。

独立worktree按editor/tournament/output/design/qa分工；每人只写认领文件，root单写共享状态/任务卡、整合和GitHub。editor负责PosterPage与studio.css；tournament负责其页面/group/draw和专属CSS；output负责AI组件/输出模块与专属样式；design负责Figma新页及FIGMA.md/build脚本；qa负责浏览器/交互证据与直接测试。无API/数据库/权限/依赖/小程序改动。旧Figma、USER01及UIR02记录保留。定向测试和类型构建/格式、全CI同head、独立审查、同尺寸截图均须通过后才能合并。

CI集成范围补充：root仅为新V2四宽验收增加既有admin作业中的专项命令，并把playwright.poster02.config.ts加入format:check清单；不改依赖或削减原CI作业。新配置与首个完整功能切片一并同步，配置准备不作为功能已验收。

## 首批实现检查点（2026-12-03 Asia/Shanghai）

root已将editor0a61e1f、tournament b0293a10、output6be3ee3合入当前工作区。单表单/一处预览、模板选择/区段/H5核对、AI明确确认和快照、预演四区与抽签三视图均已实现。root当前工作区海报专项10文件91项、管理端全量91文件980项、全仓typecheck/build/format通过；独立源码复核无P1/P2，另修专属焦点CSS重复wrapper。结果是本地工作区证据，最终PR精确head的CI仍待执行，不把作者单项和本地结果拼成最终CI。

Figma核心已有真实新页25:539和桌面26:539/H5 26:630/26:680，root已实际查看；其余视图/状态和文档仍收尾。QA正在同合成数据做四宽/旧流程；已定位并修测试旧按钮名及StrictMode只读GET夹具，尚未完成全组。当前推送首批源码检查点，原CI按实际状态运行；新V2浏览器用例及CI命令下一片整合。尚未合并/部署/付费或生产操作。

## Figma与功能浏览器切片

Figma31个可编辑视图/状态板、17组件/18变量/14文本样式已完成；无整页图片填充，最终752处文字引用全Noto Sans SC。设计交付和6张代表图见FIGMA.md，root已实看核心定向修正稿。QA候选完整14通过/18计划跳过、原海报6通过、admin-tools24通过（合成API，非生产）；13张候选截图保留，但不作为最终视觉通过，因为root发现草稿/标题占高，正按原Figma修实际布局。

本片整合Figma/QA证据与四宽CI专项，stage两行输出标题避免暗示自动生成视频。最终CI必须重新在最终head检查；早期292不能替代后续视觉fix的结果。
