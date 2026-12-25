# MINEUI01 · 小程序「我的」登录

本轮只更新微信小程序 [pages/account/index](../../../apps/wechat/pages/account/index.wxml) 的访客界面。进入「我的」时，系统仍先核对会话。已登录用户保留个人页、球队管理、账号安全及原有角色入口。管理后台 Web 与群众投稿流程不变。

## 确认图与实现

| 用户确认的效果图 | 390 × 844 原生模板兼容预览 |
| --- | --- |
| ![小程序我的登录视觉稿](approved.webp) | ![同意协议后可选头像和昵称](agreed390.jpg) |

对应状态为用户已手动勾选且两种方式与注册都已开放。首次打开默认不勾选。状态栏、胶囊和手势区由微信提供，预览器用简化状态栏。实际页面沿用项目公共顶栏、V4 四项导航和安全区，保留「我的」项目图标和橙色选中文字。照片背景独立提取并补全原文字区域，球场裁切、系统图标及字重与确认图有细微差异。

## Figma 与交互

[同一画布上的设计区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=458-9479) · [组件与无字照片](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=460-9586)

| 可编辑画板 | 行为 | 兼容预览 |
| --- | --- | --- |
| [首次进入](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=461-9611) | 登录按钮默认禁用。可分别阅读用户服务协议、隐私政策，返回不代表同意。 | [未勾选](start390.jpg) |
| [微信登录](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=461-9488) | 手动同意且微信登录可用才展示原生头像和昵称选填控件。撤回后收起。核对期间禁重复提交。 | [已勾选](agreed390.jpg) · [核对中](pending390.jpg) |
| [手机号登录](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=461-9723) | 按站点能力开放。沿用手机号、短信验证码、重发和返回规则。 | [手机号](sms390.jpg) |
| [登录未完成](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=461-9830) | 保留失败提醒与历史账号提示。核对服务不可用时显示重试入口。 | [未完成](failed390.jpg) · [重新核对](retry390.jpg) |

普通登录后进入原有账号页。通过[入队邀请](invite390.jpg)进入时按原流程继续申请，登录不会自动提交入队。未登录可用「公开赛事」进入赛事页，也可通过「球队广场」打开公开档案。站点未开放某种登录方式时不展示相应按钮，协议缺失或能力未知时保留既有关闭与重试状态。

## 实现规格

- [样式](../../../apps/wechat/pages/account/index.wxss)采用项目中文字体栈。390 主宽内容两侧 12px，卡片半径 16px、内距 16px。主场图高 150px，场景标题 28px，登录标题 22px。320 窄屏图片高 128px，协议可换行，入口可滚动。保留 44px 及以上主要按钮热区。
- 微信主操作使用深绿 `#087B48`，文本 `#132C49`，游客图标 `#E65B22`，页面 `#F3F6FA`。照片上叠加深色渐变，标题及邀请提示均为实际文字。
- [页面资源](../../../apps/wechat/assets/account)包含 800 × 322 的本地球场 JPEG 及 5 个 SVG。无在线图床、真实用户照片或第三方运行时依赖。
- [320 首屏](agreed320.jpg) · [320 滚至底部](agreed320-scroll.jpg) · [390](agreed390.jpg) · [430](agreed430.jpg)。在已安装项目依赖和 Chromium 的仓库根目录执行 `node docs/design/MINEUI01/capture.cjs` 可复现。可用环境变量 `CHROMIUM_PATH` 指定浏览器。使用合成状态且不访问业务接口，不能代替微信真机验收。
