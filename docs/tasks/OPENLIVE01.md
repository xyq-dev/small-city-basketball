# OPENLIVE01 · 开幕式导播与观众入口

2026-12-30 Asia/Shanghai · REVIEW · Codex 集成，基线 main `5a2dda27c674524a0fd1589a3fd6a8382ec23aed`，开工干净，远端 https://github.com/xyq-dev/small-city-basketball.git 。集成目录 `/workspace/scratch/518bcd0e9e83/scb`，分支 `feat/opening-live`。仅在独立的同基线 worktree 分工开发，后缀 api、desk、mini 对应 apps/api、apps/admin、apps/wechat。集成人维护回环检查、接口与任务文档。

12 月 31 日开幕式必须使用后台导播，微信小程序能进入主办方视频号。复用 LIVEOPS11 局域网机位与独立节目窗。导播和彩排不写场次，不触发比赛开赛、计分、收费推流或模拟上线。正式播出由主办方在微信端执行。保留比赛直播原流程。

- 已授权以实际投用为目标升级，代码、环境、账户授权、平台审核和观众实测分别核实。无生产凭据进入仓库。
- 已排程届次沿用原公开观赛和目录授权。未曾公开的真实草稿可由机构管理者二次确认单独公开开幕式，不公开草稿详情。入口有时限，关播后主动撤下。
- 验证范围含隔离 PostgreSQL、跨机构与撤权、管理台、四机位回环、小程序匿名入口和失败降级。真机、生产变更及公开开播单独留证。

[本次交接](../handoffs/OPENLIVE01.md)
本次授权提交推送、CI 通过后合并和清理本次分支。服务器备份后按需迁移升级和微信提审、审核后发布由用户分别转发给 Hermes、Grok Build。在接收现场结果前，发布与观看状态均未核验。
