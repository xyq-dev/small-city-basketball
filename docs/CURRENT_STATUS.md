# 当前状态

## SOLOLIVE01 · 单人直播助手

2026-12-31 · [任务卡](tasks/SOLOLIVE01.md) · [交接](handoffs/SOLOLIVE01.md) · [设计与截图](design/SOLOLIVE01/README.md)。主办方在微信小程序中做准备和赛后制作，开播和拍摄由本人在视频号完成。补录仅作展示，正式记分优先。078 已在隔离库验证，未部署或上传微信。

## AISTEWARD01 · AI 赛事管家

2026-12-30 · [任务记录](tasks/AISTEWARD01.md) · [设计与操作](design/AISTEWARD01/README.md) · [验收](handoffs/AISTEWARD01.md)。管理后台和微信主办方用同一套赛程表接口。支持 32 队 48 场小组赛与 8 场附加赛占位的预览、核对和公开。分支隔离验收，未部署或上传微信。

## NOTICE01 · 先发赛程后补球员

2026-12-30 · [分支任务](tasks/NOTICE01.md) · [验证与交接](handoffs/NOTICE01.md)。32 队公开赛程和正式记分分离。仅记录分支实现与隔离测试，生产部署及真机验收另计。

## OPENLIVE01 · 开幕式导播与匿名观众入口

2026-12-30 · 基于 main `5a2dda27` 的 [本次变更](tasks/OPENLIVE01.md)。允许赛事管理员在无对阵时彩排。对外展示单独确认，比赛数据保持原状。[开幕式操作与限制](handoffs/OPENLIVE01.md)内分别列明隔离检查和现场验收。

## ORGWX01 · 小程序主办方赛事管理

