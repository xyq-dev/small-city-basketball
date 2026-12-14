# UIR01-COMPLETE 本地整合验证

2026-12-03 Asia/Shanghai；以下为隔离合成数据/浏览器兼容环境，不代表生产或微信真机。最终 CI 与精确HEAD独立验收记录在实施PR。

| 检查                 | 已实际执行结果                                             | 说明                                                                   |
| -------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| 后台完整单测         | 952/952 通过                                               | 旧路由断言迁至真实七组菜单路径，权限/机构/懒加载守卫保留               |
| 原生完整单测         | 1686通过、1 Windows环境跳过                                | 含骨架实际2/3行渲染回归；此前一个旧196px几何元测试已改为当前94px稿     |
| 本轮四宽后台交互     | root76/76；独立76/76                                       | 1440×900与390/320/430×844                                              |
| 独立增量             | 20/20                                                      | B05字体/手机标题、B09按钮/触控、B08未保存草稿、B12跨角色               |
| 旧UIR01业务浏览器    | 12通过+3旧label盒断言失败+1桌面手机菜单跳过；修复后单选4/4 | 手机radio实际44×44，视觉20；保留所有原因/确认/版本与取消无写入断言     |
| 全量兼容浏览器首轮   | 1613通过、16失败、1685跳过                                 | 失败属于短按钮28px、取消输入14px及一处旧唯一选择器；未把首轮记为通过   |
| 所有改动路由全部状态 | 339/339通过                                                | 12路由、113现存fixture/alias/initial状态、三宽；保留44px/16px/溢出守卫 |
| 骨架独立复查         | 1/2/3/4/5/12行均真实渲染                                   | 后续加载图重拍；最终全量干净轮已通过，见下节                           |
| 类型、格式、构建     | 已通过                                                     | 最终新增测试类型与格式已再次校验；构建原有大chunk提示不等于失败        |
| API/HTTPS真实集成    | 本机未执行                                                 | 无本机PG/TEST_DATABASE_URL，需必需CI的隔离PostgreSQL与真实HTTP门禁     |

原生核心与详情完整截图/源码指纹分别见 wechat-core、wechat-detail；独立后台截图、Figma引用与逐页差异见 independent。根命令日志保留于本轮scratch并按最终结果归档。未配置密钥、访问真实账号、执行生产Migration、部署或上传小程序。

## 冻结源码的最终完整回归

源码 `c37be94d3c01debd705360ff5a596f9bed5346b1`，独立回归代理只读复核结果。

```sh
PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npm run test:e2e -- --workers=2 --output=/workspace/scratch/62df5b551299/uir01-all-browser-clean
node scripts/check-mini-layout-evidence.mjs /workspace/scratch/62df5b551299/uir01-all-browser-clean
```

- 全量浏览器 **1629通过、0失败、1685跳过**（3314项，6.8分钟），`.last-run.json`为passed且failedTests为空。
- 1685跳过包含mobile原生重复矩阵1615项及70项环境门禁用例；门禁用例需对应四宽/独立浏览器套件或真实API CI证明，不能计作默认套件通过。
- 证据守卫退出0：75路由、538状态，320/390/430各538套，共1614份layout JSON与1614张top PNG；另1272张bottom、236张中间分段PNG、424份长页manifest。
- `npm run test:wechat`：1686通过、0失败、1 Windows环境跳过；`npm run format:check`与`npm run typecheck`最终轮退出0。
- 本节之后的纯证据文档提交未改产品源码；远端CI必须另绑定实际PR HEAD。真实API/HTTPS/PG尚不由本地结果替代。

## 首轮远端 CI 的窄修复

PR #66 初始 HEAD `a032cd4ac15801f1c8f43bcb51359dac1e082804` 的 [Application checks #287](https://github.com/xyq-dev/small-city-basketball/actions/runs/47085487590) 中，admin 的首次改密专项2项失败：普通账号测试仍查找旧首页标题“我的赛事”。该轮不能记为完整通过。

仅修改 `tests/e2e/first-password-change.spec.ts`：按实际项目的isMobile分别断言“今日工作”与“今天，把比赛安排好”，普通账号不显示强制改密、必须读取org资源、不得提交改密三项约束保留；读取断言等待实际异步请求，不增加重试或跳过测试。产品源码没有变动。

