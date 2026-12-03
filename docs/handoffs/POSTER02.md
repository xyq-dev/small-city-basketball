# POSTER02 · 实施与发布交接

2026-12-03 Asia/Shanghai，Codex `/root`。状态REVIEW / BRANCH_ONLY，视觉已确认、Figma与应用已整合，最终同HEAD CI及合并未完成。阶段历史与源码检查点见[任务卡](../tasks/POSTER02.md)。

## 当前成果

- [可编辑Figma](../design/poster02/FIGMA.md)：31个视图/状态板、17组件、18变量、14文字样式；原POSTER01/YUWANG01/AUTH01保留，非整张PNG开发稿。
- `/posters`：单一编辑/结构预览，12模板分组、内容/样式/输出、手机核对与返回、复制失败手工恢复、现有背景与本机草稿。
- AI：显式数量/画质/可能计费确认、固定原快照、顺序批次、部分结果与未知状态、手动继续/重新确认；未新增查询任务或付费能力。
- `/posters/tournament`与`?view=draw`：设置/球队/赛程/排名、统一备份导出与导入确认、抽签准备/揭晓/历史；算法、备份格式和正式赛事边界保持。
- 手机是后台响应式H5，不是UIR02五入口用户H5或微信小程序。

## 当前上下文与边界

实际root目录`/workspace/scratch/7ac4ead1fd7e/scb-poster-redesign`，分支`docs/poster-studio-redesign`，PR67。开工main1640a63，期间正常整合b523f22的UIR02文档；USER01 `docs/user-permissions-design`及其他任务保持。

用户已授权本任务设计、实现/测试、commit/普通push、PR合并与任务分支清理，最终交付Hermes提示词。应用变更只在poster-studio模块；直接测试/配置、CI新增专项与package.json格式清单同步。API/契约/依赖锁/001–054/运行配置/小程序未改。禁止生产部署、生产Migration、账号维护、付费AI、FF API及共享服务操作。

## 验证口径

root本地管理端981/91文件、海报专项92/10文件通过；最终CSS后全仓typecheck、admin build与格式另核，既有大包警告保留。独立源码/delta复核未发现P1/P2。浏览器为真实Chromium点击+合成API，不能证明真实出图/生产/真机。Figma没有配置回放连线，不声称逐像素或播放器通过。

[首屏候选记录](../evidence/POSTER02/FINAL_VISUAL_QA.md)保留先前14+18skip、1024单独2+6skip、原海报6、UIR海报8，以及320/1024原生文本裁切；不将这些旧结果冒充最后修复。51b47e3的23px地点遮挡失败证据保留。d54422f修首屏，7714915只改10行CSS修隐式列及窄屏日期/时间：最终poster子树`ccd1cd2dfffcde78c087c4360d0e1bf6b6c7c311`。

最后五宽单run16通过/0失败/24计划跳过，320原生日期时间和1024日期已实看完整；390/430地点首屏不被遮挡，320滚动后实际点击可编辑。新报告为[NATIVE_CONTROL_QA](../evidence/POSTER02/NATIVE_CONTROL_QA.md)，旧失败与候选限制原样保留。root最终全仓typecheck、admin build、format:check均通过。同一个精确PR head的四作业CI仍待完成。全部必要证据通过后正常合并、核对source/测试merge/实际merge tree，再清理本任务分支与worktree。不得删除USER01或其他任务。

## 发布下一步

[Hermes Web静态发布预案](POSTER02_DEPLOY.md)仅针对224服务器小城市篮球；固定完整SHA及最终CI在合并后填入。不重建API/PG/FF API、不运行provision/migrate/seed或修改真实凭据。当前未生产部署。
