# WXICON04 截图对照与验收证据

## 最终结果

| 检查                              | 结果                                       | 覆盖                                                                                                                     |
| --------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `npm run test:wechat`             | 1,742 通过 / 0 失败 / 2 跳过（共 1,744）   | 小程序原生源码/组件/数据投影、权限、路由与操作处理器；跳过项为本机没有 PowerShell 及 Windows 批处理桥测试                |
| Playwright WXML/WXSS 静态兼容布局 | 96/96 通过（320 / 390 / 430px 各 32 场景） | 首页、赛事、直播、我的、登录/空/错误/工作台、本地、球队、约球、球员、公开赛事详情；100% 离线，实际组件源码与合成数据渲染 |
| 设计几何与横向溢出                | 96 场景全部通过                            | 内容未超出宽度、可见按钮 ≥44×44px、表单可读、报价单行且无重叠；主页面检查规格、图标、圆角、颜色与导航                    |

首轮截图检查发现既有全局 WXSS 层叠覆盖新设计指定圆角（搜索、首页/赛事卡片、我的资料卡片等）；修正源码中的选择器优先级后重跑。最终使用原 Figma 夜景球场素材，并采用同色系对比度优化后的橙色文字 `#C94B1B`（白底），保留品牌橙 `#E65B22` 与图标原色。最终截图和数值均来自修正后的源码。

## 对照截图

[390px 四主页面 Figma / 实现并排对照](comparison-390.jpg)（左为已确认的 Figma 效果总览中的 390px 原尺寸页面切图，右为本次原生 WXML/WXSS 的静态兼容预览；非真机）。

| 主页面 / Figma 节点 | 320×844                 | 390×844                 | 430×844                 | 补充                                                                                                                                                           |
| ------------------- | ----------------------- | ----------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 首页 `194:4262`     | [截图](home-320.png)    | [截图](home-390.png)    | [截图](home-430.png)    | 三宽 [320](home-320-bottom.png) / [390](home-390-bottom.png) / [430](home-430-bottom.png) 滚动到底                                                             |
| 赛事日历 `194:4263` | [截图](events-320.png)  | [截图](events-390.png)  | [截图](events-430.png)  | 原有赛事搜索与筛选入口保留                                                                                                                                     |
| 直播 `194:4264`     | [截图](live-320.png)    | [截图](live-390.png)    | [截图](live-430.png)    | [直播空态](live-empty-390.png)                                                                                                                                 |
| 我的 `194:4265`     | [截图](account-320.png) | [截图](account-390.png) | [截图](account-430.png) | [390×1072 与设计同高度](account-390-extended.png)；三宽 [320](account-320-bottom.png) / [390](account-390-bottom.png) / [430](account-430-bottom.png) 滚动到底 |

代表性子页面（390×844）：[全部服务](all-services-390.png)、[本地](local-390.png)、[公开赛事详情](event-detail-390.png)、[球员详情](player-detail-390.png)、[创建约球](booking-create-390.png)、[入队申请](roster-apply-390.png)、[球队工作台](roster-workbench-390.png)。

[96 场景布局数据](layout-evidence.json)（保存的截图附 SHA-256；其余场景保留测试测量数据）以及[实际嵌套滚动测量](scroll-evidence.json)。

## 390px 对照结论

- 首页采用原设计图标、原 Figma 球场夜景、浅背景、深蓝比分卡、四列入口、固定底部导航。实际头部为 94px，搜索 44px，海报 140px、圆角 16px；保留真实功能及比赛时间等业务字段，因此精彩瞬间/其他入口按自然滚动显示。
- 赛事保留实际搜索按钮、赛事地点和阶段状态、四个可用入口以及切换城市/全国赛事；设计示意的独立近期赛程卡、报名快捷按钮没有凭空增加业务动作，由已有赛事详情和授权状态决定。额外的搜索行使下方卡片位置比设计稿更低；筛选有效触控高度 44px。
- 直播采用进行中比分卡、预告、回放和原双彩图标。真实比赛无授权观看源时仅展示比分和已有提示，保留关联赛事；比分 CTA 文本与提示、预告/回放列表数据与示意稿存在差异。没有伪造可播放直播。
- 我的在设计同尺寸 390×1072 下保留四列事务卡和图标分组；实际菜单含已有说明文字、权限范围内入口，较长内容滚动。844px 首屏仅显示部分服务组，底部滚动截图可验证剩余入口。实际页头采用真实城市/微信导航机制，兼容预览中的系统状态栏、胶囊及 Home 指示条不代表实际设备渲染。

