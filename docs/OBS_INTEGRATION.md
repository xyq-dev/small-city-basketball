# OBS 与直播接入设计

## 2026-12-27 · 电脑导播与广告设计

[现场控制台、广告排期与曝光统计](design/LIVEOPS01/README.md) · [可编辑导播画面](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705)

电脑导播使用手机机位与 OBS 节目输出。记分台继续单独授权且只读。节目输出上屏与外部观众数据分列，OBS 控制回执本身不能证明广告被观众看到。此处是设计增量，不变更下方 P06-A 契约及原生验证状态。

## 2026-10-31 DOC005新增首选入口

用户确认的目标是 **手机小程序直接采集开播 → 云端受控接入和比分视频合成 → 多平台独立分发**，详见 [直播专项设计](design/MINI_PROGRAM_MULTIPLATFORM_LIVE.md)。首版不要求电脑或OBS；OBS保留为后续另一类授权输入。下面0.1版及P06-A内容是原OBS路径和已交付契约，不能当作小程序推流、云合成、录像或多平台分发已经完成。

P06-A网页比分包装、授权语义和真实历史验收不变；云端机器比分只读身份、新直播批准／设备租约／目标槽位／停止代次独立设计，不直接复用旧Cookie／fragment或改变旧Grant个人失权不级联的行为。本轮仅文档，没有真实推流、云厂商或新接口／Migration；准入、供应商、费用和真机均待核验。

设计版本：0.1；更新：2026-10-22；状态：P06-A网页包装已交付，其余直播能力按阶段规划；未连接原生OBS，未采购或配置云直播。P05-B有限公开投影及Web已合并main并验收，不等于OBS包装交付。P06-A透明比分网页、独立授权及管理UI已验收并合并main；原生OBS／CEF客户端仍未测试。既有 UI 图片里的直播入口仅为概念。

## 1. OBS可选输入的历史设计路径

OBS作为可选输入时的历史设计路径如下；P06-A当前只交付独立授权和只读网页包装：记分系统提交事件后生成只读投影 → 包装页面实时读取 → OBS 浏览器源加载包装页面，与摄像机画面合成 → OBS 向选定云直播服务推流 → 小程序使用已获授权的播放地址观赛。OBS与云直播断开都不能阻断比赛记录；DOC005新增的小程序采集路径独立实现和验收。

P06-A首卡只提供双方文字队名、基础比分、节次与计时的1920×1080透明比分条，精确范围见[P06-A任务卡](tasks/P06-A.md)。队徽、赛前名单和冠名／赞助模板属于后续任务。球员技术统计只展示已采集字段；球员集锦依赖可靠的事件归属及媒体对齐，后续实现。模板比例至少预留横屏 16:9；竖屏与不同安全区在独立模板任务验收，不默认直接拉伸。

## 2. 直播工作台

| 区域 | 设计要求 |
|---|---|
| 比赛绑定 | 明确机构、赛事、场次与双方；切换比赛需确认，不沿用上一场授权 |
| 包装地址 | 首卡签发固定TTL本场地址，secret仅成功时可复制；轮换生成新身份，撤销永久失效；不提供原身份续期 |
| 模板与预览 | 首卡固定透明比分条与同renderer缩放预览；队徽、可编辑布局、名单与赞助排期另卡 |
| 数据状态 | 显示投影版本、最后更新时间、陈旧/断连提示，与现场记分同步状态分开 |
| 推流设置 | 云服务接入后才展示地址、密钥和流状态；密钥仅授权人员可见，默认遮罩 |
| 内容交付 | 后续展示录像、集锦任务、视频用量和失败重试；不能把正在直播等同录制已成功 |

当前系统只知道包装授权及数据读取情况；接入对应云服务后才有云端流状态。没有obs-websocket连接，不能把“包装网页已加载”显示为“OBS已连接”，也不能确认真实摄像机画面或推流质量。预览、包装源、OBS 控制连接、云端推流、录像是不同状态。

## 3. 包装数据与授权

P06-A包装使用独立overlayId及专用只读session，包含双方文字队名、基础比分／节次／原始时钟、matchVersion、serverTime和固定模板。它不依赖P05-B公开publication或排名锁定；授权赞助素材另卡。流中不出现身份证、手机号、保险材料、内部工作人员列表、推流密钥或修改接口。

