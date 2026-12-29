# LIVEOPS04 · 双平台扫码开播
2026-12-28（北京时间） · 负责人及集成人 Codex · REVIEW · BRANCH_ONLY
- 设计稿与文档同步。以已确认的三栏效果图为基准，场景为主办方双平台扫码、导播推流设置及独立开播确认。仅改动 Figma 主画布新增分区、docs/design/LIVEOPS04、设计索引、LIVEWX01 交叉引用、任务看板及本任务记录。
- 远端 xyq-dev/small-city-basketball，基线 main 6359f73a35d9bdd544f3e4ac524c1b9280ce85ed，分支 docs/liveops04-dual-platform。工作目录 /workspace/scratch/e3bee71452ba，无本地 checkout，使用 GitHub 连接核验远端。禁止覆盖其他任务，不合并、不部署、不操作直播间。
- 已核对四机位设计、视频号按届授权按场配置及 #123、#124。未在原分支追加提交。
- 设计检查点　新增 03.06，复用已有节目素材、只读比分与颜色变量。确认两路进度相互独立，推流回执与开播确认分离。预览阶段将未获人工确认的中间状态改为「待确认」。
- 验收检查点　已完成 40 个并行操作状态，回读 261 条交互，核对两种开播顺序及恢复路径。交付 10 张 WebP 预览。验证范围限设计与文档，不涉及业务测试、真实登录、推流和生产变更。Migration 未编写、未执行。
- 待评审　与其他导播 PR 分开审查。当前分支不代表 main 已收录，未合并、未部署。

2026-12-29 · DONE · MAIN。已通过 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合入主线，见[整合与验收](../handoffs/MATCHDAYINT01.md)。下文保留原阶段记录。

[设计入口](../design/LIVEOPS04/README.md) · [检查记录](../handoffs/LIVEOPS04.md)
