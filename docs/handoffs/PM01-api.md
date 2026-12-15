# PM01 议价服务
2026-12-15 Asia/Shanghai。marketapi 独立 checkout /workspace/scratch/478695902abd/marketapi，xyq-dev/small-city-basketball e390f89 detached，工作区只有运行依赖链接。任务与授权见 PM01。负责 058、球员市场服务、契约、测试，root 负责整合、发布 Git 变更。无生产部署、迁移或付费授权。

## 服务与契约

- 058_player_market.sql 仅新增 player_market_deals、约束、索引与保护触发器。原 booking_operations 记录幂等回执，原 audit_logs 保存操作回执引用。无额外资金账本。
- 路径相对 /v1/player-bookings/market。GET 为登录用户读取，POST /commands 执行 CREATE（领队公开招募或按人定向出价）、BID（球员申请或还价）、ACCEPT、DECLINE、CANCEL、PREVIEW、BOOK。详见 packages/contracts/player-market.d.ts。
- 支持同一时间地点 1–5 席，含重复位置。限成年本人已审核档案申请，领队与机构管理者按球队授权发起，逐席分别同意。公开条目只在到期前向登录者显示，定向价和已结束记录仅发起人及相关球员本人可见。非发起人不可见其他人的身份与报价，定向邀请的总预算也仅发起人可见。列表上限 200 项。本人发起和本人参与各分进行中、已结束，另含其他公开招募。各组按更新时间倒序交错分配名额，空余名额由其他组补齐。每位发起人最多同时 40 个进行中需求，每份至多 64 份报价。球员报价、领队还价确认均为意向，尚未占档。
- 预算含交通、食宿及服务费。议价阶段按独立单计算预算上界。领队可选全部或部分转单，报到后不可继续。费率或档案发生变更须重新核对，不沿用失效同意。PREVIEW 按单笔订单封顶 80 元、分摊给各席，跨订单不抵扣。已启用收款时暂不支持多人触发封顶优惠的组合。BOOK 在同一数据库事务重核条款、金额、预算、权限、档期及收费同意后创建唯一原预约。转单后按原预约各人实际平台费分摊展示。仍须走原预约逐人接单，预约不自动完成报名、资格审核或付款。
- 验证树 /tmp/pm01-marketapi-verify 取同基线的 root 控制器、pricing 与 ratings 的工作区代码，tsc --noEmit -p apps/api/tsconfig.json 通过。独立 loopback PostgreSQL 18.6 从空库执行迁移到 060，vitest run test/player-market.integration.test.ts src/player-booking/market-domain.test.ts 21/21（5 个真实 HTTP/PG 场景与 16 项领域用例）。覆盖档期、授权及撤销、越权、私有出价、超预算、双方还价、幂等并发、无效预览、同场独立封顶与 615 条合成记录的列表竞争。未接触真实支付或生产数据。初次临时测试树缺共享微信模块及跨沙箱连接失败，补齐依赖并改用同一沙箱临时库后通过。远端 CI 与最终集成由 root 复核。未提交推送、未部署、未执行生产迁移。