以下OverlayGrant已在P06-A交付并通过真实PG／API浏览器验收，不是P05-B公开观赛链接。每个OverlayGrant在服务端绑定机构、赛事、正式比赛、固定模板、硬截止及撤销状态。它只能读取该场有限投影；P06-A的TTL显式必填且不能续长原身份，轮换时撤销旧身份并创建新身份；它不是永久机构令牌。当前每次读取均重查授权，轮换／撤销后新读取404；无实时消息通道，未来加入推送时也必须持续检查撤销，不能沿用旧连接授权。

P06-A源码将引导secret放URL fragment，首次进入即清除fragment并仅本次内存保留；通过同源bootstrap换取专用HttpOnly Cookie，有效secret可重复使用以支持保存源URL后重载。源码及真实API浏览器已验收，原生OBS重载仍待客户端验证。日志、错误上报和截图不能记录令牌。包装页面不引用能带出授权信息的第三方追踪脚本。

P06-A断连立刻标陈旧，距离最后完整快照超过30秒或达到Grant硬截止便清除球队名／比分；404／到期终止且迟到200不能复活。恢复后先拉当前完整版本；计时使用权威锚点校正。OBS 隐藏/重新加载浏览器源不能让比分归零或重放旧事件。

## 4. 媒体时间与远控

BroadcastSession 和录制 session 独立记录，直播重启/切源需要新的媒体锚点。MediaAnchor 保存匹配版本、比赛倒计时/服务器时间与媒体 PTS/偏移的对应关系及误差。补录和离线事件不能仅凭写入时间直接裁剪视频；不可靠映射应标记待人工校准。

obs-websocket 的切场、录制和推流控制放在后续阶段。云平台不能直接访问用户电脑的 localhost；如需要远控，另行设计获授权的本地连接程序或受控连接通道，不要求直播员把 OBS 控制端口裸露公网。远控指令有身份、设备和赛事范围限制；停推/停录/切场需防误触并有日志。

## 5. P06 验收最低项

- 记分、撤销、更正和校时后，包装与权威快照在约定延迟目标内一致；延迟预算在实现任务中量化。
- 源隐藏、刷新、断网重连和 OBS 重启后恢复正确版本；OBS 停止时工作台仍可记分。
- 令牌越场、越机构、过期、撤销和轮换用例均通过，公开投影不含私密字段。
- 不以包装页面加载状态冒充 OBS 控制连接或云端推流状态。
- 直播重新开始后录像锚点正确分段；未开通视频服务时不生成虚假录像、集锦或用量。

商业范围：软件办赛服务与直播/视频用量分别定价和计量。云厂商、套餐价格、视频保留期及分发成本尚待选定，不在 P01 引入真实扣费。


## 6. P05-A已交付的先行契约

P05-A已通过PR5/CI39743710053验收，其私有ScoreSnapshot统一规则、双方冻结展示名、球队基础统计、matchVersion、clockVersion、anchorServerTime和serverTime，并明确未采集球员统计。P06包装应从受限投影消费这些权威字段；不能把含工作人员/租约的Workbench DTO直接暴露给OBS。P05-B已交付独立公开ID、匿名有限字段及可撤销公开观赛，并经真实PG／浏览器验收；独立OverlayGrant／session及固定比分网页已由P06-A交付；其余OBS模板及媒体会话后续实施。本段是接入约束，不表示OBS或视频服务已连接。

## 7. P05-B已交付的有限公开投影参考

