# UIR01 U01–U06 · 原生页面视觉证据

2026-12-03（Asia/Shanghai）。本目录记录六页当前 WXML/WXSS 经项目浏览器兼容渲染器输出的视觉结果。数据来自明确隔离的合成场景，不访问真实账号或业务 API；预览状态栏属于渲染器。**不是微信开发工具、真机或线上业务验收。**

代码提交 `1502086cb4fc5961d05ba0875847ceafe292af56`，依赖 root 已整合的共享 header/nav `e130bd3`、图标 `619072c` 和状态组件 `ff8c67b`。截图时后者的 feedback/skeleton 文件按该提交复制到隔离工作树；没有把它们重复计为本代理代码提交。精确依赖 SHA 与被渲染源码 SHA-256 见 [source-hashes.json](source-hashes.json)。

| 画板         | Figma                                                                      | 实际原生路由          | 390×844 默认状态                            |
| ------------ | -------------------------------------------------------------------------- | --------------------- | ------------------------------------------- |
| U01 首页     | [3:138](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-138) | `pages/home/index`    | [图片](screenshots/U01-home-390-top.png)    |
| U02 赛事     | [3:216](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-216) | `pages/watch/index`   | [图片](screenshots/U02-watch-390-top.png)   |
| U03 赛事详情 | [3:279](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-279) | `pages/event/index`   | [图片](screenshots/U03-event-390-top.png)   |
| U04 同城服务 | [3:328](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-328) | `pages/local/index`   | [图片](screenshots/U04-local-390-top.png)   |
| U05 球队     | [3:408](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-408) | `pages/teams/index`   | [图片](screenshots/U05-teams-390-top.png)   |
| U06 我的     | [3:474](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-474) | `pages/account/index` | [图片](screenshots/U06-account-390-top.png) |

## 结果及复跑

24 个合成页面/状态 × 320/390/430 宽 = 72 个视口，每个视口高度 844、DPR 1；保存顶部与底部共 144 张 PNG。报告以实际手机 iframe 的 `clientWidth` / `scrollWidth` 计算，**0 横向溢出**，不是外层带诊断边距的浏览器宽度。见 [report.json](report.json)、[catalog.json](catalog.json) 和 [全部截图](screenshots/)。

六个默认页之外，覆盖首页/赛事列表/同城的加载、空白、错误，赛事详情的加载/错误/公开不可用，球队的加载/空白/错误/未登录，以及账号的加载/未登录。无权限及写请求结果状态仍由各功能原有行为测试覆盖，不声称这 24 个场景穷尽所有交互状态。

从仓库根目录复跑，输出目录必须在仓库外；`CHROMIUM_EXECUTABLE_PATH` 使用实际安装路径（本次 `/tmp/chromium`）：

```sh
CHROMIUM_EXECUTABLE_PATH=/tmp/chromium node docs/evidence/UIR01-COMPLETE/wechat-core/capture.mjs --catalog=docs/evidence/UIR01-COMPLETE/wechat-core/catalog.json --out=/tmp/uir01-core-capture
```

定向测试 **228/228 通过**，无跳过、无取消；见 [完整输出](targeted-tests.txt)。命令：

```sh
node --test apps/wechat/test/uir01-core.test.cjs apps/wechat/test/home-layout-guard.test.cjs apps/wechat/test/home-figma-icons.test.cjs apps/wechat/test/int01-event-ranking-nav.test.cjs apps/wechat/test/c18-directory.test.cjs apps/wechat/test/c20-city-discovery.test.cjs apps/wechat/test/c22-regions.test.cjs apps/wechat/test/native-structure.test.cjs apps/wechat/test/native-control-bindings.test.cjs apps/wechat/test/native-accessibility-preview.test.cjs
```

完整 `test:wechat`、API、构建和 CI 由根分支整合后执行，不能用此定向通过代替；本代理没有运行微信开发工具或真机，没有上传、部署、Migration 或生产数据操作。

## 对照结论与业务差异

已逐页查看 Figma 六个默认画板及对应 390 图，修正输入框原生边框、重复地图操作、缺失申请建队入口、图标色和状态组件；320 首页及 430 我的另行人工看图，全部尺寸有自动溢出检查。主色统一 `#132C49` / `#FF6B2D`，卡片 12px 圆角、画布 `#F5F7FA`。不以肉眼对照声称像素完全一致。

- 原生实际状态栏/胶囊及 safe area 决定页首定位；主要页签保持 44px 触控高度，比 Figma 38px 视觉槽高 6px。
- U01 近期赛程来自真实精选公开赛事，未宣称全城“今晚赛程”。
- U02 服务端 UPCOMING 是“待开赛”，未改为“报名中”；全部按 LIVE/UPCOMING/HISTORY 各自游标查询。
- U03 当前接口无公告内容，明确显示“公告暂未提供”；只展示已公开球队与实际赛果，不编造完整队伍总数。
- U04 服务没有室内/室外字段，筛选位采用真实可用的“全部 / 附近 / 地图”。
- U05 管理入口依据服务端能力；报名、成员数取真实资料，不编造申请待办数。
- U06 原认证、隐私及角色功能完整保留；“关注与收藏”进入已有关注页，未增加未经确认的新收藏业务。
- 原有其他入口收在可展开的更多功能区，没有因图中未出现而删除功能。

## 默认页面预览

![U01 首页](screenshots/U01-home-390-top.png)

![U02 赛事](screenshots/U02-watch-390-top.png)

![U03 赛事详情](screenshots/U03-event-390-top.png)

![U04 同城服务](screenshots/U04-local-390-top.png)

![U05 球队](screenshots/U05-teams-390-top.png)

![U06 我的](screenshots/U06-account-390-top.png)

整合补验：U04 搜索输入按项目可读性要求由 14px 调至 16px；默认/加载/空白/错误 4 场景、12 视口重新截图（24 PNG），0 溢出。对应截图和源码哈希已更新，其余未变源码的图保留原采集记录。

骨架补验：修复了数字不可遍历导致横线不显示的既有组件问题，6页加载场景按18视口/36PNG重新采集，0溢出。示例中真实渲染2–5条线，保留各页面指定数量。
