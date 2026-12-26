# MINEUI02 · 小城市篮球「我的」与授权登录

2026-12-26 · [确认效果图](approved.png) · [可编辑设计与原型](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=515-10963) · [交接与测试](../../handoffs/MINEUI02.md)

访客从底部「我的」进入后可以浏览赛事、球队、直播、赛程和协议。点「授权登录」或个人入口才进入登录视图。带有效返回目标的访问直接进入登录，减少入队扫码后的重复操作。

## 390 × 844 设计对照

| 来源 | 游客「我的」 | 授权登录 |
| --- | --- | --- |
| Figma | [游客页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=515-10972) | [授权页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=515-10976) |
| 设计稿 | ![游客稿](figma-guest.png) | ![授权稿](figma-login.png) |
| WXML / WXSS 兼容预览 | ![游客实现](guest-390.jpg) | ![授权实现](login-390.jpg) |

[已同意协议](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=515-10980) · [手机号登录](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=515-10984) · [组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=515-10985)

## 布局和资源

- 白底，正文深蓝 `#132C49`，次要说明 `#5B6776`，游客登录按钮橙色 `#EF570F`，服务图标底色 `#F2F4F7`。以系统中文字体呈现，Figma 使用 Noto Sans SC。
- 游客页左右各 16 px。品牌图容器 70 px，名称 19 px，分区标题 20 px。四个等宽个人入口以 `--` 占位，避免把未获取的个人数据写成 0。主场横幅尺寸 358 × 126 px，圆角 14 px，左侧加深以保证白字可读。服务入口图标为 32 px，放入 60 px 圆形底。
- 授权页左右各 24 px，品牌图容器 124 px，欢迎语 26 px，主按钮高 52 px。协议支持换行，头像昵称可选。窄屏、已勾选或提示出现时缩短头部，允许纵向滚动。微信胶囊按设备定位，底部留出安全区，按钮点击区至少 44 px。
- 复用 [城市篮球标志](../../../apps/wechat/assets/brand/logo-city.png)、[主场照片](../../../apps/wechat/assets/account/home-court.jpg)与[微信图标](../../../apps/wechat/assets/account/wechat.svg)。六个双色图标位于 [assets/simple](../../../apps/wechat/assets/simple)，文件名以 `guest-` 开头。对照图只在文档中保留。
- [账号页](../../../apps/wechat/pages/account)保留原路由，在页面内切换视图。[共享顶栏](../../../apps/wechat/components/header)仅在显式开启时使用白底及页内返回。四项底栏只在主视图显示。

## 入口与状态

| 操作 | 结果 |
| --- | --- |
| 授权登录 | 展示当前可用登录方式，不主动发起微信授权或发送验证码。 |
| 我的球队 / 我的报名 / 我的预约 / 我的投稿 | 经现有安全返回校验，登录并核验会话后分别进入球队列表、报名进度、发出的预约、个人投稿。 |
| 家乡的主场 / 公开赛事 / 球队广场 / 观看直播 | 直接打开公开赛事、球队档案或直播模式，保留游客身份。 |
| 近期赛程 | 点击时按当前地区查正在进行的首个公开赛事，再查即将开始的赛事。命中打开赛程，无结果或失败则转到公开赛事。离开、重试或切换视图后忽略过期结果。 |
| 服务协议 / 隐私政策 | 展示服务端当前版本，返回来源视图。阅读不会自动勾选，授权页默认未同意。协议不可用时提供重试。 |
| 微信一键登录 / 手机号登录 | 沿用协议校验、既有登录能力与注册开关、验证码流程及会话核验。处理期间锁定重复操作，核对失败可重试。 |
| 返回 / 暂不登录 | 协议与手机号视图逐级返回。退出授权回到游客页，清理临时输入及待续办目标，不在下次登录时误跳。 |

## 补充验证

| 设备范围 | 预览 |
| --- | --- |
| 320 × 568 | [游客](guest-320.jpg) · [滚动到底部](guest-320-scroll.jpg) · [登录](login-320.jpg) |
| 390 × 844 | [已勾选](agreed-390.jpg) · [手机号](sms-390.jpg) · [入队续办](invite-390.jpg) · [失败](failed-390.jpg) |
| 430 × 932 | [游客](guest-430.jpg) · [登录](login-430.jpg) |

安装仓库依赖和 Playwright Chromium 后，从根目录执行 `node docs/design/MINEUI02/capture.cjs`。也可用环境变量 `CHROMIUM_PATH` 指定浏览器。脚本以真实 WXML、WXSS 和合成状态验证三宽布局，模拟原生按钮默认宽度及底部安全区。与设计稿对照时，系统状态栏、胶囊、字体和标志留白存在设备差异。微信开发者工具编译、主包大小、原生组件表现和真实登录仍需单独验收。