P05-B经[PR #6](https://github.com/xyq-dev/small-city-basketball/pull/6)合并main `bd38318fdfdbaeb9cfee1033c0d025e79c6cc797`，验收代码`d9161e965b367ed8cb445482d57759bd34e89629`；[最终CI39751848322](https://github.com/xyq-dev/small-city-basketball/actions/runs/39751848322)全部通过302源码、106真实PG、37表实际PG18.6重启、12Mock＋12API官方Chromium151.0.7922.34流程及正常／失败子库清理。迁移001→005仅在隔离测试库执行与复跑校验，没有生产部署；历史失败见[P05-B交接](handoffs/P05-B.md)。以下仅说明P06可参考的字段和隔离规则，不表示已运行OBS联调。

| 已交付只读接口 | 允许公开的数据 | 对后续包装的意义 |
|---|---|---|
| `GET /v1/public/events/:publicEventId` | 赛事声明信息、排名规则摘要、有效确认数／总场次、serverTime | 可参考赛事标题及数据状态；不推断已连接OBS或正在直播 |
| 同路径 `/schedule`、`/standings` | 正式时间／场地／轮次、双方展示名、基础比分／确认状态；显式规则汇总及共享名次 | 只能展示允许的球队数据，排名暂列／共享不推导唯一冠军 |
| 同路径 `/matches/:publicMatchId` | 基础比分、全场／分节得分犯规暂停、绑定规则摘要、原始时钟锚点与serverTime、采集标记 | P06可沿用语义设计受限包装快照；球员专业统计、队徽／赞助素材和媒体锚点并非本卡已提供字段 |

主办方先发布正式赛程、锁定排名规则，再显式启用匿名链接；读取无需登录或机构session，客户端credentials: omit。publicEventId及逐场publicMatchId为独立随机标识，teamKey仅关联本次公开发布，不暴露内部org／event／match／entry／team／user ID。白名单也不含名单、人员、原始事件／收据、lease／fence或任何写分凭据；不能将私有Workbench DTO当包装契约。

撤销后新读取统一404，再启用生成全部新标识，原链接永不复活。此授权覆盖主办方选择公开的赛事数据，**不替代按场、模板／字段及有效期约束的OverlayGrant**。P06-A已交付独立包装地址及授权轮换／撤销；实时通道及后续包装扩展另卡，不得把P05-B公开地址当成已获授权的OBS控制或推流凭据。

未准备的score／clock等字段为null；初始化0与“尚未开赛”须同时表达。运行时钟是原始remainingMs、running、anchorServerTime、clockVersion和serverTime，消费者按权威锚点扣减一次，不能二次扣除服务器已耗时。重开标REQUIRES_RECONFIRMATION，原确认退出当前排名；只读比赛页不会因此获得更正或确认权。

当前Web设计是轮询，断网可保留带陈旧提示的上次快照，404须清空，不能承诺撤销后离线／已打开页面瞬间消失。P06若引入实时连接，仍需验证持续授权和撤销后停止后续消息；比分页可加载不证明OBS可用、同步延迟已达标、云流成功或录像存在。专业统计、可靠离线写分、OBS联调、视频与媒体时间映射均不因P05-B而完成。


## 8. P06-A已交付范围与验收边界

P06-A为DONE / MAIN，[PR #7](https://github.com/xyq-dev/small-city-basketball/pull/7)已合并`f8af5c99fba294a40334c49a5d2e32f80c6acbf9`；验收source为`addeb8f38c016ea60d3a9c3bd7de3e34e1c70d11`、tree`2a719b4b3e8fd4f67996144c687f5bbb72902519`。[最终CI39758913295](https://github.com/xyq-dev/small-city-basketball/actions/runs/39758913295)的admin119757876176／api119757876592全部success。精确范围见[任务卡](tasks/P06-A.md)，进度见[交接](handoffs/P06-A.md)，布局见[证据](evidence/P06-A/README.md)。

| 已交付入口 | 行为与边界 |
|---|---|
| 私有 `/broadcast`、`/matches/:matchId/overlay` | 正式比赛选择、同renderer缩放预览、有限授权元数据与管理；不借用公开链接或记分员身份 |
| `GET /v1/orgs/:orgId/matches/:matchId/overlay` | preview或null＋有限previewError、fresh赛事版本、currentGrant、最近20条已撤销history及能力；不返回secret |
| `POST /v1/orgs/:orgId/matches/:matchId/overlay-commands` | ISSUE／ROTATE／REVOKE，赛事CAS及必要Grant版本；仅前两者成功响应一次性credential，不提供读取旧secret接口 |
| `POST /v1/overlays/:overlayId/bootstrap` | 先核验secret，再复用同Grant有效Cookie或创建专用session；200只返回overlayId／expiresAt／serverTime，session仅Set-Cookie |
| `GET /v1/overlays/:overlayId/snapshot` | 仅认专用Cookie，每次检查机构、Grant与硬截止，返回有限权威投影；GET不写计数或续期 |
| `/overlay/:overlayId#token=<secret>` | 固定SCOREBAR_1080P_V1、1920×1080透明画布和下三分之一比分条；独立于私人Runtime及邀请fragment |

授权由当前有效机构OWNER／ADMIN或本赛事实际EVENT_MANAGER／STREAMER管理，全局STREAMER或仅MatchStaff不能管理；其他实际赛事工作人员只读有限预览及元数据。Grant属于赛事，签发者退出／个人撤权不自动撤销，当前管理者须主动处理，机构停用则停止全部读取。公开publication及排名规则既不授予也不阻断包装授权。

TTL必填1–10080整数分钟、按DB时间计算，不续长原身份。每场唯一未撤销Grant，current包含已到期未撤销记录；ISSUE遇到这种记录，事务内以SUPERSEDED_AFTER_EXPIRY关闭后创建新身份。ROTATE／REVOKE须1–200字符理由及精确版本，旧身份永不复活。history仅最近20条已撤销记录，包含过期替代，按创建时间／overlayId降序；historyLimit=20，historyTruncated说明更早记录未列出，不提供假游标。

secret与只读session仅hash存库。secret只在成功签发／轮换时交付一次，UI用password输入遮罩、内存复制；离页无法找回，丢失后显式轮换。有效secret可重复bootstrap，正确secret必须先于Cookie复用核验；单一无效／跨Grant Cookie可凭正确secret恢复，重复／歧义Cookie404，私人scb.sid不提供回退身份。专用Cookie为host-only、HttpOnly、SameSite=Strict、生产Secure，Path精确到本源接口；Path不是同源XSS隔离。session截止在DDL等于Grant截止；新session INSERT可能等待正式比赛外键，等待后再次取单一DB时间精确复核两者截止，过期404回滚，成功metadata和Cookie用fresh时间，绝不通过刷新续期。

有限投影逐层白名单构造：赛事名、双方文字队名、场次状态与版本、基础得分／犯规／暂停／分节、绑定规则摘要、原始时钟及serverTime、采集标记和确认状态。不含内部机构／赛事／比赛／球队／报名／用户ID、名单、工作人员、原始事件／收据、lease／fence或写凭据。未准备score／totals／periods／rules／clock为null；READY的0明确尚未开赛。FINAL复用有效确认来源证明，单场一次SQL快照读取；坏来源独立snapshot返回409，管理previewError不能使授权元数据读取或撤销事务回滚。管理仅增加Event版本／审计，不改Match版本、记分投影或lease。

源每2秒串行读取，8秒超时，无重叠请求。断网立刻标陈旧；最后完整快照30秒未成功更新或Grant硬截止到达时清除队名／比分，bootstrap不能重置陈旧计时。截止按请求发送时performance锚保守扣完整RTT，同Grant已知截止只可提前；404／到期终止并丢弃迟到200，409清屏后仍可恢复读取。不能承诺离线瞬间获知撤销。时钟沿原raw anchor只扣一次，不因源断开暂停记分。

已验收：372源码（admin171＋API201）、格式／完整strict／两端build、123独立真实PG（原106＋17）、12Mock＋桌面7／手机7真实API官方Chromium151.0.7922.34。001→006在隔离PG18.6执行及checksum复跑，实际重启核对39表；正常及故意失败子库清理均通过并保留控制库。API／UI／006／PG及外键等待修复独立静态CLEAR；19状态合成HTTP布局和3PNG另属浏览器渲染证据，不证明OBS／CEF合成。

006 SHA256为`94a54d6ae997774fd9b511dd39f5d4e1596b71c97384f2162e5c1dd8a7a39be6`，仅在隔离测试库执行，没有生产迁移。首CI39756976748也全部成功，随后仅15份Markdown修正远端可达恢复点；旧P2已resolved／outdated，最终addeb自动CodeReview completed无finding（comment6337630278），security未运行。历史与精确证据统一见[P06-A交接](handoffs/P06-A.md)。原生OBS／CEF透明合成、保存源后重启、隐藏卸载与激活刷新均须真实客户端另验。本卡没有obs-websocket、推流、录像、视频云服务或生产部署，重启不等于备份恢复，完整P05／P06仍未完成。
