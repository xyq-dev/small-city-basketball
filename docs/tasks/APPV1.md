# APPV1 · 小城市篮球观赛 App 1.0.0

2027-01-01 Asia/Shanghai · IN_PROGRESS · LOCAL_ONLY。Codex 本轮独立负责实施及集成。工作区 /workspace/scratch/6004b31d73d9/scb-check，远端 https://github.com/xyq-dev/small-city-basketball.git，已核验 main e324028839bec11888d8b8d5dd66da162ee82303，初始干净，分支 feat/uni-app-v1-spectator。接续 UNIWATCH01，沿用 WATCHWX01 设计和静态资源，限定 clients/uni-app、docs/tasks/APPV1.md 与 docs/handoffs/APPV1.md。

本次开发 Android / iOS 共用观赛客户端，公开 GET 接现有后台。补齐官方场次、待定附加赛、赛程查询、状态与比分同步。原 apps/wechat、服务器、根依赖和数据不动。云端编译及回归后交给 Grok Build 做安卓测试 APK，不含生产部署、发布、数据库迁移或签名分发。验证范围见[交接记录](../handoffs/APPV1.md)。

用户本轮准许提交、普通推送独立分支、开 PR，CI 通过后交接。禁止合并 main。Grok Build 仅接力本地 Android 测试包。

进度 1 · 客户端版本 1.0.0，合并已发布场次和未发布附加赛席位，补充官方场号、球队与关注筛选、空排名和公示状态。类型检查及 18 个业务测试通过，比分和端到端验证待完成。
