# UIR01-COMPLETE · U07–U09 原生详情交接

2026-12-03 Asia/Shanghai；负责人 Codex wechat-detail；分支 `task/uir01-wechat-detail`。

开工目录 `/workspace/scratch/62df5b551299/uir-full-wechat-detail`，基线 `ac34e0ce94c7180afe74d75dc5721f6b34d07020`，初始工作区干净。集成人另行提供共享页头提交 `e130bd38c967ef426efd4a834ed3e69ea52dd448`，在本 worktree 应用为 `4fa379a`；集成人只需提取本子任务最后的独立提交，不要重复 cherry-pick 页头。

## 已实现

| 页面 / 状态                     | 设计节点                                   | 真实承载                                                                                                                    |
| ------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| U07 全部服务                    | `41:121`                                   | 八个独立目的地不合并；68px 白卡、12px 圆角、图标、文字层次与稿对齐；右侧城市来自已保存浏览偏好，不触发定位                  |
| U08 详情、不可取消              | `41:161` / `41:684`                        | 场地、当前服务端状态、真实 UUID 编号、资金核对、须知、取消分开；保留履约/改期/核销/反馈和导航                               |
| U08 取消空、待确认、可提交      | `41:701` / `52:2339` / `41:719`            | 4–500 字原因、影响勾选、当前 booking/version 双重核对；保留预约只收起当前取消表单                                           |
| U08 提交中、已取消、冲突、未知  | `41:738` / `41:755` / `41:771` / `41:788`  | 忙时锁操作；确认结果后重新读状态；错误/版本冲突明确显示；未知结果独立显示原编号与查询/原编号重试                            |
| U08 加载、错误、未登录、空白    | `41:178` / `41:187` / `41:196` / `59:1572` | 状态卡与正文互斥，不显示伪造预约编号/时段/付款占位值                                                                        |
| U08 原回执查询及未查到/查询失败 | `44:1992` / `44:2028` / `44:2046`          | 同页真实回执区域；保持原 actor-scoped commandId，404 不等于失败，继续查询或显式原请求重试                                   |
| U09 管理者、加载、不可访问      | `41:206` / `59:1580` / `41:279`            | 白色球队概况、长期成员独立行、报名入口、成员编辑与账号认领折叠区；管理看 canManage，不靠领队文字判断                        |
| U09 球员                        | `41:228`                                   | `pages/memberships/index` 的本人有效 bindingId 只读详情；只读队名/长期成员姓名/isSelf；关闭或切换后迟到响应不再重开私有名单 |
| U09 访客                        | `41:249`                                   | `pages/public-archive/index` 的 TEAM 分支；仅展示当前有效公开授权统计；PLAYER 样式不改；不展示私有成员或联系方式            |
| U09 加入/提交/结果待核对        | `41:268` 的业务适配                        | 沿已有 `pages/team-join/index` 输入领队加入码；保留本人认领、拒绝、幂等重复核对；忙时按钮明确“正在提交，请稍候”             |

源码仍为 WXML、WXSS、JS。没有新增 API、权限、数据结构、依赖或 Migration。没有修改生产、密钥、真实账号/数据，未上传小程序。

## 必须保留的设计语义差异

1. 集成人指定九页统一原始主规范 `#132C49 / #FF6B2D / #F5F7FA / #152C43 / #64748B / #E1E7EF`；实施页部分旧稿是 `#123C73 / #F28C28`，本次有意按统一规范修正，不能宣称与那些旧色节点逐像素相等。
2. U07 是本地八入口导航，无远端加载/错误状态；目标页自行检查登录。截图默认城市“全国”，设计里的“高州”是示例，生产不硬编码。
3. 预约实际标识是服务端 UUID，不替换成设计中的 `YY-...` 假编号；长编号可折行。预约不等于付款，原资金订单真实入口保留，不能根据静态稿断言线上支付全站未开通。
4. 额外真实履约、改期、核销、付款核对、投诉评价入口保留。取消须知读取原订单条款，不伪造设计文案。回执不创建新路由，只在当前页呈现；确认成功后显示真实最新预约而非伪造固定“取消成功”。
5. 私有 team DTO 无当前届快照集合。本页明确分开长期名册与报名快照，保留有授权者进入真实赛事报名页查看。没有从长期名册拼出假快照或虚构“已通过/待审核”。
6. 现有加入码创建本人长期绑定，不是“向任意公开球队发申请”；访客按钮明确“使用加入码加入球队”，由加入码确定目标队。现有 team-requests 是创建球队申请，不冒充入队申请。没有新增服务端入队申请能力。
7. 球员只读名单来自本人有效 binding 合同，不是公开成员。访客 public archive 没有领队成员行，因此显示真实授权统计；未将私有球队 403/404 放宽为公开。
8. 共享页头保留真实状态栏、胶囊和安全区；兼容预览下页头为94px，Figma固定88px。城市只在确有浏览城市信息的U07显示；U08未把浏览城市冒充场地所在地，U09未把角色名做成可点击选城。

## 素材

没有全页截图充当生产图片。U07纠正旧图标语义映射：赛事招募→registration；球队档案/我的球队→shield；图片视频→camera。独占资产在 `apps/wechat/assets/uir01/`：

- `service-{event,registration,shield,camera,player,court,local}.svg`
- `detail-{join,teams,court-location,schedule,message}.svg`

全部复用 `assets/figma/<同名>.svg` 原始导出矢量，仅将两品牌色改为统一主规范，不改图形路径。未更改共享旧SVG，以免影响其他历史页。

## 验证与证据

