# 任务看板

## SOLOLIVE01 · 单人直播助手

2026-12-31 · [任务卡](tasks/SOLOLIVE01.md) · [交接](handoffs/SOLOLIVE01.md) · [设计与截图](design/SOLOLIVE01/README.md)。选场、开场解说、同步记分、赛后补录、战报审核、录像集锦。合并门禁以本次 PR 检查为准。

## AISTEWARD01 · 主办方赛程管家

2026-12-30 · [任务卡](tasks/AISTEWARD01.md) · [交接](handoffs/AISTEWARD01.md)。同届上传表格、日期核对、短间隔确认、球队补录及匿名赛程公告。沿用正式记分前的资格审核和冻结条件。合并门禁以本次 PR 的检查结果为准。

## NOTICE01 · 32 队报名期赛程公告

2026-12-30 · [任务卡](tasks/NOTICE01.md) · [交接](handoffs/NOTICE01.md)。主办方先发布 48 场小组赛与 8 个附加赛占位，观众可匿名查看，球员资格审核与冻结继续强制执行。

## OPENLIVE01 · 无对阵开幕式导播

2026-12-30 · [任务卡](tasks/OPENLIVE01.md) · [现场步骤与验证](handoffs/OPENLIVE01.md)。复用比赛机位、独立节目窗与本届视频号。生产、微信真机与发布单独核验。

## ORGWX01 · 小程序主办方赛事管理

