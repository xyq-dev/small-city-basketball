# WATCHWX01 · 从本地赛事找到家乡球队的下一场

[微信小程序主画布 · 公开观赛](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=712-70831) · [组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=712-70846) · [验收与交接](../../handoffs/WATCHWX01.md)

在首页选择地区，打开一届赛事。既可以从比赛进入详情，也可以在「全部赛程」里切到「整届总览」。想看家乡球队时，点「选择球队」，输入村名，打开黄坡队，按「关注黄坡队」。下次从「关注」选择该届赛事，查看下一场或点选某队。未加入球队、未报名、未登录的观众都可操作。

以下是石鼓镇第三届“小城市·渔网杯”合成示例。比赛时间、比分、队标、晋级对阵不代表官方发布。Figma 参考宽 390，右侧基于实际 WXML/WXSS 离线渲染。两列使用独立的合成场景，示范不同数据量和发布状态。

| 页面及入口 | Figma | 小程序兼容预览 |
| --- | --- | --- |
| [全国首页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=714-70914) 本地、全域、全国、关注 | ![首页设计](home.webp) | ![首页实现](ui-390-home.webp) |
| [地区选择](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=714-71082) 省市区县与可选镇街 | ![地区设计](region.webp) | ![地区实现](ui-390-city-select.webp) |
| [赛事主页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=714-71164) 赛程、排名、晋级、球队、视频 | ![赛事设计](event.webp) | ![赛事实现](ui-390-event.webp) |
| [比赛详情](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=714-71313) 记分台比分、分节、场馆与当日比赛 | ![单场设计](match.webp) | ![单场实现](ui-390-match.webp) |
| [全部赛程](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=714-71528) 日期与筛选交集 | ![赛程设计](daily.webp) | ![赛程实现](ui-390-day.webp) |
| [整届总览](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=716-71699) 示例 32 队，按日期、时段与轮次通览 | ![长表设计](overview.webp) | ![总览首屏](ui-390-overview.webp) |
| [选择球队](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=715-71273) 搜索并按组选择 | ![选择设计](choose.webp) | ![选择实现](ui-390-teams.webp) |
| [球队主页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=715-71454) 关注、赛程与正式战绩 | ![球队设计](team.webp) | ![球队实现](ui-390-profile.webp) |
| [我关注的](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=715-71591) 下一场、后续和已结束比赛 | ![关注设计](focus.webp) | ![关注实现](ui-390-following.webp) |

## 交互与数据边界

- 使用现有行政区目录和公开目录分页。县域下的镇街是公开赛事名、展示地区或场馆名中的关键词。县级以下无标准代码，名称不含关键词的赛事可在上一级查看。选地无需定位权限。切换范围时清空旧列表并丢弃迟到响应。
- 公开路由只使用发布键和比赛公开键。首页不将仅有比分的场次标记为正在视频直播。已撤销时清空原赛事数据。跨赛事、未知球队、空筛选、读取失败分别处理。入口、媒体与队表均受原公开发布策略控制。
- [四项筛选](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=715-71765) 和 [A 组结果](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=715-71873) 用原生选择器组合日期、球队、小组、阶段，可一键清空。小组赛与淘汰赛同队重赛按实际场次区分。总览按北京时间排序，单场馆且每日时段不冲突、总时段不超过四个时用矩阵，其余逐场列时间和场地。未发布签位保持待定。轮次、队数、组数不绑定样例。
- 设备本地键 scb.spectator.teams.v1/加公开赛事 ID，值为本届公开球队键集合。只与当前公开队表取交集。取消关注无需退队，同名球队独立，多个关注对象相遇只列一次。撤销后重新发布生成新键，不继承旧关注。清除本机数据会清掉关注，本机多用户共用这一偏好。原有登录后「关注赛事」仍独立。无新增角色、成员、授权、报名或跨设备同步。
- 日历由用户确认后写入手机，改期后需重新预约。长图仅保存当前筛选下的已发布赛程，32 场一页以控制画布高度，拒绝相册权限会提示。分享只携带赛事或本届公开球队键，不携带本机关注列表。
- 缺少经纬度时只复制公开场馆名称。无公开球员信息时显示说明。只有已确认的比赛比分计入球队战绩，弃权、取消均保留原行政结果。示意盾徽使用本地矢量图，背景为装饰性球场图，保留微信原生导航和既有业务快捷入口。字号、触控区、分屏与设计稿随内容调整。

## 核验范围

首页、选地、赛事、单场、按日和总览、选队、队页、关注日程均按 320、390、430 像素宽度检查。离线模板预览不验证微信客户端胶囊、相册、手机日历、直播跳转和真实包体。新页面在 pages/fixtures 分包。服务端、数据库和生产环境均无变更。

## 可编辑主画布

23 个界面及状态，58 个组件，181 条点击和返回操作已回读，首页可达全部画面。选地、筛选、未关注、未公开、赛前、比赛中和赛后均有状态参考。

![观赛主画布全貌](board.webp)
