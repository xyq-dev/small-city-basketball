# MINEUI02 · 小程序「我的」游客首页与授权登录

2026-12-26 Asia/Shanghai 开工。Codex 负责本次集成。仓库 xyq-dev/small-city-basketball，工作区 /workspace/scratch/7a3bbcecc09f/scb。核实干净的稀疏检出 main 与 GitHub main 同为 7513833106f2cbcf9ac86a9f9acef2cc5a87e4b2。新分支 feat/mineui02-guest-login。

仅涉及账号页、相关顶栏样式、公开入口、资源、测试、Figma 与本任务设计、交接及索引。用独立视图区分游客与授权，沿用原登录回调、协议、手机号、会话核验、入队续办及已登录视图。计划验证原生页面模拟、三宽截图、回归和 CI。获准提交、推送、PR，CI 通过后合并并删除本次分支。禁止部署、上传体验版、生产变更及真实推流。

## 交付

- [设计、状态和截图](../design/MINEUI02/README.md)与[交接](../handoffs/MINEUI02.md)已整理。账号页及顶栏、静态资源和自动化测试完成。未改认证接口、服务端、数据库、生产配置或已登录功能。
- 本地 135 项 Node（含补充的 7 项图标与底栏测试）、90 项 Playwright 兼容布局、36 组三宽状态检查通过。集成和主线结果以 GitHub PR、Actions 为准。微信原生编译与真机验收待补。
