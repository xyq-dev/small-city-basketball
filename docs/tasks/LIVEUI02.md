# LIVEUI02 · 双平台直播工作台 V1

## 2026-12-21 云端复审

Codex 云端负责本轮修复与整合。复用 `feat/live-studio-dual-platform`，接手提交 `8b43a5be`，起点 `origin/main` 为 `b7186d8b`。仅修正小程序推流权限、同播许可的展示依据和仅选视频号行为，补充回归测试与交接证据。

用户授权验证后提交、普通推送、创建 PR，CI 通过后合并 main 并删除本次分支。禁止部署、上传、真实推流和操作生产数据。分支送审状态为 REVIEW，验证与接手基线见[本轮交接](../handoffs/LIVEUI02.md)。最终合并提交和 CI 以[该分支的 PR](https://github.com/xyq-dev/small-city-basketball/pulls?q=is%3Apr+head%3Afeat%2Flive-studio-dual-platform) 为准。

首轮 PR #94 的监播兼容测试仍查找旧版占位按钮。补充当前监播页的未决操作回归，校验三种宽度下按钮状态和实际命令拦截。修复限于本功能的测试及记录。

合并前复核 PR 内三条审查意见，补回监播管理者撤销入口、关闭检查页切换前的试镜、保护比分免受旧请求覆盖。复用原有命令，限本页及配套测试，重新跑完整 CI。

追加核对监播标题，云端连接中或部分平台异常时按实际观察状态呈现，禁止仅凭开播请求显示推流成功。

接入检查只刷新数据，离开后不得覆盖监播。比分沿用五秒轮询，比赛计时按服务端时间锚点逐秒显示。

## 初次实施记录（历史）

2026-12-21，Grok 负责本分支实施。仓库 `xyq-dev/small-city-basketball`，工作目录 `D:\Projects\scb-liveui02-b7186d8b`，分支 `feat/live-studio-dual-platform`，基线 `origin/main` = `b7186d8b3e51531a67c62846405c27f3896e2a70`。

用户授权本地开发、独立分支、允许范围内改代码、隔离测试和 UI 截图。禁止 commit、push、PR、合并、pack、上传体验版、部署、Migration、生产数据和正式推流。

- 目标：按已确认 Figma LIVEUI02 V1 完成微信小程序直播工作台，复用现有 streaming 命令与单路 live-pusher。
- 允许路径：直播工作台页面、直播工具函数、直播组件与图标、授权比赛详情入口、本次测试、本任务卡与交接。
- 不改支付、会员、交易、报名、正式记分规则、服务端安全策略和计费。
- 设计：[Figma 总稿](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=358-7247) · [LIVEUI01](../design/LIVEUI01.md)
- 交接：[handoffs/LIVEUI02.md](../handoffs/LIVEUI02.md)

状态：IN_PROGRESS。整合：LOCAL_ONLY。本地实现与隔离测试已完成，真实平台推流、真机试镜和微信原生截图未完成。
