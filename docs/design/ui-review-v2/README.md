# UIR01 V2.1 设计修订（待用户审核）

状态：**设计修订完成，待用户审核**。本目录只描述 V2 / V2.1 设计稿与文档，不表示产品功能已完成，也不表示已接通业务接口。

Figma V2 页面：[V2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=13-2)

本轮对照代码基线为当前 **main `d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`**（2026-12-03 12:29 Asia/Shanghai，docs(auth): close AUTH02…）。`428ca59fcd53334c0e3aa4fa6c9faaf08934f077` 是此前核验过的 main，**不是当前最新 main**。下列合同文件在这两个 SHA 之间没有变化：`apps/wechat/pages/home/index.js|wxml`、`pages/teams/index.js`、`pages/public-archive/index.js`、`pages/team/index.js`、`utils/local-services.js`、`pages/local-bookings/index.js`、`pages/local-manage/index.js`、`apps/api/src/registration-service.ts`、`registration-validation.ts`、`local-services-service.ts`。main 相对 `428ca59f` 的 61 个改动文件集中在 AUTH02 / 密码策略与文档，不改变本轮入口、取消、权限和关闭合同。

F01–F12、入口合并和功能去留仍是 **待用户决定**。未画到的入口不等于可以删代码。

## 修订验收记录

| 问题 | 修改 | 证据 | 剩余限制 |
| --- | --- | --- | --- |
| 1. U07 把「赛事招募」指向 `pages/watch`、「球队档案」指向 `pages/teams` | 按首页现有入口改文案：招募→`recruitment`，球队档案→`public-archive?kind=TEAM`，我的球队→需登录的 `pages/teams`。八项入口都保留。入口合并仍待用户决定。该偏差继承自 V1 文案，本轮未改写 V1。 | 画板 `15:5`；审核图 `review-images/V2-U07-全部服务-15-5.png`；`home/index.wxml` 快捷入口与 `openTeamData()` | 同城服务条目仍带「待确认」标签，表示与底栏同城是否合并待决定，不是路线写错。图片视频、找球员详情仍未另画。代码路径已移到画板外 `30:537`，页面列表只保留业务去向。 |
| 2. U08 将取消禁用并写「规则待决定」 | 恢复可取消（已确认）与不可取消（已到场）两种情况；补齐取消影响确认（空/已填写示例）、提交中、已取消、版本冲突、结果待核对。原因必填 4–500 字。不虚构付款、退款或通知完成。 | `15:243`、`29:2`、`29:19`、`29:36`、`29:53`、`29:70`、`29:87`、`29:104`；`local-services.js` `booking()` 与 `local-bookings/index.js` `command()` | 静态稿不能输入文本，用「已填写示例」模拟；空状态按钮禁用且无提交跳转。 |
| 3. U09「仅领队可管理」过窄 | 管理按钮改为由 `capabilities.canManage` 决定；示例身份标注为示例；无权限文案改为「当前身份无管理权限」。长期成员与本届快照分开；访客/球员示例不公开他人联系方式。 | `15:630`、`15:707`、`15:778`、`15:892`；`registration-service.ts` `teamDto` / `leader()`；`team/index.js` | 服务端 `teamDto` 对 `canManage=false` 直接 `notFound()`，无权者可能先看到读取失败而不是管理页。设计仍保留无权限状态。页面内已改为「当前账号有管理权限（示例）」/「当前身份无管理权限」；`canManage` 合同只写在画板外审核说明 `30:537`。 |
| 4. B09 有「通过选中报名」却无选择控件；B11 空原因仍可跳转提交 | B09 改为**现有单条审核**：可见选中/未选中、按钮写明作用对象、补报名明细。批量通过明确标为提案，不是现有能力。B11 拆出空原因未确认、已填未确认、已填且已确认、提交中、结果待核对；未满足条件时确认按钮禁用且无提交跳转。 | `16:656`、`30:364`、`30:398`、`16:1226`、`30:432`；`17:1158`、`30:474`、`30:495`、`30:516`、`17:1215`；`commandEntry` 与 `closeSlot` | 报名明细为桌面稿；手机「查看明细」进入同一桌面明细。待审行已有可见单选控件：选中控件在未选中/已选中之间切换，查看明细进入 `30:398`。B10「已解除」已在实例上改为绿色，未改 V2/Conflict Row 主组件。 |
| 5. 26 条连线从未回放 | 已补关键同页连线（现约 52 条结构连线）。关闭按钮已有真实原型动作。 | 见下方原型表 | **实际点击回放未执行**：当前 Figma MCP / Plugin API 不能进入原型播放器点击并观察转场。下表是反应结构检查，不能写成「交互验收通过」。 |

