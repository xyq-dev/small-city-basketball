# LIVEOPS09 · 云端四机位导播台设计

2026-12-29 · DONE · MAIN。已通过 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合入主线，见[整合与验收](../handoffs/MATCHDAYINT01.md)。下文保留原阶段记录。

2026-12-28（北京时间） · Codex 独立负责设计与集成 · DESIGN_READY · BRANCH_ONLY

基于 xyq-dev/small-city-basketball 的 main `6359f73a35d9bdd544f3e4ac524c1b9280ce85ed` 建立独立工作树 `/workspace/scratch/e3bee71452ba/scb-live09`，分支 `docs/liveops09-cloud-director`。初始工作树干净。保留既有直播分支及 Figma 画板。

只调整小城市篮球主画布新增分区、设计索引、任务看板、docs/design/LIVEOPS09/ 和本任务记录。交付可编辑稿、交互原型、截图和设计说明。仅同步设计文档并开 PR，不改业务、不合并、不部署、不授权真实平台或创建云资源。

## 进度

保留旧版并保存 Figma 修改前版本。03.08 已建立主控、四机位状态、手机授权试拍、网页核对和 TRTC 监看。动作分为预选、提交切换和云端生效。将演练和真实账号权限分开。

## 设计交付

[主画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=691-50739) · [演练入口](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=696-70942&scaling=scale-down&content-scaling=fixed&starting-point-node-id=696%3A70942) · [设计说明](../design/LIVEOPS09/README.md) · [交接与验收](../handoffs/LIVEOPS09.md)

已完成同一主画布的 54 个演练画板、93 个新增主组件、228 条交互及 18 张预览。已覆盖手机接入、TRTC 监看、网页预选与切换、比分和广告云端合成，以及双路推流、平台核对和安全停止。只读、过期、拒绝、断流和回执不明均有演练入口。

已回读全部连接和页面布局，十条关键路径校验通过。设计在独立分支交付，保留审核，不合并。真实开发、付费云资源、平台授权与开播联调另行安排。
