# MINEUI03 · 授权页对齐与小程序主包预警

2026-12-26 Asia/Shanghai · [确认稿与交互](../MINEUI02/README.md) · [Figma](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=515-10963) · [验收记录](../../handoffs/MINEUI03.md)

## 授权页

沿用 MINEUI02 设计。游客「我的」标题靠左，授权登录标题居中。只改登录视图内两条样式，保留微信与手机号登录、主动勾选、能力开关、会话核验与返回行为。账号安全页不受这两条规则影响。

| 场景 | 设计要求 | 实现 |
| --- | --- | --- |
| 未勾选、已勾选、手机号登录 | 两个协议链接与同行的「和」居中对齐，保留至少 44 px 高的点击区 | 协议按钮使用 inline-flex 双轴居中，保留换行、字号和行高 |
| 发送验证码不可用 | 输入行底色连续，按钮文字为灰色，无白色矩形 | 在登录区禁用选择器明确写入透明背景 |

下图是合成状态下的 WXML / WXSS 兼容预览，已模拟原生按钮默认宽度、块级布局和禁用背景。状态栏、胶囊及字体以微信实际显示为准。

| 授权登录 · 390 | 已勾选 · 390 | 手机号 · 390 | 手机号 · 320 |
| --- | --- | --- | --- |
| ![授权页](login-390.jpg) | ![已同意](agreed-390.jpg) | ![短信页](sms-390.jpg) | ![窄屏短信页](sms-320.jpg) |

## 包体与资源

MINEUI02 合并提交 `581fe62b` 的本地预览反馈为 `code: 10`，主包 2072 KB，超过微信提示的 2048 KB 上限。仓库保留原资源，在 [project.config.json](../../../apps/wechat/project.config.json) 的 `packOptions.ignore` 中按文件名排除下表 6 张历史图片。资源均在 `apps/wechat/assets/home/`。

| 文件 | 字节 |
| --- | ---: |
| service-court.png | 58,229 |
| service-referee.png | 44,497 |
| icon-player.png | 26,267 |
| icon-team.png | 15,745 |
| icon-trophy.png | 22,188 |
| icon-video.png | 18,861 |
| 合计 | 185,787 |

核对运行时代码、模板和图标映射，未发现这 6 张图的静态或动态使用。保留首页球场图片、Logo、主场横幅和 `icon-v4`、`approved-ui` 图标集。新增引用前先同步调整排除清单与[打包回归测试](../../../apps/wechat/test/preview-pack.test.cjs)。

## 如何解读 CI

[检查脚本](../../../scripts/check-wechat-main-size.cjs) 已接入 `npm run test:wechat`，PR 和 main 的 Application checks 均通过 `npm test` 执行。支持从仓库根目录独立运行。

```sh
node scripts/check-wechat-main-size.cjs
```

- 源码统计排除 app.json 声明的分包、项目配置、私有配置及匹配 file、folder、suffix 的忽略项。保留独立路径边界，避免把同名前缀的主包页面一起排除。
- 以相同口径计算，基线 2,302,797 B，本次 2,117,153 B。排除图片抵消 WXSS 增量后净减 185,644 B。按上一轮微信报告的 2072 KiB 加上源码字节变化，估算约 1890.7 KiB，预计余量约 157.3 KiB。编译压缩、文件过滤、配置及工具版本都会影响实际体积。后续调整基线需用同一提交的源码统计与微信实测配对。
- 估算达到 1950 KiB 时，GitHub Actions 输出 warning。估算不作为微信实际超限的判定依据。若拿到微信输出的**主包字节数**，用 `node scripts/check-wechat-main-size.cjs --main-bytes <字节数>` 核对。实测达到 1,996,800 B 预警，超过 2,097,152 B 返回非零退出码。不要填入总包大小、源码大小或估算值。

## 微信端复验

以 `apps/wechat` 为工程根，仅在独立验收副本配置实际 AppID，保留本次及原有打包排除项。先核对配置、编译与图片，再执行一次临时开发预览并记录主包、各分包和剩余字节。目标低于 1950 KiB。只在当前工程预览，不上传体验版。若预览失败，保留错误原文及生效配置，禁止手工删图或换包冒充通过。

真机核对游客页、登录前后勾选状态、协议返回、窄屏和底部安全区。若服务端未开放手机号登录，生产界面维持原开关，短信页只做隔离模拟并单列。不得为了截图修改服务端或真实发送验证码。
