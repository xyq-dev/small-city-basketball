# MATCHDAYINT01 · 记分台、比赛日设计和四机位导播整合

2026-12-29 · DONE · MAIN。经 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合并至 [dc9a5b7d](https://github.com/xyq-dev/small-city-basketball/commit/dc9a5b7d63332352262c0a1d53bb4bafe2a98f0f)。[PR](https://github.com/xyq-dev/small-city-basketball/actions/runs/52453935493) 和 [main](https://github.com/xyq-dev/small-city-basketball/actions/runs/52458373515) 各 4 项检查通过。未部署、未执行生产迁移、未上传体验版。

基线为 main `f311827760f519f84f01e1e9419e50eeef9d4502`，工作目录 `/workspace/scratch/518bcd0e9e83/scb`，整合分支 `integration/matchday-liveops`。本轮按用户要求测试并合并分支。保留 WATCHWX01 的公开观赛及此前视频号功能。禁止生产迁移、开通付费资源、部署、实际推流及上传体验版。原任务卡中的分支状态是各阶段交付记录。

## 来源及历史检查

| PR | 任务 | 来源分支 | 提交 | 原分支检查 |
| --- | --- | --- | --- | --- |
| [#120](https://github.com/xyq-dev/small-city-basketball/pull/120) | [WEBSCORER01](../tasks/WEBSCORER01.md) | feat/webscorer01-courtside | `af65722a7b` | [通过](https://github.com/xyq-dev/small-city-basketball/actions/runs/52045767912) |
| [#121](https://github.com/xyq-dev/small-city-basketball/pull/121) | [MATCHDAY01](../tasks/MATCHDAY01.md) | docs/matchday-workbench-01 | `786c835edf` | 文档检查 |
| [#123](https://github.com/xyq-dev/small-city-basketball/pull/123) | [LIVEOPS02](../tasks/LIVEOPS02.md) | docs/liveops02-four-camera | `f36d0be0ad` | 文档检查 |
| [#124](https://github.com/xyq-dev/small-city-basketball/pull/124) | [LIVEOPS03](../tasks/LIVEOPS03.md) | feat/liveops02-four-camera | `f91aeb4cf4` | [通过](https://github.com/xyq-dev/small-city-basketball/actions/runs/52131394259) |
| [#125](https://github.com/xyq-dev/small-city-basketball/pull/125) | [LIVEOPS04](../tasks/LIVEOPS04.md) | docs/liveops04-dual-platform | `94754fcc9e` | 文档检查 |
| [#126](https://github.com/xyq-dev/small-city-basketball/pull/126) | [LIVEOPS05](../tasks/LIVEOPS05.md) | feat/liveops05-dual-platform | `94f26f178c` | [通过](https://github.com/xyq-dev/small-city-basketball/actions/runs/52186802041) |
| [#127](https://github.com/xyq-dev/small-city-basketball/pull/127) | [LIVEOPS06](../tasks/LIVEOPS06.md) | docs/liveops06-broadcast-controls | `1e84f2f844` | 文档检查 |
| [#128](https://github.com/xyq-dev/small-city-basketball/pull/128) | [LIVEOPS07](../tasks/LIVEOPS07.md) | feat/liveops07-broadcast-controls | `525f31e6ce` | [通过](https://github.com/xyq-dev/small-city-basketball/actions/runs/52194988832) |
| [#129](https://github.com/xyq-dev/small-city-basketball/pull/129) | [LIVEOPS08](../tasks/LIVEOPS08.md) | feat/liveops08-rtmp-rtmps | `433d9baae2` | [通过](https://github.com/xyq-dev/small-city-basketball/actions/runs/52212430717) |
| [#130](https://github.com/xyq-dev/small-city-basketball/pull/130) | [LIVEOPS09](../tasks/LIVEOPS09.md) | docs/liveops09-cloud-director | `70009a4a22` | 文档检查 |
| [#131](https://github.com/xyq-dev/small-city-basketball/pull/131) | [LIVEOPS10](../tasks/LIVEOPS10.md) | feat/liveops10-cloud-director | `76b95629ac` | [通过](https://github.com/xyq-dev/small-city-basketball/actions/runs/52239337941) |
| [#132](https://github.com/xyq-dev/small-city-basketball/pull/132) | [LIVEOPS11](../tasks/LIVEOPS11.md) | feat/liveops11-lan-director | `3e262e21cf` | [通过](https://github.com/xyq-dev/small-city-basketball/actions/runs/52283103708) |

- #132 已包含 #131、#129、#128、#126。#124 与重放提交 468a0e93 的 `git range-diff` 完全等价，保留两个提交的历史，避免把旧版导播覆盖到最新实现。#120 复用原记分台及其授权和回执。
- 五份设计分别合并并核对共享索引。工作台设计中的规划内容应与功能 PR 区分。文档分支核查了 167 个相对引用、53 张图片和 228 条 LIVEOPS09 原型跳转。
- 旧素材库分支 `feat/fan-selection-workbench-v2` 的 131c3eb2 已随 [#105](https://github.com/xyq-dev/small-city-basketball/pull/105) 进入 main，未重复改动。
- #124 的时钟审查意见已复现。延迟 2 秒取得剩余 8 秒的快照时，原画面只剩 6 秒。改为接收快照时才开始本地扣时，覆盖收到时、1 秒后与超过 4.5 秒未刷新三种情况。

## 验收范围

记分台及导播组件 15 文件共 126 项通过。隔离 PostgreSQL 18.6 两项 LIVEOPS03、10 集成通过。格式、类型检查及构建通过。局域网回环已验证四路合成手机信号、扫码、两个节目接收端、切换、比分、广告、断开回退和结束流程。

新增 [074 云端导播测试任务](../../apps/api/migrations/074_cloud_director_tests.sql)，未执行生产迁移。云端导播默认关闭，需预授权，仅支持限时测试。各平台账号、真实手机、外部推流和云厂商计费均未联调。后续上线需单独核对当时数据库基线与权限清单。

[最终验收与整合](../handoffs/MATCHDAYINT01.md)