## 关键画板

用户端及手机后台主尺寸 390×844，桌面 1440×900。

| 名称 | 节点 | 链接 |
| --- | --- | --- |
| V2 页面 | `13:2` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=13-2 |
| V2 组件区 | `14:2` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=14-2 |
| V2.1 审核说明（画板外） | `30:537` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-537 |
| U07 全部服务 | `15:5` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=15-5 |
| U08 预约详情（可取消） | `15:243` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=15-243 |
| U08 不可取消 | `29:2` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=29-2 |
| U08 取消影响确认 / 未满足条件 | `29:19` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=29-19 |
| U08 取消影响确认 / 已填写并确认 | `29:36` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=29-36 |
| U08 取消预约 / 提交中 | `29:53` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=29-53 |
| U08 取消预约 / 已取消 | `29:70` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=29-70 |
| U08 取消预约 / 版本冲突 | `29:87` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=29-87 |
| U08 取消预约 / 结果待核对 | `29:104` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=29-104 |
| U09 领队示例 | `15:630` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=15-630 |
| U09 球员示例 | `15:707` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=15-707 |
| U09 访客示例 | `15:778` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=15-778 |
| U09 无权限 | `15:892` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=15-892 |
| B09 已选中（桌面） | `16:656` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=16-656 |
| B09 未选中（桌面） | `30:364` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-364 |
| B09 报名明细 / 石鼓青锋 | `30:398` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-398 |
| B09 已选中（手机） | `16:1226` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=16-1226 |
| B09 未选中（手机） | `30:432` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-432 |
| B10 正式排赛冲突 | `17:955` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=17-955 |
| B10 冲突已解除可发布 | `30:450` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-450 |
| B10 发布确认 | `17:1029` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=17-1029 |
| B11 空原因未确认 | `17:1158` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=17-1158 |
| B11 原因已填未确认 | `30:474` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-474 |
| B11 已填写且已确认 | `30:495` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-495 |
| B11 提交中 | `30:516` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=30-516 |
| B11 结果待核对 | `17:1215` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=17-1215 |
| B12 菜单抽屉 | `18:1154` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=18-1154 |
| S01a 320 适配 | `18:1268` | https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=18-1268 |

加载、读取错误、未登录等既有状态画板仍在 V2 页，节点未改。

## 代码合同摘要

### U07 入口（`apps/wechat/pages/home`）

`index.wxml` 八项快捷入口与当前实现：

1. 看赛事 → `openEvents()` → `ui.open('watch')` → `pages/watch`
2. 赛事招募 → `go` / `data-page="recruitment"` → `pages/recruitment`
3. 球队档案 → `openTeamData()` → `ui.open('public-archive', { kind: 'TEAM' })`
4. 图片视频 → `pages/media`
5. 找球员 → `ui.open('players')`
6. 我的球队 → `pages/teams`（`teams/index.js` 经 `ui.session` 要求登录，列出当前机构/本人球队，不能替代公开档案）
7. 找球场 → `localServices.open('local', { kind: 'COURT' })`
8. 同城服务 → `localServices.open('local')`

V2 旧映射把招募写成赛事列表「报名中」筛选、把球队档案写成球队页「找球队」，与 V1 功能说明中的归并候选一致。那是设计归并方案，不是当前代码。本轮只修正 V2，不改写 V1 历史说明。

