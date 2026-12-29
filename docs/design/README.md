# UI 设计入口

## 比赛日工作台 · MATCHDAY01

[功能设计、电脑与手机图](MATCHDAY01/README.md) · [任务卡](../tasks/MATCHDAY01.md) · [交接](../handoffs/MATCHDAY01.md)

从机构工作台的「今日赛程」选场次，分开进入记分、导播、广告和赛果复核。首页只读。现有路由、[网页现场模式 PR #120](https://github.com/xyq-dev/small-city-basketball/pull/120) 和待实现功能已分别标注。

## 当前微信小程序视觉规范：WXICON04 V4

[原创双色 SVG 图标与四项主页面设计](WECHAT_DUOTONE_V4.md) · [Figma 可编辑稿](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4259)。四栏首页/赛事/直播/我的；适用全小程序共享主题，既有业务和授权规则不变。

## 历史视觉交付：UI001 微信小程序UI v2

2026-11-01：[可编辑Figma与最新封面](https://www.figma.com/design/BSQ64CrDTJ2P4tOIowOSFk?node-id=48-7)、[200张设计交付、原型、代码差异及前端顺序](WECHAT_UI_V2.md)、[全部画板/角色/状态/68路由矩阵](UI001_SCREEN_INDEX.md)。原127张核心稿保留，另补73张DOC006六项稿；底部首页／赛事／同城／球队／我的，后台与角色工作台单列。17个原型起点；规划及正式接入待验逐项注明。

本次未修改业务实现或生产。原D01文件保留作参考；DOC006文字蓝图已由本轮UI001承接为可编辑视觉初稿和预设关键原型，前端及真实外部仍待实施/验收。


## 需求来源：DOC006六项补充

2026-11-01：[总设计与六份专项](REMAINING_SIX_FEATURES.md)、[UI页面交接与Codex提示词](SUPPLEMENTAL_UI_HANDOFF.md)。保险、地图区域搜索、全国撮合、跨城派单、培训招生、广告分成已完成需求和交互蓝图；可据此开始视觉稿与原型。

DOC006阶段只交文字蓝图；其后UI001视觉初稿见上方。下方D01保留既有文件身份，不计作DOC006新画板；代码和正式外部状态见[当前状态](../CURRENT_STATUS.md)。

## 现有视觉稿：D01商业版Figma全景初稿

2026-10-24：[打开原生Figma导览](https://www.figma.com/design/2jAHpYjdIHqal1nXeoVqm6?node-id=18-2)。10页、94张业务/状态画板，含机构后台、记分媒体、计费、手机观赛/报名与19类异常；另有设计系统及交接板。可编辑组件、变量、部分阶段原型已保存。范围、逐画板链接、实际验证与8张规划功能见[完整设计记录](COMMERCIAL_UI_FIGMA.md)及[D01交接](../handoffs/D01.md)。本轮仅设计，未按新稿修改前端或部署。

## 历史：首版PNG概念图（2026-10-22）

以下四组图片及随附能力描述是2026-10-22的历史快照，保留作视觉来源，不能用于判断当前功能是否已交付。其后单淘汰、分组接淘汰、计费、微信源码及媒体等演进以[当前状态](../CURRENT_STATUS.md)为准；最新UI初稿以上述D01为准。

原始日期：2026-10-22。

视觉方向：深蓝 `#132C49`、活力橙 `#FF6B2D`、浅灰背景 `#F5F7FA`。

这些图片用于确认产品方向，采用示例数据，不是已部署页面或最终交互规范。P01、P02、P03-A、P04-A、P05-A已交付可运行Web/API代码，其中P03-A包含球队、领队授权、报名审核与冻结，P04-A新增共享场地、单循环手工排时和一次正式发布，P05-A新增私有在线记分、服务器时钟及独立确认；这些成果不表示概念图里的小程序、保险上传或直播已完成。实际界面与范围以[UI规范](../UI_SPEC.md)及[当前状态](../CURRENT_STATUS.md)为准，各图队徽和示例数据不能当成业务事实。

## 01 小程序：观赛与数据

首页、赛事中心、比赛详情和球员档案。

![小程序观赛与数据](01-mobile-spectator.png)

## 02 小程序：球队与报名

小程序概念规划：球队管理、赛事报名、球员资料及审核进度，包括未来外购保险凭证上传。P03-A已实现对应的部分Web流程，尚无保险文件或微信接入，不能将此图视为已交付小程序。

![小程序球队与报名](02-mobile-registration.png)

## 03 机构后台：赛事运营

概念展示多赛事、待办、今日比赛、套餐及交付入口。真实Web已具备赛事草稿、球队、报名审核／冻结，以及2–32队单循环生成、共享场地和时间安排、冲突定位、确认发布与只读历史。当前不支持分组／淘汰、自动优化或发布后改期；套餐、赞助和赛后交付仍为规划，概念图示例比分与真实记分数据无关，不能作为真实比赛事实。

P04-A实际界面记录见[草稿与正式赛程视觉证据](../evidence/P04-A/README.md)，维持深蓝／橙色风格及桌面、390宽度可用性。这些截图使用合成HTTP数据；真实业务验收另见[P04-A任务](../tasks/P04-A.md)和[CI39737812114](https://github.com/xyq-dev/small-city-basketball/actions/runs/39737812114)。这些P04截图本身不证明记分或确认能力，P05-A实际交付边界见下节；没有生产部署，OBS仍未接入。

![机构赛事运营后台](03-organizer-dashboard.png)

## 04 现场工作台：专业记分

概念图包含比分、计时、球员事件、撤销及同步状态，不代表专业统计已实现。P05-A真实机构Web工作台已交付球队基础记分、服务器锚点时钟、单端控制、有理由修正及独立确认／重开；未采集的球员篮板、助攻显示“未统计”，不把图中专业布局视为已完成。

实际布局见[P05-A截图及证据边界](../evidence/P05-A/README.md)：深蓝／橙色，1440／390的比赛中和待确认界面，均为本地Chromium153合成HTTP响应。截图只能说明布局；真实写分、丢响应原收据核对、断网停写、确认／重开／重确认另由[CI39743710053](https://github.com/xyq-dev/small-city-basketball/actions/runs/39743710053)验收，交付main为 `3c0bf8408b181d6e96c00b348d7cebb7bad54aef`。排名、公开观赛、可靠离线、专业球员统计及OBS仍未交付。

![现场记分工作台](04-scorekeeper.png)

## 四机位直播导播工作台与手机扫码 · LIVEOPS02

[操作流程与截图](LIVEOPS02/README.md) · [Figma 可编辑导播台](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19625) · [切换演示](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19625&starting-point-node-id=565%3A19625&scaling=scale-down) · [手机接入原型](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19649&starting-point-node-id=565%3A19649&scaling=scale-down)

四路视频源、预选与节目监看、手机接入和断线回退。比分只读，广告排期与曝光统计沿用 LIVEOPS01。演示二维码打开 Figma。

## 双平台扫码开播 · LIVEOPS04

[抖音直播伴侣与微信视频号操作流程](LIVEOPS04/README.md) · [可编辑扫码主屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=621-26885) · [点击演示](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=621-26885&starting-point-node-id=621%3A26885&scaling=scale-down&content-scaling=fixed) · [画板与验收](../handoffs/LIVEOPS04.md)

两路独立对接同一节目。涵盖扫码、采集或推流、单路确认、双路复核与故障恢复。官方窗口为设计示意。

## 四机位导播台 · 开始与结束直播 · LIVEOPS06

[操作流程与截图](LIVEOPS06/README.md) · [Figma 可编辑设计](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=640-39009) · [点击演练](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=641-39295&scaling=scale-down&content-scaling=fixed&starting-point-node-id=641%3A39295)

2026-12-28 独立分支设计交付。包含右上角双按钮、开播前检查、双平台核对、直播状态、结束二次确认及停流回执。抖音与视频号仍分别在官方端开关播。

## 云端四机位导播台 · LIVEOPS09

[设计说明与 18 张预览](LIVEOPS09/README.md) · [Figma 主画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=691-50739) · [点击演练](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=696-70942&scaling=scale-down&content-scaling=fixed&starting-point-node-id=696%3A70942) · [54 张画板索引](LIVEOPS09/SCREENS.md)

手机扫码接入、腾讯云中转、网页选切、云端比分与广告合成、双平台分发和关播核验。当前为设计演练，保留视频号未授权场景。

## 电脑端赛事直播控制台 · LIVEOPS01

[设计说明与预览图](LIVEOPS01/README.md) · [Figma 主屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705) · [点击原型](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=551-18705&viewport=0%2C0%2C0.5&scaling=scale-down&content-scaling=fixed&starting-point-node-id=551%3A18705)

已完成电脑端 OBS 导播、记分台只读同步、广告排期与曝光统计设计。区分节目上屏次数和观众曝光人次，支持按单个赞助商核对。所示平台状态为演示，未在本次交付中接入真实直播、广告上屏或报告服务。手机直接开播仍按 [直播专项](MINI_PROGRAM_MULTIPLATFORM_LIVE.md) 独立推进。
