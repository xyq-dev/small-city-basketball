# PM01 验收证据

2026-12-15 Asia/Shanghai · [设计与交互](../../design/PM01/README.md) · [交接](../../handoffs/PM01.md)

## 本地检查

- npm run format:check、npm run typecheck、npm run build 和 git diff --check 通过。npm test 通过，Admin 985、API 1,572、小程序与配套工具 1,807（2 项平台跳过）、初始化 CLI 12、存储设置 11（1 项平台跳过）。市场和协商页面行为用例单独复核 33/33。
- 真实 PostgreSQL 18.6 上执行 058–060 后，player-market、market-pricing、market-value、market-packs、player-booking、player-performance、e04-trade 7 个文件 70/70。P07 市场恢复用例单独在明确配置角色的隔离库通过。首轮混跑误将 P07 放入普通测试库，且测试账号依赖空库初始化。现已分库，市场夹具按原预约测试方式创建独立合成身份，经真实登录取得会话，未改变产品初始化逻辑。
- [恢复记录](../../handoffs/PM01-runtime.md)包含独立角色、57→60 升级、重复执行、旧订单保护、全表指纹、真实重启和独立克隆隔离验证。P07 与就绪的 33 项及打包 29 项与上述检查有重叠，不相加。模板克隆仅验证恢复后的隔离逻辑。本地未执行归档文件还原。
- 复审修正了撤销前单占用另一单优惠额度、私邀总预算可见、工作台记录挤出、转单回执被列表截断、未公开草稿截图和搭档超出目录后无法撤销等问题。收费优惠的限制见[定价规则](../../handoffs/PM01-pricing.md)。
- 实际远端检查和合并记录以本提交所对应的 GitHub PR 为准。上述检查仅使用合成数据，未执行正式迁移、部署、实际微信和短信调用、商户收款或小程序上传提审。

## 兼容预览

项目 Playwright 的 tests/e2e/mini-program.spec.ts 在 desktop Chromium 三宽下筛选 market-board、pm01、initial-market、initial-home、wxicon04-home 和 ui006-home，48/48。首次用例缺少合成标识，已在夹具补齐后原样复测。下面 12 种状态使用原生 WXML、WXSS、页面初值和合成夹具渲染，36 张预览核对关键文案且无横向溢出，见[视口记录](preview-metrics.json)。

与 390 × 844 设计稿对照，实际表单含日期选择、收费说明、授权和撤回控件，可纵向滚动，详情增加样本与档期。兼容预览保留模拟状态栏，不复刻微信系统胶囊。未使用微信开发者工具或真机，真实分享、弱网及软键盘等仍须发布前验证。

| 状态 | 320 | 390 | 430 |
| --- | --- | --- | --- |
| 球员市场 | [320](pm01-market-320.png) | [390](pm01-market-390.png) | [430](pm01-market-430.png) |
| 球员名片 | [320](pm01-detail-320.png) | [390](pm01-detail-390.png) | [430](pm01-detail-430.png) |
| 综合榜 | [320](pm01-rank-320.png) | [390](pm01-rank-390.png) | [430](pm01-rank-430.png) |
| 套餐列表 | [320](pm01-packs-320.png) | [390](pm01-packs-390.png) | [430](pm01-packs-430.png) |
| 发起套餐 | [320](pm01-pack-edit-320.png) | [390](pm01-pack-edit-390.png) | [430](pm01-pack-edit-430.png) |
| 找比赛 | [320](market-board-jobs-320.png) | [390](market-board-jobs-390.png) | [430](market-board-jobs-430.png) |
| 发布招募 | [320](market-board-publish-320.png) | [390](market-board-publish-390.png) | [430](market-board-publish-430.png) |
| 组合出价 | [320](market-board-offer-320.png) | [390](market-board-offer-390.png) | [430](market-board-offer-430.png) |
| 本人报名 | [320](market-board-bid-320.png) | [390](market-board-bid-390.png) | [430](market-board-bid-430.png) |
| 我的协商 | [320](market-board-inbox-320.png) | [390](market-board-inbox-390.png) | [430](market-board-inbox-430.png) |
| 收款预览 | [320](market-board-preview-320.png) | [390](market-board-preview-390.png) | [430](market-board-preview-430.png) |
| 招募海报 | [320](market-board-poster-320.png) | [390](market-board-poster-390.png) | [430](market-board-poster-430.png) |