2026-12-29 · [任务卡](tasks/ORGWX01.md) · [可编辑设计与八屏实装](design/ORGWX01/README.md) · [分支验证记录](handoffs/ORGWX01.md)。覆盖建赛、球队及赛程导入、发布检查、比赛日和记分、战报与海报审核。075 已编写并在隔离库验证。[主体功能 #136](https://github.com/xyq-dev/small-city-basketball/pull/136) 七项 CI 通过后合入 c8989211。模板和工作表专项跟进见任务卡。未部署、未执行生产迁移、未上传体验版。

## MATCHDAYINT01 · 网页记分与四机位导播

2026-12-29 · DONE · MAIN。经 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合并至 [dc9a5b7d](https://github.com/xyq-dev/small-city-basketball/commit/dc9a5b7d63332352262c0a1d53bb4bafe2a98f0f)。[PR](https://github.com/xyq-dev/small-city-basketball/actions/runs/52453935493) 和 [main](https://github.com/xyq-dev/small-city-basketball/actions/runs/52458373515) 各 4 项检查通过。未部署、未执行生产迁移、未上传体验版。

整合 12 个 PR，覆盖场边记分、比赛日设计、双平台节目窗口、推流控制、限时云导播测试和局域网四手机接入。见[来源与测试](tasks/MATCHDAYINT01.md)和[合并记录](handoffs/MATCHDAYINT01.md)。下方为各阶段原始记录。未部署，未执行生产迁移。

## WATCHWX01 · 全国观赛与球队关注

2026-12-29 已通过 [PR #133](https://github.com/xyq-dev/small-city-basketball/pull/133) 合并至 main，合并提交 [7f0ab025](https://github.com/xyq-dev/small-city-basketball/commit/7f0ab025c9108599dcd95bed1cc7cfd14612b5ed)。PR 与合并提交各 7 项 CI 通过。首页按行政地区和本地关键词发现多赛事，赛事与比赛详情共用公开赛程，新增整届总览、交叉筛选和本机球队关注。游客可看，无需入队。未改服务端和数据库，未部署、未上传体验版。验证与合并记录见下方交接。

[设计与截图](design/WATCHWX01/README.md) · [任务卡](tasks/WATCHWX01.md) · [交接与验证](handoffs/WATCHWX01.md)

## LIVEOPS09 · 云端四机位导播台设计

2026-12-28　[设计稿 #130](https://github.com/xyq-dev/small-city-basketball/pull/130) 完成原型核验。Figma 覆盖接入、监看、选切、合成、推流与停止。没有业务改动、真实开播或部署。

[设计说明](design/LIVEOPS09/README.md) · [任务卡](tasks/LIVEOPS09.md) · [交接与验证](handoffs/LIVEOPS09.md)

## LIVEOPS06 · 四机位导播台开播与结束设计

2026-12-28，[设计稿 #127](https://github.com/xyq-dev/small-city-basketball/pull/127) 完成原型核验。只交付 Figma 和设计说明，不代表功能上线。

[任务卡](tasks/LIVEOPS06.md) · [流程与可编辑设计](design/LIVEOPS06/README.md) · [验收与交接](handoffs/LIVEOPS06.md)

## LIVEOPS04 · 抖音与微信视频号扫码开播设计

2026-12-28 · [设计稿 #125](https://github.com/xyq-dev/small-city-basketball/pull/125)。[任务卡](tasks/LIVEOPS04.md) · [设计稿与现场步骤](design/LIVEOPS04/README.md) · [交接和验证](handoffs/LIVEOPS04.md)。仅设计原型，未接入真实账号或开播。

## LIVEOPS02 · 四机位导播与手机配对

2026-12-27，[设计稿 #123](https://github.com/xyq-dev/small-city-basketball/pull/123) 交付 Figma 与操作说明。覆盖四机位预选、接入核验、切换、解绑和断线恢复。

[任务卡](tasks/LIVEOPS02.md) · [设计与操作说明](design/LIVEOPS02/README.md) · [验收](handoffs/LIVEOPS02.md)

## MATCHDAY01 · 比赛日工作台功能设计

2026-12-27，[设计稿 #121](https://github.com/xyq-dev/small-city-basketball/pull/121) 包含选场、岗位分工、记分交接和广告统计。下列任务卡与交接保留原设计阶段的授权和验证范围。

[任务卡](tasks/MATCHDAY01.md) · [设计与配图](design/MATCHDAY01/README.md) · [交接与验证](handoffs/MATCHDAY01.md)

## LIVEWX01 · 主办方视频号与小程序比分

2026-12-27 已合并 [#122](https://github.com/xyq-dev/small-city-basketball/pull/122) 至 main，合并提交 [e33f4f21](https://github.com/xyq-dev/small-city-basketball/commit/e33f4f211e98b294934849ee8efa854b2ef1be03)。[PR 检查](https://github.com/xyq-dev/small-city-basketball/actions/runs/52127610103) 4/4 通过。

赛事主页按届授权，推流配置按场保存。公开看台从记分台读取总分、分节和时钟，观众点击打开主办方视频号主页。迁移 073 仅在隔离库验证。未部署、未上传体验版，跨主体真机跳转待核验，AI 导播留到下一阶段。

[设计与对照](design/LIVEWX01/README.md) · [任务卡](tasks/LIVEWX01.md) · [交接与验证](handoffs/LIVEWX01.md)

## LIVEOPS01 · 电脑导播与广告统计设计

2026-12-27，Codex。设计范围 DONE。已核对主画布和原型连线。真实排期执行、OBS 画面核验与报告导出另立开发任务。

[任务卡](tasks/LIVEOPS01.md) · [设计交付](design/LIVEOPS01/README.md) · [验收](handoffs/LIVEOPS01.md)

## LIVEOPS05 · 双平台扫码开播（阶段记录）

2026-12-28，`feat/liveops05-dual-platform` 在 main `6359f73a` 上重放 [#124](https://github.com/xyq-dev/small-city-basketball/pull/124) 的四机位实现，接入本场视频号配置和审批、独立 PGM、官方扫码指引与双路人工确认。未合并、未部署，真实平台与账号待现场核验。

[现场流程](LIVEOPS05.md) · [任务卡](tasks/LIVEOPS05.md) · [交接与验证](handoffs/LIVEOPS05.md)

## LIVEOPS03 · 四机位导播与手机扫码接入（阶段记录）

2026-12-27，基于 `5635fb74`。实现采集卡与三路手机、节目切换、记分台同步、广告播放和浏览器节目上传，沿用 E01 双渠道与审批。未修改生产环境，真机、云入口及实际观众端仍需现场核验。

[任务卡](tasks/LIVEOPS03.md) · [操作说明](LIVEOPS03.md) · [验证边界](handoffs/LIVEOPS03.md)

## MINEUI04 · 「我的」菜单与底栏间距

2026-12-27，基线 `ffa38b13`。账户页沿用首页的自适应布局，菜单在页头与导航之间独立滚动。登录、赛事、投稿和底部导航行为保持不变。离线布局回归和截图对照见[交接](handoffs/MINEUI04.md)及[任务卡](tasks/MINEUI04.md)。微信真机待验收，未部署、未上传体验版。

## MULTIEVENT01 · 微信多赛事管理

2026-12-26，基线 `b44ac7b6`。新增「我的赛事」「创建赛事」，本届工作台按排赛与比赛日呈现。账户私有草稿只在本机保存，正式机构赛事复用现有权限。API 列表和详情补充当前岗位、管理资格与已通过球队数。没有新增迁移。本分支验收记录与主线 CI 分开，未部署、未上传体验版，AI 接入留到下一阶段。

[四屏设计及截图](design/MULTIEVENT01/README.md) · [任务卡](tasks/MULTIEVENT01.md) · [测试与交接](handoffs/MULTIEVENT01.md)

## MINEUI03 · 主包瘦身和授权页修正

2026-12-26，基线 `581fe62b`。打包排除六张旧图，加入 1950 KiB 预警，修复登录协议文字对齐及验证码禁用背景。登录逻辑不变。实际主包大小和真机效果需微信端复验。未部署、未上传体验版。

[设计与截图](design/MINEUI03/README.md) · [任务卡](tasks/MINEUI03.md) · [测试与交接](handoffs/MINEUI03.md)

## MINEUI02 · 小程序「我的」未登录界面与授权登录页

2026-12-26，基线 `75138331`。游客可浏览公开内容，个人入口在会话核验后续办。保留微信、手机号及协议流程。本地三宽对照完成，微信原生编译与真机验收待补。未部署、未上传体验版。

[设计与截图](design/MINEUI02/README.md) · [任务卡](tasks/MINEUI02.md) · [测试与交接](handoffs/MINEUI02.md)

## LIVEUI04 · 首页与直播真机视觉精修

2026-12-26，起点为 main 的 PM03 合并提交 `a0e9a764`。四个主入口统一导航，修正赛事筛选、预告、平台账号、回放标题、空态按钮和首页滚动区域。集成记录见对应 PR 与主线 CI，真机扫码验收另行记录。未部署、未上传体验版、未真实推流。

[设计与截图](design/LIVEUI04/README.md) · [任务卡](tasks/LIVEUI04.md) · [测试与交接](handoffs/LIVEUI04.md)

## MINEUI01 · 微信小程序「我的」登录

2026-12-25，基线 `59491fd5`。按确认图调整游客登录、可选头像昵称和公开浏览入口，保留原有认证方式、协议同意、入队返回及四项导航。仅代码与设计交付，未上传体验版、未部署。

[设计与三宽截图](design/MINEUI01/README.md) · [任务卡](tasks/MINEUI01.md) · [验证交接](handoffs/MINEUI01.md)

## LIVEUI03 · 小程序直播菜单

基线 [FANUI13 #110](https://github.com/xyq-dev/small-city-basketball/pull/110) `59491fd5`。直播看台接通已核验平台、现场计时、单场日历预约、回放和集锦，首页区分直播与比分。仅扩展公开赛程的直播视图。合并与 CI 以对应 PR 记录为准，未部署、未上传体验版、未真实推流。

[设计与三宽对照](design/LIVEUI03/README.md) · [任务卡](tasks/LIVEUI03.md) · [验证与交接](handoffs/LIVEUI03.md)

## FANUI13 · 单页素材库

基线 [FANUI12 #109](https://github.com/xyq-dev/small-city-basketball/pull/109) `7eead3fe`。本次交付限管理后台 Web。按比赛日看图、筛选、预览和批量下载，按原权限管理素材，回收站保留 30 天。群众上传、API 与数据库不变。仅代码集成，生产发布和登录后验收另记。

[设计及浏览器对照](design/FANUI13/README.md) · [任务卡](tasks/FANUI13.md) · [验证与交接](handoffs/FANUI13.md)

## FANUI12 · 比赛日自动归档与素材管理

基线 [FANUI11 #107](https://github.com/xyq-dev/small-city-basketball/pull/107)。包含管理端归档、筛选、批量下载、素材整理、30 天回收站及服务端清理。群众直传不增加步骤。发布须按 071、072 升级并同步授权，再更新 API 和管理 Web。代码验收与线上验收分开，合并不代表上线。[设计与截图](design/FANUI12/README.md) · [任务卡](tasks/FANUI12.md) · [交接](handoffs/FANUI12.md)

[FANUI12 #108](https://github.com/xyq-dev/small-city-basketball/pull/108) 已合并。后续补充工作台首 400 条以外的原片下载队列刷新核验，沿用 071、072，无额外迁移。

## FANUI11 · 素材库统一后台导航

基线为 2026-12-24 核对的 [FANUI10 #106](https://github.com/xyq-dev/small-city-basketball/pull/106) 合并提交 `4e82b693e8700f0b208447fc95a62e79f801bc26`。素材库复用管理后台文字侧栏和手机抽屉，桌面专注模式仍可隐藏导航。隔离验证见[任务卡](tasks/FANUI11.md)和[交接记录](handoffs/FANUI11.md)。发布范围仅管理后台 Web，线上验收另行记录。

## FANUI10 · 选片预览、时间轴与下载

以已合并的 [FANUI09 #105](https://github.com/xyq-dev/small-city-basketball/pull/105) 为基线。已接入临时预览、相邻镜头预载、封面重试、时间轴缩放与工作台内下载队列。本地隔离验证已完成。合并须通过 CI 和独立审查，生产部署另行安排。[任务卡](tasks/FANUI10.md) · [交接与验证](handoffs/FANUI10.md)

## FANUI09 · 选片工作台第二阶段

本阶段沿用现有项目和原片接口。提交审查后须通过 CI 和独立审查才能合并，部署另行安排。[任务卡](tasks/FANUI09.md) · [交接与验证](handoffs/FANUI09.md)

## FANUI08 · 统一后台与选片项目

FANUI08 仅覆盖第一阶段。服务器发布、生产 070 迁移和生产账号验收均为独立操作。[任务卡](tasks/FANUI08.md) · [交接与验证](handoffs/FANUI08.md) · [对应 PR 和 CI](https://github.com/xyq-dev/small-city-basketball/pulls?q=is%3Apr+head%3Afeat%2Ffan-selection-projects)。

## LIVEUI02 · 双平台直播工作台

[任务卡](tasks/LIVEUI02.md) · [交接与验证](handoffs/LIVEUI02.md) · [对应 PR](https://github.com/xyq-dev/small-city-basketball/pulls?q=is%3Apr+head%3Afeat%2Flive-studio-dual-platform)。小程序从比赛详情进入直播工作台。平台账号核验与小程序推流权限、同播许可分开显示。多视频号无唯一选择时须手选，保持既有独立审批。未执行生产部署和真实推流。

## TEAM01 · 微信登录、自由建队与报名参赛

[任务卡](tasks/TEAM01.md) · [确认稿](design/TEAM01/README.md) · [交接](handoffs/TEAM01.md)。自助建队、扫码入队与正式报名分开。展示资料按账号复用，报名按本届授权和锁定快照处理。新增迁移 066、067，生产与体验版状态另行核验。

## ROSTER03 · 球员档案与双表报名

[任务](tasks/ROSTER03.md) · [设计与 Figma](design/ROSTER03/README.md) · [验收证据](evidence/ROSTER03/README.md) · [交接](handoffs/ROSTER03.md)。同一账号复用本人资料和近期证件照，按届确认、领队核定、主办方锁定后导出报名表和运动员相册。交付范围到合并，生产变更与体验版上传另行执行。

## COS-FIX-01 · 对象存储最小权限读取

[任务](tasks/COS-FIX-01.md) · [交接](handoffs/COS-FIX-01.md) · [证据](evidence/COS-FIX-01/README.md)。[PR #87](https://github.com/xyq-dev/small-city-basketball/pull/87) 已合并，提交 `a82fbecdd21d07d067e0147e21f24636d7e83a90`。不改权限清单，不新增迁移。位置设置里的同类查询另行记录，本次未改。生产未部署。

## FANUI03 · 首页直传与后台素材库

[任务](tasks/FANUI03.md) · [设计](design/FANUI03/README.md) · [验收](evidence/FANUI03/README.md) · [交接](handoffs/FANUI03.md)。[PR #86](https://github.com/xyq-dev/small-city-basketball/pull/86) 已合并，合并提交 `90053fcfc67b4af58b9fae4dfc397107d209c7cb`。村民从首页选照片或视频即可上传，系统记录上传完成时间。管理员不用先建赛事。064 未在生产执行。

## PM02 · 球员市场二期

[任务](tasks/PM02.md) · [设计与契约](design/PM02/README.md) · [Chromium 对照](evidence/PM02/README.md) · [交接](handoffs/PM02.md)。已合并 main `cd1ae13465c0398f936aa730f8a06a2ed9fd7636`，GitHub 七项检查在 `9731e994954fcca14c77d653761c4be81aece7ad` 通过，开发分支已删除。自由约球与赛事邀请分开。063 只在隔离库执行。未部署、未开真实支付、未发布微信。

## WXPAIR01 · 小程序直播与我的

[任务](tasks/WXPAIR01.md) · [六屏对照](design/WXPAIR01/README.md) · [交接](handoffs/WXPAIR01.md)。直播聚合比分、预告、回放与可核验的观赛账号。个人中心整理游客登录、常用入口与分权工作台。仅小程序端变更，CI 与合入以本次 PR 记录为准，未部署、未发布，微信真机待验。

## WXKEY02 · 后台管理微信小程序登录

[任务记录](tasks/WXKEY02.md) · [页面与截图](design/WXKEY02/README.md) · [运维交接](handoffs/WXKEY02.md)。在原凭据页编辑发布协议、检测连接并分别管理微信登录与新用户自动注册。062 已在隔离库验证，需选择后台管理模式。上线默认不发布协议、不开登录或注册。真实微信和真机验收待完成。

## WXKEY01 · 后台设置微信小程序凭据

[任务与验收](tasks/WXKEY01.md) · [运维交接](handoffs/WXKEY01.md)。独立设置 AppSecret，保留登录与注册审批。迁移 061 已在隔离库验证。生产未改。

## PM01 · 球员市场与单场组合报价

[任务卡](tasks/PM01.md) · [9 张可编辑设计稿与报价规则](design/PM01/README.md) · [验收](evidence/PM01/README.md) · [交接](handoffs/PM01.md)。本地验证完成，远端结论以该提交的 Application checks 与 PR 为准。新增 058–060，未部署或执行生产迁移。

## WXAUTH06 · 手机端双登录和协议注册

[任务](tasks/WXAUTH06.md) · [设计](design/wechat-auth-v6/README.md) · [验收](evidence/WXAUTH06/README.md) · [交接](handoffs/WXAUTH06.md)。正式信息确认前保持新注册关闭，不部署；Git 集成仅在验证通过后进行。

## WXICON04 · 小程序 V4 原创双色图标与视觉统一

[任务](tasks/WXICON04.md) · [设计稿与规范](design/WECHAT_DUOTONE_V4.md) · [截图验收](evidence/WXICON04/README.md) · [交接](handoffs/WXICON04.md)。四主页面和子页统一配色与图标；保留所有业务授权。GitHub CI 与合并状态以实际 PR 为准；不部署、不发布微信。

## LIVEUI01 · 石鼓镇渔网杯直播与看台

[PR #78](https://github.com/xyq-dev/small-city-basketball/pull/78) · [任务](tasks/LIVEUI01.md) · [设计与交互](design/LIVEUI01.md) · [验收](evidence/LIVEUI01/README.md) · [交接](handoffs/LIVEUI01.md)。工作台支持单路采集、独立管理视频号和抖音。观众按公开分组查比赛，外站核验后才展示账号。分支验收与 GitHub CI 分开记录，未发布微信或部署生产。

## ACCOUNT03 · 小程序「我的」V3

[任务](tasks/ACCOUNT03.md) · [可编辑设计](design/account-v3/README.md) · [验收](evidence/ACCOUNT03/ACCEPTANCE.md) · [部署边界](handoffs/ACCOUNT03.md)。保留所有原有业务能力及四项底栏，优化个人事务、素材、篮球活动、服务设置及游客登录体验。[PR #75](https://github.com/xyq-dev/small-city-basketball/pull/75) 已合并；视觉后续以 WXICON04 已确认 V4 为准，继续保留 V3 业务与安全状态。生产和微信发布独立。

## ROSTER02 · 本届名单与运动员相册

[PR #73](https://github.com/xyq-dev/small-city-basketball/pull/73) 已合并，包含本届群邀请、领队审核、球员资料、外援上限和锁定后的高清名册。见 [任务](tasks/ROSTER02.md)。生产与微信发布分开，按 [部署交接](handoffs/ROSTER02_DEPLOY.md) 交给人执行。

## UIR01 · 设计评审资料归档

[任务原始记录](tasks/UIR01.md) · [设计交接](handoffs/UIR01.md) · [V1](design/ui-review-v1/README.md) · [V2.1](design/ui-review-v2/README.md)。历史设计中的功能取舍仍须以已确认的实施记录为准。

## USER01 · 设计提案归档

[设计提案](design/USER01_USER_MANAGEMENT.md) · [原始任务卡](tasks/USER01.md) · [交接记录](handoffs/USER01.md)。实施范围与验收条件待业务评审。

## FANMEDIA01 · 球迷素材投稿

小程序从图片视频、赛事视频、比赛详情和我的投稿进入。后台在现有赛事中心增加球迷素材。商业广告授权默认不勾选。详见 [任务](tasks/FANMEDIA01.md) 与 [部署交接](handoffs/FANMEDIA01_DEPLOY.md)。

## MOBILE27 · 城市球场双端界面

[PR 68](https://github.com/xyq-dev/small-city-basketball/pull/68) 跟踪五栏 H5 与小程序公共界面。见[设计](design/mobile27/README.md)和[交接](handoffs/MOBILE27.md)。合并与检查以 PR 状态为准，生产与微信发布独立进行。

## POSTER02（2026-12-04 Asia/Shanghai；DONE / MAIN；未部署）

[PR67](https://github.com/xyq-dev/small-city-basketball/pull/67)已正常合并为 `cc790be13507f5df9ffc8c2c5518f1f9b4c124e9`。海报V2完成单一编辑/结构预览、12模板、样式/素材、提示词与AI确认/原快照恢复、赛程/抽签和备份导出；31个可编辑Figma视图、17组件/18变量/14文字样式已归档。手机为后台响应式H5，其他UIR02范围保持。

受检source `c703ae2ae698522e9cb4285bb5b6d7fb4321800f`的[CI294](https://github.com/xyq-dev/small-city-basketball/actions/runs/47137793254) attempt1四作业全部SUCCESS，完整结束日志已读取。管理端981/API源码1515、默认浏览器1629+1705计划跳过、新V2五宽16+24计划跳过、旧海报6、UIR完整84、首次改密10、真实PG147+26+679、原生真实HTTP22、API桌面12/手机12及HTTPS/重启/完整恢复/owned清理均通过。独立源码与最后CSS复审无P1/P2；source/测试merge/实际merge tree相同。

远端/本地开发分支及五个临时worktree/任务分支已删除，USER01保留。已修首屏23px遮挡与320/1024原生文字裁切，保留失败证据及字体/平台/换行差异，不称逐像素或真机通过。[最终证据](evidence/POSTER02/CI_REVIEW.md)、[任务](tasks/POSTER02.md)、[交接](handoffs/POSTER02.md)。API/契约/依赖锁/001–054/小程序未改；未生产部署、执行生产Migration、修改账号或调用真实付费AI。下一步按[固定SHA Web部署](handoffs/POSTER02_DEPLOY.md)交给224 Hermes；FF API保持独立。

## UIR02（2026-12-03 Asia/Shanghai；DESIGN_REVIEW；后台 + 手机H5优先）

用户最新范围：“小城市篮球的ui，先设计后台管理和手机端h5，微信小程序暂时不设计”。后续UI设计和开发排期以此为准；既有UIR01合并成果保留，暂停小程序新增设计、修改和发布，不从旧任务的全稿范围继续扩展小程序。

手机H5按普通用户端规划：首页、赛事、同城、球队、我的；后台沿用七组导航及现有权限。当前已在会话交付后台工作台、H5首页两张藏蓝/橙色方向稿，合成示例数据，供用户确认；不是整套完成、可编辑Figma或运行截图。确认视觉后补齐适用页面/状态，再整理Figma组件、素材、尺寸和交互；新H5应用/路由/登录与接口适配须核验后另实施。本轮未改业务代码、测试/构建/部署/Migration均未执行。见[任务](tasks/UIR02.md)与[交接](handoffs/UIR02.md)。

## UIR01-COMPLETE（2026-12-03 Asia/Shanghai；DONE / MAIN；未部署）

[PR #66](https://github.com/xyq-dev/small-city-basketball/pull/66) 已正常合并为 `653c379cb93efd8b058be15cede5e5765a325eb9`。Figma 已画且适用的 U01–U09、B01–B13 与共享状态完成，后台实际替换为工作台、赛事中心、球队与球员、同城服务、海报工具、更多应用、系统管理七组导航；132个顶层记录已归类，旧功能路由和权限保留。未决定的F01–F12删停、批量审核、统一人员后台、新支付没有据图擅自实施。

受检HEAD `260eedf9c1f27f73e66967f7722f5cbe7e949eb6` 的 [CI #290](https://github.com/xyq-dev/small-city-basketball/actions/runs/47097216013) 四作业全部SUCCESS；root和独立审查者均读取完成日志：后台958/API单测1515、微信1708+1平台skip；完整浏览器1629+1689明确skip、四宽84、海报6、场馆16、首次改密10、1614布局证据通过；PG147+26+679、原生真实API22、真实API桌面12/手机12、账号HTTPS与完整恢复均通过。独立复审及同HEAD自动审查无剩余已确认阻塞；源码、测试merge和实际merge tree相同。实际合并后main的[CI #291](https://github.com/xyq-dev/small-city-basketball/actions/runs/47102927279)另在运行，不能将其预报为通过。

本次远端/本地开发分支、六个临时工作树及任务分支已删除，当前checkout只有main，设计PR63及其他远端分支保留。B05必要的场次字段增量、字体与平台差异已登记；没有声称原稿零差异或微信真机通过。[完整证据](evidence/UIR01-COMPLETE/CI_REVIEW.md)、[任务](tasks/UIR01-COMPLETE.md)、[交接](handoffs/UIR01-COMPLETE.md)。

API、共享契约、依赖锁、Migration001–054无变更；仅隔离CI执行既有迁移链，未部署生产、执行生产Migration、修改账号/密钥/数据或上传微信。Figma播放器、微信工具/真机、Safari、真实高德及生产授权账户未验。下一步Hermes按[固定SHA部署交接](handoffs/UIR01_COMPLETE_DEPLOY.md)核验目标环境及main精确SHA检查后，仅更新兼容的Web静态；登录后的七组菜单与四宽验收不可由匿名200替代。

## UIR01 V2.1（2026-12-03 Asia/Shanghai；DONE / MAIN；未部署）

[PR65](https://github.com/xyq-dev/small-city-basketball/pull/65) 已正常合并为 `fce99f4f0f133be0ae21ff34b5624f489d2c1b3c`。本轮完成全部服务八入口、取消预约与原编号恢复、球队权限、单条报名审核、排赛发布确认、关闭时段和手机后台菜单；首页/五底栏保留，F01—F12、入口合并、批量审核和功能去留仍待决定。可编辑Figma与运行截图已归档，独立验收修复了异常/错对象回执丢原编号及菜单立即Escape竞态。

受检source `de43aa19976e3772e3b30573652cc44ed37a0d46` 的[CI285](https://github.com/xyq-dev/small-city-basketball/actions/runs/47048476957)四作业与[Windows65](https://github.com/xyq-dev/small-city-basketball/actions/runs/47048477048)全部SUCCESS；admin943/API源码1515，微信1667+1平台skip，主PG679、R6 PG147、会员26、原生真实HTTP22、真实API桌面12/手机12、隔离HTTPS与完整恢复通过。用户改为Codex直接验收，独立审查17+2+3、浏览器19+3通过，同HEAD自动复审无finding；source/测试merge/实际merge tree一致。任务远端/本地分支及临时worktree已清理，设计PR63/分支保留。[最终证据](evidence/UIR01/CI_REVIEW.md)。

Figma原型实际回放受WebGL/Loading限制仍未通过，微信真机与Safari未验；没有冒称逐像素还原或生产通过。无API/契约/依赖/Migration001—054变更，未生产部署、执行生产迁移、修改密钥/真实数据或上传微信。下一步由Hermes按[部署交接](handoffs/UIR01_DEPLOY.md)核验固定合并SHA与目标环境，适配时仅更新Web静态；微信单独发布。main自动复跑按其实际状态另验。

## AUTH02（2026-12-03 Asia/Shanghai；DONE / MAIN；生产待发布）

新设置密码统一为6–128个Unicode码点，包含英文大写A–Z和小写a–z各至少一个，不强制数字/符号，保留原文。API注册/初始化/重置/改密/维护/seed，以及Admin和小程序相关入口、文案均已同步；登录和当前密码仍1–128，旧凭据继续核对原哈希。无新Migration，001–054、ACL、哈希、限流、会话撤销和首次改密标记逻辑保持。

[PR61](https://github.com/xyq-dev/small-city-basketball/pull/61)正常merge为 `a08568dc0265e054e33bc7b7f1bf525bfc8fd0ba`。最终source5f98c59的[CI281](https://github.com/xyq-dev/small-city-basketball/actions/runs/47030810299)四作业全部SUCCESS，结束日志已读取：API1515/admin936、主PG679、runtime22、原生真实HTTP22、真实API桌面12/手机12、首次改密专用10及完整恢复通过。source/测试merge/实际merge tree相同，任务远端和本地分支已删除。首CI280遗漏旧纯emoji正例导致1项失败，修正测试后完整复验，不拼接不同head；见[证据](evidence/AUTH02/CI_REVIEW.md)。

六张双尺寸运行截图已实看并归档，手机新提示自然换两行；沿用原布局，AUTH01旧Figma/PNG保留且文案修订有说明。没有生产部署、真实账号/密码重置或生产Migration执行；Hermes按固定SHA和[部署说明](handoffs/AUTH02_DEPLOY.md)仅更新224小城市篮球，保留现有管理员凭据，FF API保持独立。

## AUTH01（2026-12-03 Asia/Shanghai；DONE / MAIN；生产待执行）

管理员临时密码首次登录强制改密已完成：服务器维护工具可为唯一现有账号设置admin别名、随机临时密码及持久标记，保留身份/机构/角色；受限会话不返回业务上下文，服务端拒绝业务访问，改密成功撤销旧会话并要求重新登录。新增054默认false，001–053未改，既有普通账号不受打标。

[PR60](https://github.com/xyq-dev/small-city-basketball/pull/60)正常merge为 `aa39ae7fce43ef1d1661e6cc317a0805606c0316`。受检source443fa5d的[CI278](https://github.com/xyq-dev/small-city-basketball/actions/runs/47005604541)四作业全部SUCCESS，结束日志已读取；admin918/API源码1505、真实PG主组678（含新6+维护5）、runtime22、专用改密浏览器10、HTTPS/完整恢复均通过。source、测试merge及实际merge tree一致；本任务远端/本地分支已删除。[完整证据](evidence/AUTH01/CI_REVIEW.md)。

[可编辑Figma八画板](design/auth01/README.md)、双尺寸实际截图及局部差异已归档。054只在隔离环境执行，本轮没有生产部署、修改真实账号或生成生产密码；下一步由Hermes按固定SHA与[部署交接](handoffs/AUTH01_DEPLOY.md)仅针对224的scb-basketball/3300/scb发布并维护现有管理员，FF API保持独立。最终新密码由用户本人首次登录设置。

## YUWANG01（2026-12-02 Asia/Shanghai；首批DONE / MAIN；整体仍IN_PROGRESS；未部署）

首批场馆预约后台、开放/关闭时段、组织COURT预约只读列表、稳定身份恢复及显式晚场参考已由[PR59](https://github.com/xyq-dev/small-city-basketball/pull/59)正常merge为 `0c94844f8de41980dd30df29f5d30eec2fa960b8`。精确head ab11556a的CI276四作业全部SUCCESS，完整结束日志已读取；admin900/API1502、场馆浏览器6、真实PG及隔离发布/恢复通过，独立复审无剩余P1/P2，head/测试merge/实际merge tree一致。任务远端分支和本次最终checkout本地分支已删除；[合并证据](evidence/YUWANG01/CI_REVIEW.md)。

[可编辑Figma五画面](design/yuwang01/README.md)、组件/变量、PNG和交互说明已补齐，旧POSTER01设计保留；字体/局部布局差异已记录。只改docs的归档不改变已检应用代码。[部署交接](handoffs/YUWANG01_DEPLOY.md)待Hermes按固定SHA与实际生产基线执行，本轮没有生产操作。

来源引用不等于全量业务迁移。球队经费、公益、夜市、成长及继续支付等差额仍待逐域设计和实现；不启用支付或募捐、不部署生产。见[任务](tasks/YUWANG01.md)、[领域映射](design/YUWANG_INTEGRATION.md)、[证据](evidence/YUWANG01/README.md)。

## POSTER01（2026-12-02 Asia/Shanghai；DONE / MAIN；未部署）

设计交接补充：[可编辑 Figma v1](design/poster01/README.md)已完成并核对七个画面，字形/局部布局差异已记录；任务本地及远端分支 `feat/admin-poster-studio` 均已删除。[部署步骤](handoffs/POSTER01_DEPLOY.md)已整理，密钥后续另配。本次补充仅文档，应用代码与下述已验证merge一致。

[PR #58](https://github.com/xyq-dev/small-city-basketball/pull/58) 已正常 merge 至 main `8735835b34d76831d9acf47896dda240a930271b`。渔网杯海报生成器完整功能接入后台「海报制作」：12类模板、预览、图片/Remotion提示词、背景、按账号/机构隔离的本机草稿、排赛/抽签/备份/导出/打印及平台管理员受控AI接口；正式赛事数据和原站保持不变。

[CI274](https://github.com/xyq-dev/small-city-basketball/actions/runs/46860324311) 同一源提交 `ae13428c8b0bb5fe5060d04e60a5255eaf6280a1` 的 admin、api、account-security、production 四作业全部SUCCESS，已读取完成日志。管理860/API1502单测、兼容浏览器1587、海报浏览器6、1572份原有布局PNG守卫；真实PG新专项9（含SELECT-only runtime权限）、旧组660、R6 147、会员26、真实API浏览器桌面12/手机12及隔离HTTPS/完整恢复通过。源提交、测试merge及实际merge tree均为 `8abb40c16a2badd7aa47da8309be22125e29786d`，已核对。

独立复审通过，自动审查线程已处理。无新增Migration；仅隔离数据库执行既有迁移链；未配置真实密钥、未调用付费生图、未部署生产。浏览器证据为合成API，两种视口均已实看；不等于微信/Safari真机或源站逐像素差分。详细见[交付记录](evidence/poster01/CI_REVIEW.md)、[功能/配置](POSTER_STUDIO.md)、[任务](tasks/POSTER01.md)、[交接](handoffs/POSTER01.md)。

## MEMBER03（2026-11-11 Asia/Shanghai；产品/设计文档已同步，业务TODO）

用户已要求按产品经理方案将需求上传GitHub并由Cursor实现。当前首发方向为“免费完整试排→转真实赛事核对→按届采购→首次正式发布”，建议标准99元/8队32场、专业149元/16队128场；正式金额仍以后台发布版本为准，149未自动发布。新月/年销售推广延期，既有周期权益和MEMBER02代码/历史保留。

暖金Figma V4沿用已确认视觉，补齐免费入口、两档单届、试排/转正式及核对；不照旧V3月年三卡实现。正式排赛仍需关闭报名与冻结，报名准备沿原免费流程；登录无机构也能保存当前设备试排，转正式再合法选择空间。原生业务代码未实现，Cursor待认领；未远程派发任务、未运行应用测试或真实支付、未部署/执行Migration/发布正式价格。

入口：[PRD](design/MEMBER03_PRODUCT_REQUIREMENTS.md) · [Figma映射](design/MEMBER03_FIGMA_HANDOFF.md) · [Cursor实施指令](agent-prompts/cursor/MEMBER03_IMPLEMENT.md) · [任务](tasks/MEMBER03.md) · [接续](handoffs/MEMBER03.md)。下方MEMBER01/02为已有实现和历史证据，不被本次文档交付重标为未完成。

## MEMBER02（2026-11-10 Asia/Shanghai，DONE / MAIN；Web首版，生产未部署）

在原商业账本上已实现机构30/365天购买期、全期跨届额度、受控手动续费、原单付款/退款及独立复核、首次正式发布原子激活和已激活赛事到期继续；没有另建比赛状态、钱包或支付系统。专业建议199/1699元对应3/36届（每届16队128场），商业399/3399元对应10/120届（每届32队512场）；年费额度按全期统计、不每月重置。新增响应式Web `/membership` 和独立平台 `/platform/membership`，月年切换、不可变报价核对、订单/用量与错误恢复；用户已确认的[Figma稿](design/MEMBERSHIP_UI.md)保持。原生微信新会员页仍为设计，未实现；球迷基础观赛免费。

[PR54](https://github.com/xyq-dev/small-city-basketball/pull/54)已正常merge至main `fee705bae05c1b987f80777d196c39eb2cf4c58b`。source04415dc、测试merge7714fdb、本地源6113bb2与实际合并tree均da8f6dab，已分别实际读取核对；main843祖先及四份M1文档事实完整保留，无force。[CI258](https://github.com/xyq-dev/small-city-basketball/actions/runs/42799254368)同source四作业全部SUCCESS，root与独立审查均读取完成日志：源码789/1457、微信1638+1平台skip、CLI12/storage11+1环境skip；PG R6147、会员17+合成签名Native9、旧组641（含6历史源守卫）、runtime21；原生页面真实HTTP21、新会员桌面1/手机1、原API桌面12/手机12、实际PG重启、可信HTTPS与228表精确第二PG完整恢复、三suite故障owned清理通过。1581兼容/1566布局PNG不是微信运行时。两旧P2已核实修复并resolve，最终044自动代码审查无finding，独立金融/锁序/隔离/legacy及最终delta复审通过。

四张最终真实API合成业务原图已验hash并由root/Web作者独立查看，专业卡顺序偏差已修；[视觉记录](evidence/MEMBER02/VISUAL_REVIEW.md)保留既有Web壳、较长手机顶部和标签内部横滑差异，不称微信原生像素一致或全部13态截图通过。052已编写并隔离执行，001–051保持，生产未执行；本轮未生产部署/修改正式账号或数据库/发布正式价格/使用真实资金。原生新会员页、真实商户、微信/Safari真机、OBS客户端、旧007生产库非空升级演练另验。主线merge后的自动复跑不替代本次PR同source验收。[任务](tasks/MEMBER02.md)、[交接](handoffs/MEMBER02.md)、[完整证据](evidence/MEMBER02/README.md)。

最终文档归档时本地运行环境连接中断，源码合并和CI已先完成；远端文档与原始证据通过已核验Git对象接续归档。本地最后可核验HEAD为6113bb2，本轮docs/证据有未提交修改，断线后不能声称本地工作区干净。恢复后先保留这些修改，再核验最新main。

## MEMBER01（2026-11-10 17:09 Asia/Shanghai，DONE / MAIN；生产未更新）

[PR53](https://github.com/xyq-dev/small-city-basketball/pull/53)已普通merge至main cd8ed1f8e1b1335b49cf8bbe9270d24c8e89a0e5。source1c2eac2、测试merge84a448f及实际合并tree均145bf061，已分别实际读取核对；保留既有工作与作者分支，无force。[CI250](https://github.com/xyq-dev/small-city-basketball/actions/runs/42782617688)同head四作业SUCCESS，仅admin因外部字体/Chromium安装触job限时后单项重试。最终日志已核对：admin712/API1425，微信1638+1平台skip、PG147+638（旧组含4源码夹具测试）、原生HTTP21、真实API桌面12+手机12、可信HTTPS及精确第二PG恢复/隔离/owned清理；兼容1581、1566布局PNG非微信真机。两张定价草稿截图已下载验hash并由root实际看图，零POST/原目录不变。

已实现99/299/599按届本地价格模板和服务端核对权益六态，未改变原支付/权限/激活守卫；小球迷公开研究、用户已确认的[Figma可编辑稿](design/MEMBERSHIP_UI.md)完成。该卡不包含月年实现；月年Web已由独立MEMBER02交付main；真实商户/原生微信/生产未由本轮验证。两轮代码失败与一轮外部耗时取消均保留，不拼接旧head成功项。[任务](tasks/MEMBER01.md)、[交接](handoffs/MEMBER01.md)。

## TMX01（2026-11-10 14:06 Asia/Shanghai，DONE / MAIN：研究与首批接入）

[PR52](https://github.com/xyq-dev/small-city-basketball/pull/52)已普通merge至main `b8dca5b3053f660b5cbce4ebac60edf0c11a8bf4`。源b11848a、CI测试merge717dbb2及实际merge tree同为36c8160；完整保留PR51/53ac926的39项首页改动。[组合CI42760884290](https://github.com/xyq-dev/small-city-basketball/actions/runs/42760884290)四作业SUCCESS，仅admin外部字体安装超时后同head单项重试。后台678/API源码1397，微信1638+1平台skip；R6 PG147、旧PG组638（含4静态夹具源测试）、原生HTTP21、API浏览器桌面12+手机12、HTTPS与完整恢复通过；1566兼容布局PNG非微信真机，新预演截图目标区已实际复核。

本卡DONE仅指研究、权威预演与培训占用一致性首批源码及隔离验收；无新依赖/端点/Migration，未部署生产。TMX/factory固定源码研究未冒称上游测试通过。时间轴方向已获用户确认，原生可编辑[Figma V1与交接](design/TMX_TIMELINE_UI.md)已完成；新网格/匿名占用端点及逐场锁/持久多方案/裁判台等代码尚未实现。PR2四意见最新代码均有修复，未重复改；既有解析器audit告警已静态分类，依赖升级后续处理。[任务](tasks/TMX01.md)、[接续](handoffs/TMX01.md)、[完整证据](evidence/TMX01/README.md)、[研究](design/TMX_RESEARCH.md)。正式站点、真实OBS/微信/Safari真机不由本轮验收。

## TMX02（TODO，设计已确认，代码未开始）

按[任务卡](tasks/TMX02.md)先审查并冻结匿名资源只读投影，再实现现有DRAFT上的时间轴与手机列表，复用原状态和权限。当前没有新资源日历端点、网格拖放、逐场锁或多方案实现；不扩为生产任务。

## 2026-11-09 21:45 Asia/Shanghai 成功态按钮修复（DONE / MAIN，生产未部署）

[PR #50](https://github.com/xyq-dev/small-city-basketball/pull/50) 已 merge 至 main `a8c94de55915d24e8f670e801bbdf01c6834fe41`。修复头 `baa775845da8297a1d710310717b6b51f3b33fb4`。[CI #42622629475](https://github.com/xyq-dev/small-city-basketball/actions/runs/42622629475) 四作业 SUCCESS。品牌身份与 Linux 软链测试通过。四页隔离成功态 UI 通过；真实账号、真实 API 和真实业务成功流程未验证。未 pack、上传、部署或执行生产 Migration。

## 2026-11-07T02:53+08:00 COS02 后台对象存储（DONE / MAIN，生产未部署）

[PR47](https://github.com/xyq-dev/small-city-basketball/pull/47)已merge至GitHub main：`f6ae8b75dc03040f51d2ad68d6439ef10e13934c`。候选4fe60ec、CI测试merge及实际merge的tree一致。入口「系统设置→对象存储」仅有效平台管理员可用，支持加密草稿、显式检测与启用，运行时使用已启用版本并保留历史数据库文件读取。

[CI228](https://github.com/xyq-dev/small-city-basketball/actions/runs/42267904741)同head四作业全部SUCCESS；仅admin外部字体下载超时后单项重试。后台635/API单元1397、PG143＋638（含新服务14/HTTP4/C19六项）、原生HTTP21、PG重启及API浏览器12＋12、完整隔离HTTPS与非空恢复通过；兼容浏览器1581通过、1566布局PNG。精确head自动审查无新增finding，独立复核通过，历史P2线程2/2 resolved。

051已编写并在隔离CI执行，001—050保持原文；未在生产执行、未部署正式站点或使用真实COS凭据，根密钥主机初始化/真实COS联调/微信真机仍未执行。完整证据与下一步见[任务](tasks/COS02-ADMIN-STORAGE.md)及[交接](handoffs/COS02-ADMIN-STORAGE.md)；main合并后的自动复跑若在运行，不混作已通过证据。

## 2026-11-06 22:20 Asia/Shanghai INT01 全分支整合完成（DONE / MAIN）

[PR #46](https://github.com/xyq-dev/small-city-basketball/pull/46) 已用 merge 合入 main，合并提交 `2ab668e5361e71dbb138b45b704928692b15b174`。来源 PR #42、#44 已由 GitHub 标记 merged；账号安全 #43、腾讯 COS #45 原已合入。四个 feature head 与整合候选全部保留为 main 祖先，未强推、删除来源分支或覆盖旧 checkout。

候选 `1b982b0c84784d7d542c7748118408c880184fd3`、CI 测试 merge-ref `757695af5da690c48c809a58c5923ea6fd56fed3` 与实际合并提交的 tree 均为 `4ee408690515caf15b9fae176dca0f9819d3c320`。[CI224](https://github.com/xyq-dev/small-city-basketball/actions/runs/42228188442) admin、api、account-security、production 四作业及 [Windows57 工具契约](https://github.com/xyq-dev/small-city-basketball/actions/runs/42228188481)全部 SUCCESS，已读取完成日志；19/19 审查线程 resolved，未解决 P1/P2 为0，独立合并边界审查通过。最新自动审查针对旧 60734369，不冒称最终 head 获得自动批准。

微信源码1620通过、0失败、1既有平台skip；管理598、API源码1374、CLI12；兼容浏览器1581通过/1567既有配置跳过，1566份布局及PNG守卫通过。真实PG143＋620、原生页面→真实HTTP/API21、API浏览器桌面12＋手机12、PG实际重启、账号安全两端流程、HTTPS与完整隔离恢复及失败清理全部通过。详细日志与附件见[最终验收](evidence/INT01/README.md)。

本任务 DONE 指源码、隔离验收与 main 整合。本轮无后端/API/契约/001—050迁移/生产配置增量，无新增Migration；未执行生产部署、生产Migration或真实资金/凭据操作。微信真机、原生键盘、真实COS等外部联调仍待专项验收；合并后的主线自动复跑如在运行，不作为已成功证据。下方 REVIEW/BRANCH_ONLY、旧候选与旧CI记录均为历史。

## 2026-11-06 21:45 Asia/Shanghai CI223唯一筛选器字号修复

当前共享84f0f958/tree a210740d，尚未合并。CI223 account-security、production与Windows56成功，admin源码598/1374/微信1620＋1平台skip/CLI12及构建成功；浏览器1578通过、3失败只属新增int01-booking-overview-status三宽：“更多”筛选picker继承.status-tab 12px，未达14px可读性要求。六页状态修复本身及其他场景无失败，验收spec/fixture/身份/数据保持。

root仅把bookings本页WXSS .status-tab的font-size12px改14px，保留原首行引号、不整文件formatter；状态按钮/更多保持44px高度、min-width72px及原横向滚动，WXML/JS/handler不变。三宽DOM计算全部5个筛选项均14px/44px（仅样式预检），完整微信1621项再次1620通过、0失败、1平台skip，diff通过；全仓类型/格式对同一JS/CJS不变，先前通过。局部样式/三宽DOM已由另一审查者独立复核通过，原筛选索引/ID/更多changeStatus与滚动保持，定向14/14通过。root仅本页WXSS与五任务记录普通推进PR46，重新核验精确最新head完整CI/三宽；不能将旧223其他成功项混作新head结果。

累计324新回归/32新CJS/36新场景与六页独立审查继续保留，不新增无意义镜像单测或放宽旧检查。main b19c19a未更新，API旧作业仍在既有PG集成；无生产部署、Migration、真实资金或外部凭据操作。最终仍按既定门禁merge保留全部来源历史并收口42/44。

## 2026-11-06 21:29 Asia/Shanghai 状态摘要最终整合冻结（REVIEW / BRANCH_ONLY）

本节为最新状态，下方历次记录均为历史。root在共享60734369之上已收齐六页、18份独立工作树冻结文件，逐字节核对一致。仅六份WXML及六份新CJS/六份新fixture：local-bookings使用真实statusText，中性到场进度，不推断核销历史，两个首条摘要随角色分类守卫；local-manage按slot原始OPEN/CLOSED与available严格布尔显示，避免混用约赛OPEN；training课次使用真实stateLabel；performance已有sourceText仅显式有效时绿色，缺失待核对；bookings无总体聚合数据则中性逐场核对，保留真实每条状态；org-event可读权限不再冒充办理进度，规程/报名/排程中性入口与真实reviewLabel/已排程正例保留。原handler、ID/版本、筛选、金额、权限与未知结果流程均保持，无JS/后端/API/共享样式或旧fixture/spec变化。

本批新增51项有意义状态与真实handler回归。两同城页交叉59＋48通过，培训/履历/球员预约/赛事页另一个复核者独立162/162通过（40/40/49/33），均0失败，旧模板反例已取证。root完整微信1621项：1620通过、0失败、1既有Windows桥平台skip；全仓format/typecheck/diff通过。累计324项新增回归（32份新CJS）、36份新合成fixture；36新＋1既有审核投影场景×三宽111次DOM契约通过，受影响六页连同既有场景76×3=228次文案/按钮/字段契约通过。这是DOM与样式预检，不等于浏览器几何或微信真机。

旧607的CI222 admin/账号安全/production及Windows55成功：源码598/1374/微信1569＋1skip/CLI12，浏览器1563通过，1548份布局/PNG守卫；API已通过新旧PG集成，当前原生真实HTTP步骤仍运行。其结果只属旧候选，不替代这六页修复。旧220的3失败已定位picker12px且以本页14px修好，221格式附带引号已恢复原文，均不修改验收规则。全部已知自动意见中，最新local-bookings线程待本次普通推送修复后关闭；最终merge仍须同一最新head完整CI、真实三宽、全部线程、来源包含及main并发核验。

root下一步仅精确提交18份本批代码/测试/场景及五份任务记录，普通推进同PR46，保留原始提交历史，待验收后合并并按实际状态收口42/44。main仍b19c19a，后端/API/001—050与生产配置不变；未生产部署、生产Migration、真实微信/COS联调、身份/资金/凭据操作。

## 2026-11-06 21:06 Asia/Shanghai 保留样式导入原文

最新候选5b166884的Windows54与账号安全成功，其余仍安装环境；自动审查新增一条实际问题：本次单文件prettier顺带把WXSS首行双引号改成等价单引号，而既有ui006-ops-trade精确匹配原双引号。root恢复首行原文，只保留局部picker 14px/20px，不改既有测试或放宽路径断言。该问题仅为新候选格式附带回归，旧d92源码通过不能替代当前检查。恢复后root完整微信1570项：1569通过、0失败、1既有平台skip（13.9秒）；diff通过。新head完整CI仍待普通推送后核验，未将旧候选绿色冒充新结果；尚未合并，无生产操作。

## 2026-11-06 20:58 Asia/Shanghai CI220布局失败定位与最小字号修复

本节为最新接续，未合并。共享候选d92af2c8/tree eb330e60的CI220中，account-security、production与Windows53全部成功；admin源码598/1374/1569＋1skip/CLI12通过，但浏览器1560通过、3失败，全部为新增int01-sponsor-refund-unverified三宽暴露机构picker内“当前机构”继承12px，低于14px门槛。不是业务断言失败，未改fixture、权限、金额、spec或skip。此前将进入归档步骤误判为浏览器通过已更正，以完成日志为准。

只在sponsor-commerce本页WXSS为.commerce-org-picker .figma-row__subtitle增加14px/20px，固定三宽，保留55px控件和原布局。另一审查者核实唯一子标签、样式优先级与两行容纳，ORDER按钮和机构名已有14px。相关退款34项继续通过，既有完整源码1569＋1平台skip属于同一JS/WXML；CSS修复不新增镜像单测或更改既有测试。root仅提交本页WXSS与五份任务记录，普通推进PR46，再由最新head CI核验真实三宽。旧220的成功项不代替新head结果，API旧作业仍进行中。

独立合并边界核验已完成：main b19c19a及四feature来源（另含UI006初始6fc）均为d92祖先、未包含提交数0；apps/api、contracts、admin、ops、CI/生产配置无diff，50项迁移树SHA256同0d0ce7261cffd17a367fed3da283768ad5276f0af05efde1860697f3659aaa7e。PR42/44实际仍open/draft且代码完整包含，待46merge后复读状态收口。未部署生产、执行生产Migration或操作真实资金/外部凭据。

## 2026-11-06 20:41 Asia/Shanghai 最终四项修复冻结（REVIEW / BRANCH_ONLY）

本节为最新状态，下方各检查点仅为历史。root在共享候选f71210a之上收齐四项已复现问题：青年审核factory登录入口、performance首项独立canRevoke拒绝、裁定审核原因、广告订单列表未提供退款累计时的金额展示。四项只修改3份WXML与1份页面JS，沿原handler、capability、请求ID及版本；不改API/后端/001—050迁移或生产配置。财务来源list SQL只有o.*、trade_order_id、paid_fen，不能把未报告退款当0；缺失/非法/不一致金额显示“待核对”，合法显式0、已退金额及净0按原单位计算，正常SIGNED广告主仍保留原ORDER入口。

四项均已独立复核：青年登录/履历/裁定新增33项与原35项通过；财务前端55项及金额域8项通过。作者相关27/46/130/72项通过。实际加载73/73 Page无错误，43个ui.session页面登录入口已检查。root完整微信1570项：1569通过、0失败、1既有Windows桥平台skip；格式、类型、diff检查成功。累计新增273项回归（26份新CJS）、30份新合成fixture。30新＋1既有审核投影场景×三宽93次DOM契约通过；受影响四页连同既有场景扩查51×3=153次文案/按钮/输入契约通过。上述本地DOM检查不等于浏览器几何或微信真机，最终三宽须由新精确head的CI提供。

此前f71210a的CI219 admin/production/account-security及Windows52成功，API已通过PG与原生HTTP及重启，浏览器步骤仍运行；这些结果仅属旧候选，不替代四项新修复的验收。接下来只提交12份上述源码/测试/fixture与本任务五份文档，普通推进PR46，核对同一新head全部CI、实际三宽、17条审查线程及任何新反馈，成功后merge保留所有来源历史。main仍为b19c19a，未部署生产、执行生产Migration或真实外部/资金操作。

## 2026-11-06 INT01 全分支整合（REVIEW / BRANCH_ONLY）

五个原始分支及整合分支历史保留，19页入口/状态/导航与证明取消/逐档案同意保护已独立复核。43个消失枚举、41页登录绑定及标签祖先条件核查已收口，全部已知问题已实现修复。最新累计206新增测试（22新CJS）、26新夹具，root完整微信1502通过/1平台skip、格式/类型成功；新＋迁移场景81次DOM、受影响三页扩展144次契约通过。0513211/CI218四作业全绿（1542浏览器、1527份证据、PG/真实API/恢复），但三处后续导航仅在新工作树修复，待最新head完整CI后合并。旧214—218不替代新候选；原数据权限不改，spec不变。后端/Migration/生产不变。详见[任务](tasks/INT01-ALL-BRANCHES.md)、[接续](handoffs/INT01-ALL-BRANCHES.md)、[证据](evidence/INT01/README.md)。下方旧记录以本节最新状态为准。

## 2026-11-06 账号安全（DONE / MAIN：源码与隔离验收，生产未部署）

[PR #43](https://github.com/xyq-dev/small-city-basketball/pull/43)已合入main，合并SHA`becf8d38e3bc8e2c12059780ed57f52aa35f0bf0`，tree `505aaac19cf734e7c2623a4223242d726c503d60`与候选`89241947fb180ce8e857d1aee5cb94ca303a79c3`及CI测试merge-ref精确一致。首次部署自行设置OWNER密码、Web登录后本人改密及全部旧会话撤销已完成源码、独立安全复核与隔离验收。

[CI207](https://github.com/xyq-dev/small-city-basketball/actions/runs/42168301902)的account-security/admin/api/production四作业全部SUCCESS，已读取四份完成日志。新增真实HTTPS浏览器桌面/手机各1完整密码流程通过；既有真实API浏览器24项、PG新域143/旧业务611、最小权限21、原生页面→真实API21、HTTPS4、实际PG重启与完整归档恢复通过。管理端598、API源码1345、原生1196通过/1平台跳过；兼容布局1349通过/1335配置跳过，1335份布局/PNG已核验，不代表微信真机。GitHub自动Code Review于同一候选完成且无finding；独立安全审查另行完成，未冒称自动Security Review执行。

生产未由本轮部署，Migration049仅临时/CI执行。当前会话无直接Hermes/SSH执行通道；公开health/ready返回200只证明既有服务正常。服务器侧固定版本、备份恢复、升级和账号保留步骤已写入[交接](handoffs/ACCOUNT-SECURITY.md)。详见[任务](tasks/ACCOUNT-SECURITY.md)和[操作说明](operations/account-security.md)。

## 2026-11-06 COS01 腾讯云对象存储（DONE / MAIN：源码与隔离验收）

[PR45](https://github.com/xyq-dev/small-city-basketball/pull/45)已合入main `98f171f6135b88f7a26ec49f8d63de9fe8dcba10`，tree `1d8e93fbf6cfac64dd88c3a93828f973ccca5eec`与最终候选a4dff06及测试merge-ref一致。[CI211](https://github.com/xyq-dev/small-city-basketball/actions/runs/42175621742)四作业全部SUCCESS，完整日志核验通过：API源码1374、原生PG143+620（含COS9）、页面→真实API21、真实API浏览器24，最小权限21、HTTPS4、实际PG重启/完整归档恢复及恢复隔离通过。清理队列饥饿P2已修复并解决，独立复审通过。

50项Migration/223表/128函数；050仅隔离执行，001—049保留main原文。真实COS/CAM及生产未启用，8MiB/文件、128MiB/机构限额保留，云对象真实读写/删除/备份恢复与微信真机仍待专项验收。下一步准备私有测试桶和受限凭据联调。详见[任务](tasks/COS01.md)、[接续](handoffs/COS01.md)、[证据](evidence/COS01/README.md)、[配置](operations/tencent-cos.md)。

## 2026-11-09 四主导航定向修复（MAIN：源码已合入，未上线）

[PR #49](https://github.com/xyq-dev/small-city-basketball/pull/49) 已合入 main `9838625f04159b31ff5850012bc5020068fd843d`。修复头 `01d128bc1b073273981f53bfc0a917d7ff34435e` 的 [Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/42614540474) 四作业 SUCCESS。定向项已通过微信复验；空态只确认示例赛名已移除，并保留私人赛事和观赛入口。557 无效。成功态名单仍缺真实数据。详见 [任务](tasks/UI006-WECHAT-FIGMA-REBUILD.md) 与 [交接](handoffs/UI006-WECHAT-FIGMA-REBUILD.md)。下方 2026-11-05 的 `LOCAL_ONLY` 是更早切片，不是这次合并状态。

## 2026-11-05 UI006 微信原生前端 Figma 重建（REVIEW / LOCAL_ONLY）

| 项         | 当前事实                                                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 负责人     | Codex 主 Agent；共享组件、导航、整合、微信工具和汇总文档单写                                                                                                                     |
| 分支与基线 | `feat/wechat-figma-rebuild`，基于 `origin/main` `ef62cb1d47b3b63d9c854043f07cb5f8d6503b52`                                                                                       |
| 目标       | Figma 定稿 → 全新原生 WXML/WXSS UI → 依据现有契约接通功能 → 分离视觉与功能验收                                                                                                   |
| 计数       | 从零建立 73 路由＋17 条件状态清单；旧 UI005 数量不沿用                                                                                                                           |
| 当前切片   | 73 路由＋17 状态已完成新模板、功能接线与最终三宽隔离渲染；首页/我的有当前微信 390 逻辑宽真实状态证据；直接回归 242/242，全量 1237/1238，唯一失败为 Windows `symlinkSync EPERM`   |
| 权限       | 允许本地分支、前端重写、测试和截图；禁止 commit、push、merge、pack、上传、部署、Migration、后端/生产修改                                                                         |
| 记录       | [任务](tasks/UI006-WECHAT-FIGMA-REBUILD.md)／[交接](handoffs/UI006-WECHAT-FIGMA-REBUILD.md)／[证据说明](evidence/ui006/README.md)／[73＋17 覆盖矩阵](evidence/ui006/COVERAGE.md) |

## 2026-11-05 UI005 小程序全量 Figma 还原（DRAFT PR 候选）

| 项             | 当前事实                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 候选分支       | `feat/ui005-figma-complete`，[Draft PR #42](https://github.com/xyq-dev/small-city-basketball/pull/42)，基线 `origin/main` `ef62cb1d47b3b63d9c854043f07cb5f8d6503b52`           |
| 实现与隔离核对 | 73/73 注册路由、17/17 条件状态；原 1386/1386 只作模板、三宽约束与夹具证据，不等于全量高保真复审                                                                                |
| 微信运行       | 原 18/73 路由只读证据保留；本轮重新高保真复核首页与“我的”2页、390 首屏/底部。不是实际报名、预约、审核、支付或记分成功流程                                                      |
| 验证           | 两页直接回归 141/141、定向三宽 21/21；本地 `test:wechat` 1207/1208，唯一失败为 Windows `symlinkSync` EPERM。CI 只以 PR 最新 head 为准，旧 head 绿色不代替新 head               |
| 证据           | [任务](tasks/UI005-REDESIGN.md)／[交接](handoffs/UI005-REDESIGN.md)／[73+17 清单](evidence/ui005/README.md)／[首页与“我的”修复前后](evidence/ui005/home-account-fix/README.md) |
| 边界           | Draft 未合入；地区/赛事目录 404、身份与业务数据、原生键盘仍是外部运行条件；未 pack、上传、部署、Migration 或修改生产                                                           |

## 2026-11-03 四页导航与账号双态（REVIEW / BRANCH_ONLY）

| 项       | 事实                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------- |
| 日常目录 | `D:\Projects\small-city-basketball`                                                                            |
| 候选分支 | `integrate/ui-v4-consolidate`                                                                                  |
| 基线     | `origin/main` `ef25846857bb0431a4f71ad8dbe6fac87f945ae0`                                                       |
| 来源     | `D:\Projects\small-city-basketball-v3-nav` 未提交的账号、赛事、同城、球队和 `v3-chrome`                        |
| 不纳入   | `ui002-ci` 已在 main；`docs/design/ui-v4/REFERENCE_V3`、`scb-homepage-assets-v1`、`scb_remaining_ui_v3` 只归档 |
| 状态     | 本地验证后创建 PR。远端 CI 通过前不是 MAIN                                                                     |

详情见 [交接](handoffs/UI-V4-INTEGRATE.md)。下方 2026-11-03 文档节里“#39 仍为 Draft”是当时记录；当前 main 头已经是首页还原 #39。

## 2026-11-03 文档更正：#37/#36/#38 已合并，#39 仍为 Draft

核验时间 `2026-11-03T03:51:16Z`。SHA、双亲提交和日志范围见 [当前状态](CURRENT_STATUS.md) 同日一节。下方 2026-11-01 两节的「Draft 待审」是合并前清单，原文保留。

| 项                               | 当前事实                                  | 依据                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PR #37 `fix/ui002-ci`            | 已合并进 main                             | `merged_at` `2026-11-01T23:39:25Z`，合并提交 `717a3a7a9fbb91aa93370d6dc594c10b58bdf4c9`                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| PR #36 `feat/ui002-integration`  | GitHub 标为已合并；头提交随 #37 进入 main | `merged_at` `2026-11-01T23:39:27Z`。`merge_commit_sha` 就是头提交 `813ed61f49cdf461afa9a659a365934c2308ec81`，没有另一条合并提交                                                                                                                                                                                                                                                                                                                                                                                           |
| PR #39 `fix/wechat-homepage`     | 仍是开放 Draft                            | 头 `205ea41e761e89457d11d3930124a27a577fd1ff`。[Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/41570969693) 三作业 SUCCESS：admin `npm test` 通过（`test:wechat` 1193 通过、0 失败，1 项 Windows 批处理桥测试跳过），`npm run test:e2e` 1142 通过、1128 跳过。同作业的原生兼容证据为 1128 份布局和 PNG，并写明不是微信运行时；[工具合同](https://github.com/xyq-dev/small-city-basketball/actions/runs/41570970063) SUCCESS。空列表「同城篮球服务」碰底栏不记为已修复                   |
| PR #38 `fix/wechat-preview-size` | 已合并进 main                             | `merged_at` `2026-11-03T05:26:16Z`（2026-11-03 13:26:16 Asia/Shanghai），合并提交 `e770803b1197852f4da3a66b7382a3352f49b5c1`，合并时头 `69d19ffd4f288ab8f0a69e37ad82a74cfc203cc1`。合并前草稿头 `59c017cb7d417ad03fb2e4f6acdfef27ff1a1e33` 的 [Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/41379255659) 记录 admin、production 通过，api 在公开观赛重开步骤失败；[工具合同](https://github.com/xyq-dev/small-city-basketball/actions/runs/41379255669) SUCCESS。该检查属于该草稿提交 |

正式支付、投保、分账、推流和真机仍未由这次文档更正改为已验收。#39 仍未合并。

## 2026-11-02 微信首页视觉还原（BRANCH_ONLY，未合并）

分支 `fix/wechat-homepage` 从包体提交 `148be73` 分出，不进入 Draft PR #38。首页按 `scb-homepage-assets-v1` 的参考图重排，公开赛事、招募、球员、档案、视频和同城筛选仍走现有入口。高清母版未打进小程序。间距调整当时的直接测试 84 通过。2026-11-03 账号页夹具把首页素材包的五个底栏图标视作共享底栏，不再把 `assets/home/home.svg` 等导航文件当成账号页图片；本地根目录 `npm test` 为 admin 588、api 1339、微信 1191 通过，1 项既有 Windows 跳过，0 失败。`a9d1a0d` 与 `383dcd2` 的远端 admin `npm test` 通过，当时 `test:e2e` 为 149 通过 / 993 失败 / 1128 跳过。后续提交让布局检查承认分包路由，并把首页几何改到当前首屏；本地桌面布局 1128 通过，本地 `npm test` 微信 1193 通过 / 1 项既有 Windows 跳过。该本地结果不代替下一轮远端 Application checks。2026-11-03 将本分支 rebase 到 `origin/main` `73db92c`（该提交含已合并的文档 PR #40）。冲突只在 `docs/TASKS.md`、`scripts/check-mini-layout-evidence.mjs`、`tests/e2e/mini-program.spec.ts`。上表的 #37/#36/#38 已合并和 #39 仍为 Draft 按 main 保留；上表 #39 的 Application checks 只属于 rebase 前的 `205ea41`，不代表 rebase 之后的提交。首页产品文件与 rebase 前 `c17dec3` 一致。空列表「同城篮球服务」碰底栏未改。本会话 Node v22.23.4 下微信源码测试 1194 通过 / 1 项既有 Windows 跳过 / 0 失败；没有重跑 e2e，也不把这次本地结果写成远端 Application checks。真机和开发者工具上传测量未执行。详情见[交接](handoffs/HOME-VISUAL.md)。`CURRENT_STATUS.md` 仍只记录已合并事实。

## 2026-11-01 UI002 本地续作统一清单（当时记录：Draft 待审）

工作树 `fix/ui002-ci` 在基线 `813ed61` 之上准备单独 Draft PR，目标是 `main`。不改 PR #36，不向 `feat/ui002-integration` 或 `main` 推送。下方 REMAINING6 仍是 main 已验收事实。本地管理端结果不能写成远端 CI、真机或生产验收。

| 功能                                             | 依据                             | 页面 / 接口 / 文件                                                            | 状态                 | 缺口或验证                                                                                                                                             |
| ------------------------------------------------ | -------------------------------- | ----------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 开发者工具合同根选择器                           | UI002 检查点 14                  | `scripts/wechat-devtools-ui.mjs`                                              | 已实现且有本地验证   | 合同 16/16。随本 Draft 推送后才由远端 CI 覆盖                                                                                                          |
| 旧展开文案断言改到现行披露                       | UI002 检查点 15                  | `apps/wechat/test`、`tests/mini-program/fixtures`                             | 已实现且有本地验证   | `test:wechat` 1181 通过 / 6 失败。失败是 Windows CRLF 哈希和符号链接 EPERM，不改固定哈希                                                               |
| 比赛媒体发布须先选草稿并勾选                     | V07，`UI002-MEDIAFLOW`           | `apps/wechat/pages/match-media`                                               | 审查修复已有本地验证 | 确认框返回后再次核对同意、页面、身份、版本和权限。隐藏或版本变化后的迟到确认不发送。发布命令仍是 `{type:PUBLISH, expectedVersion}`。撤销未改。真机未验 |
| 跨城调度机构工作台                               | R6 派单状态机                    | `/dispatch`，`GET /v1/dispatch`，`apps/admin/src/operations/DispatchPage.tsx` | 审查修复已有本地验证 | 预算和当前报价分开。同一资源写成功后读取新版本，并作废尚未返回的旧读取；另一条详情不被覆盖。接单偏好和建立需求不因打开详情失效。付款仍在原预约         |
| 成人培训排课                                     | R6 培训命令                      | `/training`，机构培训、教练、课次、报名、退费接口                             | 审查修复已有本地验证 | 建班期提交所选教练和整数权重，并通过既有 `parseTrainingCohort`。签到后签退使用新版本；退费批准后不再显示旧审批。批准不表示到账。青少年入口保持关闭     |
| 保险核对                                         | R6 保险，只查询和已有操作        | `/insurance`，`GET /v1/insurance`                                             | 已实现且有本地验证   | 列表标明是当前账号保单。只刷新和申请退保。不报价、不投保                                                                                               |
| 广告结算                                         | R6 广告金额与状态                | `/sponsor-commerce`，机构广告接口与 `statements`                              | 审查修复已有本地验证 | 审核和签署前展示冻结合同条款、时段、费用和分成。未核对或版本变化不签署。签署携带正在查看的哈希。不发送分账、付款或退款                                 |
| 学员请假、补课                                   | 培训权益命令只允许学员本人       | 小程序培训页已有                                                              | 已实现于小程序       | 机构工作台不代发，避免管理员请求必然被拒绝                                                                                                             |
| 消费异议的平台裁决、培训主体的平台审核           | 须平台运营身份                   | 小程序在 `isOperator` 时提供                                                  | 外部条件阻塞         | 管理端会话没有平台运营标记。不放一个机构管理员必然 403 的按钮                                                                                          |
| 微信支付、真实投保、订阅消息、地图 SDK、正式推流 | EXPANSION8 / REMAINING6 外部待办 | 既有受控驱动，开关默认关                                                      | 外部条件阻塞         | 缺正式账号、证书、协议或产品参数。本轮不编造供应商接口，不打开开关                                                                                     |
| 分账发送、付款、收费退款出款                     | 已有统一交易命令                 | 原交易页                                                                      | 高风险待审，本轮不改 | 培训页批准退费后仍须到统一交易页审核并发送。不在广告页新增出款                                                                                         |

## 2026-11-01 UI002 本地续作（当时记录：Draft 待审）

上表在 `4b83a4d` 的 Draft 之上补了 PR #37 的审查修复。`0629009` 的远端 api、production 和微信工具检查通过；admin 的单元测试通过，e2e 因 96 项静态布局仍要求旧文案、照片和底栏位置而失败。后续提交把这些断言改到当前页面，并阻止失败的旧打开请求整页覆盖后打开的需求。`a2f4592` 四项远端检查通过，只代表该提交。2026-11-02 的调度修复区分资源身份和读取轮次，并把接单偏好、建立需求定为页面级操作。本机 `OperationsPages.test.tsx` 27/27，管理端类型检查通过。完整 e2e、真实 PostgreSQL 和此前 `test:wechat` 的 6 项 Windows CRLF/符号链接失败没有重跑。正式支付、投保、分账、推流未启用。远端 CI 以新提交为准。

## 2026-11-01 REMAINING6：六项功能实现（DONE / MAIN：源码与隔离验收）

2026-11-01 14:08 Asia/Shanghai（核验时间 `2026-11-01T06:08:12Z`），[PR #35](https://github.com/xyq-dev/small-city-basketball/pull/35) 已合入main，代码合并SHA `21dc0e6debfaab1358ce2e1eb7abdb754134e1b2`，tree `e38a40da165a92f1eddc5696dcd41e7dc0e2a55a` 与CI160测试候选 `7a3f958c0440eca67d1d67e372a6e2d4c9d92440` 精确一致；双亲为 `911564f0` 和该测试候选。12条外部审查全部已解决，无新增线程。

当前73条原生路由、48项Migration、221表（新增45表）、126函数。地图视野搜索、三类撮合、跨城派单、成人短课培训及商业广告分成的源码和约定隔离验收为DONE / MAIN；保险准入与接口框架也已整合，真实供应商adapter因协议、产品、证书和凭据未提供仍为 `BLOCKED_EXTERNAL`。001—042冻结，043—048仅在隔离CI执行；未更新生产，未进行真实投保、资金、消息或正式外部渠道操作。 逐项范围见[代码与验收映射](audits/REMAINING6_ACCEPTANCE.md)、[任务](tasks/REMAINING6.md)、[接续](handoffs/REMAINING6.md)及[运行配置](operations/remaining-six-runtime.md)。

[CI160](https://github.com/xyq-dev/small-city-basketball/actions/runs/41277450597) 三个作业完整SUCCESS，root已读取全部原始日志：新域真实PG143（含培训19）、旧业务PG586、原生页面→真实HTTP21、真实API浏览器24（12+12）；admin561、API源码单测1339、原生1076通过，1项既有Windows跳过；布局1082通过，1068项按配置跳过。runtime PG21、HTTPS4、221表精确重启与完整归档恢复、业务快照/fencing、quarantine及旧私有/公开/overlay凭证失效均通过；仅清理自有资源，control卷保留。

CI149—159各阶段失败、修复与证据保留在任务和交接；旧候选的成功不替代本次最终验收。UI001的200张Figma设计稿与功能代码分别记录，现有页面不代表全部视觉稿已逐像素实现。下方旧设计卡的待开发项是交付时事实，当前进度以上述main代码基线为准；正式保险/商户/微信与真机条件仍须专项验证。文档收口基于该代码基线，不改应用、迁移或生产。

## UI001：全国平台与同城服务UI（DONE / MAIN：历史设计及文档）

[200张可编辑设计](https://www.figma.com/design/BSQ64CrDTJ2P4tOIowOSFk?node-id=48-7)、[交付/实施顺序](design/WECHAT_UI_V2.md)、[画板与68条路由索引](design/UI001_SCREEN_INDEX.md)、[任务](tasks/UI001.md)、[交接](handoffs/UI001.md)。原核心127＋新增73，涵盖五导航、四条核心流程与DOC006六模块；角色后台单列。当时完成设计检查，六项业务代码尚待开发；该次交付仅包含 UI 文档。后续代码进度见上方 REMAINING6，正式外部及真机未因设计完成。

## DOC006：六项补充设计（DONE / MAIN：历史设计交付，实现另见 REMAINING6）

2026-11-01：保险供应商适配、地图视野搜索、全国撮合、跨城派单、培训招生、广告收入分成的设计已整合；[总设计](design/REMAINING_SIX_FEATURES.md)、[UI交接](design/SUPPLEMENTAL_UI_HANDOFF.md)、[任务卡](tasks/DOC006.md)、[接续记录](handoffs/DOC006.md)。

当时的下一步是建立 UI 和业务实施卡；后续已由 UI001 与 REMAINING6 分别承接。设计交付不代替业务代码、专项验收或正式外部条件；当前实现状态见上方，生产未变更。

## EXPANSION8（DONE / MAIN：业务源码与隔离验收，正式外部未验）

2026-10-31 Asia/Shanghai；[PR34](https://github.com/xyq-dev/small-city-basketball/pull/34)已以merge commit `9bfc54d12188846fa6a63605606dff89b783d025`合入main，tree `73f20bdfa65192382ce8e03112ac6f08ec9a3661`与最终候选及测试merge-ref精确相同。八项持久服务、控制器、原生入口和旧业务门槛已接线：直播/云媒体、保险编排、收退款/对账/分账、订阅消息、统一搜索、注销、青年监护。[逐项代码与外部待办](audits/EXPANSION8_ACCEPTANCE.md)、[总任务](tasks/EXPANSION8.md)、[恢复入口](handoffs/EXPANSION8.md)、[使用指南](EXPANSION8_USAGE.md)、[运行边界](EXPANSION8_OPERATIONS.md)。当前68条原生路由、42项Migration、176张表（本轮49张）；001—042冻结，后续DDL从043追加，生产未执行。

最终候选120802fd2729db972020df5309100c25af11f545的[CI41189029140](https://github.com/xyq-dev/small-city-basketball/actions/runs/41189029140)三job完整SUCCESS（attempt1），root已读取全部原始日志：1158 API、561 admin、1008原生源码测试通过，1项既有Windows平台跳过；584真实业务PG＋21最小权限PG、21原生页面→真实HTTP、1067兼容浏览器/1053布局PNG、24真实API浏览器、4隔离HTTPS全部通过。176表精确指纹重启、第二PG/卷完整备份恢复、业务快照/fencing/quarantine和仅自有资源清理通过，新增49表全部有非空业务样本。此前失败及真实修复保留在检查点；合并后的自动重复CI不混作本次已通过的候选证据。

真实保险供应商未选定、实际adapter未接，购买编排默认关闭；微信支付/订阅及腾讯直播/多平台已实现受控驱动，但正式AppID、商户、模板、直播类目、外站权限和真实联调未验。没有生产更新、真实资金、真实投保、真实推流或发信。兼容浏览器不代表官方微信运行时或真机；数据库备份不含MP4字节，正式媒体卷仍须独立归档恢复。这里的DONE仅指业务源码与约定隔离验收，下方各阶段保留历史范围。

## COMPLETION22：22项功能实现与测试（DONE／MAIN：源码与隔离验收）

2026-10-31 Asia/Shanghai；[PR33](https://github.com/xyq-dev/small-city-basketball/pull/33)已合入main `29179c0f047dde92c50d4dd7cb360d4f36eb77f5`。F01—F22源码与消费者及约定隔离验收完成，56路由／35迁移／127表；[逐项及完整证据](tasks/COMPLETION22.md)、[恢复入口](handoffs/COMPLETION22.md)、[使用指南](COMMERCIAL_USAGE.md)。[CI41173913872](https://github.com/xyq-dev/small-city-basketball/actions/runs/41173913872)三job完整SUCCESS（attempt1），root已读取全部原始日志：920 API／561 admin／925小程序源码测试通过、1项既有平台跳过；520真实PG＋20最小权限PG、16页面HTTP、24真实API浏览器、4HTTPS、995兼容浏览器及981布局PNG通过。127表重启、44新增表非空业务capture、第二数据库完整恢复、业务快照/fencing/quarantine和自有清理全部通过。

READY裁定读页缺陷及规范矛盾已修复，唯一自动review thread resolved；账号旧码失效的新码恢复路径新增回归通过，未放宽授权。最后4份Markdown不变应用来源；main合并tree已核一致。合并后CI41175391742正在自动重复运行，未记作通过。正式微信/地图/邮件、支付/在线保险及生产仍未验；DOC005直播仅设计，不能把本批DONE当完整商业上线。

## DOC005 小程序直接开播与多平台分发

2026-10-31 Asia/Shanghai；负责人及集成人Codex root。用户已要求设计并同步GitHub；首选手机小程序采集→云端比分合成→多平台分发，OBS为后续输入扩展。

| 范围                             | 状态                             | 下一步                                                                                                 |
| -------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| DOC005方案、交互、规则与验收要求 | 文档交付；详见任务卡最终核验记录 | [专项](design/MINI_PROGRAM_MULTIPLATFORM_LIVE.md)／[任务](tasks/DOC005.md)／[交接](handoffs/DOC005.md) |
| 直播功能实现与真实双平台验收     | TODO，未开发／未开通             | 先核验微信推流准入、目标账号同播权限、云合成／停流能力及预算，再做交互与API／数据差异审查              |

本轮只有11份Markdown；L01—L08不是已建页面，V01—V20为待实施验收，未定供应商、配置账号或采购。保留原记分、媒体和P06-A合同；真实开播、正式发布、付款及生产不由设计文档自动启用。

## C23 本人报名资料与人工审核

2026-10-31 Asia/Shanghai；唯一集成人 Codex root。状态 **DONE / MAIN（源码与隔离验收）**；PR32合入09348e3，精确候选CI41096252199和合并后[main CI41099428902](https://github.com/xyq-dev/small-city-basketball/actions/runs/41099428902)均完整SUCCESS，三job全绿。本轮按用户要求测试合并分支，实际main完整日志及最终状态已核验；恢复点G.3。没有未合并业务改动，本轮只更新验证记录。

| 切片 | 交付                                           | 状态                                       |
| ---- | ---------------------------------------------- | ------------------------------------------ |
| A    | 差异设计、隐私/状态契约、开工检查点            | DONE / MAIN                                |
| B    | 本人材料、私有照片、外部保单人工审核及报名门槛 | DONE / MAIN；C23 PG13/13                   |
| C    | 小程序本人填写/审核入口、联合验证与整合        | DONE / MAIN；完整CI通过，官方微信/真机待验 |

[任务](tasks/C23.md)／[恢复入口](handoffs/C23.md)。每个可验证切片同步代码、已执行验证和下一条操作；未同步不写为已共享。在线保险、支付、季军赛、生产部署及真机不在本卡实现范围。

## C21／C22 标准地区目录

2026-10-30 Asia/Shanghai，负责人及集成人 Codex。

| ID  | 范围                                                    | 状态                     | 验收／后续                                                                                |
| --- | ------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------- |
| C21 | 地区目录与旧标签兼容设计                                | DONE / MAIN 文档；PR #30 | 原方案保留；实施交给 C22 Codex                                                            |
| C22 | 固定 CC0 数据、Migration 023、API、主办方更正与标准选地 | DONE / MAIN              | PR #31 已合并83ae15a；候选及合并后CI均成功；[任务](tasks/C22.md)、[交接](handoffs/C22.md) |

GPS、乡镇、附近服务、生产及官方微信／真机仍独立待办，不由标准地区目录覆盖。

## C20 选城与公开赛事发现

2026-10-30 Asia/Shanghai；负责人及集成人Codex。[任务](tasks/C20.md)、[交接](handoffs/C20.md)。PR #29已合并，代码候选695cac3的完整CI通过，merge tree相同。

| ID  | 闭环                                                 | 状态                          | 后续                                                                  |
| --- | ---------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------- |
| C20 | 手动城市标签／全国、首页匿名赛事、最近选择和跨页同步 | DONE / MAIN（源码与隔离验收） | 先做行政区目录及旧城市标签的兼容设计，再接GPS与附近供给；微信真机待验 |

DOC004仅部分实施，G01—G15及全部定位服务未整体验收；C20不代表行政区、地图或真实供给已接入。既有照片保险、外部服务与生产待办保持。

## DOC004 定位选城、附近发现与服务可预约性

2026-10-30 Asia/Shanghai；负责人及集成人：本次Codex会话。[专项要求](design/LOCATION_SERVICE_REQUIREMENTS.md)、[任务](tasks/DOC004.md)、[交接](handoffs/DOC004.md)。

| ID     | 任务                                                             | 交付状态                            | 下一步                                                                    |
| ------ | ---------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------- |
| DOC004 | 官方资料研究、选城与附近交互、服务地点和覆盖规则、异常与验收要求 | DONE / MAIN文档交付；新增业务未实施 | 先做地区目录和手动选城差异设计；定位准入、真实供给及G01—G15另行实现和验证 |

本轮不修改既有业务、权限、支付、照片保险或订单合同；8个逻辑交互态不代表已新增页面，15项验收为计划。地图地点、定位成功与可预约供给分别判断。

## DOC003 管理员办赛、球员本人报名与必传照片

2026-10-29 Asia/Shanghai；负责人及集成人：本次Codex会话。[专项要求](design/EVENT_REGISTRATION_PHOTO_REQUIREMENTS.md)、[任务](tasks/DOC003.md)、[交接](handoffs/DOC003.md)。

| ID     | 任务                                                          | 交付状态                                      | 下一步                                                              |
| ------ | ------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------- |
| DOC003 | 8队办赛、必传本人照片、私有相貌核对、宣传授权、保险与资格流程 | 需求文档及C23本人资料/照片/外部保单切片已合入 | 邀请招募、季军赛、海报和真实投保等剩余范围另卡，不将R01—R12全标通过 |

本轮不调整已完成C13—C19的状态，也不把需求补充算作新功能验收。照片上传为必填；宣传公开用途须单独授权。C23已补既有名单中的本人资料/外部保单人工核验，未启用该流程的旧身份/保险门槛仍保留；季军赛、真实投保等未完成。

## DOC002 全国平台与同城服务需求文档

更新：2026-10-29 Asia/Shanghai；本轮仅文档，负责人及集成人为本次Codex会话。完整内容见 [NATIONWIDE_LOCAL_REQUIREMENTS.md](NATIONWIDE_LOCAL_REQUIREMENTS.md)，执行记录见 [任务](tasks/DOC002.md) 与 [交接](handoffs/DOC002.md)。

| ID     | 任务                                     | 交付范围                                   | 负责人 | 依赖与后续                                                     |
| ------ | ---------------------------------------- | ------------------------------------------ | ------ | -------------------------------------------------------------- |
| DOC002 | 全国平台＋同城服务完整功能要求与入口同步 | DONE / MAIN 文档交付；不代表全国化功能DONE | Codex  | 已核对main基线及24页方案；后续先做现有实现差异评估，再建实施卡 |

目标顺序为A全国内容与高州办赛样板 → B1机构工具套餐验证，B2同城供给履约可并行 → C各类交易逐项验收 → D逐城复制。此顺序是新需求，不回退或重新认领已合并C06—C19能力；官方微信／真机、生产和外部服务待办继续保留。

## C13—C19 已整合（DONE：源码与隔离验收 / MAIN）

2026-10-29 Asia/Shanghai，集成人 Codex。用户明确授权测试通过后合并。#28 → #27 → #26 → #25 → #24 → #23 → #22 已依次使用 merge commit 合入；最终业务合并为 [PR #22](https://github.com/xyq-dev/small-city-basketball/pull/22)，main 提交 `f97bb4b07e1313cd389dcb6c5ec40451f7e2cbac`。每一步完整 tree 均与已检候选 `a384896228bba35e665da22178b23a02eaf5c2bb` 相同：`6e6bc53d3d6bda71c3a684345df85206481f46ca`。所有业务分支已包含；2026-10-29 经用户授权已删除 34 条已合并分支，仅保留 main 和三条 evidence/* 历史证据分支。[清理及恢复依据](audits/MERGED_BRANCH_CLEANUP_2026-10-29.md)。

精确候选的 [CI 40673829836](https://github.com/xyq-dev/small-city-basketball/actions/runs/40673829836) 三个 job 全部 SUCCESS，attempt 1，原始日志与测试 merge ref tree 已独立核对：1750 单测通过/1 平台跳过，365+17 真实 PG、14/14 真实页面 API、887 兼容浏览器、24 真实 API 浏览器、4 HTTPS 浏览器、873 布局、78 表重启/真实归档恢复及授权隔离通过。本轮另跑小程序单测 661 通过/1 平台跳过/0 失败。合并后的 [main CI 40724292830](https://github.com/xyq-dev/small-city-basketball/actions/runs/40724292830) 现已结束，admin、api、production 三项全部 SUCCESS；执行 SHA 为 26220b8，后续只有文档变化。完整范围见 [C19 交接](handoffs/C19.md)。

38 条小程序路由、22 个 Migration、78 张表已整合到 main。官方微信工具、真机及当前 Windows 验收仍待办；生产未部署、生产 Migration/数据/权限/凭据未操作，截图交付继续暂缓。正式微信与外部服务、内部后续规划见 [交付清单](audits/MINI_PROGRAM_DELIVERY_SCOPE.md)。此前 BRANCH_ONLY、Draft 和禁止合并说明属于各历史时点，本次明确授权及实际合并结果取代其当前状态。

## 历史交付记录

## C19 阶段交付（REVIEW / BRANCH_ONLY）

2026-10-28 18:37 Asia/Shanghai，集成人 Codex。媒体原编号恢复与有界分片、机构审批建队/加入/历史认领、独立 PRIVATE_SEASON 私有赛季、赛事关注收藏已完成本轮源码与隔离验收，集中在 [Draft PR #28](https://github.com/xyq-dev/small-city-basketball/pull/28)，基于 #27。当前 22 个 Migration、78 张表、38 条小程序路由；新迁移 019–022 只在自有隔离库执行，001–018 与 AGENTS.md 未改。

业务候选 `cd506ec2b7933e5cb824f4d552acec6dbf59d4a8` 的 [CI 40670536098](https://github.com/xyq-dev/small-city-basketball/actions/runs/40670536098) 三个 job 全部 SUCCESS，attempt 1：源码单测 1750 通过/1 平台跳过，真实 PG 365+17，真实原生页面→API 14/14，兼容浏览器 887、真实 API 浏览器 24、HTTPS 浏览器 4；873 组布局（新增 39）、78 表重启/完整归档恢复、旧与新增授权隔离及自有资源清理通过。失败轮次与修复保留在交接，不拼接为一次成功。

#22—#28 仍为 Draft，未合并、未正式 pack/部署、未操作生产数据库。官方微信工具/真机与 Windows 本轮复验未执行，截图交付继续暂缓；外部支付、消息发送等及内部后续规划见 [总交付清单](audits/MINI_PROGRAM_DELIVERY_SCOPE.md)。[任务](tasks/C19.md)、[交接](handoffs/C19.md) 记录来源和接续方式。后续仅同步交付文档，业务与测试源码不变；最终文档 HEAD 与自动复跑状态以 PR 为准。以下保留历史 main / 分支记录。

当前C12：`DONE（本地验收入口） / MAIN`；原生微信截图阶段`BLOCKED`（缺少本机执行通道）。[PR20](https://github.com/xyq-dev/small-city-basketball/pull/20)已合并ace2403，最终source d74b30b4/合并tree4117a963实际核验一致，apps ca1a2328保持不变。Windows CI40222050802的14项工具检查全过；应用CI40222050821的admin/隔离production通过，API重复回归仍运行，未记作最终全绿。入口生成隔离六屏副本、原始PNG/错误与对照报告，真实业务/真机/用户签收仍待。[本机执行](WECHAT_NATIVE_UI_ACCEPTANCE.md)、[任务](tasks/C12.md)、[交接](handoffs/C12.md)。

当前C11：`DONE（六页实现/21页兼容图集） / MAIN`。用户确认的新六屏图已实现并由[PR18](https://github.com/xyq-dev/small-city-basketball/pull/18)合并ee359af；最终source1d038743与合并完整tree0bbe4984/apps ca1a2328已实际核验一致。CI40170353262三job全部SUCCESS（attempt1）：1046源码/289原生、678三宽布局+14 Web浏览器、24真实API浏览器与隔离恢复/TLS/清理通过。448实际PNG/678JSON及六屏原稿对照已整理，独立视觉/证据复核CLEAR。官方微信/真机与用户视觉签收待办；合并后重复CI不计入候选结果。[实际截图/证据](evidence/C11/README.md)、[任务](tasks/C11.md)、[交接](handoffs/C11.md)。

当前C10：`DONE（21页源码/兼容图集） / MAIN`。PR16已合并7607c28；最终候选CI40156690255三job全部SUCCESS，271原生、654三宽布局、668浏览器及完整PG/恢复检查通过；460实际界面PNG+21原稿整包已交付。合并tree与已检候选一致；合并后独立CI尚未完成，后续仅文档同步。官方微信/真机与用户视觉签收待办。[图集/来源](evidence/C10/README.md)、[任务](tasks/C10.md)、[交接](handoffs/C10.md)。

当前C09：REVIEW / BRANCH_ONLY；用户未接受C08展示视觉，本轮已修正四个核心页面与共享样式，232VM/96新兼容布局及定向独立复核通过；[PR16](https://github.com/xyq-dev/small-city-basketball/pull/16) source21994add，完整CI40117324334仍运行，未合并。6张新图及原稿对照随证据分支evidence/c09-mini-ui-fidelity保存，用户视觉签收和微信工具/真机仍待办；[任务](tasks/C09.md)、[交接](handoffs/C09.md)、[证据](evidence/C09/README.md)。

当前D02：小程序预约UI补全已完成设计交付（99业务/状态+2辅助，4组件组11变体），[导览](https://www.figma.com/design/2jAHpYjdIHqal1nXeoVqm6?node-id=30-2400)/[设计索引](design/MINI_PROGRAM_BOOKING_UI.md)/[任务](tasks/D02.md)。原生小程序实现和统一业务测试未完成；本轮只有设计/文档，无应用或生产变更。

当前C06/C07：`DONE / MAIN`，已由[PR14](https://github.com/xyq-dev/small-city-basketball/pull/14)合并`7d23203`，source1722333d/merge同tree24c7ad11。最终CI40065953550三job完整成功：1046源码/VM11、289PG＋runtime16、14Mock＋28真实浏览器、17迁移/65表重启与完整恢复/隔离/清理；六P2已修并resolved，最终独立/自动代码审查通过所列范围，security未运行。没有生产部署或真实资金。详见[C07最终任务](tasks/C07.md)、[交接](handoffs/C07.md)、[使用](PLAYER_BOOKING_USAGE.md)与[数据](PLAYER_PERFORMANCE_USAGE.md)。

当前D01：商业版Figma全景初稿已交付，设计DONE；[Figma导览](https://www.figma.com/design/2jAHpYjdIHqal1nXeoVqm6?node-id=18-2)、[任务](tasks/D01.md)、[交接](handoffs/D01.md)。10页/94张业务与状态画板，原生组件及核心浏览/阶段原型；用户视觉确认、前端新稿实现未完成。本批仅文档同步，不更新应用或生产。

当前C05：`DONE / MAIN`，PR13合并d4f6500，候选CI40001590258三job完整通过，合并后CI40003519494同范围全部SUCCESS（无重试）；root集成四域；[任务](tasks/C05.md)、[交接](handoffs/C05.md)。不把作者局部测试视为联合PG/浏览器或生产证据。

更新：2026-10-24（Asia/Shanghai）。集成人单写汇总；细节与证据见任务卡/交接。

| ID     | 任务                                                   | 状态                    | 负责人                                     | 依赖                              | 交付位置                                                                                                                                                                                                                                                                       |
| ------ | ------------------------------------------------------ | ----------------------- | ------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C19    | 小程序媒体恢复、球队成员、私有赛季、关注与完整隔离验收 | DONE / MAIN             | Codex 集成及模块复核                       | C18 / PR #27                      | MAIN f97bb4b，[PR #22](https://github.com/xyq-dev/small-city-basketball/pull/22) 已整合 #23—#28；[任务](tasks/C19.md)、[交接](handoffs/C19.md)；源码与隔离验证完成，官方微信/真机待验，未部署                                                                                  |
| DOC000 | 私有仓库、初始说明与四组 UI                            | DONE                    | Codex / 初始化会话                         | 无                                | MAIN，源基线6911724                                                                                                                                                                                                                                                            |
| DOC001 | 开发文档及多 AI 协作规范                               | DONE                    | Codex                                      | DOC000                            | MAIN；[记录](handoffs/DOC001.md)                                                                                                                                                                                                                                               |
| P01    | 机构后台四页 Mock 原型                                 | DONE                    | Codex                                      | DOC001                            | MAIN f15adb4，PR#1；[任务卡](tasks/P01.md)                                                                                                                                                                                                                                     |
| P02    | 身份、机构与赛事基础后端                               | DONE                    | Codex                                      | P01                               | MAIN29c4ee4，PR#2，CI39730670229成功；[任务卡](tasks/P02.md)、[交接](handoffs/P02.md)                                                                                                                                                                                          |
| P03    | 球队报名、资料与审核                                   | IN_PROGRESS             | Codex集成                                  | P02                               | P03-A及C05私有文件/小程序有界入口已交付；完整自助资料/保险验证仍另卡                                                                                                                                                                                                           |
| P03-A  | Web球队、报名审核与名单冻结                            | DONE                    | Codex集成，API/UI/PG独立分工               | P02                               | MAIN1c4b352，PR3，CI39735150535全部成功；[任务卡](tasks/P03-A.md)、[交接](handoffs/P03-A.md)                                                                                                                                                                                   |
| P04    | 抽签、排赛与冲突检查                                   | IN_PROGRESS             | root集成                                   | P03-A                             | P04-A/B、C02自动排时建议、C04单淘汰及C05分组接淘汰已交付；全局优化及更多赛制另卡                                                                                                                                                                                               |
| P04-A  | 单循环对阵、手工排时与一次正式发布                     | DONE                    | Codex集成，API/UI/PG独立分工               | P03-A                             | MAIN9fc9b30，PR4，CI39737812114成功；[任务卡](tasks/P04-A.md)、[交接](handoffs/P04-A.md)                                                                                                                                                                                       |
| P04-B  | 正式单场改期与冲突复检                                 | DONE                    | root/API/UI/PG                             | P04-A、P05-A/B、P07-A             | MAINe3102e4，PR9，CI39871485940的497源码/165真实PG/12Mock＋18真实浏览器、40表重启及完整恢复成功；[任务](tasks/P04-B.md)、[交接](handoffs/P04-B.md)                                                                                                                             |
| P05    | 基础记分、赛果与观赛                                   | IN_PROGRESS             | root集成                                   | P04-A                             | P05-A/B已交付；可靠离线与专业统计另卡                                                                                                                                                                                                                                          |
| P05-A  | 基础在线记分、服务器时钟与独立确认                     | DONE                    | root/API/UI/PG                             | P04-A                             | MAIN3c0bf84，PR5，CI39743710053的212/88/12+10成功；[任务卡](tasks/P05-A.md)、[交接](handoffs/P05-A.md)                                                                                                                                                                         |
| P05-B  | 显式单循环排名与可撤销公开观赛                         | DONE                    | root/API/UI/PG                             | P05-A                             | MAINbd38318，PR6，CI39751848322的302/106/12＋12及37表重启／清理全成功；[任务卡](tasks/P05-B.md)、[交接](handoffs/P05-B.md)                                                                                                                                                     |
| P06    | OBS包装、直播与交付                                    | IN_PROGRESS             | root集成                                   | P05-A/B；真实视频需配置服务与预算 | P06-A及C05受控小视频/显式发布/人工定位已交付；原生OBS、云直播/大视频/转码仍待验收                                                                                                                                                                                              |
| P06-A  | 单场透明比分包装与独立只读授权                         | DONE                    | root/API/UI/PG                             | P05-A/B                           | MAINf8af5c9，PR7，最终CI39758913295的372／123／12＋14／39表重启与清理全部成功；[任务卡](tasks/P06-A.md)、[交接](handoffs/P06-A.md)                                                                                                                                             |
| P07-A  | 同源HTTPS自托管包与隔离备份恢复                        | DONE                    | root集成/API/UI/PG/打包                    | P06-A                             | MAIN82a3705，PR8，CI39827535301的432/140/12Mock＋18真实浏览器及完整恢复通过；[任务](tasks/P07-A.md)、[交接](handoffs/P07-A.md)                                                                                                                                                 |
| C01    | 商业版范围与实施顺序规划                               | REVIEW                  | root / Codex                               | 已交付P03/P04/P05/P06/P07         | MAIN文档（随PR10）；[商业规划](COMMERCIAL_PRODUCT_PLAN.md)、[任务](tasks/C01.md)、[交接](handoffs/C01.md)；C01是范围草案，实施另见C02                                                                                                                                          |
| C02    | 商业能力首轮并行实现与验收                             | DONE                    | root / API / UI / 排时 / 账号 / 导出       | C01及已交付模块                   | MAIN e5d4782；[PR10](https://github.com/xyq-dev/small-city-basketball/pull/10)、[任务](tasks/C02.md)、[交接](handoffs/C02.md)；CI39919192641三job成功：573源码/185真实PG/12Mock＋20真实浏览器、两模式重启及完整恢复；生产未更新                                                |
| C03    | 整届生命周期/历史观赛/私有球员基础榜                   | DONE                    | root/API/UI/独立审查                       | C02                               | MAIN 01f8ea4 PR11；[任务](tasks/C03.md)、[交接](handoffs/C03.md)；CI39941294620三job成功：660源码/202PG/12Mock＋20真实浏览器与完整恢复；合并后CI39942415842三job通过（无重试）                                                                                                 |
| C04    | 单淘汰赛签位/逐轮晋级/最终名次                         | DONE                    | root/API/UI/PG/浏览器/独立审查             | C03                               | MAIN 7ef18c9 PR12；[任务](tasks/C04.md)、[交接](handoffs/C04.md)，CI39975284464三job通过：749源码/217PG/12Mock＋22真实浏览器/41表完整恢复；合并后CI39976904075同范围全部通过（无重试），无生产部署                                                                             |
| C05    | 分组接淘汰、按届计费、微信及媒体                       | DONE                    | root及四域独立作者/UI/恢复/审查            | C04                               | MAIN d4f6500 [PR13](https://github.com/xyq-dev/small-city-basketball/pull/13)；[任务](tasks/C05.md)、[交接](handoffs/C05.md)；CI40001590258三job成功：914源码/11VM/254PG/12Mock＋28真实浏览器、15迁移/58表完整恢复；合并后CI40003519494同范围全部SUCCESS（无重试）；无生产部署 |
| D01    | 整套商业版Figma UI全景初稿                             | DONE（设计交付）        | root主画布/移动与运营只读协作/独立视觉复核 | 已有业务能力与商业规划            | [Figma](https://www.figma.com/design/2jAHpYjdIHqal1nXeoVqm6?node-id=18-2)、[设计索引](design/COMMERCIAL_UI_FIGMA.md)、[任务](tasks/D01.md)、[交接](handoffs/D01.md)；本记录同步main仅文档，用户视觉签收/应用实现另卡                                                           |
| D02    | 小程序预约与球员数据UI补全                             | DONE（设计交付）        | root / 范围只读复核                        | D01、C06/C07                      | [Figma导览](https://www.figma.com/design/2jAHpYjdIHqal1nXeoVqm6?node-id=30-2400)、[设计索引](design/MINI_PROGRAM_BOOKING_UI.md)、[任务](tasks/D02.md)、[交接](handoffs/D02.md)；99业务/状态+2辅助；设计阶段未执行应用测试；接续原生实现见C08，微信环境统一验收待办             |
| C06    | 球员赛事预约、逐场履约及UI                             | DONE                    | root / API / UI / 验证                     | C05、预约设计                     | MAIN7d23203 PR14；[任务](tasks/C06.md)、[使用](PLAYER_BOOKING_USAGE.md)、[证据](evidence/C06/README.md)、[交接](handoffs/C06.md)；最终CI40065953550完整通过，未部署生产                                                                                                        |
| C07    | 已授权球员数据与同价同位置对比                         | DONE                    | root / API / UI / PG / 独立审查            | C06、C03                          | MAIN7d23203 PR14；[任务](tasks/C07.md)、[交接](handoffs/C07.md)、[证据](evidence/C07/README.md)；1046源码/VM11/305PG/42浏览器、17迁移65表重启恢复通过，无生产部署                                                                                                              |
| C08    | 按D01/D02设计实现原生小程序页面                        | DONE（源码实现） / MAIN | root集成 / 六域独立作者与复核              | D01/D02、C06/C07                  | MAIN0d35d46 [PR15](https://github.com/xyq-dev/small-city-basketball/pull/15)；[任务](tasks/C08.md)、[交接](handoffs/C08.md)、[使用](../apps/wechat/README.md)、[预览/验收](evidence/C08/README.md)；225VM/90布局及CI40094090818三job通过；官方微信编译/真机未验，无生产部署    |

## 当前顺序

C08按稿原生实现已合并main（PR15），225VM/90兼容布局及完整隔离CI通过。接续按使用/交接在目标AppID、合法域名与真实微信环境做统一验收；不要把VM/Chromium或旧C06/C07 Web验收当作小程序真机结果。没有生产部署，旧库升级/外部支付、通知与资格核验仍按原范围另行推进。

C06/C07最终候选验收及PR14合并已完成，接续按实际环境补旧库隔离升级、部署和外部支付/微信/通知/身份核验联调；D01设计交付及C05外部环境待办继续有效。已实现的球员预约和数据UI以代码/真实PG/浏览器证据为准，不以设计原型替代测试，不将隔离验收等同生产发布。

C02/PR10、C03/PR11、C04/PR12与C05/PR13均已整合main。C05最终候选完整验收通过，合并后CI40003519494同范围全部SUCCESS（无重试）；自动CodeReview仍运行，不算通过，必要独立审查已完成。真实PG、源码/VM、Mock和浏览器证据分列见[当前状态](CURRENT_STATUS.md)及[C05验收](evidence/C05/README.md)。本轮无生产操作或正式账号变更。

下一步先补旧001–007完整FINAL赛事的隔离升级演练，再按实际环境推进真实微信客户端及商户支付退款对账联调；依赖资质、凭据和服务器通道的工作须如实列为外部阻塞。长期球员/赛季/专业统计、可靠离线、观众关注提醒与云直播/大视频/转码仍另卡，原生OBS依用户要求暂缓。服务器旧1534216部署仅为用户回传报告，不代表C02至C05已上线。
