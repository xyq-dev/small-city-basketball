# PM01 个人参考分与搭档交接

## 上下文

2026-12-15 20:14 Asia/Shanghai。Codex ratings 分工交给 root 集成。工作树 `/workspace/scratch/478695902abd/ratings`，origin 为 `xyq-dev/small-city-basketball`，detached HEAD 与基线相同，均为 `e390f89cd80f3bd356ae4024068b71d1b87aea09`。开始时无受跟踪改动。依赖链接 `node_modules` 不提交。此记录只代表本工作树的 LOCAL_ONLY 状态。

## 本次完成

- `apps/api/src/player-booking/performance-service.ts` 提取 C07 双向授权查询，保留原公开接口样本上限。市场每次查 20 个档案，每人取最近 20 条已到开赛时间的终场候选记录，逐条核验当前独立确认、冻结名单及完整归属。剔除无效、纯球队、未完全归属和行政裁定记录，保留真实零得分。
- `apps/api/src/player-booking/value.ts` 提供 `PlayerValueService.workspace(cookie)`。已登录用户每小时最多 120 次。一次可重复读快照内统计目录最近更新的 200 个已审核、账号有效档案。仅返回浏览者本人 ID、档案 ID、统计量及前 100 对搭档，不返回队伍和比赛标识、证明材料、评论正文、交易金额或私人报价。
- 球队评价沿用预约详情的治理链路。仅取已完成场次、实际下单人面向对应球员、审核发布仍有效的 1–5 星。未结工单及其各级申诉涉及的场次暂时剔除。停用机构或停用买方的记录也剔除。保留已有审核与撤回，未增加写入口。
- `apps/api/src/player-booking/value.test.ts` 和 `apps/api/test/market-value.integration.test.ts` 覆盖样本不足、权重封顶、涨幅、搭档、未登录、越权、未完成、并发重复、审核、调查、再申诉、撤回和档案停用。

## 参考分口径

至少 3 场有效个人记录和 3 场已到结束时间的已接服务才出分，否则等级与分数均为空。服务分母仅含已接受、已到场和已完成状态，完成率只表示完单确认占比，未完单不作违约认定。

| 指标     | 权重 | 取值                                   |
| -------- | ---: | -------------------------------------- |
| 个人表现 |   35 | 有效记录场均得分，30 分封顶            |
| 赛事水平 |   20 | 当前没有可信的赛事分级，暂不纳入       |
| 服务履约 |   25 | 完成场次除以已结束且符合条件的已接场次 |
| 球队评价 |   15 | 至少 3 条有效评价，均分除以 5          |
| 近期活跃 |    5 | 最近 30 天完单场次，5 场封顶           |

各项按可用权重之和归一化为百分分数并四舍五入。覆盖权重 `coverage` 当前最多 80。等级 2–5 的最低分依次为 40、60、75、90。无可靠历史报价时只展示得分变化，近 3 场记录场均得分对比此前 3 场，不足 6 场或基期为零时为空。搭档统计双方均有授权、同一场同队的有效个人记录次数，可能包含零分名单项，不能据此认定实际一起上场或一起成交。

## 验证证据

在上述工作树的 `apps/api` 下完成 `tsc --noEmit --pretty false`。新增及变更的 4 个 TypeScript 文件通过 Prettier。执行 `git diff --check` 通过。

隔离 PostgreSQL 18.6、合成账号、基线迁移至 057，使用临时库运行以下命令。4 个文件共 36 项通过，含 PM01 新增 5 项及 C07 回归 31 项。测试后已停止本地数据库。此子任务没有编写迁移。

```sh
vitest run src/player-booking/value.test.ts src/player-booking/performance-domain.test.ts test/market-value.integration.test.ts test/player-performance.integration.test.ts
```

## 遗留与同步

集成人应先核对上述 4 个文件和本记录，挂载 `GET /v1/player-bookings/market/values`，以整合后的迁移和客户端重测。评分类别缺项、统计分母和榜单限量应在设计说明中披露。本工作树未执行完整整合、远端 CI 或真机验证。按分工未提交、推送、打包、合入或部署，未接触任何生产库和真实付费服务。PR、main 与远端分支状态以集成人后续独立核验为准。

## 追加分工 · 固定搭档套餐

2026-12-15 20:19 Asia/Shanghai。集成人追加授权后，在同一工作树完成 `apps/api/migrations/060_market_packs.sql`、`apps/api/src/player-booking/packs.ts`、`apps/api/test/market-packs.integration.test.ts`。本次新增一张 `player_market_packs` 表、约束和守卫触发器。恢复隔离可将 OPEN 或 ACTIVE 记录原成员快照不变地撤销，版本加一。权限与恢复清单交给 runtime 集成。

`PlayerPackService.workspace` 和 `command` 对应 `/v1/player-bookings/market/packs` 的 GET 和 POST。套餐包含 2–5 名持有效审核档案的不同球员，发起人须在内且只确认自己。每人价为正整数分且不超过本人当前挂牌价。发起人最多同时保有 10 个有效套餐，同一组合同时只允许一个。创建和同意共用每人每小时 40 次限额，撤销和幂等重试不计入该限额。发起和确认使用事务、标准预约幂等键、组合锁、档案锁或套餐行锁及版本比较，接受只生效于对应球员。每次有效操作写入审计记录。

待确认套餐只向参与人展示，所有人同意后才在登录用户目录公开，返回上限 200 条，优先本人参与的套餐。档案版本、审核或账号有效性变化时隐藏失效记录。任何参与人均可撤销，包括档案变更后凭已有套餐 ID 与版本撤销。套餐只提供组合报价，不能代表球员同意某次比赛，不预订档期或创建支付。

使用隔离临时副本补齐集成工作树的 058、059，连同 060 在全新 PostgreSQL 18.6 测试库实际执行。恢复临时副本中的微信共享模块和依赖路径后，`vitest run test/market-packs.integration.test.ts test/market-value.integration.test.ts src/player-booking/value.test.ts` 共 6 项通过。覆盖 2、3、5 人组合、金额和人数校验、越权、确认竞态、重复创建、版本变化、组合撤销、同时持有上限及 SQL 拦截非法修改。API 类型检查与格式检查通过。没有生产迁移或部署。集成人下一步应核验最终集成树、路由、恢复权限及远端验证。
