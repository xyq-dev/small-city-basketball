# UIR01 V2.1 实施验证

2026-12-03 Asia/Shanghai；[实施PR65](https://github.com/xyq-dev/small-city-basketball/pull/65)。业务基线`d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`，本地最终业务复核点`7c19a9366b917c4f58a96541ad506ac27674cf62`。远端通过GitHub连接器同步相同tree，最终验收提交以PR完整HEAD为准。本文不是上线或Grok验收结论。

最新用户授权 Codex 直接验收并修复或合并；继续验收的修复、独立实测和最终版本绑定见 [ACCEPTANCE.md](ACCEPTANCE.md)。下列计数属于初始实施检查点，不覆盖后续修复后的结果。

## 实际环境与命令

云端Linux、Node24.22.3、npm11.19.1、Playwright1.62.1。`/usr/bin/chromium`为失效wrapper（目标二进制缺失）；标准Playwright151下载403。实际网页验证使用已有`/tmp/chromium`，版本158.0.8127.0。CI采用仓库规定的浏览器，版本/来源不混称。

| 检查 | 实际结果 | 边界 |
| --- | --- | --- |
| `npm run test:wechat` | 1665项：1664通过、1 Windows平台skip、0失败 | Node原生Page harness；非微信真机 |
| `npm run test --workspace @small-city-basketball/admin` | 88文件、942通过 | DOM组件/业务测试 |
| `npm run test --workspace @small-city-basketball/api -- src/local-services-domain.test.ts src/registration-validation.test.ts src/scheduling-domain.test.ts src/scheduling-controller.test.ts src/team-membership-domain.test.ts` | 127文件、1515通过 | workspace脚本本身包含`src`，实际运行完整API源码测试；不是只跑5文件 |
| `npm run typecheck` | 退出0 | 含admin/API与测试TS项目 |
| `npm run build` | 退出0 | 本地构建；保留已有>500kB chunk提示，未正式打包上传 |
| `npm run format:check` | 退出0 | 全部匹配文件符合Prettier |
| `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npx playwright test --config=playwright.yuwang.config.ts` | 16通过 | 1440×900、390×844、320×844、430×844，合成API |
| `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npx playwright test --config=playwright.uir01-admin.config.ts` | 15通过、1桌面菜单不适用skip | 相同四尺寸；合成API；独立worktree相同源文件，root整合并实看关键截图 |
| 原生WXML/WXSS兼容截图 | 13场景×3尺寸=39，78张顶部/底部图，0横溢出 | 兼容HTML渲染，不是微信运行时 |
| `git diff --check` | 退出0 | 首页/底栏、API/契约、Migration与main无diff |
| 最终HEAD必需CI、独立验收 | 待PR最终记录 | 新授权由独立Codex验收；不拼接不同HEAD检查，不冒充Grok |

微信首次全量发现Unicode箭头违反既有图标规范，以及开发工具路由守卫仍为旧74条；替换现有SVG并更新精确75条守卫后完整复跑通过，未删除断言。独立复核另复现HTTP408误清原commandId；修复后独立3项恢复/消息/晚到确认回归通过。首次浏览器wrapper启动失败未计入通过数。

## 覆盖的业务条件

- 八入口逐项核对：看赛事、赛事招募、公开球队档案、图片视频、找球员、我的球队、找球场、同城服务；不合并、不删除既有功能。
- 取消原因4–500字和影响checkbox必须同时满足；预约id/version、登录账号改变或撤销确认后不能使用旧确认。网络错误/HTTP408保留原编号；再次点确认不新POST，按原编号查回执后读取真实CANCELLED。
- 球队以当前管理能力与私有接口结果为准，403/404不展示私有成员，只提供公开档案入口。
- 报名仅单选，选中标签≥44px；每条查看明细和主动作进入各自真实entryId。明细由服务端canApprove/canReject等能力决定操作，机构负责人身份不覆盖能力限制；理由为空不能退回/拒绝。
- 排赛冲突禁发，确认显示赛事/赛程/赛事版本及已有发布影响；取消确认不发请求。
- 关闭时段必须选择既有固定原因并确认影响；未知结果重载后核对原回执，不发第二次POST。
- 手机菜单Escape/遮罩/路由关闭、返回焦点、背景滚动恢复；320/430页头保留当前页面可读性。

## 图像证据

[可编辑设计与节点](../../design/uir01-implementation/FIGMA.md)和`docs/design/uir01-implementation/evidence`是Figma导出。以下`runtime`是当前代码的合成数据运行图。页面内状态会滚动到目标区域；不是整页长截图。原生完整78图临时保留在云端`/workspace/scratch/62df5b551299/uir01-native-capture`，仓库保留关键7图与[39尺寸报告](runtime/native-layout-report.json)。

| 状态 | 实际截图 |
| --- | --- |
| 全部服务390 | [原生兼容图](runtime/uir01-all-services-390-top.png) |
| 全部服务320底部 | [原生兼容图](runtime/uir01-all-services-320-bottom.png) |
| 取消确认390 | [原生兼容图](runtime/uir01-cancel-ready-390-top.png) |
| 原因未填320 | [原生兼容图](runtime/uir01-cancel-empty-320-bottom.png) |
| 结果待核对320 | [原生兼容图](runtime/uir01-cancel-unknown-320-top.png) |
| 已取消430 | [原生兼容图](runtime/uir01-cancel-success-430-top.png) |
| 球队无权限430 | [原生兼容图](runtime/uir01-team-unavailable-430-top.png) |
| 报名单选1440 | [浏览器图](runtime/admin-registration-selected-1440.png) |
| 拒绝空原因390 | [浏览器图](runtime/admin-registration-reject-empty-390.png) |
| 报名详情320 | [浏览器图](runtime/admin-registration-detail-320.png) |
| 排赛冲突1440 | [浏览器图](runtime/admin-scheduling-conflict-1440.png) |
| 发布确认430 | [浏览器图](runtime/admin-scheduling-confirm-430.png) |
| 手机菜单390 | [浏览器图](runtime/admin-mobile-menu-390.png) |
| 关闭确认1440 | [浏览器图](runtime/yuwang-desktop-close-confirmed.png) |
| 关闭未确认390 | [浏览器图](runtime/yuwang-mobile-close-unconfirmed.png) |
| 关闭确认320 | [浏览器图](runtime/yuwang-mobile-320-close-confirmed.png) |
| 关闭未确认430 | [浏览器图](runtime/yuwang-mobile-430-close-unconfirmed.png) |

root实际查看上述代表图并修正：返回按钮挤压预约标题、按钮双框、服务说明过粗、单选点击区域不足和窄屏页头逐字竖排。保留native与admin已有各自颜色/组件，不改全站方向。字体渲染、微信系统导航、真实键盘/安全区未在真机证明；不声称所有状态逐像素一致。

## 兼容截图复现

使用现有`scripts/capture-ui006-isolated.mjs`与`tests/mini-program/uir01-state-scenarios.json`，宽320/390/430、高844。已有标准Playwright浏览器时直接运行：

```sh
node scripts/capture-ui006-isolated.mjs --catalog=tests/mini-program/uir01-state-scenarios.json --out=/tmp/scb-uir01-native
```

本机为复用现有浏览器，运行时仅覆盖Playwright chromium.launch的executablePath为`/tmp/chromium`及no-sandbox/disable-dev-shm-usage/disable-gpu参数，再import原脚本；未修改渲染器。截图来自实际WXML/WXSS与合成fixture。

## 尚未完成

Figma连线结构与实际回放分列。云浏览器编辑器显示WebGL不可用，直达B09播放器持续Loading，未完成任何交互回放。原等待Grok的交接已由用户最新授权替换为Codex直接验收；最终CI以PR为准。真实微信开发者工具、iOS/Android、Safari和生产均未验证。

无API、数据库结构、权限合同或密钥变更；Migration未编写/修改、未手动执行。必需CI的既有临时隔离库验证不代表生产迁移。未部署或上传正式产物。

## 最终整合

PR65已合并 `fce99f4f0f133be0ae21ff34b5624f489d2c1b3c`；最终source `de43aa19976e3772e3b30573652cc44ed37a0d46` 的同HEAD CI及独立验收通过，分支清理完成。完整版本、日志及未验证项见 [CI_REVIEW.md](CI_REVIEW.md)。以上阶段记录不表示生产或微信已发布，Figma实际回放仍未验证。