### U08 取消（`utils/local-services.js` + `pages/local-bookings/index.js`）

`booking()`：仅当 `status ∈ {HELD, REQUESTED, CONFIRMED}` 时加入 `CANCEL` /「取消预约」。其他状态（已到场、已交付、已完成、已拒绝、已取消、已过期、争议中）不可取消。`paymentStatus` 必须为 `NOT_ENABLED`。

`command()`：所有命令（含取消）的 `reason` 经 `ls.text(..., '履约或改期说明', 4, 500)`，即 **4–500 字必填**；`expectedVersion` 必带。取消确认文案：「取消会释放未履约占用，并取消关联球队约赛。」不确定结果须用同一 `commandId` 查回执或重试原操作，不得新建第二笔请求。

### U09 管理权限（`registration-service.ts` + `pages/team/index.js`）

`teamDto`：`canInvite = admin(ctx)`（机构管理员）；`canManage = canInvite || leader(...)`。`leader` 检查 `team_access_grants` 中该用户对该队的 `ACTIVE` 授权，不是「领队」名称。`canManage=false` 时服务端 `throw notFound()`。客户端管理操作均判断 `team.capabilities.canManage`。

### B09 报名审核

`commandEntry` 针对**单条** `entry id`，没有批量通过 API。

- `APPROVE`：仅 `SUBMITTED`，且材料已齐；理由可选
- `REQUEST_CHANGES`：`SUBMITTED` 或 `APPROVED`；理由 **1–500 必填**
- `REJECT`：`SUBMITTED` 或 `CHANGES_REQUESTED`；理由 **1–500 必填**
- 审核人须独立：不能是该队授权者，也不能是本次提交人；赛事未冻结；`event.canReview`

设计因此采用单条选中 + 作用对象写在按钮上。批量通过仅作为提案标注。

### B11 关闭时段（`local-services-service.ts#closeSlot` + `local-manage/index.js#closeSlot`）

原因必填 `text(reason, 4, 500)`。关闭后将 `HELD/REQUESTED/CONFIRMED` 预约改为已取消并释放占用，将关联 `OPEN/CONFIRMED` 约赛取消。若已有 `ARRIVED/DELIVERED/DISPUTED`，返回「已有履约或争议记录，请按争议处理，不自动取消」。不能重新开启旧档期。不确定结果按同一 `commandId` 核对。不涉及退款或通知完成。

## 原型：结构检查（不是实际回放）

环境限制：Figma MCP / Plugin API 无法打开原型播放器、点击热区并观察转场。下列「实测」是读取节点 `reactions` 的目的画板，**结果一律为：结构已接通 / 实际回放未执行**。

