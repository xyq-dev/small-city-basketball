# ACCOUNT04 · 精简小程序「我的」

2026-12-21 Asia/Shanghai · REVIEW。负责人及集成人为本轮 Codex 会话。xyq-dev/small-city-basketball，目录 /workspace/scratch/0f901f73dd89/roster，分支 feat/wechat-account-simplify，开始时工作区干净，main 和 origin/main 均为 54cda813f48fbf04710341f6aaf24bb714cb4c65。

范围为 apps/wechat/pages/account、相关入口测试及本任务记录。沿用既有样式和功能，合并重复入口，收起低频功能，隐藏未开放的选项，保持报名、个人授权及分权管理可达。不改接口、生产配置或数据库。

授权开发测试、提交推送和开 PR。审查与 CI 通过后合并 main 并删除本次分支。不部署、不上传小程序、不执行生产迁移。见[交接](../handoffs/ACCOUNT04.md)。

页面、入口测试及合成场景已同步，类型、格式、小程序回归和独立复审通过。原生微信工具、真机、GitHub CI 及合并状态分别核验。

首轮 PR #98 的浏览器测试发现旧场景依赖无配置时显示不可用按钮。已更新 tests/e2e/courtside.spec.ts 的渠道样例和断言，本地移动端 9 项通过。
