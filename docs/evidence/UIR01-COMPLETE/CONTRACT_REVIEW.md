# UIR01-COMPLETE 独立契约与状态审查

2026-12-03 Asia/Shanghai；审查者 Codex `full_contract_review`。审查者未编写本轮业务代码或测试，未修改生产环境、接口、数据库或密钥。

## 受检版本与结论

- 基线：`ac34e0ce94c7180afe74d75dc5721f6b34d07020`。
- 整合审查：`675e564268e1c2d894715c16c67df36be8605fb0`。
- 最终 delta 复核：`1da4d92491d4eab2e2405773b36afa23f88ae55e`。两者之间业务变化仅 App 手机标题由首页链接改为文本，另外四个路由测试改为经实际七类导航进入，权限和懒加载断言仍保留。
- **该受检范围无剩余已确认 P1/P2；可进入 CI 与最终合并核验。** 本记录不替代必需 CI、视觉验收、真机测试或生产验收，不单独授权合并。

## 发现及修复复验

P2：U05 新增“正在参加”卡片的 `openEntry()` 初版只阻止 busy；当创建球队请求结果未知，busy 已结束但 uncertain/newName 保留时，此卡可绕过其他入口的导航锁。已要求作者修复，未代改代码。

最终代码 `apps/wechat/pages/teams/index.js` 中 `openEntry()` 同时检查 `_alive/busy/loading/uncertain/newName`，WXML 的报名卡同步禁用。专项测试在实际 teamEntries 存在时验证新建草稿和未知结果均不能 navigateTo；整合后复验通过。

## 检查范围

- U02“全部”仅组合后端已有 LIVE / UPCOMING / HISTORY 匿名目录请求，Cookie 不进入请求；各组分别保存游标，单组失败不伪装成成功空列表，较晚旧筛选回复不覆盖新筛选。
- U01 新赛程只走现有公开分页读取；地区变更后晚回复不能重新填回旧赛程。
- U05 球队报名读取以当前机构及获授权球队为范围；创建草稿/未知结果的新增卡片导航锁已补齐。
- U09 球员使用本人有效 bindingId 的 membershipTeam 只读链路；关闭/切换后晚回复不复活私有名单。访客保持公开档案投影，不暴露私有成员字段；加入按钮只去现有加入码流程。
- 后台工作台仅使用既有只读 API 汇总；失败显示未读取，预约列表达到 200 上限时不将局部列表当总数。Runtime 以用户、机构/球队上下文 key 重挂载；七类入口未扩大平台或机构授权。
- 单条报名审核保留能力与版本约束；筛选清除选择，明细不伪造批量审核。排赛确认保留真实收费/额度影响，冲突与版本不匹配不能发布。
- B11 未改变原操作编号恢复和未知结果核对；B08/B13 保存、检测、启用仍分开，未保存改动禁用检测/启用，FAILED 反馈不被 reload 清除，RUNNING 不再报完成。
- 本轮未发现 API 源码、共享契约或 Migration 改动。

## 审查者实际执行

目录 `/workspace/scratch/62df5b551299/scb-uir01`；临时隔离开发环境。所有数据来自测试合成夹具，没有生产请求或真实配置。

| 命令/检查                                                                                                                                                                                                      | 结果                                | 版本关系                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------ |
| `node --test apps/wechat/test/uir01-core.test.cjs apps/wechat/test/uir01-detail-lifecycle.test.cjs apps/wechat/test/uir01-chrome.test.cjs apps/wechat/test/uir01*.test.cjs`                                    | 20 / 20 通过（Node 对重复路径去重） | 675e564；最终 delta 未改原生源码或这些测试 |
| 在 apps/admin 下 `npx vitest run src/workspace/WorkDashboard.test.tsx src/location-settings/LocationSettingsPage.test.tsx src/registration/RegistrationPages.test.tsx src/yuwang/YuwangWorkspacePage.test.tsx` | 38 / 38 通过                        | 675e564；最终 delta 未改对应组件/测试      |
| 在 apps/admin 下 `npx vitest run src/BookingLazyLoading.test.tsx src/PosterStudioRouting.test.tsx src/StorageSettingsRouting.test.tsx src/YuwangRouting.test.tsx`                                              | 21 / 21 通过                        | 1da4d924                                   |
| `git diff --check`、最终 delta 逐文件阅读                                                                                                                                                                      | 通过                                | 1da4d924                                   |

完整应用 CI、数据库集成、四宽浏览器对照由集成人和独立视觉审查另行记录；本审查者没有运行微信真机、Safari 或生产验收，也没有实际回放 Figma 原型。

## 最终源码增量复验

