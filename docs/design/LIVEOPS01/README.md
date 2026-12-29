# 赛事直播控制台 · 广告排期与曝光统计

本届主办方视频号与观众比分入口见 [LIVEWX01](../LIVEWX01/README.md)。

**LIVEOPS01　｜　v1.1　｜　2026-12-27　｜　电脑端设计交付**

[在 Figma 编辑主屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705) · [从导播台演示](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=551-18705&viewport=0%2C0%2C0.5&scaling=scale-down&content-scaling=fixed&starting-point-node-id=551%3A18705) · [全部画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=550-18885) · [组件与素材](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=550-18886) · [检查记录](../../handoffs/LIVEOPS01.md)

> **从哪里进入**　[比赛日工作台](../MATCHDAY01/README.md) 说明选场、记分、导播与广告的岗位分工。导播只读比分，修改分数须回到本场记分台。工作台联动属于设计范围。

四机位预选、手机扫码与换机请从 [LIVEOPS02](../LIVEOPS02/README.md) 进入。该版复用本页的广告、曝光和平台核验规则。

适用场景为手机提供球场画面，电脑通过 OBS 完成合成，抖音和微信视频号分别核验。导播可以在比赛中随时切回主机位。记分员继续在原记分台操作。沿用项目主画布「03 赛事管理 → 03.03 赛事直播控制台」，不新增文件或页面。

> 本次只交付设计和操作约定。示例场次、画面、品牌、上屏数据、OBS 和平台状态均为演示。现有 [P06-A 网页比分层](../../OBS_INTEGRATION.md)、[手机采集与云端分发](../MINI_PROGRAM_MULTIPLATFORM_LIVE.md)、[手机监播与观众看台](../LIVEUI01.md) 各自保留。电脑导播是一条可选路径，不改变小程序开播条件。外部平台同播授权、OBS 远控和输出回执、广告素材审核、报告导出均须独立实现及验证。

![导播台，比分、机位、广告、排期与双平台核验](console.webp)

## 现场操作

从本届赛事的比赛日选择场次，核对主客队、场馆和开播授权后进入电脑导播。切换比赛前先处理正在播出的会话。新场次不得沿用前一场的广告、记分授权、转推目标或未完成指令。

| 区域 | 交互约定 |
| --- | --- |
| 机位与场景 | 切换主机位、篮下机位、精彩回放和节间广告。当前节目源由输出确认后高亮。回放结束返回主机位，无可用片段时禁用。 |
| 比分与混音 | 时钟、节次和分数只读，显示开关只影响节目图层。分开控制解说和原声，切片前检查广告声轨，切回恢复先前增益。 |
| 广告控制 | 素材库只列本届与本场有权使用、已审核且在有效期的素材。角标与横幅可预览、上屏、轮播、撤下。撤下不结束直播。排期和统计分开进入。 |
| 双平台 | 抖音、视频号独立核验。连接不代表观众端已开播。单端失联只处理该端，重连后重新确认。目标端不允许某广告且共用节目流时阻止该广告播出。 |
| 结束直播 | 单独放在右上角，需要二次确认。停止排期，分别确认各路停播与录像状态。回执未知保留原记录并核对，禁止反复发送。 |

## 原型路径

| 场景 | 点击顺序 |
| --- | --- |
| 新增计划 | [01 现场导播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705) → 广告排期 → [02 广告排期](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=552-18848) → 新增排期 → [10 新增排期](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=555-19306) → 保存并启用 → [11 保存回执](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=555-19474) |
| 避免撞期 | [02 广告排期](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=552-18848) → 点击右侧「剩余时间」演示 09:30 → [03 排期冲突](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=552-19110) → 改用 08:00 → 保存排期 |
| 插播与撤下 | [01 现场导播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705) → 节间全屏 → [07 节间确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=554-19193) → 确认插播 15 秒 → [08 插播与撤下](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=554-19313) → 立即切回比赛 |
| 断线恢复 | [08 插播与撤下](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=554-19313) → 查看异常恢复流程 → [09 OBS 断连](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=554-19432) → 重新连接并核对 → [12 重连核对](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=555-19563) → 恢复后续排期 |
| 赞助商对账 | [01 现场导播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705) → [04 曝光统计](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=553-19063) → 选择小城市体育的[05 播放明细](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=553-19253) → [06 赞助商报告](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=553-19480) |