2026-12-29 · [任务卡](tasks/ORGWX01.md) · [可编辑设计与八屏实装](design/ORGWX01/README.md) · [分支验证记录](handoffs/ORGWX01.md)。覆盖建赛、球队及赛程导入、发布检查、比赛日和记分、战报与海报审核。075 已编写并在隔离库验证。[主体功能 #136](https://github.com/xyq-dev/small-city-basketball/pull/136) 七项 CI 通过后合入 c8989211。模板和工作表专项跟进见任务卡。未部署、未执行生产迁移、未上传体验版。

## MATCHDAYINT01 · 网页记分与四机位导播

2026-12-29 · DONE · MAIN。经 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合并至 [dc9a5b7d](https://github.com/xyq-dev/small-city-basketball/commit/dc9a5b7d63332352262c0a1d53bb4bafe2a98f0f)。[PR](https://github.com/xyq-dev/small-city-basketball/actions/runs/52453935493) 和 [main](https://github.com/xyq-dev/small-city-basketball/actions/runs/52458373515) 各 4 项检查通过。未部署、未执行生产迁移、未上传体验版。

整合 12 个 PR，覆盖场边记分、比赛日设计、双平台节目窗口、推流控制、限时云导播测试和局域网四手机接入。见[来源与测试](tasks/MATCHDAYINT01.md)和[合并记录](handoffs/MATCHDAYINT01.md)。下方为各阶段原始记录。未部署，未执行生产迁移。

## WATCHWX01 · 全国观赛与球队关注

2026-12-29 已通过 [PR #133](https://github.com/xyq-dev/small-city-basketball/pull/133) 合并至 main，合并提交 [7f0ab025](https://github.com/xyq-dev/small-city-basketball/commit/7f0ab025c9108599dcd95bed1cc7cfd14612b5ed)。PR 与合并提交各 7 项 CI 通过。首页按行政地区和本地关键词发现多赛事，赛事与比赛详情共用公开赛程，新增整届总览、交叉筛选和本机球队关注。游客可看，无需入队。未改服务端和数据库，未部署、未上传体验版。验证与合并记录见下方交接。

[设计与截图](design/WATCHWX01/README.md) · [任务卡](tasks/WATCHWX01.md) · [交接与验证](handoffs/WATCHWX01.md)

## LIVEWX01 · 主办方视频号与小程序比分

2026-12-27 已合并 [#122](https://github.com/xyq-dev/small-city-basketball/pull/122) 至 main，合并提交 [e33f4f21](https://github.com/xyq-dev/small-city-basketball/commit/e33f4f211e98b294934849ee8efa854b2ef1be03)。[PR 检查](https://github.com/xyq-dev/small-city-basketball/actions/runs/52127610103) 4/4 通过。

赛事主页按届授权，推流配置按场保存。公开看台从记分台读取总分、分节和时钟，观众点击打开主办方视频号主页。迁移 073 仅在隔离库验证。未部署、未上传体验版，跨主体真机跳转待核验，AI 导播留到下一阶段。

[设计与对照](design/LIVEWX01/README.md) · [任务卡](tasks/LIVEWX01.md) · [交接与验证](handoffs/LIVEWX01.md)

## LIVEOPS01 · 电脑端赛事直播控制台设计

2026-12-27，基线 `14773e60`。在既有 Figma 主画布新增 03.03，含导播、广告排期、冲突处理、独立上屏统计、单家报告和断连恢复。12 屏、23 个本地组件，53 条点击连线已回读。仅设计和文档，未接入 OBS、平台或广告回执服务，未部署。

[设计与截图](design/LIVEOPS01/README.md) · [任务卡](tasks/LIVEOPS01.md) · [验收记录](handoffs/LIVEOPS01.md)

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

素材库保留后台导航，增加专注模式、刷新恢复草稿、更新与连播镜头、普通下载和去重 ZIP。本地隔离验收记录见交接，生产环境尚未验收。[任务卡](tasks/FANUI09.md) · [交接与验证](handoffs/FANUI09.md)

## FANUI08 · 统一后台与选片项目

配合现有机构侧栏，在素材库内选片、标记区间、保存个人项目、导出 CSV 和按现有权限下载原片。代码与本地验收见下方链接，线上版本另行核对。[任务卡](tasks/FANUI08.md) · [交接与验证](handoffs/FANUI08.md) · [对应 PR 和 CI](https://github.com/xyq-dev/small-city-basketball/pulls?q=is%3Apr+head%3Afeat%2Ffan-selection-projects)。

## LIVEUI02 · 双平台直播工作台

[任务卡](tasks/LIVEUI02.md) · [交接与验证](handoffs/LIVEUI02.md) · [对应 PR](https://github.com/xyq-dev/small-city-basketball/pulls?q=is%3Apr+head%3Afeat%2Flive-studio-dual-platform)。小程序从比赛详情进入直播工作台。平台账号核验与小程序推流权限、同播许可分开显示。多视频号无唯一选择时须手选，保持既有独立审批。未执行生产部署和真实推流。

## TEAM01 · 微信登录、自由建队与报名参赛

[任务卡](tasks/TEAM01.md) · [确认稿](design/TEAM01/README.md) · [交接](handoffs/TEAM01.md)。自助建队、扫码入队与正式报名分开。展示资料按账号复用，报名按本届授权和锁定快照处理。新增迁移 066、067，生产与体验版状态另行核验。

## ROSTER03 · 球员档案与双表报名

[任务](tasks/ROSTER03.md) · [设计与 Figma](design/ROSTER03/README.md) · [验收证据](evidence/ROSTER03/README.md) · [交接](handoffs/ROSTER03.md)。基线 77387c9a，新增 065，测试只在隔离环境执行。API 需要本人资料专用密钥。合并状态与最终 SHA 以该任务的 GitHub PR 为准。未执行生产迁移、部署或微信上传。

## COS-FIX-01 · 对象存储配置在最小权限下可读

[任务](tasks/COS-FIX-01.md) · [交接](handoffs/COS-FIX-01.md) · [浏览器证据](evidence/COS-FIX-01/README.md)。[PR #87](https://github.com/xyq-dev/small-city-basketball/pull/87) 已于 2026-12-18 19:29 Asia/Shanghai 合并。合并提交 `a82fbecdd21d07d067e0147e21f24636d7e83a90`，应用内容与通过 GitHub 四项检查的 `b7665927af2645223dfe29fc14b1c137906cf690` 相同。开发分支已删除。对象存储身份检查改为沿用 `governanceOperator()`，不扩大数据库权限，无新 Migration。生产页面、真实 COS 与微信真机仍待部署后核验。

## FANUI03 · 首页直传与后台素材库

[任务](tasks/FANUI03.md) · [设计](design/FANUI03/README.md) · [验收](evidence/FANUI03/README.md) · [交接](handoffs/FANUI03.md)。[PR #86](https://github.com/xyq-dev/small-city-basketball/pull/86) 已于 2026-12-18 14:44 Asia/Shanghai 合并。合并提交 `90053fcfc67b4af58b9fae4dfc397107d209c7cb`，应用内容与通过 GitHub 四项检查的 `2e1544cab4d3c3bcd99470572fffe304b2b31771` 相同。开发分支已删除。首页上传不再要求赛事。原片按接收机构进入腾讯云 COS，后台素材库可预览、审核、下载和放入剪辑包。新增 064，只在隔离库执行。生产未部署，真实 COS 与微信真机未验。

## PM02 · 球员市场二期

[任务](tasks/PM02.md) · [设计与契约](design/PM02/README.md) · [Chromium 对照](evidence/PM02/README.md) · [交接](handoffs/PM02.md)。[PR #85](https://github.com/xyq-dev/small-city-basketball/pull/85) 已于 2026-12-17 01:46 Asia/Shanghai 合并。合并提交 `cd1ae13465c0398f936aa730f8a06a2ed9fd7636`，应用内容与通过 GitHub 七项检查的 `9731e994954fcca14c77d653761c4be81aece7ad` 相同。开发分支已删除。063 只在隔离库执行。生产未部署，真实支付未开，微信未发布。微信真机未验。

## WXPAIR01 · 小程序直播与我的

[任务](tasks/WXPAIR01.md) · [六屏对照](design/WXPAIR01/README.md) · [交接](handoffs/WXPAIR01.md)。直播聚合比分、预告、回放与可核验的观赛账号。个人中心整理游客登录、常用入口与分权工作台。仅小程序端变更，CI 与合入以本次 PR 记录为准，未部署、未发布，微信真机待验。

## WXKEY02 · 后台管理微信小程序登录

[任务记录](tasks/WXKEY02.md) · [页面与截图](design/WXKEY02/README.md) · [运维交接](handoffs/WXKEY02.md)。在原凭据页编辑发布协议、检测连接并分别管理微信登录与新用户自动注册。062 已在隔离库验证，需选择后台管理模式。上线默认不发布协议、不开登录或注册。真实微信和真机验收待完成。

## WXKEY01 · 后台设置微信小程序凭据

[任务与验收](tasks/WXKEY01.md) · [运维交接](handoffs/WXKEY01.md)。独立设置 AppSecret，保留登录与注册审批。迁移 061 已在隔离库验证。生产未改。

## PM01 · 球员市场与单场组合报价

[任务卡](tasks/PM01.md) · [9 张可编辑设计稿与报价规则](design/PM01/README.md) · [验收](evidence/PM01/README.md) · [交接](handoffs/PM01.md)。本地验证完成，远端结论以该提交的 Application checks 与 PR 为准。新增 058–060，未部署或执行生产迁移。

## WXAUTH06 · 微信 / 手机号登录与注册协议 V6

[任务](tasks/WXAUTH06.md) · [Figma 与设计](design/wechat-auth-v6/README.md) · [验收](evidence/WXAUTH06/README.md) · [交接](handoffs/WXAUTH06.md)。新增移动双凭证与版本协议，原后台邮箱认证兼容；正式注册关闭，真实主体、协议及供应商审批、历史账号迁移与独立恢复流程仍待完成。合并以本次 PR 和实际 Git 记录为准；未部署、未生产执行 057。

## WXICON04 · 小程序 V4 原创双色图标与全页视觉统一

[PR #76](https://github.com/xyq-dev/small-city-basketball/pull/76) · [设计](design/WECHAT_DUOTONE_V4.md) · [验收](evidence/WXICON04/README.md) · [交接](handoffs/WXICON04.md)。采用最新获确认的 V4 视觉；ACCOUNT03 的业务入口、游客真实身份、登录和权限状态保留，V3 视觉与验收作为历史档案。合并以当前 PR 的完整 CI 和实际 Git 记录为准，不部署、不发布微信。

## LIVEUI01 · 石鼓镇渔网杯直播与看台

[PR #78](https://github.com/xyq-dev/small-city-basketball/pull/78) · [任务](tasks/LIVEUI01.md) · [设计与交互](design/LIVEUI01.md) · [验收](evidence/LIVEUI01/README.md) · [交接](handoffs/LIVEUI01.md)。工作台支持单路采集、独立管理视频号和抖音。观众按公开分组查比赛，外站核验后才展示账号。分支验收与 GitHub CI 分开记录，未发布微信或部署生产。

## ACCOUNT03 · 小程序「我的」V3

[任务](tasks/ACCOUNT03.md) · [可编辑设计](design/account-v3/README.md) · [验收](evidence/ACCOUNT03/ACCEPTANCE.md) · [部署边界](handoffs/ACCOUNT03.md)。保留所有原有业务能力及四项底栏，优化个人事务、素材、篮球活动、服务设置及游客登录体验。合并与检查以本任务 PR 和 Git 记录为准，生产和微信发布独立。

## ROSTER02 · 本届名单与运动员相册

四项导航已随 PR #72 进入 main（`d58e1d9001a6a0ee831589aa6dcf64522c96a0ac`）。本届名单、外援审核和高清名册已通过 [PR #73](https://github.com/xyq-dev/small-city-basketball/pull/73) 合并至 `main`（`b92cce05`）。Migration `056_roster_season.sql` 已编写，只在隔离库执行过。生产未部署，微信小程序未上传、未提审、未发布。见 [任务](tasks/ROSTER02.md) 和 [部署交接](handoffs/ROSTER02_DEPLOY.md)。

## UIR01 · 历史设计资料

[设计初稿](design/ui-review-v1/README.md) 和 [V2.1 评审稿](design/ui-review-v2/README.md) 保留了 PR #62、#63 的设计依据及 28 张预览图。实施情况见 [实施稿](design/uir01-implementation/FIGMA.md) 与 [验收记录](evidence/UIR01-COMPLETE/CI_REVIEW.md)。历史稿中的待办和分支状态以当时为准。

## USER01 · 后台权限设计提案

[用户与权限 V1](design/USER01_USER_MANAGEMENT.md) 记录了账号查询、机构成员管理与权限审核的设计。此次仅收录文档，现行角色、接口和授权规则保持不变。

## FANMEDIA01 · 球迷素材投稿

新增小程序、H5 与赛事中心「球迷素材」。原片走私有对象存储分片，和工作人员「本场媒体」分开。Migration `055_fan_media.sql` 只在隔离环境执行，生产由 Hermes 按 [部署交接](handoffs/FANMEDIA01_DEPLOY.md) 处理。既有 117 个界面没有整套重画。见 [任务](tasks/FANMEDIA01.md)。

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

## 2026-11-09 21:45 Asia/Shanghai 球队报名按钮与品牌行尾校验已合入 main

[PR #50](https://github.com/xyq-dev/small-city-basketball/pull/50) 已用 merge 合入 main，合并提交 `a8c94de55915d24e8f670e801bbdf01c6834fe41`，修复头 `baa775845da8297a1d710310717b6b51f3b33fb4`。合并前 `origin/main` 仍是 `0e23575cf3417ee82096cf509a950b5eae53517f`。[Application checks #42622629475](https://github.com/xyq-dev/small-city-basketball/actions/runs/42622629475) 的 admin、api、account-security、production 四作业均为 SUCCESS。admin 日志里品牌身份两条断言通过；“component templates, styles and modules cannot follow symlinks outside the project”已通过。微信套件 1631 项、1630 通过、0 失败、1 项跳过，跳过的是 Linux 上的 Windows batch bridge。Codex 对 `baa7758` 的审查没有发现项。

页面只改球队底栏「选择可报名赛事」为单行。四页隔离成功态 UI 通过。真实账号、真实 API 和真实业务成功流程未验证。本机截图只在 `D:\Projects\scb-ui-review\nav-success-ui\20261109-2055`，不是已上传附件。远端 `fix/nav-success-ui` 在完整合入且没有新增提交后已删除。未做官方 pack、上传发布、生产部署、生产 Migration 或生产数据操作。

## 2026-11-09 20:40 Asia/Shanghai 四主导航定向修复已合入 main

[PR #49](https://github.com/xyq-dev/small-city-basketball/pull/49) 已用 merge 合入 main，合并提交 `9838625f04159b31ff5850012bc5020068fd843d`，修复头 `01d128bc1b073273981f53bfc0a917d7ff34435e`。当时 `origin/main` 仍是 `9480386cc37eaabaa42f3f3e872468227a636410`，没有并发覆盖。[Application checks #42614540474](https://github.com/xyq-dev/small-city-basketball/actions/runs/42614540474) 的 admin、api、account-security、production 四作业均为 SUCCESS。admin 日志里的微信套件为 1629 项、1628 通过、0 失败、1 项 Linux 上跳过的 Windows 桥测试；“component templates, styles and modules cannot follow symlinks outside the project”已在该日志通过。更早的 886f1f8、5d53c22、67ec081 运行已取消，不能当作这次通过。

本轮只改赛事页签、同城选中态和本页 21/30 标题、白底页头 `3:39` 素材、成功空目录去掉固定示例赛名。空目录不再藏起私人赛事、最近观看、观赛入口和招募。首页海军蓝品牌、球衣入口和底栏盾牌未改。赛事空态不宣称与 `36:132` 整页一致。像素测量失败：内存不足导致裁切失败，557无效。缺少真实数据的赛事、供给、球队及账号成功态仍待验证。本机截图只在 `D:\Projects\scb-ui-review\nav-figma-fix\20261109-1814`，不是已上传附件。

远端 `fix/nav-figma-alignment` 在完整合入且没有新增提交后已删除。原日常目录已快进到上述 main。未做官方 pack、上传发布、生产部署、生产 Migration 或生产数据操作。下方旧 UI006 `LOCAL_ONLY` 记录保留为历史。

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

## 2026-11-06 INT01 最终入口复核（REVIEW / BRANCH_ONLY，尚未合并）

2026-11-06 20:06 Asia/Shanghai：0513211的CI218四作业均SUCCESS，实际浏览器1542通过、1527份JSON/PNG守卫通过，PG143＋620、原生HTTP21、真实API浏览器24、重启与隔离恢复成功。未立即合并：后续三处导航回归（培训游客登录、改期历史回表单、赛事排名回外层）已仅WXML恢复并独立复核。最新工作树累计新增206项（22份CJS）与26新fixture，完整微信1503项：1502通过、0失败、1平台skip，格式/类型/差异通过；26新＋1迁移场景81次DOM契约及受影响三页原场景扩展144次文案/按钮/字段检查通过。

三处导航均沿原handler/身份/API，保留未保存改期字段，公共赛事仅public GET，无新增JS/后端/迁移语义。赛事两个不同层级“赛程”同名，新增fixture用精确CSS可见性与单测逐按钮enabled覆盖，避免全局名称严格定位歧义，不改spec。全部实现/复核已冻结，待同一最新head完整CI及实际三宽后合并；旧218不替代新候选，main和生产未更新。

2026-11-06 19:35 Asia/Shanghai：最后静态枚举全量差分核实43个消失项，恢复已有外部保单导航、两治理页明确放弃原请求、赛程全稿优化（保留补缺），约赛摘要改用真实状态/确认记录。至此16页业务恢复与两处私密/同意JS保护已独立复核；其余消失项为替代入口或已知修复。累计新增186项（19份CJS）、23份合成布局夹具，root完整微信1483项：1482通过、0失败、1平台skip，格式/类型/差异成功。

23新场景＋1角色投影迁移场景×三宽共72次DOM文案/按钮/字段契约通过。CI217 admin三项失败仅同一既有资格场景仍期待申请人文案，而其原数据canReview=true；现完整保留data/ID/capability/consent，仅按审核人视图迁移断言，另增独立申请人场景防止丢失进度。真实三宽和完整CI仍待最新head，旧214—217不替代；后端/API/权限契约/001—050与生产配置不变，main未更新，无生产部署/Migration/真实外部联调。

2026-11-06 19:14 Asia/Shanghai 最新检查点：后续角色/状态审查恢复有效资格审核、所有约赛、录制取消、授课/评价撤回/广告交付/历史招募审核的原因输入、地区搜索及所有公开档案管理。公开同意现绑定档案ID/版本/同意代次，确认和UUID后重查；真实撤选事件即使在等待期间也会取消尚未发送的发布，正确首/次档案仍能发布。确认框展示实际名称与主体类型；内部ID/版本留在校验与请求中。共享证明隐私读取取消保护继续保留。累计新增139项原生回归、16份合成布局场景；唯一旧x08首例迁移为真实目标勾选事件，原CAS/版本/同意断言未降。

root整合完整微信1436项：1435通过、0失败、1既有平台skip；格式/类型成功，16场景×三宽48次DOM契约检查成功。独立角色/条件及隐私复审通过，实际浏览器几何仍待新head完整CI。CI216 admin六项失败来自两份新fixture误将CSS作按钮名称，现按原spec契约修正，不改spec。后端/API/权限契约/001—050迁移与生产配置不变，本轮无生产操作。下方检查点均保留为历史，不将旧CI214—216、旧布局数量或指纹作为最新候选验收。

本节是当前最新整合状态；下方 UI005/UI006 的旧本地或草稿记录保留为历史。[PR #46](https://github.com/xyq-dev/small-city-basketball/pull/46) 保留所有来源提交，账号安全与 COS 已在 main；UI 两分支当前仍待本 PR 合并。旧候选 `cc3c944` 的 [Application checks #214](https://github.com/xyq-dev/small-city-basketball/actions/runs/42199398486) 四作业及 Windows 工具均成功，但自动审查发现撮合回复/转预约、教练本人确认、模板分组数四条真实遗漏，因此没有据此合并。

后续跨页入口复核补充恢复撮合原预约查看/重开席位/返回、监护人本人显式查看证明及青年审核工作台规则配置。五页 WXML、36 项控件回归和七份合成布局夹具已同步候选 `77cd8a8`。该候选独立复审又复现隐藏证明后的迟到下载仍预览，故仍未合并；现仅在共享监护页 JS 增加可撤销的私密读取代次与迟到文件清理，新增22项竞态回归，保持独立业务写 token。

2026-11-06 18:46 Asia/Shanghai，root整合后完整微信1355项：1354通过、0失败、1既有平台skip；格式、类型和差异检查通过。竞态测试旧源码13失败/9通过、修复22全通过，独立相关复核43/43通过。后端、API、权限、Migration和生产配置不变；新精确head完整CI仍待执行，旧214/215与旧本地指纹不能替代。本地浏览器归档下载损坏，新三宽几何交最终CI。详见[任务](tasks/INT01-ALL-BRANCHES.md)、[交接](handoffs/INT01-ALL-BRANCHES.md)及[证据](evidence/INT01/README.md)。无生产部署、生产Migration、真实COS/微信真机联调。

## 2026-11-06 COS01 腾讯云对象存储（DONE / MAIN：源码与隔离验收）

[PR #45](https://github.com/xyq-dev/small-city-basketball/pull/45)已于`2026-11-06T07:15:29Z`合入main，代码合并SHA`98f171f6135b88f7a26ec49f8d63de9fe8dcba10`，tree `1d8e93fbf6cfac64dd88c3a93828f973ccca5eec`与最终候选`a4dff06eedb5815e1cfedc48fe57361b1a527a1a`及CI测试merge-ref精确一致。私有COS可选配置、普通/幂等/分片上传、旧DB文件兼容读取、权限与Range、持久化登记和后台/CLI清理已完成。失败清理记录尝试时间并轮转，防止持续失败对象阻塞其他机构；唯一自动审查P2已修复并解决，独立复审通过。

[CI211](https://github.com/xyq-dev/small-city-basketball/actions/runs/42175621742)的admin/api/production/account-security四作业全部SUCCESS，attempt 1，已核验四份完成日志。原生PG新域143/既有620（含COS9）、原生页面→真实API21、真实API浏览器24、最小权限21、HTTPS4、实际PG重启及完整备份恢复/隔离/自有资源清理通过。API源码1374、管理端598、微信源码1196通过/1既有平台跳过、初始化CLI12通过；兼容浏览器1349通过/1335配置跳过，1335份布局/PNG已核验，不代表微信真机。合并后自动重复CI另计，不替代也不冒充上述候选验收。

当前50项Migration、223表、128函数；001—049保持main既有原文，050已编写并仅在隔离环境执行。真实COS/CAM未配置联调，生产未迁移或部署。现有8MiB/文件、128MiB/机构限额保留，直播大文件和加密本人材料不在本轮迁移范围；COS测试使用受控字节传输与合成恢复元数据，不等于云对象真实恢复。下一步按[运行手册](operations/tencent-cos.md)准备私有测试桶与受限凭据做真实联调，详见[任务](tasks/COS01.md)、[交接](handoffs/COS01.md)、[证据](evidence/COS01/README.md)。下方旧阶段数量与状态保留为历史记录。

## 2026-11-06 账号安全（DONE / MAIN：源码与隔离验收，生产未部署）

[PR #43](https://github.com/xyq-dev/small-city-basketball/pull/43)已合入main，合并SHA`becf8d38e3bc8e2c12059780ed57f52aa35f0bf0`，tree `505aaac19cf734e7c2623a4223242d726c503d60`与候选`89241947fb180ce8e857d1aee5cb94ca303a79c3`及CI测试merge-ref精确一致。首次部署自行设置OWNER密码、Web登录后本人改密及全部旧会话撤销已完成源码、独立安全复核与隔离验收。

[CI207](https://github.com/xyq-dev/small-city-basketball/actions/runs/42168301902)的account-security/admin/api/production四作业全部SUCCESS，已读取四份完成日志。新增真实HTTPS浏览器桌面/手机各1完整密码流程通过；既有真实API浏览器24项、PG新域143/旧业务611、最小权限21、原生页面→真实API21、HTTPS4、实际PG重启与完整归档恢复通过。管理端598、API源码1345、原生1196通过/1平台跳过；兼容布局1349通过/1335配置跳过，1335份布局/PNG已核验，不代表微信真机。GitHub自动Code Review于同一候选完成且无finding；独立安全审查另行完成，未冒称自动Security Review执行。

生产未由本轮部署，Migration049仅临时/CI执行。当前会话无直接Hermes/SSH执行通道；公开health/ready返回200只证明既有服务正常。服务器侧固定版本、备份恢复、升级和账号保留步骤已写入[交接](handoffs/ACCOUNT-SECURITY.md)。详见[任务](tasks/ACCOUNT-SECURITY.md)和[操作说明](operations/account-security.md)。

## 2026-11-05 UI006 微信原生前端 Figma 重建（REVIEW / LOCAL_ONLY）

用户已取消 UI005“保留旧模板并叠加样式”的路线，当前由 Codex 在本地分支 `feat/wechat-figma-rebuild` 从 `origin/main` `ef62cb1d47b3b63d9c854043f07cb5f8d6503b52` 重新实现微信原生前端。视觉唯一依据是 Figma 文件 `QpKOskViUwHFVqSG3uYR9X` 的交接、73 页面＋17 状态索引、交互组件和首页三宽画板；业务行为仍以现有需求、API 和权限契约为准。旧 UI005 分支、Draft PR #42 及 47 个本地归档文件均保留，归档已另备份到 `D:\Projects\scb-backups\wechat-figma-rebuild-baseline-20261105-202715`。

本任务从零重新计数，旧 UI005 的 73/73、17/17 或隔离矩阵结果未作为 UI006 证据。当前 73/73 注册路由已采用新原生模板和共享视觉组件并接回现有数据、导航、权限与提交语义，17/17 补充状态仍为原路由条件分支；最终源码的 73 路由与 17 状态均已在 320/390/430 逻辑宽隔离渲染，分别为 219 与 51 个视口，均无横向溢出，但这不等于逐像素微信签收。首页与“我的”已在当前微信工程取得逻辑 `390×844` 的真实状态截图，SDK 原始 PNG 为 `360×779`；其余 71 页尚未计为微信实测。最终直接回归 242/242；`npm run test:wechat` 为 1238 项、1237 通过，唯一失败是当前 Windows 权限下安全软链测试的 `symlinkSync EPERM`；`git diff --check` 通过。当前仍未 commit、push、pack、上传、部署、执行 Migration 或生产写入。详见 [UI006 任务](tasks/UI006-WECHAT-FIGMA-REBUILD.md)、[交接](handoffs/UI006-WECHAT-FIGMA-REBUILD.md)、[证据说明](evidence/ui006/README.md) 与 [覆盖矩阵](evidence/ui006/COVERAGE.md)。

## 2026-11-05 UI005 最终整合审查（DRAFT PR 候选，未合入 main）

UI005 候选分支为 `feat/ui005-figma-complete`，基线 `origin/main` / `ef62cb1d47b3b63d9c854043f07cb5f8d6503b52`，评审入口为 [Draft PR #42](https://github.com/xyq-dev/small-city-basketball/pull/42)。73/73 注册路由与 17/17 条件状态完成原生模板的 320/390/430 隔离矩阵，1386/1386 通过；该数字现明确只作模板、布局约束与夹具状态证据，不表示 73 页全部通过逐像素或本轮高保真复审。2026-11-05 的运行差异复核已定向修复首页与“我的”，两页重新取得 390 微信首屏/底部证据和 21/21 三宽隔离结果；未重审的 71 页不外推新增视觉结论。逐项范围和证据见 [UI005 任务](tasks/UI005-REDESIGN.md)、[交接](handoffs/UI005-REDESIGN.md)、[可共享证据](evidence/ui005/README.md)及[两页修复前后](evidence/ui005/home-account-fix/README.md)。

定向修复后 Windows `npm run test:wechat` 为 1207/1208，唯一失败仍是测试搭建临时项目外 symlink 时的 `EPERM`；直接回归 141/141。旧实现 head `aa05715f41d148a872f2c82b48b8f2a79b9842a9` 的 [Application checks 42001388020](https://github.com/xyq-dev/small-city-basketball/actions/runs/42001388020) 曾三作业成功，但不能替代本次定向修复 head 的 CI；实际结果只以 PR 最新检查为准。生产地区目录与公开赛事目录 404、真实身份/业务记录、原生键盘画面继续阻塞相应运行成功态。此节只描述待评审候选，不表示已合入、可部署或生产验收；没有 pack、上传、部署、Migration 或生产写入。

## 2026-11-03 四页导航与账号双态整合（待合入 main）

本地 `ui/v3-main-nav` 的未提交界面已放到 `integrate/ui-v4-consolidate`，基线是当时的 `origin/main` `ef25846857bb0431a4f71ad8dbe6fac87f945ae0`（该提交已包含首页还原 #39 和包体 #38）。合入的是账号未登录/已登录、赛事、同城、球队，以及 `components/v3-chrome`。首页产品文件没有用旧分支覆盖。`fix/ui002-ci` 的 `fc8c2eb` 已在 main 历史上，没有重复应用。设计说明在 `docs/design/ui-v4/`；参考截图包和未引用素材包不进入仓库。正式支付、投保、分账、推流和真机仍未验收。合并提交以 GitHub 上的最终 SHA 为准，本节在合并前只记录候选。

## 2026-11-03 合并与仍开放的草稿（文档更正：#38 已合并、#39 仍 Draft）

核验时间 `2026-11-03T03:51:16Z`。当时 main 为 `9d4ccba7e3b68b720d890524d3d67cbfc071a2a1`。本节依据 GitHub API 与 Actions 日志，只更正文档里的合并和草稿事实。下方「2026-11-01 UI002 修复分支」整节，以及任务看板里同日的两节，保留为当时记录；其中「Draft 待审，不是 MAIN」「保持 Draft，不合并」不再表示当前合并状态。[UI002 交接](handoffs/UI002.md)检查点 16–20 和 [派单交接](handoffs/R6DISPATCH.md) 2026-11-02 段末的「保持 Draft」同样是合并前记录。

[PR #37](https://github.com/xyq-dev/small-city-basketball/pull/37)（`fix/ui002-ci`）已合并。`merged_at` 为 `2026-11-01T23:39:25Z`，合并提交 `717a3a7a9fbb91aa93370d6dc594c10b58bdf4c9`，双亲是 `c22fde9b82454232082716271d5a09968d3c9616` 与头提交 `fc8c2ebdefce3f61ebba77132a1880c76bffb63c`。该合并提交在 main 历史上。合入的是当时分支上的源码；真机、200 张画板逐像素，以及正式支付、投保、分账和推流，仍按下方原记录视为未启用、未验收。

[PR #36](https://github.com/xyq-dev/small-city-basketball/pull/36)（`feat/ui002-integration`）在 GitHub 上为已合并，`merged_at` 为 `2026-11-01T23:39:27Z`。它的 `merge_commit_sha` 与头提交 `813ed61f49cdf461afa9a659a365934c2308ec81` 相同。该提交是 #37 头 `fc8c2eb` 的祖先，随 #37 进入 main，GitHub 没有另给 #36 一条独立合并提交。任务卡检查点 14 里的「PR #36 仍 OPEN」不再是当前事实。

[Draft PR #39](https://github.com/xyq-dev/small-city-basketball/pull/39)（`fix/wechat-homepage`，「微信首页按素材包参考图还原」）仍是开放的 Draft，`merged_at` 为空。头提交 `205ea41e761e89457d11d3930124a27a577fd1ff`。该提交的 [Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/41570969693) 三个作业都是 SUCCESS。admin 的 `npm test` 通过，其中 `test:wechat` 为 1193 通过、0 失败，另有 1 项 Windows 批处理桥测试跳过；`npm run test:e2e` 为 1142 通过、1128 跳过。同作业随后记录原生兼容证据 1128 份布局和 PNG，并写明不是微信运行时。api 与 production 同次通过。同提交的 [Local WeChat UI tooling](https://github.com/xyq-dev/small-city-basketball/actions/runs/41570970063) 为 SUCCESS，作业名称写明这不是微信运行时。这些结果只属于该 Draft 提交，不是 main，也不是官方微信或真机验收。空列表「同城篮球服务」碰底栏仍留在该分支的既定范围内，本文不把它记成已修复。

[PR #38](https://github.com/xyq-dev/small-city-basketball/pull/38)（`fix/wechat-preview-size`，「预览包超限及分包依赖处理」）已合并进 main。`merged_at` 为 `2026-11-03T05:26:16Z`（2026-11-03 13:26:16 Asia/Shanghai），合并提交 `e770803b1197852f4da3a66b7382a3352f49b5c1`，合并时头提交 `69d19ffd4f288ab8f0a69e37ad82a74cfc203cc1`。上文 `2026-11-03T03:51:16Z` 的核验早于这次合并，当时把 #38 写成开放 Draft 的句子由本段替换。合并前草稿提交 `59c017cb7d417ad03fb2e4f6acdfef27ff1a1e33` 的 [Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/41379255659) 里 admin 与 production 通过，api 失败：公开观赛浏览器用例在重开步骤没有看到「尚无已确认赛果」（`tests/api-e2e/viewing.spec.ts:182`，断言在该文件第 474 行，1 failed）。同提交的 [Local WeChat UI tooling](https://github.com/xyq-dev/small-city-basketball/actions/runs/41379255669) 为 SUCCESS。这些是该草稿提交的当时记录。本文不把那次失败记成已修复。

本次只改文档。没有合并 #39，没有部署，没有生产 Migration。

## 2026-11-01 UI002 修复分支（当时记录：Draft 待审）

本节是 2026-11-01 的当时记录，当前合并状态以上一节为准。工作树 `D:\Projects\small-city-basketball-ui002-ci`、分支 `fix/ui002-ci`、审查基线 `4b83a4d`。Draft [PR #37](https://github.com/xyq-dev/small-city-basketball/pull/37) 仍指向 `main`，保持 Draft，不合并。PR #36 仍是 `feat/ui002-integration`，本记录不修改它。

2026-11-01 审查修复（本地已验证，远端 CI 尚未覆盖本修复提交）：

- 培训建班期必须由用户选择资质覆盖课次的已审教练，并提交整数课次权重；请求体能通过既有 `parseTrainingCohort`。无教练或权重不合法时不提交。
- 跨城确认前同时展示需求预算和当前报价、行程、凭据、条款。同意绑定当前账号、需求和报价；未勾选、重新打开或切到其他详情后不能沿用。写请求返回时只刷新用户仍停留的那条需求或邀请。
- 广告审核和签署前展示冻结合同的主体、金额、手续费上限、条款、时段和分成。未核对或版本变化后不能签署；签署携带当前看到的合同哈希。不展示商户内部配置，不新增出款。
- 培训签到、消费和退费成功后刷新当前课次或报名。签退使用刷新后的版本；批准后不再保留旧的待审核按钮，批准仍不等于到账。
- 比赛媒体发布在确认框返回后再次核对同意、页面、身份、版本和权限。页面隐藏或版本变化后的迟到确认不发送。撤销流程未改。

`03cdf32` 的 [Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/41300581091) 里，admin 因培训刷新把整页卸掉而失败，api 因两条真实媒体发布没有先勾选草稿而失败。`0629009` 把调度刷新绑到打开详情时的代次，并让真实媒体测试先勾选草稿。[该次 Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/41323996136) 中 api 与 production 通过，admin 的 `npm test` 通过，但 `test:e2e` 有 96 项原生静态布局失败：页面文案和按钮几何已改，夹具仍要求旧句子、旧照片和 12px 底栏。随后把这些夹具和几何断言改到当前页面，并让失败的旧打开请求不能整页刷新盖住后打开的需求。本机只重跑了先前失败的布局名称和调度回归，没有重跑完整 e2e 或 PostgreSQL。`a2f4592` 的四项远端检查已经通过；该结果只属于该提交。2026-11-02 继续修调度：重新打开同一需求不再取消写后刷新，接单偏好和建立需求不再因切换详情而沿用旧版本。本机调度页测试 27/27，管理端类型检查通过。完整 e2e、真实 PostgreSQL 未因这次重跑。正式支付、投保、分账发送、推流未启用。下方 REMAINING6 仍是 main 上已验收的源码事实。新提交的远端 CI 另记，不沿用 `a2f4592`。

## 2026-11-01 REMAINING6：六项功能实现（DONE / MAIN：源码与隔离验收）

2026-11-01 14:08 Asia/Shanghai（核验时间 `2026-11-01T06:08:12Z`），[PR #35](https://github.com/xyq-dev/small-city-basketball/pull/35) 已合入main，代码合并SHA `21dc0e6debfaab1358ce2e1eb7abdb754134e1b2`，tree `e38a40da165a92f1eddc5696dcd41e7dc0e2a55a` 与CI160测试候选 `7a3f958c0440eca67d1d67e372a6e2d4c9d92440` 精确一致；双亲为 `911564f0` 和该测试候选。12条外部审查全部已解决，无新增线程。

当前73条原生路由、48项Migration、221表（新增45表）、126函数。地图视野搜索、三类撮合、跨城派单、成人短课培训及商业广告分成的源码和约定隔离验收为DONE / MAIN；保险准入与接口框架也已整合，真实供应商adapter因协议、产品、证书和凭据未提供仍为 `BLOCKED_EXTERNAL`。001—042冻结，043—048仅在隔离CI执行；未更新生产，未进行真实投保、资金、消息或正式外部渠道操作。 逐项范围见[代码与验收映射](audits/REMAINING6_ACCEPTANCE.md)、[任务](tasks/REMAINING6.md)、[接续](handoffs/REMAINING6.md)及[运行配置](operations/remaining-six-runtime.md)。

[CI160](https://github.com/xyq-dev/small-city-basketball/actions/runs/41277450597) 三个作业完整SUCCESS，root已读取全部原始日志：新域真实PG143（含培训19）、旧业务PG586、原生页面→真实HTTP21、真实API浏览器24（12+12）；admin561、API源码单测1339、原生1076通过，1项既有Windows跳过；布局1082通过，1068项按配置跳过。runtime PG21、HTTPS4、221表精确重启与完整归档恢复、业务快照/fencing、quarantine及旧私有/公开/overlay凭证失效均通过；仅清理自有资源，control卷保留。

CI149—159各阶段失败、修复与证据保留在任务和交接；旧候选的成功不替代本次最终验收。UI001的200张Figma设计稿与功能代码分别记录，现有页面不代表全部视觉稿已逐像素实现。下方旧设计卡的待开发项是交付时事实，当前进度以上述main代码基线为准；正式保险/商户/微信与真机条件仍须专项验证。文档收口基于该代码基线，不改应用、迁移或生产。

## 2026-11-01 UI001：200张可编辑UI初稿与原型（历史设计交付）

[最新版Figma](https://www.figma.com/design/BSQ64CrDTJ2P4tOIowOSFk?node-id=48-7)、[设计交付与代码差异](design/WECHAT_UI_V2.md)、[全部画板/角色/状态/68路由索引](design/UI001_SCREEN_INDEX.md)、[任务](tasks/UI001.md)、[交接](handoffs/UI001.md)。保留原127张核心稿，补充DOC006六项73张（62业务/状态、11适配），共200张；17个原型起点、765个导航，19条关键正常/失败路径逐段连线核对。设计交付时六项新增实现尚待开发，后续实现见上方 REMAINING6；正式保险/微信/商户/直播及真机未因设计完成。

本次只有Figma与Markdown，没有业务代码、合同/API、数据库、权限、Migration或生产变更。代码基线c61ab36；原ebc391e至该基线仅19份Markdown差异。预设原型未在演示浏览器逐条回放，未重跑应用CI；详细检查及未覆盖项见交付记录。

## 2026-11-01 DOC006（DONE / MAIN：历史设计交付，实现另见 REMAINING6）

已补齐真实保险适配、地图“搜索此区域”、全国撮合、跨城派单、培训招生、广告收入分成的业务与页面交互、状态、数据/API提案、实施拆包和验收标准。见[六项总设计](design/REMAINING_SIX_FEATURES.md)、[UI交接与Codex提示词](design/SUPPLEMENTAL_UI_HANDOFF.md)、[任务](tasks/DOC006.md)和[交接](handoffs/DOC006.md)。

DOC006 当时只更新 Markdown；新增代码、真实供应商/商户联调、Figma 画板、可点击原型及真机验收不在该次交付内。设计交付时基线为 68 条原生路由、42 项迁移、176 表；这些历史数量不代表本轮实现后的数量，生产未更新。UI可按新设计开始，正式外部能力仍按各专项门槛开放。

## EXPANSION8（DONE / MAIN：业务源码与隔离验收，正式外部未验）

2026-10-31 Asia/Shanghai；[PR34](https://github.com/xyq-dev/small-city-basketball/pull/34)已以merge commit `9bfc54d12188846fa6a63605606dff89b783d025`合入main，tree `73f20bdfa65192382ce8e03112ac6f08ec9a3661`与最终候选及测试merge-ref精确相同。八项持久服务、控制器、原生入口和旧业务门槛已接线：直播/云媒体、保险编排、收退款/对账/分账、订阅消息、统一搜索、注销、青年监护。[逐项代码与外部待办](audits/EXPANSION8_ACCEPTANCE.md)、[总任务](tasks/EXPANSION8.md)、[恢复入口](handoffs/EXPANSION8.md)、[使用指南](EXPANSION8_USAGE.md)、[运行边界](EXPANSION8_OPERATIONS.md)。当前68条原生路由、42项Migration、176张表（本轮49张）；001—042冻结，后续DDL从043追加，生产未执行。

最终候选120802fd2729db972020df5309100c25af11f545的[CI41189029140](https://github.com/xyq-dev/small-city-basketball/actions/runs/41189029140)三job完整SUCCESS（attempt1），root已读取全部原始日志：1158 API、561 admin、1008原生源码测试通过，1项既有Windows平台跳过；584真实业务PG＋21最小权限PG、21原生页面→真实HTTP、1067兼容浏览器/1053布局PNG、24真实API浏览器、4隔离HTTPS全部通过。176表精确指纹重启、第二PG/卷完整备份恢复、业务快照/fencing/quarantine和仅自有资源清理通过，新增49表全部有非空业务样本。此前失败及真实修复保留在检查点；合并后的自动重复CI不混作本次已通过的候选证据。

真实保险供应商未选定、实际adapter未接，购买编排默认关闭；微信支付/订阅及腾讯直播/多平台已实现受控驱动，但正式AppID、商户、模板、直播类目、外站权限和真实联调未验。没有生产更新、真实资金、真实投保、真实推流或发信。兼容浏览器不代表官方微信运行时或真机；数据库备份不含MP4字节，正式媒体卷仍须独立归档恢复。这里的DONE仅指业务源码与约定隔离验收，下方各阶段保留历史范围。

## COMPLETION22（DONE / MAIN：源码与隔离验收，生产未更新）

2026-10-31 Asia/Shanghai；本会话root集成。[PR33](https://github.com/xyq-dev/small-city-basketball/pull/33)已以merge commit `29179c0f047dde92c50d4dd7cb360d4f36eb77f5` 合入main。全部F01—F22的有界源码与消费者已整合，包括季军/双循环/异常裁定、排程/模板、招募/导入邀请/海报、专业统计/阵容/离线队列/档案、全国界面与同城预约约赛、工作人员及运营治理、赞助/经费公示和账号找回；[逐项验收](tasks/COMPLETION22.md)、[恢复入口](handoffs/COMPLETION22.md)、[使用指南](COMMERCIAL_USAGE.md)。

[CI41173913872](https://github.com/xyq-dev/small-city-basketball/actions/runs/41173913872)三job完整SUCCESS（attempt1），root已读取全部原始日志：920 API／561 admin／925小程序源码测试通过、1项既有平台跳过；520真实PG＋20最小权限PG、16页面HTTP、24真实API浏览器、4HTTPS、995兼容浏览器及981布局PNG通过。127表重启、44新增表非空业务capture、第二数据库完整恢复、业务快照/fencing/quarantine和自有清理全部通过。

本次追加修复READY裁定读取真实scoring state；新增弃权/取消→读取→独立撤回两项PG及6单测通过。账号新码取消旧unknown已有业务不变，新增过期/撤销两PG及页面VM通过。自动审查的规范finding已修并resolved：API/DATA_MODEL同步第四EventFormat及双循环/季军和新增数据契约。最终跟进58cad85仅4份Markdown，应用/迁移/测试/依赖/工作流与已检186026d完全相同；合并tree51ccf5e8323824eb5b41793def9ad32bddbc2f0d与最终PR头精确一致。规范枚举与运行时一致、70个相对文档目标及空白检查通过。

当前56条小程序源码路由、35项Migration、127表。新迁移025—035已编写并仅在隔离CI执行，生产未执行；正式微信工具/AppID/域名/隐私与真机、正式地图/邮件、真实支付/在线投保、生产部署仍待验，DOC005多平台直播仍仅设计。完整商业平台不据此称全量上线。

合并后[main自动CI41175391742](https://github.com/xyq-dev/small-city-basketball/actions/runs/41175391742)已启动，读取时in_progress；此为自动重复验收，尚无最终结果，不混作上述候选成功。下方各C/D阶段保留各自历史范围，当前事实以本节为准。

## DOC005 小程序直接开播与多平台分发（设计文档）

2026-10-31 Asia/Shanghai；负责人及集成人Codex root。用户要求手机直接在小程序采集开播，由云端合成权威比分并分发至多个已授权外站；首版单手机横屏、一场比赛、两目标验证，OBS为后续输入扩展。[专项设计](design/MINI_PROGRAM_MULTIPLATFORM_LIVE.md)、[任务](tasks/DOC005.md)、[交接](handoffs/DOC005.md)。

本轮仅11份Markdown设计与入口同步，基线main3ccb4ff；L01—L08交互、状态／权限／异常／凭据与出网／费用／录像、候选数据及API方向、分期和V01—V20待实施验收。没有直播业务代码、真实推流、付费资源、外部密钥、数据库或生产变更；现有40路由／24迁移／83表不变。官方资料检索失败，微信及外部平台账号／同播权限、供应商和费用未核实，不承诺所有平台可用；新直播不算已开发或已上线，既有C23完成状态保持。

## C23 本人报名资料与人工审核（DONE / MAIN，源码与隔离验收）

2026-10-31 Asia/Shanghai，Codex root集成。[PR32](https://github.com/xyq-dev/small-city-basketball/pull/32)已合入main `09348e39687489239ade33219dcd1cb86c742052`，完整tree与已检91fa687/实际CI merge-ref完全一致。本人资料、私有照片、已有外部保单人工审核及小程序入口已交付；独立审核与提交/批准/冻结统一复检，宣传拒绝或撤回不单独阻止参赛。旧规则不自动启用新要求。

[CI41096252199](https://github.com/xyq-dev/small-city-basketball/actions/runs/41096252199)三job全部SUCCESS且原始日志已核验：1965单测/1原平台skip，集成396（含C23的13项和旧源校验）＋隔离运行PG19，原生页面API15，兼容浏览器947、933组三宽布局及PNG，真实API浏览器24、HTTPS4，83表重启与非空密文完整归档恢复、授权隔离及自有清理通过。Migration024已在隔离CI执行，生产未执行；001–023未改。[任务](tasks/C23.md)与[交接](handoffs/C23.md)保留每段代码依据、失败与修复及接续操作。

当前40条小程序路由、24迁移、83表。专用密钥缺失/失配时新流程关闭；官方微信工具/真机、生产部署/生产Migration未执行。在线投保/真实支付、海报、邀请招募新体系、季军赛和GPS/附近服务仍待办，完整商业平台和DOC003均未全量完成。用户本轮要求先测试合并分支；2026-10-31 02:01 Asia/Shanghai最终核验[main自动CI41099428902](https://github.com/xyq-dev/small-city-basketball/actions/runs/41099428902)整体completed/SUCCESS、attempt1，admin/api/production三job全部SUCCESS。已读本次main全部三套完整日志：1965单测/1平台跳过、396集成＋PG19、页面API15、947兼容浏览器/933布局PNG、真实API浏览器24/HTTPS4、83表重启/非空密文恢复和自有清理全部通过；执行SHA09348e39687489239ade33219dcd1cb86c742052，tree与已验收候选完全相同。此前日志可下载但状态更新延迟的检查点保留在任务G.1/G.2，当前恢复点为G.3，不再待测或重复合并。没有待合并业务代码，本轮仅4份Markdown，应用/测试/依赖/ops/工作流和Migration未变。后续按实际通道做微信/真机及发布前演练；本次未操作生产。分段代码与文档同步规则见COLLABORATION，运行中最迟15分钟留检查点。

## C22 标准地区目录（DONE / MAIN，源码与隔离验收）

[PR #31](https://github.com/xyq-dev/small-city-basketball/pull/31) 已合入 `83ae15a64bce2a29566d22e3885ebb44a0772bdd`。候选 cc69330 的 [CI 41015563263](https://github.com/xyq-dev/small-city-basketball/actions/runs/41015563263) 和合并后 [CI 41017763877](https://github.com/xyq-dev/small-city-basketball/actions/runs/41017763877) 均成功。PR 最终记录：1864 单测／1 平台跳过、真实 PG 382＋19、页面 API 14、浏览器935、三宽布局921、真实 API 浏览器24及 HTTPS4；81表／23迁移重启与恢复通过。本次纠正文档滞后；详细测试数字来自 PR 验收记录，本会话已核验两次 CI 结果，未重新执行历史测试。生产、官方微信和真机仍未验收。[任务](tasks/C22.md)、[交接](handoffs/C22.md)。

## C20 手动选城与公开赛事发现（DONE / MAIN）

2026-10-30 Asia/Shanghai；Codex集成。最终代码候选 `695cac3e212cc2a4fbbcffa185dbf105fdd55aef` 的 [CI 40983327795](https://github.com/xyq-dev/small-city-basketball/actions/runs/40983327795) 三job全部SUCCESS（attempt 1），已读原始日志。[PR #29](https://github.com/xyq-dev/small-city-basketball/pull/29) 已以merge commit `9b5ce36dd907fbffab36431e7df54487ba062dc2` 合入main；合并tree `8441a65f3c5119b9a88433effe3904fe9959b00f` 与已检候选完全一致。

首页匿名公开列表、独立选城、全国切换、最多6个最近选择、设备级恢复及分页／迟到响应保护已实现，当前39条路由。后端、数据库和依赖不变。实际验收：新增23/23、目录相关48/48；源码单测1774通过／1个Windows专属跳过（Web512、API577、小程序685）。格式、类型、构建通过；真实PG365项＋隔离恢复包17项；原生页面→API14/14（含本轮选城主线）；浏览器908通过、894组兼容布局和PNG守卫通过，另一浏览器项目的重复布局按既有配置跳过；真实API浏览器24/24、隔离HTTPS4/4、78表重启和完整恢复及自有测试资源清理通过。

这仅完成DOC004的手动城市文字标签筛选及公开发现切片；行政区目录、地区ID兼容、GPS、地图与附近供给未实现。官方微信开发者工具和真机未执行；没有正式pack、部署或生产数据／权限／凭据操作。没有新增Migration，CI只在隔离数据库执行已有迁移。 合并后main自动复跑不混入上述候选结果；后续纯文档整合不改变已检业务源码。[任务](tasks/C20.md)、[交接](handoffs/C20.md)。

## DOC004 定位选城与服务发现（文档交付）

2026-10-30 Asia/Shanghai；唯一负责人及集成人：本次Codex会话。[专项要求](design/LOCATION_SERVICE_REQUIREMENTS.md)、[任务](tasks/DOC004.md)、[交接](handoffs/DOC004.md)。

- 基于远端main `601f92b33000b7a08d3db6a0bc4d9a1ccdebcb01` 补充8份Markdown：三种选城入口、按需定位、异地与分享行为、附近起点／距离、地图POI与平台库存、实际服务地点及覆盖、异常恢复与位置生命周期；含L01—L08和G01—G15待实施验收。
- 来源为实际读取的腾讯位置服务维护资料与百度地图官方文档；微信开发者原始页面等本次抓取失败的范围已单列，未宣称项目权限已开通。
- 本次是需求与文档检查，应用功能、图片、API／DATA_MODEL、Migration、凭据和生产不变；未运行应用测试、真实地图调用、官方微信或真机，也不以历史测试代表新增流程已通过。
- 后续先核对现有实现差异，交付手动选城／全国和真实公开内容，再按准入与供给条件接入定位、附近服务及预约复核。DOC003照片、保险与资格要求和既有待办保持有效。

## DOC003 办赛、球员报名与必传照片（文档交付）

2026-10-29 Asia/Shanghai；负责人及集成人：本次Codex会话。用户明确要求记录管理员8队办赛、球员本人报名与保险办理，并要求本人照片必传，用于相貌核对及宣传海报。[专项要求](design/EVENT_REGISTRATION_PHOTO_REQUIREMENTS.md)、[任务](tasks/DOC003.md)、[交接](handoffs/DOC003.md)。

- 本次同步8份Markdown：本人照片必填、私有人工核对与单独宣传授权、照片版本、海报可用素材、外部保单和在线投保、付款／出单／资格分离，及8队16场完整模板和12项待实施验收。
- 基于远端main `516a2f6752b73f6fa8d47f3ad91219ed26615a0b`；本次仅文档，新增功能未实现。身份／保险要求仍阻止当前报名开放；现有淘汰流程仍无季军赛，原有隔离测试不代表新增目标通过。
- 文档需求覆盖、173个相对文件链接、空白和冲突标记检查通过；本次只同步文档，应用、测试、依赖、API／DATA_MODEL合同、Migration、AGENTS.md和生产均未修改。官方微信、真机、真实保险、付款及部署未执行。

## DOC002 全国平台与同城服务需求同步 DONE 文档范围

更新：2026-10-29 Asia/Shanghai；负责人及集成人：本次Codex会话。范围为**文档交付**；[完整需求](NATIONWIDE_LOCAL_REQUIREMENTS.md)、[任务](tasks/DOC002.md)、[交接](handoffs/DOC002.md)。

- 将用户已提供的全国平台与同城服务方案整理为24章Markdown，更新产品、UI、商业规划、开发入口与决策；保留既有业务合同及历史证据。
- 目标导航：首页／赛事／同城／球队／我的；全国可浏览与受理机构，实际交易服务按城市供给开放。此处是新目标，不将全国化标为已实现。
- 本次基于远端 `main@a57e2e6247938dd20706dcdf08d45797b9de5313`，无本地Git checkout，通过GitHub API整合。只变更README和docs；应用子树 `766aa4b3967220d7c401fabe91be2634bc16b330` 及数据库、依赖、脚本、工作流与部署配置不变。
- 文档检查包括24章、15项验收、相对路径、空白与改动范围。没有重跑应用测试、PG、官方微信或真机；应用CI对本次文档路径不触发，不记作测试通过。
- C13—C19及其他已合并状态仍按下文记录；生产、支付、资质、定位与媒体服务的既有待办不因本次同步解除。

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

## C09 小程序视觉修正（REVIEW / BRANCH_ONLY）

2026-10-25 Asia/Shanghai；用户指出C08展示与原Figma稿不一致，视觉签收未通过。[PR16](https://github.com/xyq-dev/small-city-basketball/pull/16) source21994add（本地09d0780，同tree7bae5137）已修正首页、球员列表、比较、预约与共享排版；232VM、96新兼容布局+14Web/实际PNG/JSON守卫及定向独立复核通过。6张新截图及原稿对照见[C09证据](evidence/C09/README.md)，单独保存在证据分支evidence/c09-mini-ui-fidelity，应用代码与候选相同。完整CI40117324334最后读取仍in_progress（admin及隔离production成功、api未结束）；未合并、未发布。C08功能/几何检查不代表视觉签收，本轮也不代表微信工具/真机或全部21页/99状态逐像素验收；[任务](tasks/C09.md)、[交接](handoffs/C09.md)继续记录。

## C08 原生小程序页面实现（DONE / MAIN；微信环境验收待办）

2026-10-24 Asia/Shanghai；[PR15](https://github.com/xyq-dev/small-city-basketball/pull/15)已合并main `0d35d4608c59015a14a60926769c162cbeb5c362`。最终source `96aa0af6192202b2b381c58f718c6dd10c69cbab`与合并tree均`49b17f4d47306df7abe1c687fee75b60fa71645d`，已实际读取核验；本地业务源09a4898同tree、保留分工历史。D01/D02整合为21条原生JS/WXML/WXSS路由，覆盖球员数据与同价含费比较、5类预约/原ID恢复/逐场履约、入驻档期/双边授权、球队/本届报名/私密材料及首页/观赛/账号/平台处理。规划资金、消息和长期档案明确未启用。

[最终CI40094090818](https://github.com/xyq-dev/small-city-basketball/actions/runs/40094090818)三个job全部SUCCESS，attempt1，无重试，原始日志已核对：1046源码（Web512/API534）、225原生VM、90原生兼容布局＋14Web Mock、289真实PG＋16隔离包PG、桌面12/手机模拟12真实API，以及65表实际重启/完整恢复、TLS/旧授权隔离、正常与故意失败owned清理。真实文件守卫与下载核验90组PNG/JSON，三宽各30、PNG高844；8张代表图/哈希与全部尺寸记录已保存。独立竞态复核通过，最新source自动CodeReview completed无finding/未解决finding，3条旧线程均修复resolved；security未运行。失败轮/工具修复如实保留，不拼接为全绿。

没有后端业务、新Migration或依赖源文件变更；既有Migration仅在隔离CI测试库执行，没有生产部署/生产Migration或正式账号维护。官方微信编译、真实AppID/合法域名、Cookie/Origin、安全随机、文件/媒体和真机均未验收，不能把VM或兼容截图当作微信已运行或上线。合并后自动检查与已通过候选分开记录，最终文档HEAD按实际Git读取。详见[使用](../apps/wechat/README.md)、[任务](tasks/C08.md)、[交接](handoffs/C08.md)、[验收与预览](evidence/C08/README.md)。

## D02小程序预约UI补全（设计DONE；接续实现见C08）

2026-10-24 Asia/Shanghai；用户要求先补齐小程序前端设计，全部设计好后统一测试。已在[原Figma文件的D02导览](https://www.figma.com/design/2jAHpYjdIHqal1nXeoVqm6?node-id=30-2400)新增10–13四个分区：99张业务/状态＋2辅助画板，另三屏预览和组件审阅板；状态数量不是独立模块数量。保留D01观赛/报名原稿。补齐选人/同价与含费比较、五种预约及各模式费用核对、领队/球员分别履约、条件激活、恢复异常、入驻档期与双边数据授权/完整历史。声明默认未选中；未来真实资金、消息与长期档案7张P稿明确标记。

新增4组件组11变体，复用既有53变量/12文本样式。101源画板3893原生节点，IMAGE填充0；最终414原型反应/11起点。字体/固定文字行高/横向越界自查无所列问题，代表性视觉复核并修复组件共享默认状态、文字高度和角色分支；未逐条回放全部原型，未全部画板逐像素签收。详见[设计及逐画板索引](design/MINI_PROGRAM_BOOKING_UI.md)、[任务](tasks/D02.md)、[交接](handoffs/D02.md)、[证据](evidence/D02/README.md)。

D02设计任务仅Figma与docs文件，无应用代码/依赖/Migration/生产变化；该阶段未运行应用测试、构建、PG、微信开发工具/真机或支付联调。其后用户已要求原生实现，进展以C08新记录为准；不将设计稿或旧CI当作本次小程序实现证据。

更新时间：2026-10-24（Asia/Shanghai）；集成人root。

## C06 / C07 球员预约、授权数据及同价比较（DONE / MAIN，未部署生产）

[PR14](https://github.com/xyq-dev/small-city-basketball/pull/14)已合并main `7d23203c2bfd57f3fd99622f286d30cd2c5d9356`，最终source `1722333d50c077cbf11efc388381c68440873dfe`；source与合并tree均为`24c7ad11055fcc0464babeba2b63aa2b3a230a05`，合并后已实际fetch核验。交付五类/多人逐场/条件意向预约、报价与履约/变更/争议、同价同位置与最多3人含费比较、当前有效独立确认的授权个人记录/近期5条/样本完整度，以及主办方精确提名/本人同意/撤销和完整授权历史分页。

[最终CI40065953550](https://github.com/xyq-dev/small-city-basketball/actions/runs/40065953550)三个job全部SUCCESS（attempt1，无重试），原始日志已核对：1046源码（admin512/API534）、微信VM11、289真实PG含预约32/数据19＋隔离runtime16、14Mock＋桌面12/手机模拟12真实API＋4可信HTTPS浏览器；17迁移/checksum、65表实际重启、完整dump恢复/旧授权隔离、正常/故意失败owned清理通过。六项P2均修复并在真实验证后resolved：原买方128配额、旧授权完整可达、原ID跨页面/刷新恢复、COMMIT后持久拒绝、裁定者排除球队关联、未接单不转争议而保持到期。独立静态联读CLEAR，最新source自动review completed无finding/未解决finding；security未运行。

016/017在隔离CI执行，生产未执行。助攻/篮板/时间/命中率未采集，不补0或能力总分；统计场次是冻结名单样本，不代表实际出场。实收/退款到账/分账全部0，真实个人撮合支付、通知与实名/资格自动核验未配置；没有生产部署、正式账号维护或新外部凭据。合并后自动检查尚无最终结论，不把候选CI当成合并后重复执行；合并代码tree与已验证候选相同。后续仅验收文档同步，最终文档HEAD按实际Git读取。详见[C06使用](PLAYER_BOOKING_USAGE.md)、[数据使用](PLAYER_PERFORMANCE_USAGE.md)、[C07任务](tasks/C07.md)、[交接](handoffs/C07.md)、[证据](evidence/C07/README.md)。

## D01商业版UI设计交付（DONE，设计及文档范围）

2026-10-24用户最新要求先做整套Figma商业版UI。root已在[原生Figma文件](https://www.figma.com/design/2jAHpYjdIHqal1nXeoVqm6?node-id=18-2)保存10页、94张业务/状态画板（75业务含阶段/尺寸变体＋19异常/权限），另4张导览/规范/交接板；12组件组41变体、53变量12文本样式。业务页555条原型反应/18起点，封面9链接/1起点，为设计配置，未逐条浏览器演示回放。全文件结构检查、最后5页增量检查、抽样视觉及独立R02/B06/A02复核通过所列范围；8张规划界面明确P标注，E仅对齐既有Web/API能力。用户尚未视觉签收；新UI尚未写入前端或部署，应用代码与C05边界保持。详见[设计及逐画板索引](design/COMMERCIAL_UI_FIGMA.md)、[任务](tasks/D01.md)、[交接](handoffs/D01.md)。本记录进入main仅代表文档整合，不代表新UI上线。

本轮纯设计/六份文档，无代码、依赖、Migration或正式环境修改；未重跑应用类型检查/构建/单测/PG/浏览器，不将既有CI充作新稿实现证据。接续先审阅设计，再按既有架构分批实现；C05旧库隔离升级、外部微信/支付联调、原生OBS暂缓及生产版本差异均未解除。同步前main本地/远端一致`97100fd2fb6b3e40ffcd87320b03e5ae91fcff5b`，最终文档HEAD实时读取。

## C05 已整合（DONE / MAIN，未部署生产）

2026-10-24（Asia/Shanghai），[PR13](https://github.com/xyq-dev/small-city-basketball/pull/13)已合并main `d4f6500453f293499dcc0d189c084156026db4f1`，最终source`9abeb5c8aeaf294c1df75320d0c7bf4592fc1d23`；候选与合并的tree均为`23c4620a42b0399976876fd23404fa6c8773b54f`。沿用原比赛、权限、服务器计时和独立确认，交付固定分组接淘汰、按届软件服务费/人工双人收退款/默认关闭的微信支付适配、已有账号微信绑定登录及原生小程序源码、受控文件和小视频/显式发布/人工媒体定位。[最终候选CI40001590258](https://github.com/xyq-dev/small-city-basketball/actions/runs/40001590258)三个job全部SUCCESS、无重试，完整原始日志已核对；914源码（admin410/API504）、11小程序VM、254真实PG（238+16）、12Mock＋桌面12/手机模拟12真实API＋4可信HTTPS浏览器通过。15Migration/checksum、58表实际PG重启、完整dump→第二实例/卷恢复及旧授权隔离、媒体实际字节/Range复核、正常和故意失败owned清理均通过。必要独立审查通过；原分组加时P2已修复并resolved/outdated。最新source自动CodeReview仍RUNNING，不能记为通过，security未运行。合并后[CI40003519494](https://github.com/xyq-dev/small-city-basketball/actions/runs/40003519494)三个job同范围全部SUCCESS（run_attempt=1，无重试），完整原始日志已核对。没有生产部署、正式数据库/账号维护、真实资金请求或外部新凭据。任务、失败轮及证据见[C05](tasks/C05.md)、[交接](handoffs/C05.md)、[验收](evidence/C05/README.md)；操作入口见[使用指南](COMMERCIAL_USAGE.md)。

## main已整合

仓库`xyq-dev/small-city-basketball`，最新业务合并为[PR15](https://github.com/xyq-dev/small-city-basketball/pull/15)的`0d35d4608c59015a14a60926769c162cbeb5c362`。后续纯文档HEAD从实际Git读取。

C04已由[PR12](https://github.com/xyq-dev/small-city-basketball/pull/12)合并main `7ef18c915ffa51712077e6668e60ec6fbb0219b6`，最终source`bc6516dc0068812c8075f9a88effa89c4183190f`与合并tree同为`5446bdacb6c5fc08fab245cecad74b91b1028a5d`。2–32队单淘汰、首轮轮空、原独立确认晋级/加时、逐轮显式发布、来源赛果锁定、最终共同名次、公开签位及闭赛/统计/恢复已整合。[CI39975284464](https://github.com/xyq-dev/small-city-basketball/actions/runs/39975284464)三个job全部SUCCESS且日志已核对：749源码（admin363/API386）、217真实PG（201+16，新增15项）、12Mock＋桌面9/手机模拟9真实API＋4可信HTTPS浏览器；11Migration/checksum、41表实际PG重启、完整dump→第二实例恢复及旧授权隔离、正常及负向owned清理均通过，无重试。最新source自动CodeReview completed无finding/未解决线程，独立静态人员维护版本P1修复已复核，security未运行。合并后CI39976904075三个job也全部SUCCESS，完整日志已核对、无重试。没有生产部署/正式DB或账号维护；详见[C04任务](tasks/C04.md)、[交接](handoffs/C04.md)和[证据](evidence/C04/README.md)。

C03已由[PR11](https://github.com/xyq-dev/small-city-basketball/pull/11)合并main `01f8ea426950b865303fd680480e507969adce20`，最终source`71451d65ae73604690057a0232e486f42796c1ac`与合并tree同为`d9ba1e527e2fc59988c518fdb9355c8bd2f49a70`。整届完赛/归档/重新开放、显式独立历史观赛、私有本届球员基础数据榜已整合；复用原比分/计时/确认/排名，闭赛业务写守卫与安全撤权例外均验收。最终[CI39941294620](https://github.com/xyq-dev/small-city-basketball/actions/runs/39941294620)三个job全部SUCCESS且完整日志已核对：660源码（admin347/API313）、202真实PG（186+16，新增17项）、12Mock＋桌面8/手机模拟8真实API＋4可信HTTPS浏览器；010/checksum、40表实际重启、完整备份恢复/旧授权隔离、正常及负向owned清理全部通过。最新source自动CodeReview completed无finding/未解决线程，独立静态及必要delta复核CLEAR，security未运行。首轮兼容错误顺序与次轮隐藏桌面表头/CI超时修复均保留[证据](evidence/C03/README.md)和[交接](handoffs/C03.md)，最终成功不拼接局部结果。合并后CI39942415842三个job亦全部SUCCESS，完整日志已核对，无重试。没有生产部署/正式DB或账号维护。

C02首批四组能力为 **DONE / MAIN**：私有逐人得分/犯规及更正确认、自动排时建议、用户名兼容登录/安全离线维护、公开SVG/CSV/打印。最终source`ec74c47`与合并tree同为`34b755e77dbcf20156b673505ee38e3b5697172f`；[CI39919192641](https://github.com/xyq-dev/small-city-basketball/actions/runs/39919192641)三job全部SUCCESS：573源码、185真实PG、12Mock＋16真实API＋4可信HTTPS桌面/手机模拟浏览器，008/009隔离执行、两种采集模式40表实际重启、完整备份恢复/隔离及owned清理通过。最终自动CodeReview无新finding/未解决线程，必要独立静态复核通过；security未运行。注册夹具429及恢复计数P1均已修复并完整重跑，详见[C02交接](handoffs/C02.md)与[证据](evidence/C02/README.md)。[合并后CI39920273639](https://github.com/xyq-dev/small-city-basketball/actions/runs/39920273639)三个job也全部SUCCESS，同范围573源码/185真实PG/12Mock＋20真实浏览器、两模式重启/完整恢复及清理均通过，无重试；没有生产部署/正式DB或账号变更。

以下PR9及更早记录保留各自历史验收范围。

P01、P02、P03-A、P04-A/B、P05-A/B、P06-A及P07-A均为 **DONE / MAIN**：多机构身份/权限、球队报名/独立审核/冻结、单循环排赛/受控正式单场改期、单端在线计分/权威时钟/独立确认、正式排名/可撤销公开观赛、独立透明比分网页，以及非root同源HTTPS包/最小DB身份/完整隔离恢复。

[PR9](https://github.com/xyq-dev/small-city-basketball/pull/9)合并`e3102e4`，source`cc10b3d54e3a8c86cf94c4c1e7cff014534b6a98`／tree`2950e03f2af0a5238b8f8844d8717f504241b231`，与本地`d566623`一致。最终[CI39871485940](https://github.com/xyq-dev/small-city-basketball/actions/runs/39871485940)三job全部SUCCESS且完整日志已读：497源码（admin237/API260）、165真实PG（149＋16）、12Mock＋14真实API＋4可信HTTPS桌面/手机模拟浏览器；完整strict/格式/build、007及checksum、40表实际重启、两次改期的完整隔离恢复/原发布不变/旧授权隔离、正常及负向owned清理均通过。最新source自动CodeReview completed无finding/未解决线程，security未运行；必要独立静态审查CLEAR。首两轮失败及最小测试修复保留于[P04-B交接](handoffs/P04-B.md)。[合并后CI39875354051](https://github.com/xyq-dev/small-city-basketball/actions/runs/39875354051)三job也全部SUCCESS，完整日志已读，同验收代码tree和上述检查范围，无重试。

[PR8](https://github.com/xyq-dev/small-city-basketball/pull/8) source`8809d67a568b86d3ef530ec92785877c29fab80a`、tree`fcb777848e666aac9f81097bca1ddffc3130e543`与本地`dde4c27`一致；[CI39827535301](https://github.com/xyq-dev/small-city-basketball/actions/runs/39827535301)三个job全部SUCCESS，完整日志已读：432源码（admin202/API230）、140独立真实PG（124＋16）、12Mock＋14真实API＋4HTTPS浏览器、完整strict/格式/两端build、001–006/checksum/39表实际重启，以及三非root镜像/可信TLS/完整业务链/API真实换IP且Web不变/同卷重建/完整dump→第二实例恢复精确一致→旧授权隔离/正常及负向清理均通过。

最新source自动CodeReview completed无finding/未解决线程，security未运行；API/恢复和必要delta独立静态复核通过。前五轮失败与修复完整保留于[P07-A交接](handoffs/P07-A.md)，摘要见[证据](evidence/P07-A/README.md)。合并提交同验收tree，[合并后CI39829137241](https://github.com/xyq-dev/small-city-basketball/actions/runs/39829137241)也全部SUCCESS：首次production/admin成功，api因依赖安装耗时触及job限时取消后，仅重试该任务120008473545成功；首次取消不计完整通过，没有改代码或放宽检查。

PR2四项已按最新代码核验并完成：scrypt单槽/有限队列、过期限流清理、赛事版本冲突显式刷新恢复、独立注册能力入口；不是依据线程resolved或仅CI状态判断。

## 下一步与边界

C06/C07已完成完整候选验收及PR14合并；下一步按实际执行通道及恢复条件处理旧库隔离升级和部署，外部微信/支付/通知/身份核验联调仍需实际资质与凭据。D01设计与以下C05外部环境待办保留，隔离验收不等于生产发布。

C05为DONE / MAIN，最终候选的三job完整验收通过；合并后[CI40003519494](https://github.com/xyq-dev/small-city-basketball/actions/runs/40003519494)三个job同范围全部SUCCESS（无重试），完整日志已核对。四域已落实上述有界范围，下一步为真实微信开发工具/域名/真机、真实商户沙箱与支付退款对账联调，以及旧001–007完整FINAL赛事的隔离升级演练。依赖实际账号/资质/凭据或服务器通道的工作不能在本轮虚构完成。开发代码仍有长期球员/赛季/专业统计、观众关注提醒、可靠离线、云直播/大视频/转码等后续范围，详见[商业规划](COMMERCIAL_PRODUCT_PLAN.md)及[C05使用指南](COMMERCIAL_USAGE.md)。

用户已明确授权本批开发、测试、commit/普通同步/PR、隔离CI与审查后合并；PR10/PR11/PR12/PR13/PR14已按范围执行。保留C02/C03/C04/C05及旧工作树和本地作者历史，没有reset、清理他人修改或force push。C05历史会话当时本地main；本轮集成工作树保留在feat/player-reservations，远端main已PR14合并。后续文档HEAD以实际Git读取为准。

完整商业版尚未完成。原生OBS/CEF依用户要求暂缓；手机模拟不等于Safari/微信真机。旧schema升级夹具仅旧用户/凭据，不含原007已落库FINAL完整赛事，部署前须用旧库隔离恢复副本补验，不能把本卡新schema恢复当旧库升级。

本轮没有服务器执行通道，没有生产部署、正式Migration/账号维护、付费资源、外部凭据或公网端口变更。账号维护工具已验收不等于管理员已改名或改密。C02至C05本机检查、隔离CI、以下服务器执行方旧版报告分别记录，不能混成一种证据。readiness严格核验Migration集合，不得把新DDL后直接切旧镜像当作已验回退方案。

## 服务器阶段（用户回传报告，非本会话独立实测）

2026-10-23用户回传Hermes报告：main `153421668ea74378df859a4b7c21df7da11ad77e` 已在 `https://basketball.playhubs.cn` Docker部署，项目 `scb-basketball`，服务器 `/srv/small-city-basketball`；001–007已在该项目新库执行、首owner初始化及登录通过。随后补做同镜像production模式隔离HTTPS业务/权限及桌面和手机模拟；证据据报告位于 `accept/10231320e520/`。经用户向Hermes授权后仅移除本站Basic Auth，应用登录、机构权限与观众独立授权保留，其他项目回查正常；交接在服务器 `DEPLOYMENT.md`。本会话未访问这些服务器证据，不把回传报告改记为独立复测。原生OBS、微信真机/Safari、保险凭证仍未验证；本会话未实施正式admin登录名或密码修改，也未独立复核服务器当前账号；C02只交付兼容能力，密码长度规则未降低。

## 接手入口

先核验实际目录/远端/分支/HEAD/dirty/进程，再读AGENTS、[看板](TASKS.md)、C07最终任务/交接与最新PR/CI。本轮集成目录`/workspace/scratch/608836f8d204/small-city-basketball`仍为`feat/player-reservations`；原`/workspace/scratch/dc6a786e1a31/small-city-basketball`的main工作树未被切换/reset。远端main业务已合并7d23203，最终文档HEAD另按Git读取。本地作者历史与远端聚合提交SHA不同，但各次同步tree精确核验一致；保留旧分支和工作树，无force或清理他人修改。开发/普通同步/PR/审查后合并授权已按本轮明确回复执行；生产尚未执行，未来操作仍核验实际通道、当时授权及恢复条件。文档不会在停止会话后无人值守更新。

合并后[自动CI40095117969](https://github.com/xyq-dev/small-city-basketball/actions/runs/40095117969)在本次读取时仍为in_progress；候选CI通过与合并后重复运行分列，未冒称后者已通过。其后仅同步文档和这些原图/JSON，无应用代码变化。
