# AI 赛事管家 · 赛程表发布

[主画布与可编辑组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=740-73960) · [后台原型](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90-2&node-id=741-73960&starting-point-node-id=741%3A73960) · [微信原型](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90-2&node-id=742-74293&starting-point-node-id=742%3A74293)

版本 2438810000873038011。沿用「小城市篮球」主画布的深蓝、橙色主操作、绿色确认和琥珀色风险提示。Figma 使用 Noto Sans SC，开发端沿用平台字体与现有图标。15 个主组件、59 个实例，文字和表格均可编辑。

## 主办方怎么操作

1. 进入本届赛事。使用分组接淘汰赛制，配置好有效场地、报名规则和积分规则。请主办方自己发布积分规则，系统不代为确定或锁定。需要新增球队时先开放报名。
2. 打开「AI 赛事管家」。电脑拖入本地 Excel 或 CSV，手机从微信聊天选文件。可先下载模板。首版模板为 32 队、A–H 组、48 场小组赛和 8 场交叉附加赛。工作表需置于首个可见标签页，单文件上限 512 KiB。
3. 对照原表查看主客队、时间、分组及组内名次。普通表头直接按规则读取，确有陌生列名才向已配置的模型请求列映射，界面标明来源。年月日存在矛盾时先核对原值与建议值。系统无法唯一确定日期时要求补全表格。原表只有月日且能唯一定位到赛期时，按赛期补全年份。
4. 确认场地和公开目录地区。服务器检查完整性、重复和占用。可以在页面调整日期、钟点和场地，无法判定的队名或组别请修正原文件再上传。任何影响发布内容的变更均需重新检查。
5. 优先处理冲突，再核对短间隔。仅间隔 55 分钟的两场保留原定时间需主办方主动勾选。实际开赛仍受记分台和场地约束。发布前列明本届新增与复用队数、免登录可见范围和列入公开目录的结果。
6. 选择「一键确认发布 56 场」。微信端再核对系统确认框。成功后进入公开赛程核对。重复进入已公告赛事只提供查看。超时先回查本届公告状态。需要变更时走现有公告撤下流程。

## 管理后台

入口为赛事内导航，路由 `/events/:eventId/steward`。桌面基准 1440 × 900。左侧为本届导航，顶部保留赛事切换。上传和识别为双栏，核对页左侧筛选表格，右侧集中展示风险。底部动作区跟随当前步骤。小屏改为纵向。导入记录和暂存草稿只在当前登录工作区的本届内存保留，刷新或退出会清除。

[上传识别](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=741-73960) · [核对发布](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=741-74084)

![管理后台合成样例，日期与场地核对](recognized-1440.png)
![管理后台合成样例，双赛短间隔确认](confirm-1440.png)

## 微信小程序

本届赛事工作台进入原生主办方分包 `pages/organizer/import?steward=1`，同时传入本届 orgId 和 eventId。普通观众不展示 AI 操作。沿用原有导入页其他模式。微信设计基准 390 × 844，窄屏和大字场景保留纵向滚动区域和底部安全区。

| [选表](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=742-74293) | [识别与冲突](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=742-74344) | [发布前复核](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=742-74395) |
| --- | --- | --- |
| ![选表](390-1-upload.png) | ![检查](390-2-review.png) | ![确认](390-3-publish.png) |

以上是合成示例，截图中的对阵不能用于正式比赛。后台截图在 Chromium 中用合成工作簿展示，微信图片来自 WXML/WXSS 兼容预览。手机示例展示 AI 辅助状态，实际渔网杯表头匹配规则，来源显示规则识别。

## 状态与边界

[补充核对](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=743-74525) · [异常状态](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=742-74751) · [组件区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=740-73961)

- 空状态可拿模板。读取期间禁用重复操作。未知格式或接口失败说明原因。切换账号、机构、赛事后不得显示上一届预览，过期响应不得更新新页面。
- 公告公开 48 场和 8 个待定名次，观众无需登录。无名单可先公告赛程。正式记分继续要求全部资格审核、冻结及正式发布。
- [接口](../../API_CONTRACTS.md) · [数据边界](../../DATA_MODEL.md) · [验收与交接](../../handoffs/AISTEWARD01.md)
