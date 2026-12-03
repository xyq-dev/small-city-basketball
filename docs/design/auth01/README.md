# AUTH01 v1 — 首次登录强制改密

2026-12-03，设计交付 / BRANCH_ONLY。仅描述 AUTH01 设计证据，不代表 main 已合并或生产已部署。

实际目录 `/workspace/scratch/7ac4ead1fd7e/scb-first-password`，分支 `feat/admin-first-login-password-change`，设计开工基线 `7a2d2700f73357044ab0cc67d774f31d33deecf9`，远端 `xyq-dev/small-city-basketball`。root 是任务卡、汇总、Git 和最终整合的唯一负责人；本设计工作只写 `docs/design/auth01/**`，未提交 Git。

在既有 SCB 后台设计文件新增独立 [AUTH01 页面](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-568)，保留 POSTER01 `0:1`、YUWANG01 `10:553`。沿用当前 `FirstPasswordChangePage`、`AccountSecurityForm`、`PasswordField` 与 Runtime 品牌，不增加工作台入口。

| 状态           | 桌面 1440×900                                                                      | 手机 390×844                                                                       | PNG                                                                        |
| -------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 默认           | [18:602](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-602)   | [18:678](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-678)   | [桌面](previews/desktop-default.png) / [手机](previews/mobile-default.png) |
| 临时密码错误   | [18:747](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-747)   | [18:826](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-826)   | [桌面](previews/desktop-error.png) / [手机](previews/mobile-error.png)     |
| 提交中         | [18:898](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-898)   | [18:974](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-974)   | [桌面](previews/desktop-busy.png) / [手机](previews/mobile-busy.png)       |
| 成功后重新登录 | [18:1043](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-1043) | [18:1084](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil/SCB?node-id=18-1084) | [桌面](previews/desktop-success.png) / [手机](previews/mobile-success.png) |

八张 PNG 均已从 Figma 原尺寸导出并逐张查看，文件解码与尺寸检查通过。画板逐一结构检查：均有可编辑文字和组件实例，图片填充数均为 0；不是整图导入。默认、错误、提交中各画板有 12–13 个实例，成功态沿用原登录流程。所有密码及账号输入均留空，不包含真实或合成密码。

本页有 7 个本地组件（密码字段、显示按钮、安全提示、安全徽标及三个既有 Lucide SVG 图标），并复用 `YUWANG01/Button` `11:541`、现有纸面/白色/橙色/文字变量。新增 `AUTH01 / Runtime CSS` 变量集补充当前代码的颜色、间距和圆角。参见 [实施规格](spec.md)。

`build-figma.js`、`refine-figma.js` 为本次已执行的 `$fig` 构建/定向修正记录，供核对编辑层级；包含此文件已核实节点 ID，不应作为生产代码执行。构建脚本遇到已存在的 AUTH01 页面即退出。曾发生一次图标 ID 未解析的安全重试，之后改为在 AUTH01 页面按已知组件角色解析并检查类型，修正成功；最终截图为修正后的状态。

已知局部差异：Figma 可用中文字体为 Noto Sans SC；网页使用 Inter、PingFang SC、Microsoft YaHei 和系统回退，中文字宽/字重会随平台变化。Figma 径向渐变近似 CSS 层叠径向背景，亮部方向仍有差别；成功后登录页手机蓝区已按实测修至 343px，浏览器仍按内容自然增高。成功登录页展示关闭自助注册的状态，真实开关由现有能力接口决定。上述差异不改变控件、业务步骤或导航边界。

已逐张查看前端 1440×900、390×844 的默认/错误/成功六张 Chromium 合成 API 截图，并与 Figma 同尺寸对照；详见 [视觉复核](VISUAL_REVIEW.md)。默认与错误页结构、主操作及安全边界相符；不称逐像素一致。旧成功截图的浅字提示已由 root 在代码修复为 `#315d46`，Figma 已同步该值，正式配置重拍由 root 继续，未覆盖旧浏览器证据。当前不将设计检查或合成 API 浏览器检查计为真实 PG/生产验收。本设计未访问生产账号、重置密码、执行 Migration 或部署。
