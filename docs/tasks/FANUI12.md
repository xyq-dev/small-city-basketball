# FANUI12 · 比赛日归档与素材管理

2026-12-25 IN_PROGRESS。负责人及集成人 Codex。开工核对 xyq-dev/small-city-basketball，/workspace/scratch/518bcd0e9e83/scb，main 与 origin/main 均为 4a2ed01f3af79b036e2961e644dcebe4b5cfbda7，干净工作区。集成分支 feat/fanui12-archive-management。分工为归档与集成、回收站生命周期、管理后台视图、Figma。范围限管理端素材库、素材 API 和迁移、必要测试、设计与交接文档。不改变群众上传流程。已授权提交、推送、PR、CI 通过后合并并删除本次分支。只在隔离测试库验证迁移，禁止部署、生产写入或操作真实对象。

## 实施与证据

- 已完成 [可编辑 Figma、对照图和交互规范](../design/FANUI12/README.md)，保留原侧栏、剪辑项目与下载中心。归档分页不依赖选片工作台的缓存上限。后台归档 不改变作者、审核、授权或原始赛事归属。
- [接口](../API_CONTRACTS.md) 和 [模型](../DATA_MODEL.md) 已同步。清理和恢复使用数据库时钟，删除前检查引用、存储归属和确认版本。30 天内可恢复，管理员主动永久删除须另行确认。
- 2026-12-25 实施检查点，管理端素材 114 项、隔离 PostgreSQL 与媒体测试 48 项、四宽 shell 32 项通过。已完成 API 模式构建与全链隔离迁移验证。独立复核后修正跨日改期、同名作者、重新获授权的剪辑包保护等边界。旧导航和选片入口的回归保留。
- 当前交付阶段为待 PR 检查。具体合并与 CI 状态以 GitHub 为准。未部署、未发小程序、未连接生产数据库或真实对象存储。[交接](../handoffs/FANUI12.md)。

## 下载队列复核

[PR #108](https://github.com/xyq-dev/small-city-basketball/pull/108) 的 [CI 4/4](https://github.com/xyq-dev/small-city-basketball/actions/runs/51694021528) 通过，合并到 `f6ddca69b96272af180d0a49ad66879295d5c7b0`，源分支已删除。复核发现刷新时可能丢失 400 条窗口之外的排队原片。已在干净 main 上创建 `fix/fanui12-recheck-downloads` 处理同一任务范围的下载一致性，保留原始用途和访问控制。不追加迁移，不部署。