12 张画板按场景演示代表路径，切到节间画板表示已进入休息时段。跳转不修改业务数据，不执行直播、持久化、下载或发给赞助商。示例统计的时间切片独立于插播演练。交互连线索引见[验收记录](../../handoffs/LIVEOPS01.md)。

## 排期与播放

![排期编辑和场次时间轴](schedule.webp)

1. **绑定范围**。每条计划绑定机构、赛事届次、比赛、会话、赞助商、有效投放、素材版本、广告位和输出目标。投放合同的有效期只决定可用范围，不能直接当作现场排期。
2. **选择触发**。可按节次及剩余时间、节间事件或指定时间排期。指定时间保存时区与绝对时刻，界面以北京时间显示。全屏只允许在已确认的节间由导播确认。操作前在节目预览核对比分安全区，预览不出现在观众端。
3. **区分两个时钟**。比赛倒计时向下跨过阈值触发，暂停时不触发新轮次。按比赛时间排期时，开始间隔也按比赛时钟计算。已开始的广告按节目时间轴计算实际展示时长，比赛暂停不会无限延长。改表回拨不重复播放，向前校正跳过的计划不补播。
4. **冲突处理**。同一输出、同一广告位按左闭右开区间排他，全屏独占画面。保存时展开各轮并与其他生效计划比较，编辑时排除自身旧版本。示例第 4 节剩余 09:30 已占用 20 秒，改至 08:00，设置时长 15 秒、次数 2、开始间隔 60 秒，触发点为 08:00 与 07:00。保存前重新校验版本。跨时钟冲突在触发时再次检查，优先保障正常比赛。
5. **现场优先**。紧急切回比赛优先级最高，其次为人工控制、到点排期、普通轮播。人工撤下后禁止同一轮自动重新上屏。节间实际结束、主机位异常或授权失效时取消未开始的全屏插播。全屏播出时恢复比赛，立即撤下并恢复现场声画。
6. **失败保护**。素材过期、时钟失准或连接中断时冻结受影响的计划，不用静帧循环替代比赛。OBS 失联时提示现场人员先在 OBS 切回主机位。重新连接后核对场次、节目、两端画面与原指令结果，人工恢复未来排期。过期轮次标记跳过并记录原因，不能在恢复时集中补播。

## 曝光统计

![上屏次数、时长、待核对与观众数据](stats.webp)

**默认指标为节目输出中已确认的广告上屏次数。** 同一主节目分发到抖音和视频号，一轮只记一次。独立平台连接、操作点击、配置轮次、预览和重试都不能作为观众曝光依据。

| 指标 | 计入规则 | 缺失或异常 |
| --- | --- | --- |
| 上屏次数 | 一次独立展示有已核实的开始与结束、正的可见时长，且实际出现在节目输出，计 1 次。相同轮次的重复回执、断续心跳或推流重连不新增次数。 | 播放中不结算。开始、结束或可见性证据不全列为待核对。提交失败、完全遮挡及预览计 0。 |
| 累计可见时长 | 同一展示的有效区间先求并集，再扣除不可见时段。按素材和赞助商汇总。提前撤下按实际已证实时长计，并标为中断。 | 缺失结束回执禁止用计划时长补齐。多广告位同时展示时，素材时长之和可能超过直播时长。 |
| 观众曝光人次 | 仅在取得平台授权、广告级可验证指标和对应口径后，按来源分别列示统计周期与定义。 | 缺失显示「—」。不按在线人数乘上屏次数，不从直播间观看量换算，不把不同平台相加当成去重人数。 |
| 状态与核对 | 记录计划内、人工、轮播三类来源，保留开始、结束、来源时钟、是否中断与依据。核对后重新汇总原记录。 | 没有节目输出证据时可保留操作日志，禁止生成已确认展示。 |

