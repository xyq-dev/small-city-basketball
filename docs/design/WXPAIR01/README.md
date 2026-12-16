# 小城市篮球 · 直播与我的

[同一张 Figma 画布](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=250-5050) · [任务](../../tasks/WXPAIR01.md) · [交接](../../handoffs/WXPAIR01.md)

六张图来自实际 WXML 和 WXSS 的 Chromium 兼容预览，使用合成数据。左列从底栏「直播」进入，右列从「我的」进入。截图尺寸 390 × 844。状态栏、右上角胶囊和系统手势区域由设备绘制，兼容预览中不模拟微信原生胶囊。

| 直播 | 我的 |
| --- | --- |
| [比赛进行中 · 250:5054](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=250-5054) | [个人账号 · 250:5055](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=250-5055) |
| ![直播比分与回放](live-390.jpg) | ![个人账号与常用服务](account-390.jpg) |
| [暂无直播 · 250:5058](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=250-5058) | [游客登录 · 250:5059](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=250-5059) |
| ![空场与换地区入口](empty-390.jpg) | ![未勾选协议的登录页](guest-390.jpg) |
| [观看直播 · 250:5062](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=250-5062) | [更多服务 · 250:5063](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=250-5063) |
| ![已核验观赛账号](channels-390.jpg) | ![更多服务与有权限的工作台](more-390.jpg) |

## 交互与数据

- 在「直播」选地区、赛事、小组。进行中的比赛置顶，预告按开赛时间排列，日期按北京时间计算。比分与回放都进入对应场次。点「提醒」时先核对登录和既有订阅能力，未开放时给出说明。
- 「观看直播」重新读取公开赛程。仅展示已核验且仍有效的平台账号，长按复制后到微信视频号或抖音搜索。关闭面板后，过期请求不能重新打开它。缺少有效平台时只看比分。未加推流、外链或自动跳转。
- 读取中显示骨架，读取失败允许重试。各区块按实际内容显示，预告和回放也为空时才合并显示「暂时没有直播」，可查看公开赛事或切换地区。
- 「我的」游客可浏览公开内容，球队广场直接进入公开球队榜。用户主动勾选协议，再按后台能力开放微信或手机号登录。已登录后报名、预约、订单、入队申请在第一排。投稿列表与上传分别打开。「更多服务」独立滚动，按会话身份显示工作台，关闭或离开页面后恢复原页。机构和平台操作仍由原权限控制。
- 页面引用原有 `apps/wechat/assets/home` 球场照片、`icon-v4` 图标以及 `assets/live` 平台标志。球衣及空场插图在 `assets/live`，页头和菜单图标在 `assets/simple`，线框图标保留 [Feather / Lucide 许可](ICON-LICENSE.txt)。

## 布局与核验边界

布局基准为 390px 宽，左右各 16px，背景 #F3F6FA，主标题 #132C49、25px。比分板圆角 18px，预告和个人菜单圆角 16px，双列间距 12px。导航保持四项，适配底部安全区。仅两页使用简洁变体。短屏用滚动呈现后续内容。

对照稿的示例头像改用真实昵称首字，未获得未读计数时不画红点。回放接口未提供封面，以球场图作背景，显示实际标题及对阵。使用合成机构身份演示有权限的工作台，保留向下滚动的完整业务入口。Figma 的示例队名、比分、日期和账号未写入业务数据。

在 320、390、430 × 844 检查排版、资源、点击区域与底栏遮挡。离线场景从 `tests/mini-program/fixtures` 的 `wxicon04-live`、`wxicon04-account`、`wxicon04-live-empty`、`c10-account-login`、`wxpair01-channels`、`c19-account-manager` 读取。正式验收仍需微信开发者工具和真机，重点检查地区选择器、长账号滚动与复制、登录授权和安全区。
