# ROSTER02 验收记录

日期：2026-12-14 Asia/Shanghai。复查基线 `4231a37ed1ac2626eb328133e25a91fd99d1dc3b`。分支 `cursor/wechat-team-roster-v2-74f3`。PR #73 保持打开，本轮不合并、不删除分支。

生产未部署，生产 Migration 未执行，生产数据未改。微信开发者工具和真机未打开。下面的截图是原生模板静态预览，使用合成资料。

## 对照

| 问题 | 结果 |
| --- | --- |
| 首页和我的上传素材能选择赛事、比赛并完成投稿 | 两个入口都进入上传页。没有带入赛事时必须先选赛事和比赛，提交体包含所选公开赛事和比赛。从赛事页带入时仍可只关联赛事。 |
| 赛程、积分榜、球员榜、参赛球队指向当前卡片 | 每张赛事卡片使用自己的公开赛事编号。积分榜打开积分，球员榜打开球员数据，参赛球队打开球队面板。 |
| 球员退出后仍能看自己的申请 | `GET /v1/me/roster-applications` 只返回本人记录。页面显示状态和拒绝原因，通过后可继续填写资料。领队调用同一接口看不到别人的申请。 |
| 切换赛事后旧邀请响应不串用 | 签发、停用、重新生成都带序号。赛事已切换时丢弃迟到响应，不写入口。 |
| 精彩瞬间使用已发布资料 | 只保留有标题且有内容地址的已发布媒体。没有时显示空状态。 |
| 直播预告、提醒、回放 | 进行中、未开赛和已发布回放分开显示。没有这三类时显示空状态。提醒创建关注，并说明微信提醒未启用。 |
| 我的页重复入口 | 报名、预约、订单各留一处。关注只留「关注与收藏」。另有一处上传素材和一处我的入队申请。 |
| Figma 四个主页面 | 比分文字层宽 326、高 49、字号 36。海报是球场照片层加可编辑标题。页面按内容收高。授权组件保留未勾选和已勾选。 |
| 外援红星、本人授权、领队审核、服务端权限 | 未改掉。相册同意仍默认不勾选。外援核定和名册红星说明仍在。写入接口继续由服务端校验。 |

## 已执行

- `apps/wechat/test/roster-v2.test.cjs`：10 项通过。覆盖迟到邀请、上传选择、分区跳转、已发布瞬间、直播分栏、本人申请列表。
- 同时跑过 `c11-shared-ui`、`c18-directory`、`c20-city-discovery`，合计 67 项通过。
- `apps/api` 的 `tsc --noEmit` 通过。
- `roster-season.integration.test.ts` 在隔离库 `scb_test_roster` 4 项通过。临时数据库口令已清掉。生产库未执行。
- Playwright 桌面项目：首页、赛事、直播空态、我的、上传、入队申请在 320、390、430 共 21 项通过，另有入队申请夹具 3 项通过。选中底栏高度恢复为 54。

## 截图

同一目录下的 PNG。文件名是页面和宽度。

- `home-highlights-320.png`、`home-highlights-390.png`、`home-highlights-430.png`
- `home-highlights-empty-320.png`、`home-highlights-empty-390.png`、`home-highlights-empty-430.png`
- `events-sections-320.png`、`events-sections-390.png`、`events-sections-430.png`
- `live-board-320.png`、`live-board-390.png`、`live-board-430.png`
- `live-empty-320.png`、`live-empty-390.png`、`live-empty-430.png`
- `account-320.png`、`account-390.png`、`account-430.png`
- `fan-upload-320.png`、`fan-upload-390.png`、`fan-upload-430.png`
- `roster-apply-320.png`、`roster-apply-390.png`、`roster-apply-430.png`

Figma：https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=185-4191

球场照片用了一次 Figma 图像生成，素材节点 `186:4186`。

## 2026-12-14 独立复核

复查基线 `9d98e924bc589d4d195025ae221f047aa0d1cf9f`。截图是原生模板静态预览，不能单独当作功能完成。功能由下面的接口和页面测试覆盖。

| 问题 | 结果 |
| --- | --- |
| 直播请求次数 | 仍要求恰好一次匿名 `status=LIVE` 目录请求，且没有 Cookie。新增的一次必须是该赛事 `GET /v1/public/events/{id}/schedule?limit=50`。除此之外的请求会使测试失败。 |
| 上传目录 | `directory.collect` 分别请求 LIVE、UPCOMING、HISTORY，跟随 `nextCursor`，按公开编号去重。`fetchPage` 拒绝 `ALL`。投稿测试使用真实目录函数，并由 `pathAllowed` 拒绝非法路径。 |
| 切换赛事 | 上传页的比赛列表和名册工作台的名单都带序号。后选赛事已经返回后，上一届的迟到响应不能覆盖。 |
| 球员榜 | 打开 `/pages/public-archive/index?kind=PLAYER`，不打开 `tab=stats` 的比赛列表。 |
| 比赛回放 | 只保留 `kind=VIDEO`、`contentType=video/mp4`、有本站 `contentPath` 且没有外部地址的已发布视频。图片和外部链接仍可出现在精彩瞬间，不进入回放。 |
| 开赛提醒 | 读取 `GET /v1/me/notifications/settings`。未启用或没有开赛模板时显示「开赛提醒暂未开放」。不调用关注接口。已配置时进入通知设置页，由该页发起微信订阅。 |
| 原邀请链接 | 解析邀请时只查询当前登录人的申请。重新打开后恢复状态、拒绝原因和资料入口。APPROVED、REJECTED、PENDING、WITHDRAWN 分别显示为中文。领队解析同一链接看不到球员申请。 |
| 四个主页面 | 首页保留口号、球场照片、一块 86:79 比分板和四项底栏，近期赛程不再重复同一场比分。赛事卡片、直播比分板和我的四项入口与视觉稿对应。申请页使用圆角卡片和中文状态。 |