受检完整 SHA：`c37be94d3c01debd705360ff5a596f9bed5346b1`；增量起点：`1da4d92491d4eab2e2405773b36afa23f88ae55e`。2026-12-03 Asia/Shanghai，由同一独立审查者逐文件复核本段源码及测试变化。

- App 海报页标题仅根据现有路径和 `view` 查询值显示对应文案；没有改变路由授权、请求参数或写操作。
- 原生控件 44px 点击区、16px 输入文字及报名审核移动按钮样式没有移除实际输入控件或禁用语义。新增移动单选测试点击可见圆点之外的真实点击区，并继续校验选中状态及按钮尺寸。
- 共享 skeleton 改用固定索引数组，按 rows 过滤实际行元素，修复直接遍历数字不出行的问题。已检索所有页面调用，当前 rows 为 2–5，均在 12 项数组容量内；不涉及业务加载状态或提交逻辑。
- HTTPS 账号、持久化工作区、真实 API 报名与排赛测试改为经过实际移动菜单、赛事中心和折叠区进入功能。原有登录响应、会话身份、Cookie 属性、跨登录持久化、机构切换、单条审核、冻结/撤回、排赛不写入预览、冲突和版本约束断言均保留。导航当前态断言更新为一级赛事中心加实际二级栏目，未用直接注入业务状态代替交互。
- 原生静态兼容几何用例将已改版主入口映射到 UIR01；未改版页面仍检查既有 UI006。全局溢出、点击区和输入可读性检查保留，球队名单检查仍要求三个真实成员与对应身份文案。

审查者在上述最终 SHA 实际执行：

| 命令                                                                                             | 结果                       |
| ------------------------------------------------------------------------------------------------ | -------------------------- |
| `node --test apps/wechat/test/uir01-chrome.test.cjs apps/wechat/test/home-layout-guard.test.cjs` | 9 / 9 通过，0 失败、0 跳过 |
| `git diff --check`                                                                               | 退出码 0                   |
| 最终增量源码及测试断言阅读                                                                       | 未发现新增已确认 P1/P2     |

**结论：最终源码 c37be94d3c01debd705360ff5a596f9bed5346b1 的本轮独立契约复审通过，无剩余已确认 P1/P2。** 本段未重新执行全量微信、浏览器、数据库或生产验收；集成人报告的全量结果应以其日志及独立证据核对记录为准。必需 CI、最终 PR HEAD 核对及合并门禁仍独立适用。本审查者本次只追加审查文档，未改业务代码或测试，未提交 Git。

## PR 自动审查 P2 与独立修复复验

