# ACCOUNT03 · 我的 V3 验收

2026-12-15 Asia/Shanghai。基线 81bb535189b92bc65e575b0fe5edff0421df0f23。设计：[Figma 192:4564](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=192-4564)，[规格](../../design/account-v3/README.md)。

## 实际模板预览

| 状态 | 320 | 390 | 430 |
| --- | --- | --- | --- |
| 已登录 | [截图](account-signed-in-320.png) | [截图](account-signed-in-390.png) | [截图](account-signed-in-430.png) |
| 微信可用 | [截图](account-guest-open-320.png) | [截图](account-guest-open-390.png) | [截图](account-guest-open-430.png) |
| 微信未配置 | [截图](account-guest-closed-320.png) | [截图](account-guest-closed-390.png) | [截图](account-guest-closed-430.png) |

[390 已登录末屏](account-signed-in-390-bottom.png) / [逐项测量](layout-check.json) / [可重复脚本](../../../scripts/capture-account03.mjs)。

- 实际 WXML/WXSS 静态兼容渲染，Chromium 140，合成账号，320/390/430 × 844。9 组 × 9 项 = 81 项通过。无横向溢出，图标全部载入，内容可操作控件最小高度 48px（已登录）/52px（游客），四项底栏均 54px，只有「我的」高亮，末项可滚入底栏上方。320 的「我的入队申请」自然换行。
- 与编辑设计稿核对身份卡、分组顺序、图标、背景、上传入口、登录能力和一致的四项底栏。实际页保留项目顶栏/底栏、管理权限说明及协议未勾选和阅读说明，采用真实滚动容器；与完整滚动内容稿的状态栏、文字渲染、断行、少量行间距存在差异，不宣称逐像素一致。预览工具的系统状态栏电池 glyph 在本 runner 显示方框，非业务界面。
- 首次浏览器环境缺 Chromium 可执行文件及 CJK 字体，使用本机可用 Chromium 140、系统 Noto CJK 字体、正确 Fontconfig 后重新检查。截图为静态兼容预览，未执行真实微信开发者工具编译、模拟器点击或真机验收。
- `npm run test:wechat` 1743 项，1741 通过，2 项环境跳过（pwsh 验收脚本、Windows CLI 桥），0 失败；新增三宽断言覆盖四入口、预约位置、真实登录能力和授权。独立复审的七个相关测试文件 66/66 通过，核对旧/新唯一业务入口、角色/机构/平台条件未变、图标存在。

- 现有 Playwright 账号相关矩阵：修复本机字体环境后，三宽共 111 项全部通过（含账号、安全、找回与注销等相邻页面的原有检查）。初次局部失败由 Chromium 字体不可用导致，未改其他页面或放宽测试要求。

生产代码 JS、API、数据库 Migration、支付、其他页面、依赖锁未变。PR #74 不在本次范围。CI 与合并结果以本任务 PR 的实际记录为准；没有部署、没有微信上传/提审/发布。

### 首次远端 CI 反馈

51f4b49 的 admin 三个 mobile 兼容测试（320/390/430）仍寻找已经删除的重复 `.court-title`。其余 1683 个浏览器用例成功（1766 个计划跳过）。调整 `tests/e2e/courtside.spec.ts` 的 account 分支，明确核对现有顶栏「我的」、实际游客身份「游客访问」且可见、无重复标题；其他四路由、四项导航及溢出断言不变。真实 Chromium 重跑这三项全部通过。生产业务代码没有再次变化；新提交须等 GitHub CI。
