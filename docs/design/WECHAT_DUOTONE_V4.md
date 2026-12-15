# WXICON04 · 小城市篮球微信小程序 V4 原创双色图标

用户确认 [Figma 可编辑设计稿](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4259)（2026-12-15 Asia/Shanghai）。本稿为当前小程序视觉规范；既有 C13、UI001、UIR01 及后台/H5 历史画板保留，不以旧五栏布局覆盖本轮四栏。仅小程序外观升级，不改变业务契约。

## 1. 画板和页面

| 画板 | 原生页面 | 行为 |
| --- | --- | --- |
| [首页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4262) | `pages/home/index` | 地区、搜索、赛事、赛程/比分、授权投稿与其他既有服务 |
| [赛事](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4263) | `pages/watch/index` | 既有公开赛事目录/筛选、真实赛事数据及详情入口；不把待开赛等同报名中 |
| [直播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4264) | `pages/watch/index?mode=live` | 开播/比分/提醒/回放遵循实际授权与资源状态 |
| [我的](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4265) | `pages/account/index` | 登录/游客、本人报名预约订单、球队、投稿、隐私及按角色工作台 |
| [SVG 组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=201-4255) | `components/figma-icon` | 16 个独立原创矢量，非嵌入整张概念图 |

## 2. 色彩与布局

| 用途 | 设计值 |
| --- | --- |
| 深蓝主文字/比赛区 | `#142B44` / `#102A45` |
| 主品牌强调 | `#E65B22` |
| 浅灰蓝页面底 | `#F3F6FA` |
| 主题蓝 / 青绿 / 紫 / 红 | `#2762CF` / `#008B83` / `#7751C8` / `#D54549` |
| 分隔线 | `#E6EBF2` |

390px 为设计主宽；320/430px 适配，不裁切文字和操作。首页和主页面为浅底、白色圆角卡片、约16px边距、约16px卡片圆角；快速入口约38px双色图标，章节约24–25px。可点击区域不等于图标大小，主要触控目标保持至少44px。底栏固定四项「首页/赛事/直播/我的」，选中状态清晰，同时遵守设备真实安全区。优先使用现有原生 WXML/WXSS 布局和中文可读字体，不复制 Figma 的绝对定位 React 示例。

## 3. SVG 图标

原始 64×64 viewBox 的独立矢量在 `apps/wechat/assets/icon-v4/`，可直接单个导入 Figma。统一圆角淡色底、实心主色轮廓和均衡留白；由项目自绘，不依赖字体图标/在线 CDN。每个 SVG 同目录配 192×192 RGBA PNG 运行时资源（微信原生 image 兼容，保留透明边缘及渐变），通过 `utils/icon-registry.js` 与 `figma-icon`/`scb-icon` 统一引用；原稿与运行时派生图共约 224 KiB，不声称已上传测得正式微信包体。

| key | 功能 | key | 功能 |
| --- | --- | --- | --- |
| home | 首页 | event | 赛事 |
| live | 直播/比分 | account | 我的 |
| calendar | 赛程/日历 | ranking | 积分榜/统计 |
| player | 球员 | teams | 球队 |
| registration | 报名 | booking | 预约 |
| order | 订单 | join | 加入球队 |
| upload | 上传素材 | replay | 回放 |
| follow | 关注 | reminder | 提醒 |

功能图标复用同一语义映射。返回、搜索、定位、帮助、权限、确认等没有对应的新设计稿的工具图标保留既有准确图形并协调色调；不把某个彩色图形强用到不同语义。角色与状态徽标仍以真实状态区分，成功/警告/错误色不混为品牌装饰。

首页夜场球场照片来自获批 Figma 海报原始图片节点 [194:4282](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4282)，从原始 1536×864 图像生成 1024×576 JPEG（约 130 KiB）用于 `assets/home/event-court-v4.jpg`。其他页面原有图片保持不变；赛事名称、比分、日期等信息全部来自真实数据。

## 4. 子页与交互约束

通过全局主题、共享组件与 76 个具有旧品牌色值的子页 WXSS 统一已注册子路由的背景、标题、卡片、按钮、分隔线、图标语义及通用反馈。其余 3 个子页无待替换的品牌色，继承共享样式。小字橙色强调/白字橙色操作采用深橙 `#B94A16`，深字橙色操作采用浅橙 `#F47A42`，以保持对比度；深色卡片上橙色小字使用 `#FFC394`。主页面选中底栏小字和白字操作使用 `#C94B1B`，而原创 SVG 保持原色，以便小字号前景与白底/白字对比度至少 4.5:1。保留原角色、权限、接口、导航和已有操作；特殊业务页面（比分、统计、地图、媒体、表单、审核等）保留其专业阅读/交互需要，不把四张主界面设计误当全部子页逐像素稿。加载、空、错误、无权限、游客、禁用及不可用外部能力继续根据实际数据和授权呈现。批准稿内演示赛事、比分、头像、关注、回放和订阅数据均是合成示例，不得写入运行时事实。

## 5. 验收与交接

本轮测试记录：见 [三宽截图与对照证据](../evidence/WXICON04/README.md)、[任务卡](../tasks/WXICON04.md)、[交接](../handoffs/WXICON04.md)。桌面浏览器中的原生模板兼容渲染只用于尺寸、图标、文字和布局对照；不能替代微信开发者工具/真机及正式账号验收。服务器更新和微信提审、发布分开；本轮不部署、不迁移、不上传微信。
