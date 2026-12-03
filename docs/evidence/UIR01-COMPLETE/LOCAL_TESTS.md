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