| 路径 | 起点 | 操作 | 预期 | 结构实测 | 结果 |
| --- | --- | --- | --- | --- | --- |
| B09 手机打开菜单 | `16:1226` 菜单 `16:1228` | 点击菜单 | `18:1154` | → `18:1154` | 结构已接通，未回放 |
| 关闭菜单回到原页 | `18:1154` 关闭 `18:1158` | 点击关闭 | `16:1226` | → `16:1226` | 结构已接通，未回放 |
| 无权限抽屉关闭 | `18:1196` 关闭 `22:1377` | 点击关闭 | `16:1226` | → `16:1226` | 结构已接通，未回放 |
| 报名未选中→选中 | `30:364` 石鼓青锋选择控件 `36:2000` | 点选控件 | `16:656` | → `16:656` | 结构已接通，未回放；查看明细 `I30:390;2:166` 另接到明细，不是选中路径 |
| 选中→明细 | `16:656` 查看明细 `I16:723;2:166` | 查看明细 | `30:398` | → `30:398` | 结构已接通，未回放 |
| 明细返回 | `30:398` 返回审核列表 `30:407` | 返回 | `16:656` | → `16:656` | 结构已接通，未回放 |
| 取消选择 | `16:656` 已选中选择控件 `36:1990` | 再次点选控件 | `30:364` | → `30:364` | 结构已接通，未回放；筛选说明 `16:718` 仍可取消选择 |
| 手机选中/取消/明细 | `30:432` / `16:1226` | 点选、取消、查看明细 | 选中稿 / 未选中稿 / 桌面明细 | 已接线 | 结构已接通，未回放；明细为桌面稿 |
| 预约详情→空确认 | `15:243` 取消预约 | 取消 | `29:19` | → `29:19` | 结构已接通，未回放 |
| 空确认不可提交 | `29:19` 确认取消预约 | — | 无提交跳转 | Disabled，无 reaction | 结构符合，未回放 |
| 空确认返回 | `29:19` 返回预约详情 | 返回 | `15:243` | → `15:243` | 结构已接通，未回放 |
| 已填写并确认→提交中 | `29:36` 确认取消预约 | 确认 | `29:53` | → `29:53` | 结构已接通，未回放 |
| B11 空原因不可提交 | `17:1158` 确认关闭时段 | — | 无提交跳转 | Disabled，已清除旧跳转 | 结构符合，未回放 |
| B11 已填未确认不可提交 | `30:474` 确认关闭时段 | — | 无提交跳转 | Disabled，无提交 reaction | 结构符合，未回放 |
| B11 条件满足→提交中 | `30:495` 确认关闭时段 | 确认 | `30:516` | → `30:516` | 结构已接通，未回放 |
| B11 提交中→结果待核对 | `30:516` 用原编号查询结果 | 查询 | `17:1215` | → `17:1215` | 结构已接通，未回放 |
| B10 可发布→发布确认 | `30:450` 检查并发布 | 点击 | `17:1029` | → `17:1029` | 结构已接通，未回放 |
| 发布确认返回可发布稿 | `17:1029` 返回修改 | 返回 | `30:450` | → `30:450` | 结构已接通，未回放 |
| 读取错误重试 | U07 `15:210`、U08 `15:374`、B09 `16:929` | 重试 | 对应主稿 | 仍指向原主稿 | 结构已接通，未回放 |
| 无权限返回 | U09 `15:910` 返回公开资料、B12 `18:1207` | 返回 | `15:778` / `18:1154` | → `15:778` / `18:1154` | 结构已接通，未回放 |

未回放项目：上表全部路径的**实际点击播放**；跨页到 V1 的去向（本轮未复制 V1 参考画板，仍只在文案中记录）。

## 审核图片

图片只是预览，Figma 仍是可编辑源稿。尺寸均已用像素核对。目录：`docs/design/ui-review-v2/review-images/`。

| 文件 | 画板 | 像素 |
| --- | --- | --- |
| V2-U07-全部服务-15-5.png | `15:5` | 390×844 |
| V2-U08-预约详情-可取消-15-243.png | `15:243` | 390×844 |
| V2-U08-预约详情-不可取消-29-2.png | `29:2` | 390×844 |
| V2-U08-取消影响确认-未满足条件-29-19.png | `29:19` | 390×844 |
| V2-U08-取消影响确认-已填写并确认-29-36.png | `29:36` | 390×844 |
| V2-U08-取消预约-提交中-29-53.png | `29:53` | 390×844 |
| V2-U08-取消预约-已取消-29-70.png | `29:70` | 390×844 |
| V2-U08-取消预约-版本冲突-29-87.png | `29:87` | 390×844 |
| V2-U08-取消预约-结果待核对-29-104.png | `29:104` | 390×844 |
| V2-U09-球队详情-领队示例-15-630.png | `15:630` | 390×844 |
| V2-U09-球队详情-球员示例-15-707.png | `15:707` | 390×844 |
| V2-U09-球队详情-访客示例-15-778.png | `15:778` | 390×844 |
| V2-U09-球队详情-无权限-15-892.png | `15:892` | 390×844 |
| V2-B09-报名审核桌面-已选中-16-656.png | `16:656` | 1440×900 |
| V2-B09-报名审核桌面-未选中-30-364.png | `30:364` | 1440×900 |
| V2-B09-报名明细-石鼓青锋-30-398.png | `30:398` | 1440×900 |
| V2-B09-报名审核手机-已选中-16-1226.png | `16:1226` | 390×844 |
| V2-B09-报名审核手机-未选中-30-432.png | `30:432` | 390×844 |
| V2-B12-手机后台菜单抽屉-18-1154.png | `18:1154` | 390×844 |
| V2-B11-关闭时段-空原因未确认-17-1158.png | `17:1158` | 1440×900 |
| V2-B11-关闭时段-原因已填未确认-30-474.png | `30:474` | 1440×900 |
| V2-B11-关闭时段-已填写且已确认-30-495.png | `30:495` | 1440×900 |
| V2-B11-关闭时段-提交中-30-516.png | `30:516` | 1440×900 |
| V2-B11-关闭时段-结果待核对-17-1215.png | `17:1215` | 1440×900 |
| V2-B10-冲突已解除可发布-30-450.png | `30:450` | 1440×900 |
| V2-B10-发布确认-17-1029.png | `17:1029` | 1440×900 |
| V2-S01a-320适配示例-18-1268.png | `18:1268` | 320×844 |
| V2-S01b-430适配示例-18-1367.png | `18:1367` | 430×844 |

