# UIR01 COMPLETE — 后台页壳、工作台与入口验收

本切片源码提交：`fcab86e`，工作分支 `task/uir01-shell`，基线 `ac34e0ce94c7180afe74d75dc5721f6b34d07020`。本地验证于 2026-12-03 完成；集成提交与远端 CI 由主任务交接记录补全。只提交本切片源码、测试及证据；未推送、未合并、未部署。

## 设计映射

| 页面           | Figma                                                                          | 实现与入口                                                                  |
| -------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| 桌面七类导航   | [4:3](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-3)         | App / workspace/navigation.ts；224px 纯色深蓝、72px 顶栏、32px 桌面内容边距 |
| B01 工作台     | [4:161](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-161)     | `/`，WorkDashboard.tsx；四项只读指标、待办、今日赛程、快捷入口              |
| B04 系统与扩展 | [4:425](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-425)     | `/system`；六类卡片，已有入口、规划项、平台权限分清楚                       |
| B07 手机工作台 | [5:114](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=5-114)     | 390×844；双指标、比赛卡片、赛事与场馆入口                                   |
| B12 手机菜单   | [18:1154](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=18-1154) | 300px 白色抽屉、深蓝遮罩，机构/球队/平台分组与账号入口                      |
| 衍生目录       | 沿用 B04 卡片、B12 导航规则                                                    | `/applications`、`/services`；完整保留扩展业务、计划页和独立球员服务入口    |

已经读取以上节点的 design_context 与截图。原页面没有一张整图作为实现背景。所有颜色、尺寸、布局均为可维护 CSS 与真实组件。赛事列表/详情没有独立完整 Figma 画板，沿用公共标题、卡片及按钮规范，并在列表保留全局工作入口、在详情接入另一个切片提供的 EventContextNav。

## 功能与权限

- 七主组是工作台、赛事中心、球队与球员、同城服务、海报工具、更多应用、系统管理。平台配置依 `platformOperator` 显示；海报依现有 workspace capability；团队上下文保留自己的可用海报、平台与规划入口。没有以导航分组代替后端权限。
- 赛事列表增加报名审核、赛程编排、现场记分、积分排名、直播包装入口；已有深链未移除。
- 有场馆管理上下文时“同城服务”直接进入 `/yuwang`；完整目录 `/services` 保留球员预约、数据授权及赛事场地。球员独立业务沿用已有 BookingPage 页壳，不声称本切片重做了所有独立球员页面。
- 账号 ID / 邀请、退出、机构/球队工作空间切换都保留。统一管理员列表、日志中心继续标记规划；没有创建伪管理 API。
- 工作台只读取现有赛事、报名概览、scoring-matches 与场馆预约接口。报名概览至多 4 个并发请求；任意一项失败不会把部分报名数作为总数。没有新建写接口。
- 今日范围使用 Asia/Shanghai；赛程来自服务器已可见列表。今日预约排除取消、拒绝、过期；列表达到接口 200 上限时显示待核对而不提供不完整总数。预约仍不表示付款。
- 多源失败显示 `—` 与核对入口，可重新读取；旧机构迟到响应不会覆盖新机构。没有写死 Figma 的 `03/02/01/02` 到业务页面。
- 手机关闭按钮、遮罩、Escape、Tab/Shift+Tab 焦点闭环、跳转后关闭、卸载/桌面切换恢复滚动都保留；早于 requestAnimationFrame 的 Escape 回归测试仍通过。

## 实测

| 命令                                                                                                                                     | 实际环境与结果                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run typecheck --workspace @small-city-basketball/admin`                                                                             | Node 24.22.3 / Linux，通过                                                                 |
| `npm run test --workspace @small-city-basketball/admin -- src/App.test.tsx src/RuntimeApp.test.tsx src/workspace/WorkDashboard.test.tsx` | Vitest / jsdom，36 项通过；最后导航权限微调后工作台 4 项再次通过                           |
| `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npx playwright test --config playwright.uir01-shell.config.ts`                                 | 隔离 API 合同合成用例，1440×900、390×844、320×844、430×844，共 20 项通过                   |
| `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npx playwright test tests/e2e/organizer-console.spec.ts`                                       | 内存演示、桌面与手机，12 项创建/编辑/筛选/取消/刷新/导航流程通过                           |
| shell 默认用例 `--project=uir01-shell-1440 -g 'B01/B07'`                                                                                 | 补验两个部署字体 URL 返回 200；await document.fonts.ready，检查 SCB UI SC 已加载，1 项通过 |
| `npm run build --workspace @small-city-basketball/admin`                                                                                 | Vite 成功；既有大 chunk 警告保留在构建日志                                                 |
| `git diff --check`                                                                                                                       | 通过                                                                                       |

实际浏览器为 `/tmp/chromium`；系统 `/usr/bin/chromium` 在此环境无法启动，未将那次启动失败视为页面验证。浏览器路由拦截只存在测试中；样例球队、机构和计数不是生产数据。截图在所有加载完成、字体就绪且抽屉动画到终点后导出。

## 截图与对照

证据索引：[shell/README.md](../design/ui-review-complete/evidence/shell/README.md)。27 张 PNG：四宽默认、空、读取错误、读取中、平台权限不足、系统卡片，以及三种手机抽屉。附最终浏览器、单测、字体与构建日志。

已实际查看 1440 默认/系统卡片与 390 默认/抽屉，并对照对应 Figma：侧栏 224、顶栏 72、主内容 x=224 / padding32、橙色选中、卡片/行间距、移动 16px padding 和无水平溢出均核对。修复了首轮发现的抽屉截图中间帧、白色标题继承、底部操作白底，以及手机菜单触发器向左偏移。

保留的有意差异：生产页面不显示“UI 审核稿 / 示例数据”或设计去留投票条；实际账号/工作空间切换保留，因此侧栏底部比静态样例多真实控件。手机增加“更多应用”以完整保留入口。今天日期与星期据真实日期计算；比赛示例 A/B 组不能从缺少分组字段的接口编造，显示真实赛事名。字体使用自托管 Noto Sans CJK SC 子集 `SCB UI SC`，属于 SC 字族替代，不宣称是 Figma 字体同一二进制；动态缺字仍可 fallback。

## 集成依赖与未验证

- root 字体提交 `27eae7e3b229837fe9e359d495760a334f1b5308` 提供 `uir01-fonts.css` 与 fonts 资源。本切片只添加 import 与字体首选项，不重复提交该资源。
- admin-flows 的 `registration/EventContextNav.tsx` 与 `event-workspace.css` 需一起集成；本地曾临时复制以真实编译和截图，未重复提交。
- 没有修改 API、权限判定、数据库结构、生产配置或密钥；无新增 Migration，未执行 Migration。
- 未进行生产登录验收、真实 API/数据库集成、微信真机、Safari、Figma 原型播放器回放。浏览器真实实现交互与 Figma 连线回放是两种不同验证。
- 统一全仓检查、精确集成 HEAD 的必需 CI、独立验收与合并门禁仍由主任务执行；本证据不能代替这些门禁。
