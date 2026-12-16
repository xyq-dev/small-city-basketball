# PM02 界面、状态与契约

2026-12-16 Asia/Shanghai。主尺寸 390×844，同一自动布局可收到 320 与 430。页面底 F3F6FA，藏青 102A45，正文 142B44，绿色 007A70，强调 E65B22。字体沿用本文件已有的 Noto Sans SC。主按钮高 48，次按钮高 44。金额两位小数。

订阅的 Simple Design System 按钮和背景色不是这套藏青、橙色体系，因此没有导入。PM02 使用本文件里的可编辑文字、自动布局和双色圆形图标，不是整张效果图。

## Figma

画布「小城市篮球 · 微信 V2」。区域 [PM02 · 球员市场二期](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6389)（`299:6389`）。

| 界面 | 节点 |
| --- | --- |
| 球员市场 390 | [299:6392](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6392) |
| 球员市场 320 / 430 | [299:6839](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6839) · [299:6874](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6874) |
| 组合出价 | [299:6427](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6427) |
| 预约进度 | [299:6463](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6463) |
| 赛事邀请 | [299:6492](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6492) |
| 报名进度 | [299:6528](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6528) |
| 核对预约 | [299:6563](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6563) |
| 我的出场 | [299:6599](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6599) |
| 确认完成 | [299:6627](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6627) |
| 出场评价 | [299:6654](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6654) |
| 状态条 | [299:6684](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=299-6684) |

状态条包含加载、空白、错误、登录失效、无权限、冲突、成功和弱网重试。选中与待审核写在球员市场和报名进度里。PM01 及其他业务页未替换。

小程序实现继续用 `pages/market`、`pages/market-board`，并增加 `market-progress`、`roster-progress`、`my-appearance`、`confirm-complete`、`appearance-review`。对照图在 [Chromium 预览](../../evidence/PM02/README.md)，不是微信真机。

## 状态

协商中的报价不占档、不扣费。正式预约沿用原档期冲突。一人取消只改自己的出场记录。

| 阶段 | 含义 | 不能当成 |
| --- | --- | --- |
| 同意报价 | 双方接受这一场的服务费 | 正式预约或到场 |
| 正式预约 | 领队确认费用后生成预约单 | 球员已接单 |
| 球员接单 | 本人接受这张出场 | 已到场 |
| 本人到场 | 仅出场球员在报到前 30 分钟到结束后 24 小时内声明 | 定位核验或领队代点 |
| 履约完成 | 领队在到场且结束后逐人确认 | 整单自动完成 |
| 评价 | 完成后 1–5 分，公开须单独同意 | 代替争议处理 |
| 争议 | 完成后 24 小时内，买方或球员可提出 | 超时后补提 |

自由约球不写赛事、不进正式名单。赛事邀请把 `purpose=EVENT`、`eventId`、可选 `matchId` 放进不可变的 `terms`。没有 `purpose` 的历史订单仍按自由约球处理。

## 赛事资格

预览写入只可插入的 `player_market_eligibility_checks`。转预约重新计算哈希，演员、赛事、球队、场次或名单变化则整笔回滚。自由约球忽略资格快照。

阻断原因包括：未绑定球队、同届跨队、重复报名、未申请、待审、资料未交、已退回、领队未核定身份、外援上限未设置或已满、本土规则未说明、缺少本土审核、本届名单未锁定、只有意向、比赛取消或延期、场次不属于本队、时间地点与赛程不一致、不在这场冻结名单。每条带下一步，不能转预约。

外援名额在提交、核定外援和锁定时用事务咨询锁。草稿不占名额。并发抢最后一个名额时只有一笔成功。跨队申请在同一届用户锁下拒绝。

## 数据与接口

迁移 `063_player_market_phase2.sql`：

- `event_roster_rules.local_policy`：空、`NOT_REQUIRED` 或 `REQUIRED`。空不能把普通队员当本土。
- `event_lineup_constraints`：场上外援上限和本土下限，合计不超过 5。
- `roster_local_qualifications`：审核人不能是球员本人；同时只有一条有效通过记录。
- `player_market_eligibility_checks`：快照与 sha256。触发器拒绝更新和删除。
- `player_market_deals.terms` 增加 purpose 检查。旧行 purpose 为空仍合法。

新接口：

- `GET /v1/player-bookings/market/events?orgId&teamId`
- `GET /v1/player-bookings/market/matches?orgId&teamId&eventId`
- `POST /v1/player-bookings/market/eligibility-preview`
- `POST /v1/orgs/:org/events/:event/lineup-constraint`
- `POST /v1/orgs/:org/teams/:team/events/:event/roster-entries/:entry/local-qualification`

创建市场订单增加 `purpose`、`eventId`、`matchId`。赛事转预约必须带通过核对的 `eligibilityCheckId`。运行时权限清单已登记新表、`local_policy` 和 `pm02_eligibility_guard()`。

## 费用示例

服务费 180.00 与 320.00、交通食宿 0.00 时，平台费 50.00，合计 550.00。按分计算为 18000、32000、5000、55000。单笔仍受 8000 分上限约束。