证据刻意不声称像素完全一致、真实微信客户端、实际用户与赛事数据或线上业务验收。截图使用合成 API 数据、实际项目原生源码、Chromium 离线兼容渲染，不向服务发请求；真实微信开发者工具及实体设备仍需由发布方验证。本次没有部署。

## 本地重跑

```bash
npm run test:wechat
npx playwright test tests/e2e/mini-program.spec.ts --project=desktop --workers=4 --grep 'wxicon04-|initial-home|initial-watch|initial-account|ui002-root-(home-public|watch-directory|account-personal|home-error|account-workbench)|initial-local|initial-teams|c11-player-detail-ready|c11-booking-create-ready|roster-apply|roster-workbench|uir01-all-services|c10-public-event-ready|c20-home-empty|c22-home-region|c10-core-home-ready|c11-home-ready'
```

CI/本地需要可用的 Chromium 和中文字体。验收环境使用 Chromium 140 与可显示中文的 Noto Sans CJK 文本字体；未修改生产字体设置。Playwright 原始输出为每个场景的 `native-top.png`、`native-layout.json`，本目录只保留具代表性的截图。

## GitHub CI 首轮回归与修复

[PR #76 首轮 Application checks](https://github.com/xyq-dev/small-city-basketball/actions/runs/49460829639) 的 admin 全量 E2E 为 1695 通过、6 失败、1781 计划跳过（不同浏览器项目固定覆盖范围）。3 个 C19 参与者夹具仍在收起「其他服务与工作台」时要求展开后的权限说明，另 3 个 Courtside 用例还要求新版根页面已移除的重复 `.court-title`。原失败证据保留在该轮 Actions artifact 中。

只修正两处验收入口，并加强判定：C19 按真实展开状态测普通参与者仍看不到所有机构/角色管理入口；Courtside 仍分别检查每个页面真实可见标题及具体文案、原有导航数量和宽度。不新增重复标题、不放宽业务权限、不改生产源码或已归档的主页面截图。

本地重新执行 `npx playwright test tests/e2e/courtside.spec.ts tests/e2e/mini-program.spec.ts --grep '五个主入口与原生兼容预览|c19-account-participant' --workers=4`：原失败的 6 项全部通过；6 项跨项目计划跳过。最终合并依据修复后新 head 全量 CI，不拼接两轮检查。

## 并行主干变更与合并前复验

[CI #344](https://github.com/xyq-dev/small-city-basketball/actions/runs/49462540496) 对修正后提交 `4408ce5f3bdeabd2e7fa2ad474726282fcb22930` 完整四作业均成功。全量浏览器 1701 通过／1781 计划跳过；四宽工作流 84 通过；原生模板兼容截图 1671；PG 三组 147 + 26 + 683 通过、原生真实 HTTP 22 通过、桌面/移动真实 API 各 13 通过，隔离 HTTPS、恢复和重启检验通过。合并前远端 main 已由 PR #75 推进到 `985915c14e43e88d23ee56cfde6f67c8df2a2953`，其与本任务的个人中心及验收文档有冲突。不得直接使用旧基线 CI 合并；纳入 PR #75 后作新的截图、功能与完整 CI 验证，以 V4 视觉为准保留 ACCOUNT03 真实身份、登录、入口、权限约束；旧版截图保留为历史证据。

并入后已完成全量微信测试 1744 通过、0 失败、2 环境跳过；格式、类型、构建通过。新增 [ACCOUNT03 兼容复验的 10 张截图和 81 项测量](account03-compatible/README.md)，三宽三态全部通过；V4 已登录效果及真实登录/授权保留。
