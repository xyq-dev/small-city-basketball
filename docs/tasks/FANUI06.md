# FANUI06 · 桌面选片工作台

2026-12-22 · REVIEW · 本轮 Codex 集成。工作目录 /workspace/scratch/0f901f73dd89/scb，GitHub xyq-dev/small-city-basketball，origin/main 2f4d6a7afdb002610c78099225848f3bfbcf8604 已核验。在初始干净的 feat/fan-media-workbench 分支开发。参照用户确认的桌面效果图，仅替换机构素材库，保留赛事页、小程序和当前授权边界。

范围为 apps/admin/src/fan-media、必要路由、apps/api 球迷素材接口、针对性测试和交接文档。集成人管理共享契约和最终整合。后端和下载模块的并行工作使用独立工作树，禁止各自提交推送。本轮授权见下。未改生产环境。

[交接](../handoffs/FANUI06.md)

已获本次用户明确授权，允许一次性本地隔离库验证、提交、推送、开 PR，CI 与审查通过后合并 main、清理本次分支。禁止生产迁移、部署、修改 COS 或微信上传。

本次整合审核、视频和图片预览、画质筛选、精选、剪辑包与批量下载，入口沿用管理后台「素材库」。[可编辑设计](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=387-5041) · [接口说明](../API_CONTRACTS.md#fanui06--机构选片工作台)。独立审查提出的筛选后误审、翻页焦点、下载用途和直传设置已修复。分支验证详情见交接。集成及 CI 结果以后续 GitHub PR 记录为准。

[PR #102](https://github.com/xyq-dev/small-city-basketball/pull/102) · BRANCH_ONLY。首轮代码审查完成后，根据独立权限复核补充赛事目录、跨赛事改绑限制。复跑原专项和本地登录态浏览器联调，待最终提交的 CI 与审查。