- 当前真实 page handler / WXML 相关12个测试文件 **142 / 142 通过**，完整输出 [`targeted-tests.txt`](../evidence/UIR01-COMPLETE/wechat-detail/targeted-tests.txt)。覆盖八目的地、取消原因与确认、408/不合法回执/错资源回执仍保留原编号、权限、成员认领、迟到只读响应、公开档案不泄漏成员、原条款及履约可达。
- 全量 `npm run test:wechat`：**1673 pass / 1 fail / 1 skip**（1675项）。唯一失败 `home-figma-icons.test.cjs:22` 是共享新导航增加 `uirIcon` 后旧对象正则不匹配，已交 root/core 修正；不是本子任务宣称全量通过。平台跳过项保留原设置。
- 修改的 JS/CJS/JSON 定向 Prettier 全通过；`git diff --check` 通过。
- [`scenarios.json`](../evidence/UIR01-COMPLETE/wechat-detail/scenarios.json) 定义21状态；[`report.json`](../evidence/UIR01-COMPLETE/wechat-detail/report.json) 记录 **63个视口、126张截图、0横向溢出**。所有状态使用真实当前 WXML/WXSS 兼容渲染，合成数据、Chromium、320/390/430 × 844、DPR1。
- 已逐张看主要390截图及320取消/提交按钮和430管理详情；修正了U07错误图标、取消卡间距、未知回执重复表单、访客禁用按钮背景与加入中状态。仓库保留21张390首屏及4张窄/宽代表图；完整126张留在 `/workspace/scratch/62df5b551299/uir01-detail-final-evidence/`。
- 截图命令：`node scripts/capture-ui006-isolated.mjs --catalog=docs/evidence/UIR01-COMPLETE/wechat-detail/scenarios.json --out=<仓库外输出目录>`。本机 Playwright 默认浏览器未安装，实际使用临时脚本同等入口并指定 `/tmp/chromium`（原 `/usr/bin/chromium` 只有启动壳）。未更改仓库通用捕获脚本。
- 这是浏览器兼容渲染，**不是微信开发者工具或真机**。未进行微信上传、登录真实账号、真实API浏览器/真机点击、Figma播放器回放或Safari验证；root负责整合后的类型检查、构建、CI和独立验收。

下一步：集成人整合本提交，修复共享导航旧断言，在统一最终HEAD重跑必需检查与独立验收。图中依赖不存在后端合同的示例已逐条说明，不应把它们记为假功能完成。

## 整合后补证据（2026-12-03 Asia/Shanghai）

按集成人当前 `/workspace/scratch/62df5b551299/scb-uir01` 源码重新渲染了**全部21场景、63视口、126截图**，不是复制子分支旧截图后宣称新验收。读取起点 HEAD 为 `1da4d92491d4eab2e2405773b36afa23f88ae55e`，包含当时尚未提交的 `team-join/index.wxss` 输入16px修复。涉及页面、共享组件与样式的采集前/后SHA-256相同，见 [`integrated-source-manifest.json`](../evidence/UIR01-COMPLETE/wechat-detail/integrated-source-manifest.json)；无关范围的HEAD推进不改变这些源文件。

- 已使用整合后的 `figma-feedback / figma-skeleton mode="uir01"` 状态组件。
- 已实看加入码320首屏、结果待核对390状态及球队加载390状态。加入码和姓名输入的实测字体均16px、输入高48px，320/390/430三个宽度无横向溢出；长加入码在原生单行输入框内滚动，未缩小字号，见 [`input-metrics.json`](../evidence/UIR01-COMPLETE/wechat-detail/input-metrics.json)。
- 本轮刷新 [`report.json`](../evidence/UIR01-COMPLETE/wechat-detail/report.json)、全部21张390首屏和4张原窄/宽代表图，并新增 `uir01-team-join-320-top.png`。完整新126张在 `/workspace/scratch/62df5b551299/uir01-detail-integrated-final/`；旧子分支完整图仍在前述旧目录，不能混充本轮。
- 仍为合成数据的浏览器兼容渲染，0横向溢出；未进行真实API操作、微信开发者工具、真机或Figma播放器验收。本轮只补证据，没有重跑上节业务测试，旧142项结果只代表当时子分支来源；最终集成测试由root统一记录。
- 本轮未改业务源码，仅写本证据目录及本交接文档，按集成人要求由root串行提交，未自行操作共享Git索引。

整合最终可读性补验：取消原因输入调整为16px/24px，三个取消输入状态重新渲染9视口/18PNG，0溢出；对应已归档代表图更新。S00短操作按钮增加44px最小点击宽度，保留文字样式；完整路由状态浏览器守卫另列根验收记录。

### 骨架横线修复后的定向补拍

集成人修复 `figma-skeleton` 的可遍历 `lineIndexes` 后，仅重拍 `uir01-booking-loading / uir01-team-loading / uir01-team-player-loading`，320/390/430共9视口、18张上下屏截图，0横向溢出；**未重复其余54视口**。源起点 `73eb74a1da1743b2f88432cc0fed62dc880b08d2`，涉及源码采集前后哈希一致。见 [`loading-report.json`](../evidence/UIR01-COMPLETE/wechat-detail/loading-report.json) 与 [`loading-source-delta.json`](../evidence/UIR01-COMPLETE/wechat-detail/loading-source-delta.json)。

已实看球队加载390与球员详情加载320：两者均清晰出现3条灰色横线，最后一条较短。预约加载页使用自己的 `booking-loading-placeholder` 空白白卡，并非 `figma-skeleton`；该空白占位符合其设计，不宣称它也出现横线。仓库更新三个390代表图，新增球员加载320图；完整此次18张在 `/workspace/scratch/62df5b551299/uir01-detail-loading-final/`。这次没有源码修改、没有全量测试或真机操作、没有操作Git索引；取消textarea补图由集成人另记。
