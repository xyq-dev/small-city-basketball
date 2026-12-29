# LIVEOPS07 · 交接与验收

2026-12-28（北京时间）已核对设计、导播工作树和依赖分支。本轮在现有双平台实现上开发，保留独立审批和官方端开关播要求，不用原型演示状态替代服务端回执。

本地 Chromium 已使用模拟授权、四路合成视频及真实编码回环验证开播、切镜、断流恢复、取消、停止响应丢失及查询。双击曾触发下一层查询，已拦截。抖音仅核对采集时结束按钮曾提前可用，已修正并通过定向单测。首轮 23 个分片，本机接收 H.264 1920 × 1080 30 fps 和 AAC 48 kHz。继续复验最终版本。

## 复核与故障恢复 · 2026-12-28（北京时间）

- 本任务分支以 #126 的 `94f26f17` 为基线。设计依据为 [#127](https://github.com/xyq-dev/small-city-basketball/pull/127)。首个功能提交 `eceb50f` 已推送。
- 复核发现请求完全未送达时等待中的任务可能无法重试。现在先按原 ID 查询，再读取工作区。若回执 404 且场次、任务、源、版本、操作前状态都未变，允许重新确认，不会自动重发。新任务或新一代节目源会解除旧锁，禁止用旧操作关闭新输出。刷新看到其他人发起的停止时，显示只读等待状态。
- 终态以服务端同一任务同一源的 STOPPED 和 ENDED 为准。保留授权、独立审批与版本保护。预演广告、无音源、无实时比分、未核对采集、未批准或过期渠道均不能直接通过双平台检查。

## 验证记录

- 导播台单独运行 `vitest run src/director`，6 个文件、53 项通过。覆盖五项检查、双击、拒绝启动、无权查看操作、部分确认取消、请求未送达、返回丢失、版本冲突、原任务和跨源回执、查询与恢复。首次发现的采集准备状态和新弹窗查询问题复测通过。
- 全仓 `npm run typecheck`、`npm run format:check`、`npm run build` 通过。Vite 仍提示部分压缩分块大于 500 kB。
- 使用 Chromium 演练真实 React 页面、视频编码和独立节目窗。输入为本地四路合成比赛视频与两个测试音源，测试适配器模拟设备、频道配置、独立审批、上传授权、断流和命令回执。验证检查拦截、双击只提交一次、先视频号后抖音、撤销、切镜、单路故障与恢复、取消和 Esc、勾选和反选、停流响应丢失、原请求查询、摘要与返回。页面未报告脚本异常。
- 最终 32 个有序节目分片经测试桥写入项目 FFmpeg 编码器和 127.0.0.1 本地 RTMP 收流端，FFprobe 确认时长 16.354 秒、H.264 1920 × 1080 30 fps、AAC 48 kHz。断开时 FFmpeg 接收端记录 I/O 结束提示，录到的文件完整解码无报错。只证明短时本机链路。
- 没有改动后端和数据库，没有编写或执行迁移。未操作公网平台、正式云服务、真实账号、付费资源或生产环境。未验证真机采集、官方端画面和关播、长时间网络稳定性及真实账单。

## 截图对照

按 [待开播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=641-39295)、[检查通过](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=641-40562)、[直播中](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=641-42145)、[结束二次确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=641-43095)、[完整核对](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=641-44044)、[摘要](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=641-44679) 核对 1586 × 992。按钮位置与颜色、检查行、主操作焦点、确认锁、监看与底部三栏已检查。保留项目节目合成、比分条与广告统计，比赛裁切、时间、文案、管理渠道和查询入口与原型有差异。1280 × 720 保持等比导播布局并留边，弹窗仍可操作。

[主屏和流程截图](../LIVEOPS07.md) · [单路异常](../design/LIVEOPS07/fault.webp) · [1280 主屏](../design/LIVEOPS07/top-small.webp) · [1280 结束核对](../design/LIVEOPS07/end-small.webp)

管理端最终全量回归 `vitest run --maxWorkers=3`，108 个文件、1,189 项全部通过（含以上 53 项）。jsdom 有媒体 load 未实现提示，真实媒体操作另外由 Chromium 演练。12 张截图的引用、文档相对链接与暂存差异空白检查均通过。本次改动仅涉及管理端和对应文档，未在本地重复运行无关模块的数据库、生产演练或小程序测试。远端流水线结果以 PR 为准。