目视（视觉修订后重导）：页面主内容已去掉代码路径、`canManage` / `canApprove` 等接口名、「不接真实 API」「不虚构退款或通知完成」「静态稿模拟」等开发说明，这些内容写在画板外 `30:537`。U07 / 320 / 430「我的球队」去向已完整换行，不再裁切「不是公开档案」。B09 待审行有可见空心/实心单选控件。U08 `29:19` 有空原因字段和未勾选确认，`29:36` 在字段内展示已填写示例。B10「已解除」为绿色。B12 抽屉内只保留分区、短副标题和一句「设计稿 / 示例数据」。390/1440 主尺寸及 320/430 适配图均按画板像素导出。后续修订：`29:70` 只保留一个「返回预约详情」；`29:104` 将预约编号 `YY-20261203-0842` 与原操作编号 `CMD-20261203-0842（示例）` 分行展示，文案改为用原操作编号查询、不会创建第二笔请求；桌面 B09「祥山联队」（待补正）的选择控件为 Disabled 变体、无选中跳转，未另画祥山明细。

## 未完成与待用户决定

- 74 条路由没有全部画出来；登录/角色切换、记分、扩展业务、图片视频详情、找球员详情仍未画。
- F01–F12、入口合并、功能去留：**待用户决定**。
- 原型实际回放未执行。
- 应用测试、构建、数据库、真机：**未执行**（本轮只改设计与文档）。

## V1 核验范围

在修订前与把误放到 V1 的副本移回 V2 之后，核对 V1 四页的 **name / id / type 列表**（不只是子节点数量）：

- `0:1` 00 · 导览与组件：3 个节点，`2:42`、`2:125`、`2:171`
- `2:39` 01 · 用户端：14 个节点，U01–U06 及标签、导航组件，id 与修订前一致
- `2:40` 02 · 管理端：8 个节点，B01–B06 及侧栏/顶栏组件，id 一致
- `2:41` 03 · 状态与功能审核：5 个节点，`5:2`、`5:6`、`5:46`、`5:114`、`5:149`

未能读取 Figma 文件级 lastEdited 时间戳（Plugin API 不提供页面 lastModified）。核验范围是顶层子节点的 id/name/type/尺寸列表，不是完整属性或历史记录。V1 主组件与共享变量本轮未改。

克隆新画板时曾短暂出现在 `0:1`（`clone()` 落到当时当前页）。发现后已全部 `appendChild` 到 V2 `13:2`，`0:1` 恢复为原来的 3 个节点。

## 本轮未做

没有改业务代码、API、权限实现、价格、密钥或数据库。没有改 `docs/CURRENT_STATUS.md`、`docs/TASKS.md`。没有推送、合并、force push、部署或 Migration。
