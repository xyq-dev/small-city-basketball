# POSTER02 · 海报工具UI与功能文档重排

- 日期：2026-12-03 Asia/Shanghai；负责人/集成人Codex `/root`。
- 当前状态：DONE / MAIN；2026-12-03用户已明确确认V2视觉并授权可编辑设计、代码、测试、推送/PR、合并main和任务分支清理，最后交付Hermes提示词。
- 实际目录：`/workspace/scratch/7ac4ead1fd7e/scb-poster-redesign`；远端`https://github.com/xyq-dev/small-city-basketball.git`。
- 基线：开工最新main `1640a63b9cd045400843652603d86944846c7440`；分支`docs/poster-studio-redesign`，独立worktree，创建时干净。
- 原`scb-password-policy`仍在`docs/user-permissions-design`/`c58ce791`且未改，USER01与其他UI分支未接管。
- 当前授权：用户已确认视觉，允许本任务可编辑Figma、代码/测试、commit、普通push、PR合并main及任务分支清理；本轮不进行生产部署、生产Migration、账号维护或付费AI。下方按时间保留设计阶段记录。
- 允许路径：`apps/admin/src/poster-studio/**`、直接相关测试及Playwright配置、CI专项命令、package.json格式检查清单、`docs/design/poster02/**`、`docs/evidence/POSTER02/**`、功能手册/本卡/交接及本任务汇总；旧Figma/历史证据、API/契约/依赖锁/数据库/部署配置与小程序保持。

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

## 最终候选收尾（2026-12-03 Asia/Shanghai）

可编辑Figma31视图、17组件/18变量/14文字样式已完成且独立审查；实现覆盖全部12模板、单一编辑/结构预览、输出与AI批次、赛程/抽签/导出。root本地管理端全量981/91文件、海报专项92/10文件通过；类型/构建/格式已通过，最终源码微调后再核对。构建保留既有主包大小提示。

几何复验发现并修复390/430的23px地点遮挡；四宽V2最后一轮14通过/18计划跳过、1024补测2通过/6跳过、原海报6通过、UIR海报8通过，按实际run分别记录。最终窄屏原生日期/时间文字裁切正在最小CSS修复，保留失败证据且不以改locale或删断言掩盖。浏览器使用合成API，未代表真实付费/线上结果。源码和证据下一片同步后，完整CI须在同一个精确head四作业通过并读取完成日志，独立delta复审通过才合并。

## 最后视觉与源码验收

editor `7714915bd7a105f74b4b6ac55afa6aea89deaa41`仅增加10行CSS，修复1024隐式预览列与320原生日期/时间可读宽。独立QA `8836f44`在同应用子树`ccd1cd2dfffcde78c087c4360d0e1bf6b6c7c311`单轮五宽16通过/0失败/24计划跳过；先在旧源码建立两项失败基线，原证据保留。root实际查看320/1024最终截图，390首屏与原Figma对照已完成，已知字体/原生格式/结构海报换行差异明确保留。详见NATIVE_CONTROL_QA。

root最后全仓typecheck、admin build、全仓format:check通过；最后源码独立delta无P1/P2。此前全量管理端981/专项92结果不冒充最终CI，最终同步后四个CI作业须同HEAD完成，再正常合并并清理本任务分支。当前尚未合并或生产部署。

## 冻结候选CI检查点（2026-12-03 23:43:10 Asia/Shanghai）

最终远端与本地head `c703ae2ae698522e9cb4285bb5b6d7fb4321800f`，fulltree `f386a7d2266e7fb9cbf6143e9d575320d13cff54`。CI294/run47137793254 attempt1：admin144364975630、account-security144364976201、production144364976704均SUCCESS且完整结束日志已由root和独立核对者读取；API144364976337仍在既有PostgreSQL集成组，尚未完成。受检测试merge `6e07508b1fa73bac2cca25c6babf162e9ecf6ee9` tree与source完全相同。旧CI292/293不作为最终门禁。

此检查点暂留本地文档，冻结PR head以免取消正在运行的同head CI；API完整通过/审查后随main归档同步。未合并、未生产。下一步继续读取API结果，不因三个成功job提前merge。

## 完成与清理（2026-12-04 00:04:43 Asia/Shanghai）

CI294/run47137793254 attempt1同source `c703ae2ae698522e9cb4285bb5b6d7fb4321800f`四作业全部SUCCESS；root完整读取四份结束日志，admin/安全/production另经独立核对。API PG147+26+679、原生22、桌面12/手机12、重启与owned清理通过；其余实际计数/跳过及警告见[CI_REVIEW](../evidence/POSTER02/CI_REVIEW.md)。无当前head未解决审查线程，未把早期292/293成功项拼入最终门禁。

正常merge `cc790be13507f5df9ffc8c2c5518f1f9b4c124e9`，source、测试merge6e07508和实际merge tree均f386a7d2266e7fb9cbf6143e9d575320d13cff54。远端开发分支已通过GitHub删除（Restore branch状态、API ref404），本地同分支和五个任务分支/临时worktree已清理；已核验其工作干净、成果整合，USER01的c58ce791与worktree保持。

本次仅文档归档同步main，不改受检应用；main合并后自动CI295/run47145440334仍在运行，不能冒称其通过，也不替代已完成的同tree CI294。无Migration编写或生产执行；隔离CI执行既有链。未部署生产、改账号/密钥或付费AI。最终交付为Hermes固定功能merge SHA的Web静态发布提示词。
