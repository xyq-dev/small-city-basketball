# LIVEOPS03 · 四机位直播导播开发

2026-12-29 · DONE · MAIN。已通过 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合入主线，见[整合与验收](../handoffs/MATCHDAYINT01.md)。下文保留原阶段记录。

2026-12-27　负责人及集成人 Codex　REVIEW

- 仓库 `xyq-dev/small-city-basketball`，独立 checkout `/workspace/scratch/e3bee71452ba/scb`，基于 main `5635fb74e86997087069fb02b2e90d6b8acc530c`，开工干净，分支 `feat/liveops02-four-camera`。设计来源 [LIVEOPS02](https://github.com/xyq-dev/small-city-basketball/pull/123)，不依赖未合并 PR 的业务代码。
- 范围为导播与采集页面、路由、WebRTC 信令、直播输入、服务器比分与广告素材、相关合同、测试、操作说明及必要的网关请求体上限。独立工作树分隔手机、信令和节目输入，共享文件由集成人写入。
- 授权开发、隔离测试、提交推送和开 PR。禁止合并、部署、正式开播和生产数据操作。无新增数据库迁移。
- 计划核验权限、掉线与替换、分数变化、广告计时和撤下、媒体解码、双平台状态以及桌面与手机截图。

## 开发检查点

已接入 01 采集、三路手机 WebRTC、PVW/PGM、记分台、混音、广告投放与节目上传。PG 清洁隔离库 E01、P06、LIVEOPS03 共 20 项通过。四浏览器截图已验证同时在线、硬切、淡变和回全场。后续核验真实本机收流、异常恢复和全仓检查，未使用任何外部账号。

## 送审

四路浏览器联调、RTMP 本机收流与独立视频广告复验通过。保留全量数据库回归未全绿及高负载时上传超时风险，详见[测试交接](../handoffs/LIVEOPS03.md)。独立分支送审，不合并、不部署。