**示例复算**　小城市体育 12 次 × 30 秒、石鼓运动社 4 次 × 20 秒、赛事合作伙伴 2 次 × 15 秒，合计 18 次、470 秒（07:50）。另有 1 条待核对、1 条展示中，均排除。总览按广告位、赞助商和时段筛选。分段查询按首次上屏时刻归属次数，时长按查询窗口裁剪并合并，避免边界重复。

### 赞助商报告

![只包含当前赞助商的阶段报告](report.webp)

报告锁定场次、单一赞助商、统计区间、截止时刻及时区。小城市体育例为 12 次、06:00，每节 4 次、02:00。比赛中标记阶段报告，结束后核对未决事件再生成终版。PDF 给出汇总与口径，CSV 提供该赞助商已确认的逐条记录。导出前在服务端重新核验范围，过滤其他赞助商、推流密钥、操作者和内部凭据，表格内容按纯文本安全导出。更正保留原版本与核对依据。未获授权不对外发送。

## 实施边界与数据约定

以下为拟议接口职责，未新增路由、表或迁移。实现前应对照 [API 合同](../../API_CONTRACTS.md) 和 [数据模型](../../DATA_MODEL.md)。

- **读写隔离**。记分台是比分和时钟唯一来源，导播无比赛写权限。节目监看读取 OBS Program，预览使用 Preview，图层显示、机位和声音控制使用独立授权。禁止在页面暴露 OBS 密码或第三方推流凭据。
- **排期版本**。读取本场计划、检查冲突、带版本保存、停用和恢复。并发修改需重新加载差异。每轮用稳定的会话、计划、轮次和广告位标识，回拨、刷新和重新连接后沿用原执行标识。编辑只改变未触发的轮次。
- **指令与回执**。一次手动操作生成一个稳定请求号，超时先读原结果。展示记录关联节目输出、会话、轮次或手动请求、素材版本和播放标识。开始与结束事件各自去重，乱序先暂存。以输出端可验证的时间轴为准，OBS 指令成功或仅浏览器源加载不能单独证明可见性。输出证据能力无法验证时，保持待核对。
- **权限与留痕**。机构、届次、场次及直播会话由服务端逐层核验，分离排期编辑、导播执行、核对和报告导出权限。失权立即停写。记录修改前后内容、操作时间与复核依据。统计结果不自动触发合同结算、扣款或退款。

## 交付标注与验收

桌面参考 1586 × 992。顶栏 66、底栏 42、预览容器 1018 × 562、右栏 534。节目图层按实际 16∶9 画布等比适配，不按外框拉伸。正文 Noto Sans SC 14–18，计分与时钟 Roboto Condensed Bold。卡片圆角 12、控件 8，主要操作高度 44–52。暗底 `#07111D`、面板 `#111F2F`、强调 `#FF842D`、正常 `#4EE6A2`、危险 `#FF575B`，状态均配文字。窄屏优先保留主机位与紧急撤下，排期编辑改抽屉。

[节目图层](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18739) · [比分条](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18511) · [机位](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18675) · [混音](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18600) · [双平台](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18532) · [排期清单](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=552-18722) · [反馈状态](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=556-19469)

| 实施后必验场景 | 预期 |
| --- | --- |
| 同一场次、相同数据和相同尺寸截图 | 核实字号、间距、比分、横幅安全区、角标与真实观众端画面。定义最小可用窗口，验证 1366 × 768 和 1920 × 1080。 |
| 暂停、回拨、跨节、跨日、并发修改 | 同一轮只触发一次。失效素材不播。冲突不能覆盖原计划。 |
| 全屏中比赛恢复、OBS 掉线、单端异常 | 立即回到现场或明确提示本机接管。未确认前不自动恢复排期，不改变记分。 |
| 重复、乱序、缺失回执，提前撤下 | 按播放标识去重，未证实不入账。同一节目双平台同播只计一次。 |
| 无数据、未登录、只读、跨机构和越权导出 | 空态与未获取数据能区分，服务端拒绝越权，无法导出其他赞助商。 |
| 报告与明细 | 示例合计 18 次、07:50，所选单家 12 次、06:00，观众数据留空值。导出和改版均可追溯。 |