已执行：`npm run test:wechat` 1736 通过、1 项跳过、0 失败。API `tsc --noEmit` 通过。`roster-season.integration.test.ts` 在 `scb_test_roster` 4 项通过，临时口令已清。320、390、430 截图已按上表文件名重新生成。微信开发者工具和真机未执行。生产未部署，生产 Migration 未执行，生产数据未改。GitHub CI 以推送后的检查结果为准。

## 2026-12-14 末轮修复

复查基线 `ef63af155e6eed55b0bd366afbe6eb6ad050d886`。上一节里「球员榜打开 `kind=PLAYER`」和「首页保留口号」已被本轮替换。截图仍是静态预览，不能单独当作功能完成。

| 问题 | 结果 |
| --- | --- |
| 未登录邀请 | 解析返回未登录时显示微信登录，并清空申请摘要。按钮打开登录页，`returnTo` 是原来的申请页和邀请口令。登录成功后现有登录页回到该地址，再次解析恢复本人状态、中文结果和拒绝原因。 |
| 拒绝原因和重复表单 | 只有 REJECTED 显示拒绝原因。APPROVED 和 PENDING 不显示申请表单。没有当前申请、已撤回，以及尚未解析邀请时仍显示表单。 |
| 投稿选择器 | 赛事和比赛都有「请选择」。未选择时编号为空，显示也是「请选择」。选中后显示文案来自该编号对应的行。序号 0 会清空选择，不请求赛程。 |
| 本届球员榜 | 赛事卡片打开 `/pages/public-archive/index?event={公开编号}`，请求 `GET /v1/public/events/{id}/player-rankings`。未公开、已撤销或不允许观看的赛事返回 404。候选档案必须已发布，并且这场赛事仍有未撤销来源；投影前再按现有授权来源过滤到本届。跨届榜单仍请求 `GET /v1/public/archives/rankings?kind=PLAYER`，本届页可以单独进入。 |
| 首页宣传区 | 去掉篮球插画和「让热爱，有主场」。保留球场照片、一块比分板、看赛事/找球场/找球员/图片视频，以及首页、赛事、直播、我的。有当场比分且没有其他赛程时不显示「近期赛程」标题。没有任何已发布赛程时显示「暂无已发布赛程」。 |

已执行：`npm run test:wechat` 1739 通过、1 项跳过、0 失败。API `tsc --noEmit` 通过。两条新查询在隔离库 `scb_test_roster` 通过 `EXPLAIN`。名册集成测试本轮没有改邀请解析，未重跑。320、390、430 已重生成，并增加 `fan-upload-empty-*` 和 `roster-apply-login-*`。微信开发者工具和真机未执行。生产未部署，生产 Migration 未执行，生产数据未改。

`fc6f9fd` 的 [CI 49257704565](https://github.com/xyq-dev/small-city-basketball/actions/runs/49257704565) 里 admin 失败，其余 api、account-security、production 和 Windows 准备检查通过。失败点是首页仍按已删除的 `.home-hero` 插画测量。布局检查已改成球场照片 `.home-poster`，并确认插画不存在；快捷入口和四项底栏仍按原尺寸检查。本地桌面 Playwright 首页相关 39 项通过。

`677bc5f` 的 [CI 49264548414](https://github.com/xyq-dev/small-city-basketball/actions/runs/49264548414) 里 admin 在 `home-layout-guard` 失败，因为源码守卫仍要求规格写出旧插画坐标。该守卫已改成插画为空、插画资源为 0、球场照片横坐标 16 且高度 188。其余检查在该提交通过。`40c5e42` 的五项检查已全部成功。

## 2026-12-14 分享收尾

复查基线 `40c5e42503b90b941c2f6970f5c4355e79e171d2`。

| 问题 | 结果 |
| --- | --- |
| 本届分享 | `onShareAppMessage` 在本届榜使用 `event={公开编号}`，标题是该赛事名称加「本届球员榜」。重新打开后只请求这场赛事的 `/player-rankings`。两场赛事的分享路径互不包含对方编号。 |
| 球队切换 | 本届榜隐藏「球队」标签，保留「查看公开跨届榜单」。进入跨届榜后，球员和球队切换分别请求 `kind=PLAYER` 与 `kind=TEAM`，不再请求本届接口。 |

新提交的 GitHub CI 以远端结果为准。生产未部署，生产 Migration 未执行。