自动复审在远端 `81c842fb386736abc763995130b21ffda44ae117` 指出 P2：[PR #66 评论 4783722809](https://github.com/xyq-dev/small-city-basketball/pull/66#discussion_r4783722809)，位于 `apps/wechat/pages/teams/index.js` 的球队参赛补充读取。此问题不被之前的无剩余发现结论覆盖；以本段修复复验为准。

独立审查者实际通过隔离 Node 调用页面的 `loadTeamEvents()`，保持 events 回复挂起，再执行真实 `more()` 处理器并成功返回第二页，最后完成 events 回复。修复前输出为 `teams=2 / loading=false / teamEventsLoading=true / teamEntries=0`：分页的 `ui.begin()` 使参赛请求共用的读取 token 失效，成功或错误回复均无法结束“正在参加”的加载态。该 P2 已独立确认，不是纯布局偏好。

修复受检完整源码 SHA：`3dcb15979660309556a44879c524af08d2d20bb6`，父版本为上述 `81c842fb386736abc763995130b21ffda44ae117`。修复保留首次入场的 `ui.live()` 校验，补充读取随后使用独立 generation、真实 `ui.guard()/held()` 及捕获的机构、球队和用户身份；成功及失败回复使用同一有效性判断。整页刷新和无报名授权分支均使旧补充读取失效；分页的 `ui.begin()` 不再终止当前有效参赛读取。

独立审查者实际执行：

```sh
node --test apps/wechat/test/uir01-team-events-concurrency.test.cjs apps/wechat/test/uir01-core.test.cjs apps/wechat/test/uir01-detail-lifecycle.test.cjs
```

结果 **30 / 30 通过，0 失败、0 跳过**。其中新增 16 项使用真实 `ui.begin/guard/held/close` 及身份变化订阅，分别覆盖分页挂起/成功/失败时参赛读取成功/失败，以及同队刷新、机构切换、身份变化、卸载和授权撤回后旧成功/错误回复不能回填；替换读取仍可正常结束。原 core 10 项与详情生命周期 4 项通过，旧用例只补 helper stub，没有删除或弱化权限、未知结果和路由约束。`git diff --check` 通过。

同时按要求快速核对本轮其他新增读取：U01 赛程由独立地区 generation 管理，不依赖私有读取的 `ui.begin()`；U09 球员详情的关闭/选择/刷新会显式清理详情加载态，访客档案使用统一替换读取，不存在本次分页孤立补充读取路径。未扩大至无关旧模块审计。

**结论：源码 3dcb15979660309556a44879c524af08d2d20bb6 的 P2 已修复并独立复验，无剩余已确认 P1/P2。** 审查者未编写本次业务修复或回归测试，未执行 Git 提交。集成人运行的全量微信结果另记于 LOCAL_TESTS.md；本段不替代最终远端 HEAD 的必需 CI 或自动复审。旧运行 #287 的结果、被后续版本取代的 #288 均不能拼接为最终版本门禁通过。

## 三项后续 P2 的独立复验

自动复审在 `dab8294e6d889c1df776915eca2ce9163ef47993` 提出三项后续 P2。本段受检完整源码 SHA 为 **`338710a726e96c19ccf0aa119935f3d51367a423`**，只读逐项复核 8 个源码及测试文件的修复，没有由审查者代写业务代码或测试。

- [定位取消，评论 4783879897](https://github.com/xyq-dev/small-city-basketball/pull/66#discussion_r4783879897)：审查者用实际页面处理器和延迟设备定位独立复现，点击“全部”后旧回调会恢复 `hasOrigin` 并再次发起有距离起点的查询。最终 `clearDistance()` 保留 busy/pending 守卫后复用已有 `clearOrigin()`，同时使定位和列表读取代数失效、清理候选及加载状态。设备定位、逆地理和距离搜索阶段的迟到成功/错误都不能恢复旧半径、列表、错误或候选；之后仍可重新执行附近搜索和打开地图。
- [多场海报字段，评论 4783879910](https://github.com/xyq-dev/small-city-basketball/pull/66#discussion_r4783879910)：核对发现旧快捷编辑和结构预览读取单场顶层字段，两个多场提示词生成器则读取 `matches`。修复以所选 match 为快捷编辑及结构预览来源，通过已有 `updateMatch()` 写入同一数据；图片和视频提示词继续包含全部场次。三种多场模式覆盖新队名、独立日期和时间、删除所选场次后的回退、切换单场/多场后各自数据保留及旧示例文案不混入。没有修改草稿机构隔离或图片生成授权。
- [工作台裁定，评论 4783879913](https://github.com/xyq-dev/small-city-basketball/pull/66#discussion_r4783879913)：已核对 API 的原 status 与独立 adjudication 返回合同。修复同时排除原状态取消和裁定取消的今日场次，待确认统计不计已有裁定。弃权保留真实赛程行、显示“查看弃权裁定”并保持原记分工作台深链，不伪造比分。手机隐藏场地元信息后，链接本身仍明确表达弃权裁定。异常 pending 与裁定组合仅作为前端防御测试，记录中没有将其声称为当前后端允许的业务状态。

审查者实际执行的独立专项：

| 命令                                                                                                                             | 实际结果                                         |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `node --test --test-name-pattern='UIR01 all services ignores' apps/wechat/test/x12-local-services.test.cjs`                      | 6 / 6 通过，0 跳过                               |
| 在 apps/admin 下 `npx vitest run src/workspace/WorkDashboard.test.tsx src/scoring/api.test.ts src/scoring/ScoringPages.test.tsx` | 32 / 32 通过                                     |
| 在 apps/admin 下 `npx vitest run src/poster-studio/PosterStudioPage.test.tsx src/PosterStudioRouting.test.tsx`                   | 20 / 20 通过                                     |
| 最终手机链接文案修订后，在 apps/admin 下 `npx vitest run src/workspace/WorkDashboard.test.tsx`                                   | 7 / 7 再次通过；属于上述 32 项的子集，不重复累计 |
| `git diff --check`                                                                                                               | 退出码 0                                         |

独立专项共 **58 个不同用例通过**。新增四宽浏览器用例的路径、复制内容、取消场次无入口以及弃权链接可见性断言已经逐行审阅；本审查者没有重新执行这些浏览器用例，实际运行及截图由对应作者和独立视觉记录提供。集成人的最终后台 958 项、原生 1708 项与 Windows 跳过项另记于 LOCAL_TESTS.md，未混入本段独立执行计数。

**结论：源码 338710a726e96c19ccf0aa119935f3d51367a423 的上述三项 P2 均已修复并独立复验，无剩余已确认 P1/P2。** 本结论不替代最终远端 HEAD 的自动复审及四作业 CI。#289 对旧源码运行，即使个别作业成功，也不能拼接为此修复版本的最终门禁。审查者仅追加本文件，未提交 Git、未修改生产或数据库。
