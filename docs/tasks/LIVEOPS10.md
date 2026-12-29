# LIVEOPS10 · 云端导播核心

2026-12-29 · DONE · MAIN。已通过 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合入主线，见[整合与验收](../handoffs/MATCHDAYINT01.md)。下文保留原阶段记录。

2026-12-28 北京时间 · Codex 唯一集成人 · REVIEW · BRANCH_ONLY

已核对 xyq-dev/small-city-basketball，main 6359f73a，基于 #129 433d9baae27d2ecddeaf4f0de12cc5b610e02e5b 创建独立工作树 /workspace/scratch/e3bee71452ba/scb-live10 的 feat/liveops10-cloud-director，初始干净。设计来源 #130。

范围为手机扫码、TRTC 中转、云端选切合成、测试推流及关闭网页后的连续性，涉及导播、控制 API、契约、测试及文档。允许隔离开发、测试、提交、普通推送、PR。不合并、不部署、不执行生产迁移、不用真实平台或新建付费资源。

## 开发检查点

已接通机位、云端测试任务、SDK 适配器及两组接口。074 用于保存任务编号、已提交顺序、授权绑定、设备摘要和回收状态。已在隔离 PostgreSQL 核验四机、并发启动、比分更新、角标撤下、回切与停止。正在验证浏览器关页后的真实本机媒体链路。

已通过两轮四个独立手机页、四张邀请二维码、Chromium 假摄像头、FFmpeg 和本机 RTMP 收流的闭页测试。服务端另增加无导播请求时连续验流成功的抽样跨度，供真实联调核对。

## 分支交付

已完成代码和本地验证，详见[操作手册](../design/LIVEOPS10/README.md)与[交接记录](../handoffs/LIVEOPS10.md)。正式测试前仍缺腾讯云 TRTC 与 CSS 隔离配置，真实关页续播待验证。独立 PR 只指向 #129 业务基线，保留 #130 设计 PR，不合并、不部署。