修复后实际执行 `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npx playwright test --config=playwright.first-password.config.ts --output=/workspace/scratch/62df5b551299/uir01-first-password-final`：桌面5项、手机5项全部通过（10/10，11秒）。该文件Prettier、tests tsconfig类型检查和diff检查均通过，独立契约审查者已确认未弱化断言。最终完整远端门禁必须重新绑定修复后的HEAD，不能沿用 #287 失败结果。

## U05 参赛读取与列表分页并发修复

自动复审在HEAD `81c842fb386736abc763995130b21ffda44ae117` 发现P2：报名读取未完成时点击加载更多球队，分页的ui.begin使旧报名token失效，成功/失败回复均被丢弃并留下永久加载。独立审查者已实际复现。该提交的CI #288即使部分作业成功，也不能绕过此发现；被修复版本取代的作业不算最终通过。

修复源码 `3dcb15979660309556a44879c524af08d2d20bb6`：仅U05的补充读改为独立generation与真实ui.guard/held；捕获org/team/viewer，刷新/授权变化推进generation，身份变化/卸载由session epoch拦截。成功与失败采用相同范围检查，分页不再孤立报名请求。未知结果导航锁、API、WXML/WXSS和资产未改。

新增16项延迟Promise回归：分页pending/success/failure与报名success/failure交叉，以及同队刷新、机构切换、身份变化、卸载、撤销授权后的旧成功/失败回复。使用真实ui.begin/guard/held/close和身份订阅；原有core测试只补helper stub，不删除断言。作者相关63项通过；独立审查者另外实际执行并发16+core10+detail-lifecycle4，30/30通过。root完整 `npm run test:wechat` 最终1702通过、0失败、1 Windows环境跳过（1703总项）；完整格式检查通过。

原截图和浏览器视觉基线仍对应上述相同WXML/WXSS、资产与页面数据，不能把旧截图source manifest冒称本次JS全文件哈希零差异；本次功能差异由独立延迟请求测试验证。最终PR HEAD须重新完整通过必需CI和复审。

## 最后三项 P2 补修与最终本地验证

受检源码 `338710a726e96c19ccf0aa119935f3d51367a423`，基于远端 `dab8294e6d889c1df776915eca2ce9163ef47993`。自动复审指出三处真实缺陷，均修复后重新验证；#289 属于修复前提交，不能充当最终版本通过证据。

- U04 同城“全部”：调用既有 clearOrigin 失效定位/逆地理/附近搜索的请求世代，保留提交中和结果待核对守卫。迟到成功/失败不能恢复距离筛选。
- B05 多场海报：快捷编辑、结构预览绑定所选 MatchEntry；新增“编辑场次”与“复制包含全部 N 场”说明，复制完整多场实际数据。删除所选场次回到首场，切单/多场模板保留对应数据。原模板渲染、CSS/资产和后端不变；字段增量与原静态稿差异已明确登记，8张新图独立看图通过。
- B01 工作台：排除行政取消，所有已有裁定不计待确认；弃权行保留真实记分入口并在手机直接显示“查看弃权裁定”，不伪造比分。服务端只对 SCHEDULED/READY 接受行政裁定，测试中 PENDING+裁定仅属 DTO 防御组合。

最终实际命令与结果：`npm run test --workspace @small-city-basketball/admin -- --run` **958/958**（最终手机文案后重跑）；`npm run test:wechat` **1708通过、0失败、1 Windows跳过**；`npm run format:check`、admin/tests 类型检查与 diff 检查通过。B05 新增四宽浏览器 **4/4**、B01 裁定入口四宽浏览器 **4/4**，使用 `/tmp/chromium`，合成API，非生产。独立契约复审实际执行58项通过，最终手机文案再跑7项属于其中子集，不重复累计。独立报告见 CONTRACT_REVIEW.md。

[B01 最终四宽截图清单](independent/b01-adjudication-provenance.json)与[B05 清单](independent/b05-multi-provenance.json)锁定新证据；root实看320px弃权入口，作者四宽验证可见且在viewport内。此前76项整合浏览器及1629项全量回归属于对应旧源码的历史证据；最终完整套件由新HEAD的CI重新执行，不拼接旧轮作为同HEAD通过。没有API、契约、依赖、数据库、WXML/WXSS或资产改动；没有生产部署、Migration执行或小程序上传。
