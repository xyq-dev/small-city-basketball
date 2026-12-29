# MATCHDAY01 · 比赛日工作台功能设计

2026-12-29 · DONE · MAIN。已通过 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合入主线，见[整合与验收](../handoffs/MATCHDAYINT01.md)。下文保留原阶段记录。

2026-12-27（Asia/Shanghai） · Codex 负责设计与集成 · REVIEW · 设计分支

基线为 xyq-dev/small-city-basketball 的 main 5635fb74e86997087069fb02b2e90d6b8acc530c。使用 GitHub 连接器和 /workspace/scratch/e3bee71452ba/designwork 临时文档区，无本地 Git checkout。独立分支 docs/matchday-workbench-01。原记分台 PR #120 的 af65722 只用作设计依据。

授权范围为 GitHub 功能设计文档与配图。仅写 docs/design/MATCHDAY01/、设计总索引、LIVEOPS01 关联入口及本任务卡和交接记录。保持业务代码、原 PR、Figma、主线与生产环境不变。

验收包括主入口与各岗位操作、现场记分示例、双端交接与待核对、直播及广告隔离、异常恢复、跨场清理。核对页面、链接、示例数据和最终差异。

## 分期

- P0　把选场、岗位授权、单场记分、交接、修正及复核串起来。保留主线记分入口，单独标记 PR #120 的增强能力。
- P1　联动导播预检、节目只读比分、排期和已确认上屏统计。以 LIVEOPS01 为依据。
- P2　验证固定机位跟拍、人工接管、切回全景及回放候选。

当前交付为功能设计，待评审。功能开发与现场验证独立进行。汇总文档在合入时由集成人更新。

[功能与页面](../design/MATCHDAY01/README.md) · [检查与交接](../handoffs/MATCHDAY01.md)
