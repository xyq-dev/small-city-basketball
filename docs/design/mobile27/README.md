# 城市球场 · 双端设计与交互

[手机 H5 首页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=92-2) · [微信首页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=92-358) · [封面组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=90-9)

按 2026-12-06 查阅的 [Apple 正式版列表](https://support.apple.com/en-us/100100) 取 iOS 27.2.1 为参考，采用 [Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) 将材质放在操作层。[动态效果](https://developer.apple.com/design/human-interface-guidelines/motion) 用于表达选中、滚动层级和面板来源。时长、尺寸和颜色为小城市篮球的设计选择。两端使用 CSS 和 WXSS，系统折射、触觉反馈和系统级转场由平台能力决定。

## 入口与资料

| 主栏 | H5 路径与去向 | 微信页面 | H5 / 微信设计节点 |
| --- | --- | --- | --- |
| 首页 | /m 选城、快捷入口、公开赛事 | home 保留媒体、更多服务和近期赛程 | 92:2 / 92:358 |
| 赛事 | /m/events 按阶段读公开目录，进入 /watch/:id 看赛程、积分与比赛 | watch 保留招募和赛事分组 | 92:116 / 92:459 |
| 同城 | /m/local 按类型和地区找服务，进入详情看约定与北京时间时段 | local 保留定位、地图、预约 | 92:185 / 92:489 |
| 球队 | /m/teams 按登录账号和所选机构读取球队及成员 | teams 继续管理球队与邀请 | 92:247 / 92:576 |
| 我的 | /m/account 登录、退出及球员服务，首次改密转现有安全页 | account 保留微信身份流程 | 92:305 / 92:616 |

公开搜索跨地区，赛事结果进入观赛，球队和球员进入公开档案。H5 公开请求不带 cookie，地区标识与目录版本成对使用，仅在当前标签页保存。切换筛选取消旧读取，加载更多以游标去重。私有球队来自已核验会话，切换机构隔离列表。无权限、未登录、读取失败和空结果分别呈现，错误可重试。H5 服务时段为只读，预约在小程序办理。首页品牌插画和原有图标随包发布，示例数据只出现在设计与测试。

## 视觉和动态

390×844 基准，320/430 检查。内容边距 16，标题 32，正文 16，卡片圆角 22，封面 26，海军蓝 #132C49 与橙 #FF793D。H5 使用系统字体，Figma 采用 Noto Sans SC。底栏预留安全区，微信沿用胶囊测量。正文不叠模糊。

| 操作 | H5 | 微信 |
| --- | --- | --- |
| 切换主栏 | 320 ms 指示块移动，240 ms 内容进入 | 现有 redirectTo，220 ms 选中反馈 |
| 滚动 | 超过 64 px 收窄，回到 20 px 展开，顶部显示当前栏目 | 同阈值，仅在跨阈值时 setData，保留胶囊空间 |
| 选地区 | 底部弹层，拖动把手超过 60 px、关闭按钮、Esc 或返回收起 | 保留原选城页和原生返回 |
| 辅助设置 | /m 随系统深色、减少动效与透明度，输入聚焦让出底栏 | 浅色优先，按宿主支持响应减少动效与透明度 |

微信 75 个注册页面保留路由，通过公共样式和组件更新共享部分。五个主页面单独调整，其他业务页的专用布局继续沿用。H5 /watch 与球员预约页面仅更新手机样式，桌面及管理业务逻辑保留。两端功能按平台区分，未将全部微信分包迁到 H5。

## 核验

运行 npm run test:wechat 和 npx playwright test courtside.spec.ts。390 宽生成双端五栏截图，微信为仓库静态兼容渲染。真实服务检查在隔离库运行 tests/api-e2e/courtside-public.spec.ts。GitHub PR #68 记录最终检查，启动微信开发者工具和 iPhone Safari 后再核对动态、键盘、安全区、弱网和读屏。Figma 与浏览器字体及安全区有差异，未做逐像素等同声明。

## 390 宽实测画面

H5 使用浏览器交互夹具。微信为原生文件经静态兼容渲染。画面含合成数据，各栏按首页、赛事、同城、球队、我的排列。

![H5 五栏](./h5.webp)

![小程序五栏兼容预览](./wx-compat.webp)

## 补充设计索引

[业务页面参考](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=94-2) 汇集其余 70 个微信路由和 8 个 H5 业务首屏，按功能分组。文字、容器和图标可单独编辑。它们取自合成夹具或初始状态，每个路由保留一张首屏。主分区另含可点击的观赛、选城等去向。

[动态规范](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=95-462) · [赛事条目](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=95-489) · [操作状态](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=95-499)

## 详情返回

从同城列表或搜索结果进入站内详情时，按当前历史条目和筛选条件记下已读页数、所选条目和视口位置。返回后从第一页重新读取，按服务端新游标继续，原条目仍在时恢复焦点和位置。若内容撤回则展示最新列表，读取失败可重试或从第一页开始。最多保留 20 个位置，限当前应用内存，不缓存业务行或私有球队。公开档案展示接口的授权来源数，缺少得分样本时显示“未统计”。
