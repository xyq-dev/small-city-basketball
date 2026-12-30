# API 契约

## SOLOLIVE01

主办方前缀 `/v1/orgs/:orgId/events/:eventId/organizer/solo`。登录后由服务端核验有效机构成员、机构所有者或管理员权限或本赛事管理权限，以及场次归属。每次视频操作也需检查。成功 JSON 为 200，按 `{data,meta}` 包装。

- GET 前缀列出可选场次。GET `/:matchId` 读取详情及 version。正式比赛使用 UUID，公告场次使用已发布且双方确定的 publicMatchId。撤销公告后停止访问旧入口。
- POST `/:matchId` 传 action、expectedVersion。OPENING 生成开场解说。SAVE 带 mode 为 SYNC 或 MANUAL，公告只允许 MANUAL。REPORT 提交整数 homeScore、awayScore 和 checked=true，须已开赛、选了补分且未正式记分。PUBLISH 需 reviewed=true，已发布先 WITHDRAW 才能重填。版本冲突须先刷新。生成内容后再次校验权限、版本、记分状态。正式赛果战报继续用原审核流程。
- POST `/:matchId/video` 按 action 传 START + size（替换已有成片需 replaceId）、CHUNK + id/offset/base64（每片 4 MiB，末片按剩余字节）、FINISH 或 CANCEL + id。轮询详情查看处理状态。GET `/:matchId/video/:videoId` 只下载本场已完成集锦，video/mp4，private, no-store。
- 匿名 GET `/v1/public/events/:publicEventId/matches/:publicMatchId?solo=1` 可返回 solo 模式、已审核补录战报及最近有效得分，启用时提供赛事视频号主页入口。未审核稿、私有视频和开场解说均不向观众返回。比分来自记分台时隐藏补分。助手不判断视频号是否开播。

[操作与界面](design/SOLOLIVE01/README.md)

## AISTEWARD01 · 赛程表识别与整批发布

前缀 `/v1/orgs/:orgId/events/:eventId/organizer/steward`。三个操作均为 POST，成功 200，统一返回 `{data,meta}`。以会话、有效机构成员、本届赛事管理授权为准。请求不能指定额外目标机构、用户、模型或接收地址。只管理本届的人员无权借管家创建机构球队。

| 操作 | 请求 | 结果与限制 |
| --- | --- | --- |
| `parse` | `filename,base64`，512 KiB 以内的 UTF‑8 CSV 或 XLSX | 先验权限，再读第一张可见表。返回 `sheetName,method,teamCount,groupCount,rows,slots,corrections`。校正建议含 `officialOrder,from,to`，不更改原件。识别来源为 RULES 或 AI。 |
| `preview` | `expectedEventVersion,city?,durationMinutes,rows,slots` | 强制正式表模式。复算 NOTICE01 限制、球队重复、分组、名次来源、时间及资源占用。返回 `hash,newTeamCount,reusedTeamCount,conflicts,shortGapWarnings,requiresShortGapConfirmation` 等预览字段，不写报名或公告。 |
| `publish` | 原预览参数及 `hash,confirmPublic:true`，高风险时另附 `shortGapConfirmed:true,shortGapReason` | 重算权限、版本和预览摘要。一次事务新增缺少的球队与报名草稿、保存名次占位、写入公开快照和审计。返回 `eventVersion,publicEventId,matchCount:48,slotCount:8`。 |

每场都含 `officialOrder,date,time,court`。小组赛另含 `home,away,group`，附加赛另含 `slotCode,homeGroupKey,homeGroupRank,awayGroupKey,awayGroupRank`。时间为当地日期和北京时间 HH:mm。未知日期或场地、错组、重复场序、同名未绑定队等会阻断发布。返回冲突列表或 422/409 时保留待核对资料。缺队仅限报名开放期由机构管理员或所有者补入。32 支有效报名已齐时可由本届赛事管理员操作。撤下和匿名读沿用 NOTICE01。

## NOTICE01 · 报名阶段公开赛程

在 `/v1/orgs/:orgId/events/:eventId/organizer` 下新增三个 POST。仅本机构所有者、管理员或本届有效赛事管理员可用。GET 工作台返回 `canPublishNotice` 与 `scheduleNotice`（公开标识、发布时间、地区、默认占用时长、48 条导入行与 8 个名次占位；未公告为 null）。匿名读取继续使用既有公开协议。

- `/schedule-notice/preview` 只读。要求报名开放或已关闭、未冻结、分组接淘汰、积分规则已发布、32 支有效参赛队、有效场地。传 `expectedEventVersion`、`mode=EXTERNAL_OFFICIAL`、`durationMinutes`（30–1440）、可选 `city`、`rows` 及 `slots`。每行含 officialOrder（1–48）、date、time、court、group、home、away。每个占位含 slotCode（依序 P01–P08）、officialOrder（49–56）、date、time、court、homeGroupKey、homeGroupRank、awayGroupKey、awayGroupRank。北京时间，场地名精确匹配，不生成假队。每组 4 队、完整单循环，附加赛为异组第 2 与第 3 名交叉且同一名次只用一次。预览返回原字段及 hash、冲突、短间隔和规范占位。
- `/schedule-notice/publish` 原样重送输入，另附 `hash` 与 `confirmPublic=true`。高风险间隔要求 `shortGapConfirmed=true` 和 4–500 字 `shortGapReason`。事务内重验版本、权限和源数据，阻断过期预览、并发重复、占用冲突。成功返回 publicEventId、matchCount=48、slotCount=8、eventVersion，公告同时列入 UPCOMING 目录。不会默认启用开幕式或直播。
- `/schedule-notice/withdraw` 核验 expectedEventVersion 和 publicEventId。撤下公告、目录和关联的临时开幕式入口，旧链接返回 404。球员及报名资料不变，原占位仍可编辑。重发轮换公开标识。
- 访客用 `GET /v1/public/directory?status=UPCOMING` 和 `/v1/public/events/:publicEventId`。该事件的 `/schedule?view=live&limit=50` 是 48 场小组赛，`/groups` 的 playinSlots 是 8 场 WAITING_GROUPS，未决名次没有比赛详情链接。仅输出公开标识，计分、计时、统计无数据。目录和页面状态 SCHEDULED 仅用于公开展示。
- 正式记分仍需该届全部公告球队通过资格审核、冻结报名、正式导入预览确认及发布。正式发布会撤下公告，按正常授权步骤重新启用公开观赛和目录。交接见 [NOTICE01](handoffs/NOTICE01.md)。

## YUWANG02 · 正式赛程、附加赛与名单冻结

以下接口均校验当前机构、赛事和管理权限。观众接口不返回机构内部编号。

- 创建分组淘汰赛事时，`organizer.advancementMode` 可为 `DIRECT_TOP2` 或 `GROUP_PLAYIN_TOP16`。省略时保持原直接晋级。
- 赛程预览和确认可传 `mode: EXTERNAL_OFFICIAL`，保留导入行的日期、时间、场序和主客队。响应含 `shortGapWarnings`。存在须确认的短间隔且未传 `shortGapConfirmed` 与原因时，确认返回 409。
- `GET /organizer/freeze-readiness` 返回各队审核、名单、分组和球衣号问题，以及能否冻结。
- `POST /organizer/rosters/preview` 与 `/commit` 由主办方按队名代录球员。`PUT /organizer/entries/:entryId/roster` 代录单队。`POST /organizer/entries/batch-review` 批量通过或退回；主办方代录的名单须显式允许代审。
- `GET/PUT /organizer/playin-slots` 读写附加赛占位。`POST /organizer/playin-slots/resolve` 在小组排名确定后解析对阵。小组赛全部确认后，系统也会尝试自动解析。
- 公开小组接口在附加赛模式下返回占位对阵或已解析球队，以及十六强名单。不生成未确认的后续淘汰赛程。

## OPENLIVE01 · 赛事级开幕式

继承 LIVEWX01 赛事隔离和 LIVEOPS11 单实例机位会话。沿用同源、会话、请求标识和禁止缓存的接口约束，无新增迁移或付费推流命令。

- `POST /v1/orgs/:orgId/events/:eventId/ceremony-director` 接受 DirectorCommand，返回 DirectorSnapshot。与比赛使用独立的临时房间，仍用 `POST /v1/director/camera` 扫码。导播限机构负责人、管理员和本届有效赛事管理员，逐次重新核验。终止、归档或完赛后拒绝。没有比赛写入，不能用此接口启动第三方直播。
- 同作用域 `GET /ceremony` 读入口，`POST /ceremony` 请求含 enabled 布尔值和已保存的视频号配置 expectedVersion 正整数。两者的 data 均为 enabled、expiresAt（UTC ISO 时间或 null）。仅显式开启后可见，最长 8 小时，主动撤回、配置变更、资格失效、进程重启均会下架。结束节目输出和关闭公示分别操作。
- 常规模式仅适用于已排程或进行中、有有效 LIVE 公开观赛并在公开目录的本届。未曾公开的 DRAFT 仅机构负责人或管理员可独立公开。第一次开启返回 409 CEREMONY_DRAFT_CONFIRM。看到具体名称和账号并再次同意后另传 openingOnly=true 和 expectedEventVersion。改名或版本过期必须重新核验。匿名标识为独立随机值，不开放草稿详情或赛程。退出公示只传 enabled=false、expectedVersion。
- `GET /v1/public/ceremonies` 匿名、无参数。data 按到期时间倒序，至多 20 条，仅含 publicEventId、eventName、name、finderUserName、expiresAt。标识仅用于入口选择。每个出口 IP 本端点每分钟 1800 次，超限 429。小程序仅在直播页可见时查询。微信端核实 status=2、feedId 和 nonceId 后才提供直达。用户主动点击后打开，其他情况可查看视频号主页或复制名称。

## ORGWX01 · 赛事管理、赛程表与战报

[页面和操作](design/ORGWX01/README.md) · [控制器](../apps/api/src/organizer-controller.ts) · [工作台](../apps/api/src/organizer-service.ts) · [战报](../apps/api/src/match-report-service.ts)

- 直接创建赛事或模板实例化时，分别在请求体或 INSTANTIATE 的 event 内传可选 organizer（region、playersPerSide、teamCount、cover）。只在新赛事下保存，模板命令重放须携带一致的设置。机构管理员可 POST /v1/orgs/:orgId/organizer/regulations，传 text，最多 5000 字，仅取预填建议。客户端核对后才调用原有创建命令。
- 以下以 /v1/orgs/:orgId/events/:eventId/organizer 为根。所有请求校验当前机构、赛事和可管理权限。GET 根返回当前配置、报名、能力和检查项。POST /parse、/preview、/confirm 共用 1 MiB 的 JSON 请求限制。XLSX 读取第一张可见工作表，按工作簿关系匹配文件，缺失或含外部目标时拒绝对应表。POST /parse 传 kind（teams 或 schedule）、filename、base64。球队沿用赛事下 team-import/previews 和 team-import/commit，仍须机构管理权限并在报名开放阶段提交。
- POST /preview 接收 rows、durationMinutes，响应包含核对行、冲突和 hash。POST /confirm 重传相同数据、hash 与 expectedEventVersion。服务端按当前报名冻结版本、场地和外部占用重新求解，冲突或数据过期必须重审。成功仅新建排赛草稿，公开仍走已有发布和目录命令。
- GET /reports/:matchId 按当前已确认赛果返回私有草稿，缺失时补建。POST 同路径传 confirmationId、expectedVersion 及 action。SAVE 提交 title 和 body，REGENERATE 重新选取叙事，PUBLISH 须 reviewed=true，UNPUBLISH 撤回。已发布稿不能覆盖编辑。版本冲突返回 409。记分权不授予审稿权。
- GET /v1/public/events/:publicEventId/matches/:publicMatchId 仅在赛果有效、赛事公开且已发布时附 report（title、body、version）。同路径追加 /report-poster 按需返回 posterBase64、matchVersion、reportVersion 和两个公开 ID。未发布、失效或不可见时不提供海报。不向观众返回私有审核标识或模型信息。
- 可选模型使用服务端 SCB_ORGANIZER_AI_ENDPOINT（完整 HTTPS 对话接口地址）、SCB_ORGANIZER_AI_MODEL 和 SCB_ORGANIZER_AI_KEY。未配置或失败时可用规则和人工流程。仅发送规程中的必要文本、未知表头或匿名分节数据，不传整张表和凭据给客户端。请勿在规程中粘贴个人信息。

## LIVEWX01 · 按赛事配置视频号

[交互与公开条件](design/LIVEWX01/README.md) · [类型](../packages/contracts/streaming.d.ts)

- `GET /v1/orgs/:orgId/events/:eventId/channel-profile` 返回 eventId、version、name、finderUserName、enabled、已发布 matches 和允许的 templates。初始版本 0、两字段为空、开关关闭。比赛含双方、时间、场地、状态、记分台总分或 null 以及 pushConfigured。模板只有 key、label。机构负责人、机构管理员和本届在任 EVENT_MANAGER 可操作，跨届越权或无权场次按 404 处理。
- 同路径 POST 提交 expectedVersion、name、finderUserName、enabled。名称 1–40 字，ID 为 sph 后跟 5–64 位字母数字。可选 push 为 {matchId,templateKey,publishKey} 或 {matchId,clear:true}。省略时保留原推流配置。成功返回新的完整视图。旧版本、场次占用、仍有旧号凭据时换号均拒绝，冲突后必须重读。密钥及完整推流地址不进入响应、公开赛程、审计元数据或分享。
- `GET /v1/public/events/:publicEventId/schedule?view=live` 仅为已公开且 LIVE、无裁定的行附加可选 channelProfile（name、finderUserName）和 periodScores（从第一节至当前节的 period、home、away）。前者要求入口启用，后者要求有记分状态。两者互相独立。原有 liveChannels 仍需活跃链路和人工核验。普通赛程不扩字段。

## MULTIEVENT01

读取本人可见赛事的 GET `/v1/orgs/:orgId/events` 和 GET `/v1/orgs/:orgId/events/:eventId` 在 EventData 上补充只读字段。只面向已登录且通过原机构与本届访问检查的调用方。保留原分页、游标作用域和错误语义。

| 字段 | 含义 |
| --- | --- |
| staffRole | 本人本届 ACTIVE 的 event_staff.role，无任职时为 null |
| teamCount | 本机构本届 entries 中 APPROVED 的数量。未提交或待审核的球队不计入 |
| permissions.canManageEvent | 当前用户为机构负责人、机构管理员或本届 EVENT_MANAGER。该标识不授予人员管理权 |
| permissions.canEditDraft | 沿用本届管理资格且状态为 DRAFT 的规则 |

字段在共享类型上可选，以保持历史响应和其他事件写接口兼容。列表与详情均用机构和赛事双键筛选。各写入口仍执行原来的鉴权与版本校验。未增加表、迁移、公开读接口或 AI 接口。详见[分届管理设计](design/MULTIEVENT01/README.md)。

## FANUI12 · 管理员素材库

前缀 `/v1/orgs/:orgId/fan-media`。沿用会话、同源写入和返回信封。工作台返回 `archiveEnabled`。仅本机构有效 ORG_OWNER / ORG_ADMIN 可用以下读写，后端每次校验身份、机构和素材范围。原投稿、审核、原片授权、下载、选片项目接口保留。群众无需新字段。

| 方法 | 路径 | 契约 |
| --- | --- | --- |
| GET | /library?ids=… | 仅管理员。逗号分隔 1–80 个 UUID，返回现有工作台响应。用于刷新排队原片，服务端重新核验机构、可见性和用途授权。已入回收站或不可见的文件不返回，原片下载仍须独立鉴权。 |
| GET | /archive | eventId、day（北京时间 YYYY-MM-DD / latest / 省略为所有日期）、kind（video / image）、team（任一方名称）、matchId、contributor（投稿人 ID）、q、tab（all / pending / review / accepted / duplicate）、sort（capture / upload / oldest）。按筛选返回 items、total、当前 day、日期卡 days、events、matches、teams、contributors、当日 counts、全库 globalPending。 |
| POST | /archive | edit 单件，name 1–120 字，note 0–200 字，tags 最多 10 个、各 1–20 字。assign 传 day、eventId 和 matchId，后两项可空，指定场次必须匹配本机构赛事与比赛日。unassign 移出归档到待确认。 |
| GET | /archive/history | 分页返回本机构操作记录、文件名、操作人、时间和原因。 |
| GET | /trash | 分页返回 id、filename、byteLength、trashedAt、expiresAt、reason、purgeRequested。原样保留 trashedAt 的微秒精度。 |
| POST | /trash | trash 携带 reason，restore 恢复。purge 仅一件，须回传本次 trashedAt 和 confirm 等于「永久删除」。成功代表已登记清理请求，物理删除由后台完成。 |

所有列表支持 limit（1–100）和 offset。写入使用 action 和 ids（1–100 个不重复 UUID），返回 action、count。批量任一项无权、已变更、过期、受引用保护则整批回滚，按情形返回 403、404、409 或 422。归档条目保留原始 eventId，另给 archiveEventId、archiveMatchId、day、basis、timeSource、pending、inUse、duplicate 和管理备注。原片接口仍须逐件鉴权，不签发长期 COS URL。

## TEAM04 · 球队成员使用球员档案

在 /v1 下沿用登录和写请求来源校验。队长的 membershipId 在新接口中使用球队 ID，队员使用本人本次已批准的入队记录 ID。旧成员接口保留兼容，不接收或返回档案姓名和照片。

- GET /clubs/:id/roster-members 仅当前队长及已通过且在队成员可读。返回 club、members 和本人的 profileSharing（enabled、hasProfile、membershipId、profileVersion）。成员行仅含 memberName、avatar、role、isSelf、membershipId。行内管理 ID 仅队长可见。已选择展示的成员使用档案姓名和 88×88 JPEG 缩略图。未选择时使用队内称呼或「球队队长」和空图。名单不含账号 ID、证件号、原图、住址、微信展示资料及其他队的授权。
- POST /me/roster-personal/team-display 仅本人可操作，传 clubId、membershipId、profileVersion 和布尔 visible。返回 enabled 和递增的 profileVersion。身份无效 404，档案过期或目标状态已一致 409，不能代选或提交照片。老成员点一次即可使用现有档案，不必重填。收回后保留建档同意时间。
- POST /me/roster-personal/card 的 club 可含布尔 showInTeam。true 一并确认在该队展示，false 仅保存并撤下该队展示，省略不新增许可。GET 对本人的每支球队回传 showInTeam。改姓名或照片时旧展示作废，只有本次明确选择的球队可见新资料。清除、注销、移出后不能再看到原授权资料。赛事报名和相册授权不产生队内展示许可。
- 旧头像指令只作用于旧展示资料。切换本队档案展示时，同步清空该队历史头像选择并更新其修订号。成员接口不将旧头像授权视为新授权。

## TEAM01 · 微信登录、自由建队与报名参赛

均位于 /v1 下并沿用现有会话和写请求保护。邀请码只放入 API 请求体，禁止写入日志。接口不接受客户端指定当前用户。

| 路径 | 约定 |
| --- | --- |
| GET、POST /me/display-profile | nickname、avatar、version。初始版本 0。昵称可清空，avatar 省略即保留，null 清空，输入为至多 256 KiB 的 JPEG 或 PNG 数据 URI，输出为处理后的 JPEG。并发旧版本返回 409。 |
| GET /me/clubs、GET /clubs/:id | 本人球队及申请进度、可见球队详情。队长才可读取待审和管理标识。 |
| GET /clubs/:id/members | 仅队长及当前已通过的在队成员可读。返回 club、members 和本人 avatarSharing。每项包含 memberName、role、isSelf、membershipId、avatar。仅队长可见队员管理标识。avatar 为空或本人已同意在该队展示的 JPEG 缩略图数据 URI。 |
| POST /clubs/:id/member-avatar | 仅写本人。必传 visible 布尔值、membershipId（队长为 null，队员为本人本次已批准的申请 ID）、expectedRevision（读取本人当前 revision）、profileVersion（开启时为本人当前展示资料版本，关闭时为 null）。返回本人 avatarSharing 的内容，即 enabled、revision、membershipId。成员身份或修订冲突 409，无队内权限 404。 |
| POST /clubs、POST /clubs/:id/settings | 建队必填 name 和 clientRequestId，region、tone、avatarProfileVersion 选填。编辑带 version，不接受头像字段。 |
| POST /clubs/:id/invite、POST /club-invitations/qrcode | 队长凭版本发出 7 天邀请，更换立即废止旧码。凭 token、envVersion 获取本小程序固定入队页的小程序码。微信不可用时返回 503，保留邀请卡片。 |
| POST /club-invitations/resolve、apply | token 预览，申请另需 memberName、clientRequestId，可选 avatarProfileVersion。 |
| POST /club-applications/:id/withdraw、review | 本人撤回，队长决定 APPROVE 或 REJECT。 |
| POST /clubs/:id/members/:membershipId/remove | 队长移除本队成员。 |
| POST /clubs/:id/link | 队长提供 orgId、teamId 和 version，服务端核验现有正式管理授权。不会新建授权、报名或复制档案。 |

TEAM03 建队或入队时，选择个人头像才传 avatarProfileVersion（本人已预览的展示资料正整数版本）。省略该字段使用姓名头像并保留旧版请求指纹。仅在新建记录的事务内核验本人版本、生成缩略图并绑定本队，版本冲突或缺少照片返回 409。不得传头像文件或指定其他账号。申请待审时对队友不可见，审核接口不能代选。重复请求不覆盖后续选择，不同请求号遇到同队现有申请且选择不符时返回 409。邀请、详情和申请响应均不带头像。

## ROSTER03 · 球员档案与双表报名

认证沿用既有会话和写操作保护。请求、响应使用既有封装。禁止携带令牌、证件或文件到查询串。详见[页面及数据流](design/ROSTER03/README.md)。

| 相对 `/v1` 的路由 | 契约 |
| --- | --- |
| GET `/me/roster-personal` | 仅本人，返回 hasProfile 和 profileVersion。 |
| GET `/me/roster-personal/card` | 本人建档页，无查询参数。返回 hasProfile、profileVersion、ageAsOf、按当日推算的 age、identityMasked、本人资料与处理过的 imageBase64。clubs 仅含当前成员所在队或本人创建的队，各项为 id、name、membershipId、kind、jerseyNumber。 |
| POST `/me/roster-personal/card` | 需 profileConsent=true、profileVersion、playerName、identityNumber、registeredPlace、hometownScope（MAOMING 或 OTHER）、ancestralPlace、workplace、position、heightCm、weightKg、imageBase64。仅在同一版本已有对应资料时允许证号和照片留空沿用。可附 club 对象，含 clubId、membershipId、kind、jerseyNumber。成功只返回 profileSaved、profileVersion、age。拒绝代写和额外字段。 |
| POST `/me/roster-personal/forget` | 携带 profileVersion，清除个人长期副本。 |
| GET / POST `/me/roster-applications/:applicationId/personal` | 本人申请通过后读取 NEW、PROFILE 或 ENTRY，证件脱敏。提交 version、profileVersion、姓名、号码、位置、身高体重、身份类别、地址、户籍范围、可选备注。证件和图片留空只能沿用同一授权上下文内已有值。registrationConsent 和 albumConsent 必须分别为真，saveProfile 单独选择。 |
| GET `/me/roster-applications` | 仅本人。每条包含 deadline、deadlinePassed 和 entryStatus，用于区分待填、退回、已提交与锁定。 |
| GET `…/roster` | 下列球队路由共用 `/orgs/:orgId/teams/:teamId/events/:eventId`。返回当前角色、能力、报名进度、申请、候选显示名和脱敏预览。 |
| POST `…/roster-candidates` | 提交 entryIds，最多 60 个，限同机构同队最近一届已锁定记录。 |
| POST `…/roster-entries/:id/return`、`…/roster-applications/:id/withdraw` | 可编辑的名单中逐人退回已提交资料，移出仅限未填、草稿、退回的已通过申请。 |
| POST `…/roster-sheet` | 新增 leaderPhone、jerseyColors、deadline，旧客户端省略时保留原值。提交与锁定都检查完整性。 |
| POST `…/roster-words` | format 为 bundle、registration 或 album。返回 fileName 和 base64。仅已锁定且资料完整的本届，领队锁定时在列且授权持续有效。下载审计不记录文件内容。 |

ROSTER04 的邀请解析、工作台和本人参赛资料均返回有效 deadline 及 deadlinePassed。工作台另返回 deadlineLimit，本人参赛资料的 ageAsOf 为开赛日。截止日按北京时间含当天。逾期拒绝新申请和球员提交，返回 409 ROSTER_DEADLINE_PASSED。档案独立保存，不预占号码或名额。选中的球队成员身份失效返回 409 CLUB_MEMBERSHIP_CHANGED。正式提交仍须分别授权报名和相册，服务端复核号码冲突及外援限额。详见[本届约束](handoffs/ROSTER04.md)。

无权访问隐藏为 404，过期版本、冲突或未锁定提示 409，缺项或无效数据提示 422。密钥不可用时保护性失败。脱敏预览不包含完整身份证和住址，完整身份证仅进入授权下载的报名表。

## FANUI05 · 微信投稿与原片格式

小程序首页和赛事入口新建投稿时都发送 `promoConsent: false`、`commercialConsent: false`，品牌为空、渠道为空数组，不提交授权期限。供主办方审核和本机构管理员内部剪辑，不产生宣传、商业许可。保留其他客户端已有的明确授权流程和已提交素材的撤回、下载权限校验。

新任务首次调用 `PUT /v1/fan-media/assets/:assetId/parts/:partNumber` 必须先上传第 1 段。无上传会话时先传其他段会返回 422，错误字段为 `partNumber`，不初始化 COS。首段识别出的格式同时用于私有对象扩展名、COS Content-Type 和素材记录。已有会话继续沿用原键与 uploadId，根据 receivedParts 补传。对象路径、密钥不进入投稿响应。见[存储说明](operations/admin-object-storage.md#fanui05-控制台预览)。

## FANUI10 · 临时视频预览

`GET /v1/orgs/:orgId/fan-media/items/:assetId/preview-proxy` 供同源后台使用。与 `/preview` 共用会话、机构或赛事的当前访问权限和完整性检查。撤回、人物禁用、对象已清除、无摘要或未收齐均不可预览。合法退稿复核保留原预览入口，代理拒绝退稿。代理轮询和缓存命中仍逐次鉴权并记预览审计，不授予下载、宣传或商业权利，不返回对象地址或签名。

- 202 及 `Retry-After: 2` 表示正在准备或正在处理其他任务。204 表示无法生成或超出限制，前端可使用同源原预览。旧 API 不识别此路径的 404 亦可兼容回退。预载返回 401 时释放全部临时预览并复核会话。403 或带 `X-Preview-Proxy: 1` 的 404 停止对应素材的预览。
- 准备完成返回 `video/mp4`，私有、禁止缓存、仅同源。复用原有流式处理的 200、206 与 416。服务端以内存临时复用，每一份隔离到机构、用户、会话、素材和原对象摘要。客户端仅保留当前工作台使用中的 Blob URL，素材更换、刷新、注销或工作台卸载后释放。
- 支持 MP4/MOV，原始文件最多 128 MiB、120 秒、平均 61 fps，超限或无法保持时长和帧数时回退。每个服务实例只运行一项转码，成功缓存最多 5 分钟，失败退避 30 秒，合计至多四项。临时文件写入前取消目录链接，不向 COS 写回派生物。
- `/original`、项目及审核接口保持原有规则。未变更数据库结构和权限。

## FANUI08 · 个人选片项目

在 `/v1/orgs/:orgId/fan-media/projects` 上读写。GET 与 POST 均要求当前会话、素材库访问权限和 `X-Project-User`（页面初始登录账号 ID）。该请求头只检测其他标签切换账号，缺失或和登录账号不符时返回 403 PROJECT_ACCOUNT_CHANGED，实际身份及范围始终取服务端会话与有效机构、赛事任职。

- GET 返回 `data.projects`，只列本机构本人项目，按更新倒序。项目格式为 `{id, name, version, shots: [{assetId, startMs, endMs, note}]}`。失效、撤回、禁用、越权等素材返回空占位 `{assetId: "", startMs: 0, endMs: null, note: ""}`。保留位置，隐藏编号与备注。
- POST 提交完整项目。新项目由客户端生成 UUID，version=0 创建，更新携带当前版本。成功 200，data 为版本加一的项目。过期版本或重复创建返回 409 VERSION_CONFLICT，编辑者可选择另存副本。标题 1–60 字，最多 100 镜头，备注最多 80 字。照片只允许 0 至 null，视频以整毫秒标记 0 至 86400000 以内的非空区间，null 表示片尾。媒体实际时长由解码后的播放器校验。每次保存逐项验证素材可见性及可用性，不可用返回 404，非法字段或区间返回 422。
- 同一原片允许多段，CSV 保持镜头顺序。独立原片下载沿用 FANUI07 的逐条原片接口、权限和审计。项目不创建剪辑包、不更新审核和授权，不含对象地址。

## FANUI07 · 管理员下载原片

机构素材库和赛事素材列表逐项返回 `canDownloadForEditing`。本机构有效的 ORG_OWNER 和 ORG_ADMIN 可直接下载已完成的首页或赛事投稿，包括历史无宣传许可的原片。可下载状态为 pending_review、needs_changes、accepted、adopted。已清理、人物许可 blocked、缺失原片键或校验摘要、未收齐字节均不可取用。小程序上传说明同步告知内部剪辑用途，保留原来的投稿撤回操作。

`GET /v1/orgs/:orgId/fan-media/items/:assetId/original?purpose=internal_edit` 仅接受该用途参数。每次请求含 Range 续传均基于当前登录、机构、角色和锁定的素材复核。无登录 401，无本机构管理员身份、跨机构、未传完、已清理或已撤回 404，退稿或人物禁用 403，混入其他参数或传 owner 为 422。返回同源原片文件流和原有 Range 响应。更新下载记录和审计，不改变审核结果或生成用途许可。历史客户端、宣传、广告、用途剪辑包和赛事原有对外取用接口仍按原规则校验。

## FANUI06 · 机构选片工作台

在 `/v1/orgs/:orgId/fan-media` 下，`GET /workbench` 返回有权查看的赛事、本人创建的机构草稿剪辑包（含可见素材 ID）和最近 100 份原片的本人下载请求时间。记录只证明发起过请求。工作台不返回 COS 地址。精选仅在本机浏览器按机构和账号保存素材 ID。

`GET /library` 按上传时间、ID 倒序，每批最多 80 份。下一批传 `before=<nextCursor>`，末页返回 `nextCursor: null`。逐项返回 `canReview`、`promoUse` 和 `commercialUse`（后两项含 ok、reason）。赛事工作人员的可见范围取决于有效分工。纯剪辑或直播人员不能审核，投稿人不能自审。赛事目录只向机构所有者和管理员展示全部，其他人员仅见有效分工。赛事项含 canAssign。机构审核人员还需具有目标赛事的管理或审核分工，改绑时同时校验原赛事权限。

`POST /packs` 可传 `packId` 追加到本人的机构草稿包，需保持原用途、品牌与渠道。后端逐份复核授权，返回 included 与 excluded。剪辑包不复制原片，也不授予新的使用许可。预览和下载按请求重新鉴权，原片请求必须带 purpose，商业用途还需 brand 和 channel。无有效对外许可、已撤回或受限的原片不得用于对应宣传或商业剪辑包。

机构素材预览与原片下载直接回传文件流。全量 200，单段 Range 206，不可满足的范围 416。私有签名仅供服务端内部读取，响应禁缓存。浏览器兼容性影响 MOV 和特定视频编码的解码，不进行云端转码。

## FANUI03 · 首页直传与素材库

已登录用户可以不带 `publicEventId` 调用 `GET /v1/fan-media/limits` 和 `POST /v1/fan-media/assets`。来源由服务端决定：没有公开赛事标识就是 `DIRECT`，接收机构只读 `fan_media_intake`。未配置时 409 `INTAKE_UNCONFIGURED`。普通用户不能在请求里指定机构。赛事深链仍走原来的 `EVENT` 路径。

`uploadedAt` 是服务端确认对象校验通过的时间。`capturedAt` 只在请求提供可信拍摄时间时有值。创建任务的时间是 `createdAt`。审核写入审核时间。展示时换算为 Asia/Shanghai。

机构素材库不经过赛事：

| 方法    | 路径                                              | 作用                                                                             |
| ------- | ------------------------------------------------- | -------------------------------------------------------------------------------- |
| GET     | `/v1/orgs/:orgId/fan-media/library`               | 当前机构已完成上传。可按 source、kind、status、consent、q、range 或 from/to 筛选 |
| GET/PUT | `/v1/orgs/:orgId/fan-media/intake`                | 读取或设置接收机构。多机构只能由平台操作员指定                                   |
| POST    | `/v1/orgs/:orgId/fan-media/items/:assetId/review` | 按机构或赛事审核角色校验，禁止自审                                                               |
| GET     | `.../preview` 与 `.../original`                   | 预览、管理员内部剪辑下载或按用途许可取用原片                 |
| POST    | `.../assign`                                      | 把首页直传事后关联到本机构赛事，不改原始上传记录                                 |
| POST    | `/v1/orgs/:orgId/fan-media/packs`                 | 按宣传或商业授权建剪辑包，不符合的文件排除                                       |

没有会话 401。跨机构、投稿人审自己的素材、未完成上传，都按不存在处理。商业下载没有有效商业授权时 403。存储不可用 503，不返回成功。

## WXKEY02 · 协议、连接和开关

沿用 WXKEY01 的 `/v1/platform/wechat-credentials`。管理模式下在 data 增加 console，包含 revision、draft、published、publishedAt、checkedAt、checkStatus、checkFresh、registrationAllowed。无记录时文档、时间和检测状态为 null。draft 是下表的 policy，published 另含服务端核定的 SHA-256 digest。顶层 version 为凭据版本。agreementReady、wechatLogin、canRegister 表示实际能力。管理模式未启用时不返回 console，新增写接口拒绝操作。

下列路径都以此地址为前缀，使用同源 POST 和新鲜的 ACTIVE 平台操作员 Cookie 会话。JSON 须携带 expectedVersion 和 expectedRevision 两个非负整数。成功返回 200 和新快照，revision 加一。版本冲突为 409，操作员需重读后重新确认。提交前重新鉴权，事务内写审计，不保存微信响应、正文到审计或任何明文密钥。

| 路径      | 其他输入                                                                                   | 结果                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| /draft    | policy 对象，包含 version、effectiveDate、operatorName、contact、terms、privacy 六个字符串 | 可含空字段，最多 512 KiB，仅平台可见                                                                                                   |
| /publish  | approved 为 true                                                                           | 校验并发布已保存草稿，清空草稿。版本及摘要保留，禁止复用历史版本。开关不变                                                             |
| /check    | 无                                                                                         | 只检测 ADMIN 已保存凭据，与保存操作共用每人每 10 分钟 10 次上限。读取 checkStatus 判断 OK、REJECTED 或 UNAVAILABLE。不会开启或停用登录 |
| /switches | wechatLogin 和 canRegister 两个布尔值                                                      | 注册依赖登录和服务端个人注册上限。开启需已发布协议及当前凭据 30 分钟内的成功检测。关闭无需检测，关登录时同时传两个 false               |

发布复用移动登录既有校验。版本使用 1–80 位英文字母、数字、点、下划线或短横线。生效日为不晚于北京时间当天的 YYYY-MM-DD，主体 2–200 字、联系方式 3–300 字，两份正文分别 100–60000 字，内容不同且无占位信息。公开 `GET /v1/auth/mobile/capabilities` 只读已发布协议。每个请求读取当前状态，登录换码后重新检查。切换开关同时作废待完成的微信挑战。关闭登录不撤销已签发会话。首次启用后，原 `/v1/auth/register-participant` 入口持续关闭，后台密码登录保留。

详见 [交接与切换边界](handoffs/WXKEY02.md)。

## WXKEY01

平台操作员 Cookie 会话。GET 和 PUT `/v1/platform/wechat-credentials` 都返回 data/meta，禁止缓存。PUT 需要同源 Origin，JSON 只接受 appId、appSecret、expectedVersion，首次保存版本为 0。每个管理员 10 分钟内最多向微信提交 10 次核验请求。响应只有 appId、configured、source（ADMIN / SERVER / NONE）、version、canSave、updatedAt、wechatLogin、agreementReady、canRegister，不包含 AppSecret、微信返回的令牌或加密数据。

核验时释放数据库连接。写入前重新核对会话、平台角色、历史 AppID 和版本，用唯一行及版本条件防止覆盖并发更改。事务同时写入仅包含版本的审计元数据。无会话 401，非平台操作员、跨源或恢复隔离写入 403，版本或 AppID 冲突 409，格式或凭据错误 422，限流 429，根密钥或微信服务不可用 503。详见[部署交接](handoffs/WXKEY01.md)。

## WXAUTH06：移动端双凭证（默认关闭，正式协议待确认）

前缀 `/v1/auth/mobile`，均使用现有 HTTP envelope 与 Cookie 会话，手机号限定中国大陆 +86。已有管理端邮箱请求合同仍兼容，移动专用会话的 user.email 可为 null。

| 方法              | 返回与权限                                                                                                                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /capabilities | 真实可用的 wechatLogin、phoneLogin、canRegister 与完整批准协议（version、digest、effectiveDate、operatorName、contact、terms、privacy），未批准不开放                                                            |
| GET /status       | 已认证会话的双凭证绑定状态、脱敏手机号与可解绑能力                                                                                                                                                               |
| POST /challenges  | method=WECHAT/PHONE；purpose=LOGIN/BIND/REAUTH；明确 consent；LOGIN 携协议版本、摘要、同意；BIND 需单次重认证令牌；REAUTH 指明 BIND/UNBIND/CLOSE_REQUEST/CLOSE_CANCEL。手机号仅 PHONE 必需，服务器生成且限时挑战 |
| POST /verify      | 单次 challengeId/state/code 完成验证，返回真实 session + Cookie 或绑定状态或单次重认证令牌；失败不创建会话                                                                                                       |
| POST /unbind      | 当前会话、方法和限定用途二次认证；不得移除最后可用凭证，撤销旧会话                                                                                                                                               |

正式启用双登录前需真实 AppID、审核版政策、短信服务审核和旧账户迁移；新注册必须同步关闭旧公开个人注册和旧微信认证，不受理任何按历史联系人自动归属。无真实供应商调用的合成测试不视为生产验收。

## MEMBER02：机构软件会员（已合入main；生产未更新）

实际源码合同：[membership.d.ts](../packages/contracts/membership.d.ts)。复用原CommerceService、付款/退款账本、幂等与权限，不从会员身份派生平台、机构管理、记分或确认角色。

| 方法与路径                                     | 身份及最小输入                                                                    | 返回/约束                                                                  |
| ---------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| GET `/v1/orgs/:orgId/software-membership`      | 当前机构读取权                                                                    | 机构计划、原订单、购买期、原激活分配；跨机构404，无会话401                 |
| GET `/v1/platform/software-membership`         | 原有效平台运营身份                                                                | 平台范围；不借机构owner提升平台权限                                        |
| POST 机构路径`/orders`                         | 机构owner；commandId/planId/expectedMembershipVersion                             | 只依据可售版本与全量资格创建原订单，eventId=null；不收前端金额/额度/有效期 |
| POST 机构或平台路径`/orders/:orderId/commands` | 原买方/独立平台操作员规则；commandId/type/expectedOrderVersion及操作所需原因/引用 | 复用原收款/独立确认/原单查单/原退款，未知不制造成功                        |
| POST 平台路径`/plans`                          | 平台运营；commandId/code/name/CNY amountFen/tier/durationDays/reason              | PRO或BUSINESS、30或365天，固定服务端额度；不可变版本                       |
| POST 平台路径`/plans/:planId/commands`         | 平台运营；原SET_AVAILABILITY及catalog版本CAS                                      | 下架不停止已付款购买期                                                     |

`serverTime`是DB核对时间；`membershipVersion`为全量准入事实的确定性CAS摘要，不是授权。`purchasablePlanIds`仅为当前服务端允许的版本，写入仍加锁重核。`historyTruncated`分别标plans/orders/periods/allocations；用量/资格不从返回的有限列表推算。会员订单`activated`表示至少一届实际消费，不表示“已付款/已到购买期”。所有金额为整数分，客户端建议模板不会发布正式价格。

买方新增显式`CLOSE_NATIVE`（原因4—500字）及可选`canCloseNative`能力；可选字段缺失视为无此动作。先验签查原单，SUCCESS正常结算；NOTPAY才对原单发关单，再验签查CLOSED才取消。204ACK/超时/未知/PAYERROR/REVOKED不释放；取消终态不能被后来矛盾SUCCESS重开。Native QR需另一设备微信扫一扫，未提供小程序本机JSAPI会员付款。原EVENT报价JSON/hash形状不加会员默认字段，旧commerce工作空间按目标分流。

购买期为固定秒数半开窗口，年费全期36/120届不月重置；仅同档同周期末30天内预购一个连续下期。首次Native起点SQL取原paid_at与原created_at较晚者以处理秒精度，原付款证明不改；线下为原付款，续费精确接parent.end（保PG微秒）。已激活届不随会员到期停赛；首次发布扣一次，原按届先使用，未决原款先解决。详见[规则](design/MEMBERSHIP_SYSTEM.md)及[实际验收](tasks/MEMBER02.md)。

## MEMBER01：按届权益的只读状态投影（已合入main，非订阅）

原GET `/v1/orgs/:orgId/commerce` 和平台commerce工作空间的每个entitlement新增可选成对 `activationStatus`、`statusCheckedAt`；值READY/EXPIRED/ACTIVATED/REVOKED/REFUND_PENDING/UNAVAILABLE，来自同一查询的原订单/激活/撤销事实及DB clock。相等截止即过期；已激活赛事不因截止过期停用。字段是读快照，不是授权令牌，首次发布仍走原锁定激活guard。旧API缺少两字段时客户端不推断READY；未知/不成对或与READY/EXPIRED/ACTIVATED事实矛盾则拒绝响应。模板草稿无需新端点，发布与采购仍走原不可变套餐/订单。MEMBER01本卡没有新增月年会员API或Migration；后续增量见上方MEMBER02。[规则](design/MEMBERSHIP_SYSTEM.md)、[交接](handoffs/MEMBER01.md)。

## DOC006：六项API增量设计入口（提案，不是已实现合同）

2026-11-01：[六项设计](design/REMAINING_SIX_FEATURES.md)列出各功能现有路由复用和拟议增量；其中地图需扩展POST搜索视野及DTO，保险复用`/v1/insurance`编排接真实驱动，撮合/派单增加需求与原子转单，培训/广告增加独立交易来源及相应消费者。

本轮没有修改API源码、共享类型或运行路由。专项中标为候选的路径/字段须在实施卡冻结后统一实现，所有现有鉴权、组织归属、版本、命令回执、UNKNOWN恢复及资金事实约束继续生效，禁止只实现前端或将Mock当真实结果。

## LIVEUI01

沿用 [StreamingCommand](../packages/contracts/streaming.d.ts) 和公开赛程。无新增路由。默认赛程沿用原字段白名单，仅直播看台使用扩展视图。

- GET /v1/orgs/:orgId/matches/:matchId/streaming 的 match 增加赛事名、主客队名、开赛时间与场地名。目标状态 platformState 为 UNKNOWN 或 MANUALLY_VERIFIED，分别返回可选公开账号 publicAccountName 和可空核验时间 verifiedAt。已连接本身不会发表账号。
- POST 同路径下的 /commands 增加 VERIFY_TARGET、HIDE_TARGET，使用原有 clientRequestId、sessionId、expectedVersion 和单个 channelId。仅有管理权限者或该会话当前采集用户及登录会话可操作，核验还要求有效主源、推送及账号。操作更新版本，只有绑定当前设备和租约的 HEARTBEAT 可带较早版本续租，不改变意图。
- GET /v1/public/events/:publicEventId/schedule?view=live 使用独立分页游标。每一页均需带 view=live，行可增加 groupKey 和 liveChannels。仅冻结的小组循环轮次且双方同组时带组号，淘汰赛不继承。仅公开、LIVE、无裁决的当前有效场次可返回已人工核验的账号数组，每项仅 platform（WECHAT_CHANNELS 或 DOUYIN）、publicAccountName 和 verifiedAt。无可见目标则省略。客户端不可凭组织频道标签或连接状态推断可观赛。

## EXPANSION8：分支源码合同（实际外部未验）

所有写入口继续同源Origin、服务端当前身份/角色、版本和原命令幂等校验；仅受控微信支付回调和验签保险notice采用供应方签名认证。投保/付款/native callback/发送受理分别不等同于保单生效、已收款或已送达。

| 功能                     | 入口及共享合同                                                                                                                                                           | 当前业务边界                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 手机直播、比分合成、分发 | `/v1/orgs/:orgId/matches/:matchId/streaming`、`streaming/commands`；[streaming](../packages/contracts/streaming.d.ts)                                                    | 独立批准、短租约、epoch/fence、可信频道和费用上限；STOP未知保留占用，重连须显式；当前LIVE_RECORDING授权撤回即阻断                                     |
| 全场录像、转码、集锦     | `/v1/orgs/:orgId/broadcasts/:sessionId/media`、`media/commands`；私有artifact及32字节公开key内容                                                                         | 实际FFmpeg/ffprobe/哈希；集锦只用明确校准PTS锚点；派生链继承源撤回，旧赛果确认失效禁新公开；MP4不在DB dump内                                          |
| 在线保险、独立预审       | `/v1/insurance`、quotes/purchases/orders/commands/document；`/v1/orgs/:orgId/entries/:entryId/qualification-precheck`；[insurance](../packages/contracts/insurance.d.ts) | 完整DRAFT本人显式REQUEST后独立预审；原operation UNKNOWN只查不新投/退；供应商端付款，平台不伪造出单；不可变policy facts保存历史PDF，历史文档不恢复保障 |
| 业务真实资金             | `/v1/trades/preview`、source/orders/payments/refunds/deductions/settlements；[trade](../packages/contracts/trade.d.ts)                                                   | 预创建服务端条款/金额及显式同意，旧无绑定来源免费；JSAPI当前微信绑定双核；退款占用/独立审批、当前money_version账日对账/分账回退，实收与履约分开       |
| 微信订阅、消息中心       | `/v1/me/notifications`、settings/intents/confirmations/subscriptions/revoke；[notifications](../packages/contracts/notifications.d.ts)                                   | 关注不等于订阅；原业务事务capture、DB开赛窗口/扇出/失败outbox；SENDING网络未知不自动重发，当前来源/授权失效立即隐藏/停发                              |
| 全国统一搜索             | `/v1/public/search`；[unified-search](../packages/contracts/unified-search.d.ts)                                                                                         | EVENT/TEAM/PLAYER公开白名单、城市/行政区、query-bound cursor；当前来源及青年PUBLIC_ARCHIVE用途逐次重核，不返回私有编号                                |
| 账号自助注销             | `/v1/account-closure/capabilities`、me/requests/cancel；[account-closure](../packages/contracts/account-closure.d.ts)                                                    | 当前密码重认证、默认零延期/自选0—7天；真实六域阻塞、busy重试、撤会话/授权并保留必要不可变历史；旧备份依永久quarantine隔离，不声称tombstone覆盖旧备份  |
| 青年与监护人             | `/v1/me/youth-guardians`、event youth-policy/data-invitations/guardian-requests、私有proof；[youth-guardians](../packages/contracts/youth-guardians.d.ts)                | <14资料处理预同意与参赛/宣传/档案/录播各用途分开；双方现有独立账号+独立机构审核；版本pin，撤回不改旧比分；政策按赛事显式启用，默认18为产品阈值        |

参考配置、真实外部准入、媒体持久化和恢复隔离见[运行边界](EXPANSION8_OPERATIONS.md)。当前分支尚未完成隔离全链验收。

## EXPANSION8 实施增量（分支开发中）

E04低层支付适配增量：WechatPayClient新增显式allowJsapi配置与JSAPI下单/预支付RSA参数，默认仍只接受旧NATIVE通道；Native/JSAPI仅显式profitSharing:true时发送settle_info.profit_sharing。raw openid只能由服务端可信code交换及当前绑定核验获取，不是HTTP输入字段；wx.requestPayment返回值不改变PAID状态，仍需原商户验签通知/主动查单。当前provider源码55测试通过，真实商户和交易业务接线待验。协议依据为[微信支付官方JSAPI SDK文档](https://github.com/wechatpay-apiv3/wechatpay-go/blob/main/docs/payments/jsapi/JsapiApi.md)。

E06新增匿名 `GET /v1/public/search`：q必填1—80字符、kind=ALL/EVENT/TEAM/PLAYER、city可选且与regionId/catalogVersion互斥、limit默认20且最多20、cursor绑定原查询/分类/地区/页宽。文本按字面匹配，通配字符不扩大查询。只返回kind/publicKey/displayName/city/startsOn/endsOn及asOf/nextCursor/notice，私有ID、身份、联系方式与写权限不出结果；空档案无当前有效公开来源则不搜索。地区依据已公开来源赛事，不把球员资料中的地址公开。每页复核当前目录/公开档案授权和来源；来源/主体变更时重读或安全失败，不依赖旧缓存。首页入口、分页与迟到响应保护已写，真实PG与目标环境验收待证，详见[E06](tasks/E06.md)。其余EXPANSION8模块仍实施中，不把provider接口或DDL草稿写成完整已上线功能。

## COMPLETION22 当前契约增量

2026-10-31 Asia/Shanghai；当前源码支持下述增量，整合与环境状态见[总任务](tasks/COMPLETION22.md)、[当前状态](CURRENT_STATUS.md)。下方P01至C03等段落保留历史实施范围，本节与当前共享契约覆盖其中已过时的“未实现”描述；不能由源码支持推断正式外部服务或生产已启用。

`EventFormat` 的完整取值为 `ROUND_ROBIN | GROUP_KNOCKOUT | SINGLE_ELIMINATION | DOUBLE_ROUND_ROBIN`，与[运行时枚举](../packages/contracts/index.js)及[共享类型](../packages/contracts/index.d.ts)一致。`DOUBLE_ROUND_ROBIN` 是独立赛制，使用 `DRR_CIRCLE_V1`；每对球队主客互换各打一场，共n(n−1)场，不能按单循环场数截断或只在客户端加标签。原 `ROUND_ROBIN` 仍使用 `RR_CIRCLE_V1`，既有赛事不自动转换。

单淘汰/分组接淘汰的排赛policy可显式指定 `thirdPlaceMatch:true`；false或省略保留旧规范化形状及hash。启用后半决赛负者进入季军赛，冠军赛与季军赛来源分别校验并独立确认，赛事闭赛和套餐额度包含季军赛；旧默认继续不设季军赛。排时优化只生成有界建议，不承诺全局最优或占用正式资源；采用/发布仍检查CAS、当前来源、跨业务日历及会话有效性。

| 能力                         | 当前入口/权威共享类型                                                                                                                                                                | 关键约束                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 双循环/排程/晋级优化         | 原schedule-revisions及后轮发布；[scheduling-completion](../packages/contracts/scheduling-completion.d.ts)、[knockout-optimization](../packages/contracts/knockout-optimization.d.ts) | 独立算法、完整两回合；来源与休息/比赛日间隔不由客户端绕过                                                                        |
| 版本模板与办赛向导           | `/v1/orgs/:orgId/event-templates`、`event-template-commands`、`events/:eventId/setup-guide`；[event-templates](../packages/contracts/event-templates.d.ts)                           | 模板只复制配置，不复制人员、日期、权限或公开状态                                                                                 |
| 招募/导入/本届邀请/海报      | `/v1/public/recruitments/:publicId`及所属机构的recruitment、team-import、event-invitations、posters；[recruitment](../packages/contracts/recruitment.d.ts)                           | 招募与正式观赛授权分开；导入先预览；邀请不授机构权限；海报逐次核当前来源与照片许可                                               |
| 行政裁定                     | `/v1/orgs/:orgId/events/:eventId/exception-rules`、`matches/:matchId/exceptions`及其proposals/review；[match-exceptions](../packages/contracts/match-exceptions.d.ts)                | FORFEIT/CANCELLED独立审批及撤回；READY读取真实scoring state；不伪造0比分/个人统计；消费后的来源不能直接撤回                      |
| 专业统计/阵容/持久离线命令   | 现有记分commands及受控离线意向；[professional-statistics](../packages/contracts/professional-statistics.d.ts)、[scoring-offline](../packages/contracts/scoring-offline.d.ts)         | 显式采集、权威时钟、原命令顺序和fence；未知先核回执，冲突不自动合并；未采集保持未统计                                            |
| 公开长期档案                 | `/v1/me/public-archives`、`public-archive-sources`、`public/archives/:key`；[public-archives](../packages/contracts/public-archives.d.ts)                                            | 独立发布/撤回及来源授权，明确身份关联，禁止按同名合并                                                                            |
| 地点/球场与人员预约/球队约赛 | `/v1/public/local-listings`、`local-search`、`local-location`；私有local-services、local-bookings、local-matchups；[local-services](../packages/contracts/local-services.d.ts)       | 原子锁位、DB到期释放、真实履约和一次性核销；地图未配时保留手选，不能伪造定位成功                                                 |
| 工作人员                     | `/v1/orgs/:orgId/staff-configuration`及commands；[共享类型](../packages/contracts/index.d.ts)                                                                                        | 现有机构/赛事角色，缺行CAS和锁后session尾核；不能凭orgId扩权                                                                     |
| 治理/城市运营/赞助/经费公示  | `/v1/me/governance`、`platform/governance`、city-operations、机构sponsorships/public-ledgers与对应公开入口；[governance](../packages/contracts/governance.d.ts)                      | 城市+机构+动作授权；独立审核/发布；真实曝光去重；账务是线下事实公示，不是钱包或募款                                              |
| 邮箱验证/找回                | `/v1/account-recovery/{capabilities,me,reset-requests,verification-requests,consume,receipts,cancel}`                                                                                | 重置码15分钟/验证码24小时、单次token、会话撤销；新有效同账号码可核对/取消旧unknown，迟到原请求受取消墓碑阻断；通道受理不代表送达 |

正式微信/地图/邮件、真实支付/在线投保和DOC005多平台开播不由上述合同自动开通。精确字段与方法白名单以对应共享类型及控制器为准；保持每请求资源归属、当前授权、版本与未知请求恢复规则。

## C03增量（已合并PR11，生产未更新）

精确DTO见 `packages/contracts/index.d.ts`，本轮范围及执行证据见[C03任务](tasks/C03.md)和[交接](handoffs/C03.md)。以下合同已由最终CI39941294620验证并合并，合并后检查状态以交接为准。

| 私有入口                                                  | 输入与语义                                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| GET `/v1/orgs/:orgId/events/:eventId/lifecycle`           | EventLifecycleData：赛事、已确认/总场次、完赛门槛及capabilities                                                  |
| POST `/v1/orgs/:orgId/events/:eventId/lifecycle-commands` | 精确`{type:COMPLETE或ARCHIVE或REOPEN,expectedEventVersion,reason}`；reason去首尾空白4–500字，版本CAS与审计同事务 |
| GET `/v1/orgs/:orgId/events/:eventId/player-statistics`   | EventPlayerStatisticsData；无正式赛程summary=null，仅管理员或该届实际event_staff可读；仅match_staff不扩权        |

COMPLETE只从SCHEDULED/RUNNING进入COMPLETED，要求正式赛程、锁定排名规则、全部当前有效FINAL独立确认、完整排名及C02个人确认一致；撤销当前公开观赛身份。ARCHIVE只从COMPLETED进入ARCHIVED，不删除历史，可保留已显式签发的HISTORY。REOPEN从COMPLETED/ARCHIVED进入RUNNING，撤销当前公开/历史观赛身份，不修改任何单场FINAL；改分仍须原单场重开、更正及独立重确认。三动作仅管理员/实际EVENT_MANAGER；归属隐藏404，可见但无写权403。

COMPLETED/ARCHIVED拒绝记分业务命令及新建/续租控制权；读取、释放控制权、人员授权管理与安全撤权继续沿用原规则。关闭后报名/排赛/改期不能回写。生命周期按原actor/session→org→event锁序，event UPDATE与记分event SHARE串行，不开启嵌套事务。

原公开授权命令新增ENABLE_HISTORY。ENABLE仅SCHEDULED/RUNNING，创建LIVE；ENABLE_HISTORY仅COMPLETED/ARCHIVED且全部有效FINAL，创建HISTORY及全新公开键。DISABLE在任何状态可用且不依赖健康结果源。publication.purpose可选，旧响应缺省LIVE；公开读必须同时匹配事件状态与授权用途。完赛/重新开放后旧键永久失效；归档本身不隐式发布。公开白名单不新增球员身份，OBS独立TTL/撤销与授权保持不变。

球员汇总只纳入当前有效确认PLAYER_BASIC，重开整场退出，重确认最新一次；TEAM_ONLY有效确认与待确认分别计数。源确认、状态、冻结名单一次SQL statement取证；固定名单键为entryId+rosterRevisionId+memberId，不跨届/跨报名自动合并。总得分共同名次，不以犯规破同分。rosterSampleMatchCount标为“采集名单场次”，不声称实际上场。coverageComplete与attributionComplete分别表示全场采集覆盖和已有逐人样本且无未归属；高级统计继续未统计。sourceHash绑定算法/赛程/确认/固定名单/数据及覆盖且不含asOf，不建第二套结果。

## C02增量（PR10已合并，生产未更新）

2026-10-23：精确类型见 `packages/contracts/index.d.ts`，实施/验收状态见[C02](tasks/C02.md)。旧公开/OBS DTO不变。以下已通过最终隔离CI并整合main，不等于生产已更新：

- 登录POST `/v1/auth/login`继续接收 `{email,password}`，email值可为邮箱或唯一用户名，返回会话DTO及资源权限不变。注册仍邮箱专用；密码策略未降低。用户名分配与凭据维护仅走[受控CLI](ACCOUNT_MAINTENANCE.md)，不是新增匿名HTTP接口。
- PREPARE_MATCH.payload可选 `collectionMode: TEAM_ONLY | PLAYER_BASIC`，缺省TEAM_ONLY且准备后不可变；START_MATCH不接受该参数。
- RECORD_STAT/ADD_CORRECTION/REPLACE_STAT.payload可选 `memberId: uuid | null`。非空仅允许本场本侧冻结球员的得分/犯规；未传或null为未归属，REPLACE未传则保留旧归属，跨side替换原有球员须显式指定新归属或null。旧输入不补默认字段，保留旧命令hash。
- 私有Workbench新增 `playerRoster:{home,away}`；私有Snapshot/确认新增nullable `playerStatistics`，PLAYER_BASIC按双方players及unassigned给出分数/犯规，个人与未归属合计等于球队统计，TEAM_ONLY为null。`collected.playerStatistics`只表示本批基础采集，不代表篮板/助攻等已采集。
- 自动排时建议在前端预览与人工采用，写入仍调用原allocations/CAS，检查与发布仍由服务端授权；不新增绕过校验的排赛API。
- 公开SVG/CSV/打印只消费原白名单公开数据，重新读取授权和完整分页；不新增私人名单读取、上传服务或永久有效分享授权。

目标契约：v0.2；更新：2026-10-22。P01、P02、P03-A、P04-A、P05-A、P05-B及P06-A均已整合main，DONE / MAIN。P06-A已通过[PR #7](https://github.com/xyq-dev/small-city-basketball/pull/7)合并main `f8af5c99fba294a40334c49a5d2e32f80c6acbf9`，DONE / MAIN；最终验收source `addeb8f38c016ea60d3a9c3bd7de3e34e1c70d11`、tree `2a719b4b3e8fd4f67996144c687f5bbb72902519`。[最终CI39758913295](https://github.com/xyq-dev/small-city-basketball/actions/runs/39758913295)全部成功：372项源码（admin171／API201）、123项独立PG、001→006隔离执行／复跑checksum、真实PG18.6重启与39表完整指纹、12Mock及桌面7＋手机7真实API官方Chromium151.0.7922.34浏览器。正常及故意失败流程只清本次owned子库，控制库保留。 身份、报名冻结、排赛、记分、排名／公开观赛及独立只读包装的实际合同见第5–10节；历史证据见[TESTING](TESTING.md)。完整P03/P04/P05/P06仍有文件／小程序、其他赛制／改期、可靠离线／专业统计及媒体等后续范围。原生OBS／CEF、生产及备份恢复未验收。

## 1. 通用约定

- 私有路由前缀 `/v1/orgs/{orgId}`，每次验证登录身份、资源归属及具体动作权限。工作人员还验证机构成员状态和赛事分配；领队/球员验证球队授权、本人绑定或有效邀请，不要求成为机构工作人员。路径 orgId 不构成授权。未知或跨租户资源返回 404；已可见资源但无动作权限返回 403。
- JSON 成功响应 `{data, meta:{requestId}}`；列表为 `{data:[],meta:{requestId,nextCursor}}`。游标分页默认 `limit=20`、最大100；允许的筛选/排序由各路由白名单限定，不能接收任意 SQL 字段。
- 错误响应 `{error:{code,message,requestId,details?}}`；details 不回显证件、密钥及内部查询。401 未认证；403 无权限；404 资源不可见；409 并发/幂等/租约冲突；422 字段或业务守卫失败；429 限流。
- 有版本的修改按路由发送 `expectedVersion/expectedEventVersion/expectedMatchVersion` 等明确字段，成功返回新版本。P05-A命令使用body中的 `commandId` 实现作用域幂等，不使用HTTP `Idempotency-Key`；通用header幂等机制尚未实现。P03邀请安全重复接受见第6节，P05命令先当前动作授权再查重，均不返回已失去权限的历史响应。
- 时间戳采用 ISO 8601 UTC；赛事日期用 `YYYY-MM-DD`，另带有效 IANA timezone。所有枚举大写；客户端不能自行提交创建者、审批人、角色或资源归属为权威值。

角色：`ORG_OWNER / ORG_ADMIN` 管理机构；`EVENT_MANAGER` 管指定赛事；`REVIEWER` 审报名；`SCORER` 管指定场次记分；`STREAMER` 管直播包装；`TEAM_MANAGER` 管自己的球队报名；`PLAYER` 仅管理本人资料。平台运营权限独立，公开 VIEWER 无私有写权限。

## 2. P01 Mock 合同

后台表单与 Mock adapter 先约定以下对象，不提前实现真实登录或机构隔离：

```ts
type EventFormat = 'ROUND_ROBIN' | 'GROUP_KNOCKOUT' | 'SINGLE_ELIMINATION' | 'DOUBLE_ROUND_ROBIN';
type CreateEventInput = {
  name: string;
  startDate: string;
  endDate: string;
  timezone: string; // P01 固定为 Asia/Shanghai
  venueName?: string; // 可选，空白归一为未设置
  format: EventFormat;
};
// listEvents(filters)、getEvent(id)、createEvent(input)、updateDraftEvent(id,input,expectedVersion)
// 返回EventSummary/EventDetail，含id、上述字段、status、version、createdAt、updatedAt；新建固定DRAFT，列表/详情status使用EventStatus。
```

`name` 去首尾空白后必填，长度1–80字符；`startDate/endDate` 必填且日期有序；`timezone` 在 P01 固定为 `Asia/Shanghai`；`format` 必填且在枚举内。`venueName` 可选，去首尾空白后最长100字符，空白或缺省归一为未设置；读取 DTO 使用 `venueName: string | null`，UI 对 null 显示“待定”。长度与显示文案跟随 [UI 规格](UI_SPEC.md)。P02服务端已重复执行相同业务校验；Mock 中的权限标签不是安全验收。创建只产生草稿，不能从表单直接发布、收费或开放报名。

## 3. 目标路由清单

下表同时列出已实现入口与长期目标；P02、P03-A、P04-A及P05-A的实际权限、输入和响应以第5–8节及共享契约为准，P05-B已交付合同另见第9节。人员私密资料、保险附件、其他排赛赛制和OBS等目标入口尚不可调用。

下表私有路径均省略 `/v1/orgs/{orgId}`；资源 ID 需按其所属赛事/机构重新校验。

| 方法与路径                                            | 作用                         | 最低授权/阶段                                                                                                          |
| ----------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| GET/POST `/events`；GET `/events/{eventId}`           | 列表、创建草稿、详情         | 按授权赛事范围读取，列表也裁剪范围；有机构创建权限者建草稿；P02                                                        |
| PATCH `/events/{eventId}`                             | 编辑草稿                     | EVENT_MANAGER，版本匹配且 DRAFT；P02                                                                                   |
| POST `/events/{eventId}/commands`                     | 未设置的旧泛化目标路由       | C03完赛/归档/重开实际使用本页C03节lifecycle-commands；报名/冻结仍用registration-commands，赛程发布仍用revision publish |
| GET/POST `/teams`；GET/PATCH `/teams/{teamId}`        | 长期球队资料                 | OWNER/ADMIN创建；管理资料须OWNER/ADMIN或本队有效领队；P03-A已实现                                                      |
| POST `/teams/{teamId}/invitations`                    | 邀请既有用户管理球队         | 仅OWNER/ADMIN，绑定targetUserId；P03-A已实现                                                                           |
| POST `/events/{eventId}/entries`                      | 建立球队参赛草稿             | 本队有效TEAM_MANAGER；工作人员也须另有该队grant；P03-A已实现                                                           |
| PUT `/entries/{entryId}/roster`                       | 更新本届名单                 | 本队领队，版本和名单锁定检查；P03-A已实现                                                                              |
| GET/PATCH `/participants/{playerId}/profile`          | 读取/补充本人参赛资料        | 本人绑定；领队仅在赛事规则允许的受托字段范围内代填，不能默认读取全部证件；P03                                          |
| POST `/entries/{entryId}/commands`                    | 提交/撤回/审核/退回补齐      | 领队或独立 REVIEWER 按具体命令；P03                                                                                    |
| POST `/participants/{playerId}/insurance-evidence`    | 登记受控上传凭证引用         | 本人/本队领队；P03                                                                                                     |
| POST `/insurance-evidence/{evidenceId}/review`        | 审核凭证                     | REVIEWER；P03                                                                                                          |
| POST `/events/{eventId}/draws`                        | 分组抽签后续目标             | 尚未实现；P04-A单循环生成及重抽使用第7节schedule-revisions                                                             |
| POST `/events/{eventId}/schedule-revisions`           | 生成或有理由重抽单循环草稿   | P04-A已实现；具体输入、权限及能力边界见第7节                                                                           |
| POST `/schedule-revisions/{revisionId}/validate`      | 检查当前草稿并返回冲突       | P04-A已实现；管理权限及双版本检查                                                                                      |
| POST `/schedule-revisions/{revisionId}/publish`       | 一次正式发布当前草稿         | P04-A已实现；事务内重新校验，发布后不支持替换                                                                          |
| POST/DELETE `/matches/{matchId}/scorekeeper-lease`    | 获取/释放主记分租约          | 本match显式有效SCORER；P05-A已实现，见第8节                                                                            |
| POST `/matches/{matchId}/scorekeeper-lease/renew`     | 续约                         | 同session／tab／lease／fence绑定；P05-A已实现                                                                          |
| POST `/matches/{matchId}/commands`                    | 准备／记分／时钟／确认／重开 | 每type独立授权，P05-A统一命令已实现，见第8节                                                                           |
| POST `/matches/{matchId}/result-confirmations`        | 独立确认写入口的长期目标     | 尚未实现；P05-A使用commands的CONFIRM_RESULT，GET同名路径只读历史                                                       |
| POST `/matches/{matchId}/reopen`                      | 独立重开写入口的长期目标     | 尚未实现；P05-A使用commands的REOPEN_RESULT                                                                             |
| POST `/matches/{matchId}/broadcast-sessions`          | 绑定本场直播会话             | STREAMER；P06                                                                                                          |
| POST `/broadcast-sessions/{sessionId}/overlay-grants` | 签发只读包装授权             | STREAMER；P06                                                                                                          |
| POST `/overlay-grants/{grantId}/revoke`               | 撤销包装授权                 | STREAMER/机构管理员；P06                                                                                               |

全局身份路由单独使用 `GET /v1/me`、`GET /v1/me/organizations`（工作人员上下文）、`GET /v1/me/team-contexts`（本人球队/参赛上下文）。它们只返回本人可进入的范围，不因参加赛事而获得机构后台权限。

`POST /v1/invitations/{invitationId}/accept` 是已登录受邀者接受邀请的独立入口；验证令牌hash、有效期、用途、目标受邀者和未被消费状态，事务内建立限定资源绑定并记录接受，不能凭客户端给出的userId绑定他人。重复接受仅向同一已核验身份返回既有结果；撤销、过期、越范围的邀请拒绝。机构工作人员的邀请/撤权和平台套餐开通接口在 P02/P06 对应任务细化，不从本路由表推定已经实现。文件上传另设授权申请/完成接口，下载临时链接须重新鉴权，URL 不能永久公开。

P05-B已交付并验收第9节的公开event及其schedule／standings／嵌套match读取；旧目标 `/v1/public/matches/{publicId}/snapshot` 未实现，不是本卡入口。P06-A已交付第10节的`/v1/overlays/{overlayId}/bootstrap`及`/snapshot`；`/stream`与旧broadcast-session／overlay-grant管理目标未实现，不能混用。

## 4. 比赛命令和冲突

P05-A实际命令为 `{commandId,expectedVersion,type,payload,capturedAt,control?}`，control嵌套包含leaseId、fencingToken及clientInstanceId，不把凭据散落顶层。精确输入、控制要求和错误见第8节及[共享契约](../packages/contracts/index.d.ts)。当前只采集球队得分、犯规、暂停；有限正式排名及公开观赛见已验收的第9节，专业球员统计、一次投篮派生个人和球队统计及OBS包装仍属后续范围。

撤销和替换引用同场原统计事件；结束计分只进入PENDING_CONFIRMATION。确认使用命令expectedVersion检查精确当前match版本，并保存确认前的sourceMatchVersion／lastEventSeq。重开保留旧确认且标记待重确认，不直接返回LIVE；正式榜单的消费规则见已交付的第9节。

P05-A通过私有snapshot轮询读取，不提供SSE、WebSocket或outbox。后续实时消息应带版本、serverTime和有限投影，发现缺口后重取快照；视频和OBS不成为记分成功的前置条件。

## 5. P02 已整合契约

P02状态DONE / MAIN，范围已通过真实数据库和API浏览器验收；CI及交接见[TESTING](TESTING.md)。使用 `packages/contracts` 的SessionData/EventData。事件字段沿P01，私有API的每个赛事额外返回 `permissions:{canEditDraft:boolean}`，依据该场真实授权及DRAFT计算；Mock允许省略。机构EVENT_MANAGER可能只分配某场SCORER，因此前端不能用全局角色推断编辑权；服务端再次执行动作授权。

| 方法与路径                                        | 输入/响应与权限                                                                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/v1/auth/register`                          | `{email,password,displayName,organizationName}`，201返回SessionData并建会话；机构初始OWNER。生产默认关闭自主注册，没有邮箱验证/微信身份声明                         |
| POST `/v1/auth/login`                             | `{email,password}`，200返回SessionData并轮换浏览器Cookie；错误登录401通用文案                                                                                       |
| GET `/v1/auth/session`                            | `{user:{id,email,displayName},organizations:[{id,name,role}],teamContexts:[{orgId,organizationName,teamId,teamName}]}`；teamContexts由P03-A增加，仅本人当前有效范围 |
| POST `/v1/auth/logout`                            | 200 `data:null`，撤销当前令牌并清Cookie；无Cookie幂等退出                                                                                                           |
| GET/POST `/v1/orgs/{orgId}/events`                | 列表先授权裁剪，创建仅OWNER/ADMIN，初始DRAFT                                                                                                                        |
| GET/PATCH `/v1/orgs/{orgId}/events/{id}`          | OWNER/ADMIN管理本机构赛事；其他仅分配赛事可读，具体EVENT_MANAGER分配可编辑草稿；PATCH是完整CreateEventInput+expectedVersion                                         |
| GET `/v1/orgs/{orgId}/members`                    | 仅OWNER列机构成员；不返回密码哈希或会话                                                                                                                             |
| PUT `/v1/orgs/{orgId}/members/{userId}`           | OWNER对已存在用户增改 `{role,status}`；不授予或修改OWNER，status ACTIVE/DISABLED                                                                                    |
| PUT `/v1/orgs/{orgId}/events/{id}/staff/{userId}` | OWNER/ADMIN对有效机构成员增改 `{role,status}`；staff role EVENT_MANAGER/REVIEWER/SCORER/STREAMER                                                                    |
| GET `/health`                                     | 数据库探测；只返回健康状态或固定故障文案                                                                                                                            |

列表仅接收 `q/status/limit/cursor`，省略status表示全部（不传ALL）；limit默认20、范围1–100。按createdAt/id倒序稳定分页，保留PG微秒精度；cursor绑定机构、用户及筛选。前端Http adapter依次取完分页，有后页错误时整个读取失败，不返回不完整成功结果。

会话Cookie `scb.sid` 为随机256bit，HttpOnly/SameSite=Lax，生产Secure；服务端仅存SHA-256。每请求重查用户、会话、机构、成员和赛事分配，浏览器前端不保存令牌。所有POST/PUT/PATCH/DELETE（含登录注册）要求Origin精确匹配APP_ORIGIN；配置必须是HTTP(S) origin，生产必须HTTPS。P02使用同源代理，无前端直传角色或用户身份授权。

原生微信小程序仅在移动登录验证成功后，通过微信加密存储保留会话凭证、所属账号 ID 和到期时间。使用服务端 Max-Age，未暴露该属性时本地按默认 12 小时限制。此缓存不延长服务端有效期。首次恢复限用 GET `/v1/auth/session`，返回的用户 ID 必须匹配，且机构、球队上下文须有效。退出后删除本机记录，离线仅退出本机时不声明服务端会话已撤销。

设置新密码为6–128 Unicode码点且至少包含英文大写A–Z和小写a–z各一个，适用于注册、初始化、重置、修改密码中的新密码和离线维护。验证已有密码接受1–128 Unicode码点，适用于登录、修改密码中的当前密码、微信绑定和解绑，以及账号注销申请和取消时核对已有账号密码。两种输入都保留原文，不trim、不截断、不改变大小写、不做Unicode归一化；空串、非字符串或超过128字符返回对应字段的校验错误。两者都不会先截断再存储。scrypt N131072/r8/p1、16字节随机盐、64字节派生键，存参数与哈希而非密码。已有密码校验通过不表示该密码符合新密码策略，也不表示账号必然有效。注册和登录有数据库时间窗限流，429附Retry-After。字段失败为 `error.details.fieldErrors`，保留requestId；畸形JSON400，超限413，已知编码/媒体错误415使用固定文案，不回显请求或堆栈。未知/跨范围资源 `RESOURCE_NOT_FOUND` 404；401 `UNAUTHENTICATED/INVALID_CREDENTIALS`；其他关键码沿通用契约。

P02没有删除、任意改赛事status、邮件验证、密码重置、工作人员邀请或平台管理接口。第3节的 `/v1/me*` 是后续目标入口；P02以 `/v1/auth/session` 提供当前上下文，不同时伪造两套已实现路由。

## 6. P03-A Web报名实施契约（DONE / MAIN）

共享类型以 `packages/contracts/index.d.ts` 为准。代码head `c2d96b2f2b3801bedcb7e73258b48f5d05c88a83` 经[CI39735150535](https://github.com/xyq-dev/small-city-basketball/actions/runs/39735150535)全部通过并由PR #3合并main：100项单元／组件／HTTP检查、44项独立PG场景、实际PG重启，以及12项Mock和6项真实API浏览器场景。下列业务路径均在 `/v1/orgs/{orgId}` 下，身份及接受邀请入口除外；此交付不代表生产部署。

| 方法与路径                                                                          | 行为与授权                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/v1/auth/register-participant`                                                | email/password/displayName；只创建User+Session，没有机构或工作人员成员；返回SessionData                                                                                                     |
| GET `/v1/auth/session`                                                              | P03新增teamContexts，和organizations分别返回；不因接受邀请获得机构后台权限                                                                                                                  |
| GET/POST `/teams`；GET/PATCH `/teams/{id}`                                          | OWNER/ADMIN创建，初始不自动授领队；OWNER/ADMIN或当前本队领队读取和管理，其他工作人员身份不自动授予球队管理权                                                                                |
| PUT `/teams/{id}/members`                                                           | `{expectedVersion,members:[{id?,name}]}`；最多60人，新人服务端生成id，移出归档，旧报名快照不变                                                                                              |
| GET/POST `/teams/{id}/invitations`                                                  | 仅OWNER/ADMIN签发明确existing targetUserId；expiresInHours整数1–168；创建一次返回`{invitation,token}`，读取不返回token/hash                                                                 |
| POST `/teams/{id}/invitations/{inviteId}/revoke`；PUT `/teams/{id}/grants/{userId}` | OWNER/ADMIN分别撤销未消费邀请或改grant ACTIVE/DISABLED；撤销邀请不代替停用已接受的授权                                                                                                      |
| POST `/v1/invitations/{id}/accept`                                                  | 已登录明确target，body仅token；检查用途/hash/期限/撤销/邀请人当前资格；已消费且当前grant仍ACTIVE时安全返回既有TeamContext，不更新邀请、grant或审计；当前grant缺失/DISABLED则409，不恢复授权 |
| GET `/teams/{id}/registration-events`                                               | 领队可见已开放赛事及本队已有报名；不泄露其他球队名单或未公开草稿                                                                                                                            |
| GET `/events/{id}/registration`                                                     | 授权工作人员读取event/rules/counts/freeze/capabilities                                                                                                                                      |
| PUT `/events/{id}/registration-rules`                                               | DRAFT及赛事管理权，expectedVersion为event.version；人数上下限、0/00规则、是否要求身份/保险，追加不可变规则版本                                                                              |
| POST `/events/{id}/registration-commands`                                           | OPEN_REGISTRATION / CLOSE_REGISTRATION / FREEZE_REGISTRATION，CAS及具体状态守卫；不支持任意改状态                                                                                           |
| GET `/events/{id}/entries`                                                          | 按工作人员赛事范围或本队grant范围返回分页EntrySummary；筛选与授权在分页前执行                                                                                                               |
| POST `/events/{id}/entries`；GET `/entries/{id}`                                    | 创建仅有效领队、OPEN、同赛事同队唯一；详情按工作人员赛事范围或本队grant范围返回完整EntryData                                                                                                |
| PUT `/entries/{id}/roster`                                                          | expectedVersion+memberId/jerseyNo；从当前有效本队成员快照姓名，始终新建不可变revision                                                                                                       |
| POST `/entries/{id}/commands`                                                       | SUBMIT/WITHDRAW/APPROVE/REQUEST_CHANGES/REJECT，CAS；退回及拒绝reason1–500必填                                                                                                              |

列表默认20、最多100，nextCursor绑定当前用户/机构/资源/筛选。EntrySummary仅含 `id/eventId/teamId/teamName/status/version/rosterRevisionId/lastSubmittedBy/latestReviewReason` 九字段，不展开players、rules、history或动作capabilities；这些仅在独立鉴权的EntryData详情读取。其他带动作的资源DTO显式返回capabilities。UI逐页取完才返回成功，后页失败、非法或循环游标整体报错；具体操作依赖服务端资源权限并再次鉴权。

规则minPlayers1–60，maxPlayers不低于min且不超过60。号码仅0、00、1–99，零号等价性按锁定规则检查。要求身份或保险为true时阻止开放，不能因本卡未接供应商而自动豁免。

提交名单只读；审核者不得是当前领队或lastSubmittedBy，OWNER也不例外。APPROVED修改先被独立审核者退回，再保存新revision并重提。CLOSED仅CHANGES_REQUESTED可补交，保存保持该状态；DRAFT不能关闭后新提交。REJECTED/WITHDRAWN终态，不隐式重建。

冻结要求CLOSED、至少2批准、没有SUBMITTED/CHANGES_REQUESTED。DRAFT/REJECTED/WITHDRAWN排除数显式返回；服务端查询批准revision生成不可变freeze，客户端不能提供名单清单作为权威。冻结后停止全部报名与审核写入，不自动发布赛程。

邀请token只在URL fragment传递，首次加载及hashchange读取后立即清除，不进入localStorage/sessionStorage；后收到的邀请不会被旧接受请求的晚返回清除。用户主动切换机构／球队工作空间进入对应首页，后台刷新授权保留合法详情路径，球队上下文不会显示另一球队资料。邮箱尚未验证，不能按email认领邀请；没有邮件发送、微信身份、身份证核验、保险文件上传、支付或OBS服务。

## 7. P04-A单循环排赛实施契约（DONE / MAIN）

精确DTO见[共享契约](../packages/contracts/index.d.ts)。[PR #4](https://github.com/xyq-dev/small-city-basketball/pull/4)合并为main `9fc9b3019eeef52d5b7a66643b01f0fe993af09f`，代码 `7336bfa01a6a3b6afb08dd2c90260f8497b1239e` 经[首轮CI39737812114](https://github.com/xyq-dev/small-city-basketball/actions/runs/39737812114)全部成功：158项源码／组件／HTTP检查、68项独立PG、真实PG18.6重启、12项Mock和8项API浏览器。001→002→003已在隔离测试库执行及复跑校验，没有生产部署或生产Migration。历史阶段计数见[TESTING](TESTING.md)。

以下路径均省略 `/v1/orgs/{orgId}`，继续执行当前会话、机构成员、实际赛事分配及Origin守卫；球队grant不授后台排赛权限。OWNER/ADMIN或该场实际EVENT_MANAGER可生成、重抽、分配、校验和发布，其他已分配工作人员只读；capabilities由服务端逐资源返回。

| 方法与路径                                  | 输入、响应与状态                                                                                                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET/POST `/courts`；PATCH `/courts/{id}`    | 机构共享Court；仅OWNER/ADMIN创建、改名或改ACTIVE/DISABLED，name去首尾空白后1–80，机构内lower名称唯一；列表meta.capabilities.canCreateCourt。停用仍有未来或进行中正式预约的场地409 COURT_HAS_RESERVATIONS   |
| GET `/events/{eventId}/scheduling`          | EventSchedulingData：event、freeze摘要、currentRevision、publication、support及capabilities                                                                                                                |
| POST `/events/{eventId}/schedule-revisions` | expectedEventVersion、freezeId、algorithmVersion RR_CIRCLE_V1、policy；创建／重抽201 ScheduleRevisionData。重抽必填redrawReason1–500，新seed和新revision，旧稿SUPERSEDED只读；previousRevisionId保留历史链 |
| GET `/schedule-revisions/{id}`              | 当前或历史ScheduleRevisionData，批量读取source、policy、轮次／轮空、participants和至多496场fixtures；eventVersion是当前赛事版本，不能用freeze.eventVersion替代                                             |
| PUT `/schedule-revisions/{id}/allocations`  | expectedEventVersion、expectedRevisionVersion及精确覆盖全部fixtureKey的allocations；每项courtId/startsAt同时null表示未分配。只能改当前DRAFT；成功递增赛事和revision版本，200返回新ScheduleRevisionData     |
| POST `/schedule-revisions/{id}/validate`    | 双版本，200 ScheduleValidationData，包含精确版本、checkedAt、valid和conflicts；只读，不修改版本                                                                                                            |
| POST `/schedule-revisions/{id}/publish`     | 双版本，事务内重新验证后200返回新EventSchedulingData；唯一event publication，正式场次、预约、PUBLISHED和赛事REGISTRATION_CLOSED→SCHEDULED/version及audit同事务                                             |
| GET `/events/{eventId}/matches`             | ScheduledMatchData分页，按startsAt/id正序稳定读取正式场次；暂无公开或球队grant读取路径                                                                                                                     |

Court及matches列表默认20、最大100，游标绑定当前机构、用户和资源。前端逐页读完才成功，后页失败不退Mock。Court改名不改变已发布courtName快照，服务没有Court删除接口。

仅支持2–32支不可变freeze球队单回合ROUND_ROBIN。服务端256bit十六进制seed持久化，先按entryId ASCII规范化，再按SHA256(seed+'|'+entryId)排序并用RR_CIRCLE_V1轮转；奇数轮空不生成假比赛。inputHash／pairingHash／publicationHash的固定序列化及已知向量见[算法](../apps/api/src/scheduling-domain.ts)和[源码测试](../apps/api/src/scheduling-domain.test.ts)。发布时从原freeze、policy和seed重算来源、轮次和双方，并核对预计占用时长。长期成员变化不修改来源；seed不是授权凭据。

SchedulePolicy必须明确slotDurationMinutes整数1–1440、minRestMinutes整数0–43200、minLocalDayGap整数0–365及1–200个courtWindows。输入时间严格验证真实日历和明确偏移后归一UTC；同Court窗口不能重叠，server计算endsAt。场次须完整落在窗口及Asia/Shanghai赛事日期内，结束恰为末日次日00:00允许。同赛事按前场结束计算休息、按本地开赛日计算日期差；跨赛事同canonical Team只保证不重叠，不宣称协调不同休息政策。

合法但未分配、越窗口或存在冲突的分配可保存草稿，草稿不占正式资源；发布必须全部通过。冲突码为UNASSIGNED、OUTSIDE_WINDOW、OUTSIDE_EVENT_DATES、COURT_DISABLED、COURT_OVERLAP、TEAM_OVERLAP、MIN_REST和MIN_LOCAL_DAY_GAP。validate返回200 valid=false；合法分配但发布冲突409 SCHEDULE_CONFLICT并附details.conflicts；双CAS错误409 VERSION_CONFLICT，旧稿409 SCHEDULE_REVISION_NOT_CURRENT，重复发布409 SCHEDULE_ALREADY_PUBLISHED；非法字段／时间422，不可见或越租户Court404。其他状态错误按具体守卫返回INVALID_SCHEDULING_STATE等稳定业务码，不能把所有状态错误一概算409。

发布前重算所有内部及本机构已发布Court/Team占用；validate不是发布凭证。外部赛事冲突只返回本方fixture/resource/time，不泄露另一赛事ID、名称或名单。一次发布后不能编辑、重抽或再次发布；P04-A不包含自动排时、其他赛制、改期／取消占用、公开赛程、小程序或OBS。记分／赛果已由第8节P05-A扩展，预计场地占用与实际比赛时钟仍分离，机构内资源检查不覆盖跨机构同一物理球场。

## 8. P05-A在线基础记分实施契约（DONE / MAIN）

[PR #5](https://github.com/xyq-dev/small-city-basketball/pull/5)合并main `3c0bf8408b181d6e96c00b348d7cebb7bad54aef`；验收代码 `1cb8e41400de4e497580e98c7eb77d6a7a02e079` 经[第二CI39743710053](https://github.com/xyq-dev/small-city-basketball/actions/runs/39743710053)全部成功：212项源码／组件／HTTP、88项独立PG、实际PG18.6重启、12项Mock及10项API浏览器。精确DTO以[共享契约](../packages/contracts/index.d.ts)为准；首轮失败与修复、自动审查状态及证据边界见[TESTING](TESTING.md)。没有生产执行。

以下路径均省略 `/v1/orgs/{orgId}`，每请求复核session/user、机构成员、资源归属及具体动作；所有写操作继续要求精确Origin。成功写及控制操作为200，不新增另一套CONFIRM／REOPEN写入口。

| 方法与路径                                                        | 输入、响应与授权                                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/scoring-matches`                                            | 可选eventId/status及limit/cursor；SQL先过滤OWNER/ADMIN、实际event staff或本match有效staff可见范围，再分页返回ScoringMatchSummary[]                                                                                                    |
| GET `/events/{eventId}/scoring`                                   | EventScoringData：event、当前／锁定rules、locked和canManageRules；赛事管理者／实际赛事工作人员可读，只有单场分配者不因此获得整赛事资料                                                                                                |
| PUT `/events/{eventId}/scoring-rules`                             | 显式规则+expectedEventVersion，追加规则版本并递增Event.version；OWNER/ADMIN或实际EVENT_MANAGER，首次READY后永久锁定                                                                                                                   |
| GET `/matches/{matchId}/scoring`                                  | ScoringWorkbenchData：match、当前event版本、绑定rules、可空snapshot、staff、脱敏lease占用摘要及资源capabilities；不得当作公开DTO                                                                                                      |
| PUT `/matches/{matchId}/staff/{userId}`                           | expectedMatchVersion、role SCORER/RESULT_REVIEWER、status ACTIVE/DISABLED；赛事管理权。ACTIVE要求用户及机构成员有效；DISABLED只更新既有本场分配，允许机构成员／用户已停用，不能空建DISABLED；同时使受影响旧lease过期。返回新workbench |
| POST `/matches/{matchId}/scorekeeper-lease`                       | `{clientInstanceId}`；显式有效SCORER可在READY/LIVE/PENDING_CONFIRMATION取得控制，返回ScorekeeperLeaseData                                                                                                                             |
| POST `/matches/{matchId}/scorekeeper-lease/renew`；DELETE同主路径 | `{control:{leaseId,fencingToken,clientInstanceId}}`；当前有效绑定才可续约／释放。续约返回lease，释放data:null                                                                                                                         |
| POST `/matches/{matchId}/commands`                                | ScoringCommandInput，按type检查当前动作权限；返回 `{receipt,snapshot}`，原receipt.appliedVersion与当前snapshot.version分别解释                                                                                                        |
| GET `/matches/{matchId}/commands/{commandId}`                     | 当前身份在本match的收据，match读锁等待在途写提交；返回receipt+当前snapshot，未知404 COMMAND_NOT_FOUND。重新检查对应动作权限                                                                                                           |
| GET `/matches/{matchId}/snapshot`                                 | 私有ScoreSnapshot；未准备409 MATCH_NOT_PREPARED，workbench中的snapshot此时为null                                                                                                                                                      |
| GET `/matches/{matchId}/scoring-events`                           | ScoringEventData[]，seq正序，top-level targetEventId表示撤销目标；同场读取权限                                                                                                                                                        |
| GET `/matches/{matchId}/result-confirmations`                     | ResultConfirmationData[]，sourceMatchVersion/id正序，保留旧确认与确认人；私有读取，不是POST确认入口                                                                                                                                   |

三个列表默认20／最多100。scoring-matches按startsAt/id正序，游标绑定org/user/event/status；事件和确认游标绑定org/user/match及资源类型。前端取完所有页才报告完整成功，后页失败不接受部分数据、不退Mock。

### 规则、状态与命令

规则必须显式给出regulationPeriods整数1–8、periodDurationSeconds整数1–3600、allowedScoreValues为[1,2,3]非空不重复子集、tiePolicy ALLOW_DRAW/OVERTIME；OVERTIME需overtimeDurationSeconds整数1–1800，ALLOW_DRAW为null。不暗设FIBA节长、罚球、暂停配额或排名积分。

| type                        | payload与状态守卫                                                                                                                 | 控制／最低授权                                             |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| PREPARE_MATCH               | `{expectedEventVersion}`；SCHEDULED→READY，已有正式冻结来源、规则及至少一个仍有效SCORER；初始化第1节、暂停、完整节长并锁定规则    | 禁止control，赛事管理权                                    |
| START_MATCH                 | `{expectedEventVersion}`；READY→LIVE，时钟仍暂停；首场开始使Event SCHEDULED→RUNNING，同事务CAS                                    | 必须control，显式SCORER                                    |
| RECORD_STAT                 | `{kind,side,value}`；仅LIVE；kind SCORE/FOUL/TIMEOUT、side HOME/AWAY；SCORE遵循允许分值，FOUL/TIMEOUT每次1                        | 必须control，显式SCORER                                    |
| ADD_CORRECTION              | `{kind,side,value,period,reason}`；LIVE或PENDING，period须已有节次                                                                | 必须control，显式SCORER                                    |
| VOID_STAT／REPLACE_STAT     | 前者`{targetEventId,reason}`，后者再含side/value；只针对本场仍有效统计，替换保留原kind及period，原子追加STAT_VOIDED+STAT_RECORDED | 必须control，显式SCORER                                    |
| CLOCK_START／CLOCK_PAUSE    | `{}`；仅LIVE；显式启动／暂停，暂停保存服务端有效剩余                                                                              | 必须control，显式SCORER                                    |
| CLOCK_SET                   | `{remainingMs,reason}`；0至本节时长，运行中校时保持running并重设锚点                                                              | 必须control，显式SCORER                                    |
| NEXT_PERIOD／START_OVERTIME | `{}`；暂停且有效剩余0；前者仅下一常规节，后者仅常规／加时结束后平分且规则允许                                                     | 必须control，显式SCORER                                    |
| END_MATCH                   | `{}`；末常规／加时已归零且暂停，OVERTIME不允许平分；LIVE→PENDING_CONFIRMATION                                                     | 必须control，显式SCORER                                    |
| CONFIRM_RESULT              | `{}`；精确当前版本、投影按事件重放一致，PENDING→FINAL；OVERTIME平分拒绝                                                           | 禁止control；管理者或本场RESULT_REVIEWER，且必须满足独立性 |
| REOPEN_RESULT               | `{reason}`；FINAL→PENDING，保留旧确认并requiresReconfirmation；不恢复LIVE                                                         | 禁止control，赛事管理权                                    |

reason去首尾空白后1–500字符。命令公共字段commandId为UUID、expectedVersion为当前match版本、capturedAt为真实带时区时间；后者只作不可信采集元数据，不决定服务器计时或seq。PREPARE/START另校验payload.expectedEventVersion，其他命令不伪造Event CAS。每次业务变更增加match.version，人员变更也同步projection.sourceVersion；lease心跳不增加比赛版本，clockVersion只随实际时钟／节次动作变化。

读权限为OWNER/ADMIN、任何实际有效event staff或本match有效staff；单场SCORER无需EventStaff也可读写本场，不能因此读其他比赛。OWNER/ADMIN不能自动写分。确认者不得是任何历史开始／结束／计分／时钟／更正操作者、当前主写者或双方Team当前有效领队；OWNER也不例外。准备、分配、租约和重开本身不计入实际记分历史，撤权和撤销统计不会清除历史禁自确认条件。

### 幂等、租约、时钟与恢复

幂等键为org/actor/match/commandId；规范内容hash相同返回原receipt及当前snapshot，不再追加事件、版本或审计；异内容409 IDEMPOTENCY_CONFLICT。当前动作授权先于查重；成功重放可跨旧lease过期或旧expectedVersion，但不能跨当前撤权。新命令必须匹配CAS及控制条件，事件、投影、match、收据和审计同事务提交，失败全回滚。

租约TTL30秒、前端每10秒续约；绑定session、每tab内存UUID clientInstanceId、随机UUID leaseId及十进制int64字符串fencingToken。新持有者单调增加fence，同绑定未过期acquire可返回既有控制；过期renew/release不能复活或释放后继租约。控制凭据不写localStorage/sessionStorage，页面刷新不承诺恢复旧tab身份。释放或过期不自动暂停比赛时钟。

clock.remainingMs是原始锚点剩余值，anchorServerTime保留对应服务端时间；响应serverTime供客户端插值，不能先减一次后沿旧anchor再减。写路径在锁取得后使用单次clock_timestamp()，不使用事务起点now或capturedAt。显示最低0，raw running归零仍保持true，NEXT/END前需显式暂停；不每秒写库。

ScoreSnapshot含实际MatchStatus、双方冻结展示信息、已采集球队基础统计、规则、clock、当前版本、latestConfirmation和requiresReconfirmation；不含lease/session/control或私密报名资料。确认记录sourceMatchVersion／lastEventSeq绑定确认前快照，CONFIRM自身生命周期事件和receipt.appliedVersion随后增加；FINAL后合法人员变更可增加比赛版本而不改变确认统计。重开保留旧记录，待重确认不冒充当前正式结果。

未知提交结果时保留原envelope与commandId，先查收据和权威快照；404不证明该请求将永远无法提交。只有完全相同原命令且当前控制／版本条件仍允许时才重发，不能自动换ID重复加分。断网停止新写，页面销毁／浏览器崩溃不承诺未持久命令恢复；本卡不实现可靠离线队列。

关键实际错误：422 VALIDATION_ERROR／RULE_CONFLICT／SCORING_RULES_REQUIRED／INVALID_STAT_TARGET；409 VERSION_CONFLICT／LEASE_CONFLICT／IDEMPOTENCY_CONFLICT／INVALID_MATCH_STATE／SCORING_RULES_LOCKED／SCORER_REQUIRED／MATCH_NOT_PREPARED／PROJECTION_MISMATCH；隐藏资源404 RESOURCE_NOT_FOUND、未知收据404 COMMAND_NOT_FOUND，可见无动作权限403 FORBIDDEN。不能把长期目标中的LEASE_EXPIRED等细分码当作本卡接口。

P05-A只实现在线基础记分及私有读取；共享MATCH_STATUSES为SCHEDULED、READY、LIVE、PENDING_CONFIRMATION、FINAL、POSTPONED、CANCELLED，后两者仅预留，没有变更接口。不自动COMPLETED赛事；正式积分／同分排序及公开观赛的P05-B已交付实现见第9节。SSE/outbox、可靠离线、球员专业统计、弃权／争议、延期恢复、淘汰晋级及OBS仍待后续任务。P04正式来源、计划和预约仍不可变，FINAL场次读取返回真实状态，不回写SCHEDULED。

## 9. P05-B排名及公开观赛契约（DONE / MAIN）

本节依据P05-B验收source d9161e96及[共享契约](../packages/contracts/index.d.ts)，不是生产可用声明。[最终CI39751848322](https://github.com/xyq-dev/small-city-basketball/actions/runs/39751848322)通过302项源码检查（admin147／API155）、106项独立PG、001→005隔离执行／复跑、37表实际PG18.6重启及12Mock＋12API官方Chromium浏览器。005内容／SHA-256未变；限流隔离、非ROUND_ROBIN入口及负向清理checker的修复与历史见[TESTING](TESTING.md)。完整行为范围见[任务卡](tasks/P05-B.md)。

### 私有管理入口

私有路径省略 `/v1/orgs/{orgId}`。读取要求当前有效机构成员，且为OWNER/ADMIN或本event实际有效工作人员；仅有MatchStaff不授予整届排名权限。写入限OWNER/ADMIN或本event实际EVENT_MANAGER，重新检查会话、成员、分配及精确Origin；全局角色不能替代赛事分配。

| 方法与路径                                       | 精确输入与成功结果                                                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/events/{eventId}/standings`                | 返回EventStandingsData；尚无规则或正式赛程时standings为null，已有未锁规则及赛程时mode为DRAFT_PREVIEW                                   |
| PUT `/events/{eventId}/standings-rules`          | `{expectedEventVersion,winPoints,lossPoints,drawPoints,tiebreakers}`；追加不可变当前草稿，递增Event.version，200返回EventStandingsData |
| POST `/events/{eventId}/standings-rule-commands` | `{type:'PUBLISH_STANDINGS_RULES',rulesetId,expectedEventVersion}`；仅发布本届当前草稿，永久锁定规则，200返回EventStandingsData         |
| POST `/events/{eventId}/public-viewing-commands` | `{type:'ENABLE'                                                                                                                        | 'DISABLE',expectedEventVersion}`；启用须已锁排名规则及正式单循环赛程；每次重新启用创建全新公开身份；200返回EventStandingsData |

`winPoints/lossPoints/drawPoints`均显式必填整数0–1000；tiebreakers显式数组，可为空或为SCORE_DIFFERENCE、POINTS_FOR、WINS的不重复有序子集。仅支持2–32队单回合ROUND_ROBIN；不支持HEAD_TO_HEAD、胜率、分组／淘汰、弃权、处罚积分或净胜分封顶，不预设FIBA积分。

EventStandingsData精确组成：`event:EventData`、`rules:StandingsRulesetData|null`、`locked:boolean`、`standings:StandingsData|null`、`publication:PublicViewingPublicationData|null`、capabilities。规则DTO为`{id,eventId,version,algorithmVersion:'RR_STANDINGS_V1',createdAt,winPoints,lossPoints,drawPoints,tiebreakers}`；publication仅为`{publicEventId,status:'ACTIVE'|'REVOKED',createdAt,revokedAt:string|null}`。capabilities固定包含canManageRules、canPublishRules、canEnablePublicViewing、canDisablePublicViewing四个boolean，不靠全局角色猜测。

StandingsData为`{mode:'DRAFT_PREVIEW'|'PUBLISHED',rulesetVersion,sourceHash,asOf,confirmedMatchCount,totalMatchCount,isComplete,hasSharedRanks,rows}`。私有每行含entryId、teamId、teamName、rank:number|null、tied及played/wins/draws/losses/pointsFor/pointsAgainst/scoreDifference/leaguePoints。先积分降序，再按显式tiebreakers逐项降序；全相同则共享1,1,3竞赛名次，冻结顺序仅稳定展示。零有效确认时所有rank为null；部分完赛不做场次／胜率补偿，isComplete只表示正式场次全部有效确认且总数大于0，不推进Event COMPLETED或宣布唯一冠军。

DISABLE不依赖榜单来源健康：授权、CAS、撤销及audit成功后返回`standings:null`，保留正确的event/rules/publication/capabilities；后续GET仍核验来源并可返回RESULT_SOURCE_INVALID。重复ENABLE或没有有效发布时DISABLE均409，不幂等创建新链接。

### 匿名只读入口与DTO

公开路径前缀 `/v1/public/events/{publicEventId}`，四个入口均GET，无写路由、目录搜索或登录要求。控制器不读取Cookie；相同公开身份不因调用者是否登录而扩大字段。前端独立public fetch使用`credentials:'omit'`，不触发私有会话处理；此处不授权OBS或记分。

| 方法与后缀                     | data及分页                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| GET主路径                      | PublicEventData                                                                                    |
| GET `/schedule`                | PublicScheduleMatchData[]；limit默认20／最多100，可选status和cursor；meta.nextCursor为下一页或null |
| GET `/standings`               | PublicStandingsData                                                                                |
| GET `/matches/{publicMatchId}` | PublicMatchSnapshotData；必须属于本次公开publication                                               |

公开身份独立于内部UUID：publicEventId／publicMatchId为32随机字节的43字符base64url文本，teamKey为本次publication独立16随机字节的22字符文本。重新启用后全部重新生成，旧链接永久失效。schedule按真实startsAt及publicMatchId正序；游标明文仅含`{scope:'public-schedule:<publicEventId>:<status或空>',time:<UTC六位小数时间>,publicMatchId}`再作base64url编码，不能夹带org/user/event/match/entry/team内部ID，跨父身份或筛选的游标拒绝。

| 公开DTO                 | 完整允许字段                                                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PublicStandingsRules    | version、algorithmVersion、winPoints、lossPoints、drawPoints、tiebreakers；没有私有rulesetId/eventId/createdBy                                                                                                                          |
| PublicEventData         | publicEventId、name、startDate、endDate、timezone、venueName:null或string、status、rules、confirmedMatchCount、totalMatchCount、isComplete、serverTime                                                                                  |
| PublicStandingsData     | publicEventId、rules、sourceHash、asOf、confirmedMatchCount、totalMatchCount、isComplete、hasSharedRanks、rows；每行仅teamKey、teamName、rank、tied及上述八项累计统计                                                                   |
| PublicScheduleMatchData | publicMatchId、roundNo、positionNo、home/away各`{teamKey,teamName}`、courtName、startsAt、endsAt、status、version、score:null或`{home,away}`、resultStatus                                                                              |
| PublicMatchSnapshotData | schedule单场字段，再含publicEventId、eventName、totals、periods、rules、clock、collected、serverTime；totals为双方`{score,fouls,timeouts}`，periods每项为`{period,home:{score,fouls,timeouts},away:{score,fouls,timeouts}}`，两者可null |

单场rules为`ScoringRules & {version}`或null，clock为`{period,remainingMs,running,anchorServerTime,clockVersion}`或null；raw remainingMs不先扣时，客户端据serverTime和锚点只插值一次。未准备比赛score/totals/periods/rules/clock为null，collected的teamScore/teamFouls/teamTimeouts为false；准备后真实0可展示，playerStatistics始终false。resultStatus仅UNCONFIRMED、CONFIRMED、REQUIRES_RECONFIRMATION。正式统计从有效确认取证，重开不展示旧确认作为当前正式结果。

所有嵌套对象按白名单重建，不序列化私有Workbench／ScoreSnapshot再删字段。公开不含名单、球员姓名／号码、工作人员／确认人、事件／收据、内部ID、email、联系方式、身份／保险材料、session/lease/fence/control或写凭据。未知／撤销／跨父公开身份／不活跃机构或不可公开赛事404，读取均no-store；打开页面只能在下一次轮询发现撤销后清屏，不能承诺零延迟撤屏或推送。其他读取失败保留资料须标陈旧，不能伪造0分。

### 唯一正式来源与失败处理

单条批量SQL以全部正式matches为基表LEFT JOIN同场state、当前confirmation、最后event、对应receipt及scoring_rules，使用同一语句MVCC快照；不可变freeze、排名规则及正式计划另在Event锁保护下读取。任何FINAL证明不全则整张榜单／公开投影409 RESULT_SOURCE_INVALID，固定无私密详情消息，不用INNER JOIN或筛选静默漏掉坏场次。

有效FINAL要求state.source_version等于当前match.version、requires_reconfirmation=false；latest确认指针／规则ID及版本／双方总数及完整按节合计一致。确认前lastEventSeq加1必须等于state.last_event_seq和最后CONFIRM_RESULT事件seq，操作者、空payload及receipt相符；receipt.appliedVersion为confirmation.sourceMatchVersion加1且不大于当前比赛版本，首末seq均为该确认事件。终局还须clock_running=false、remaining_ms=0、period不少于绑定规则的常规节数；独立审查发现的这三项缺口已修复并有反例。FINAL后合法staff变更可以增加match/state版本而不撤销赛果；它们及读取时间不参与sourceHash。重开整场退出，重确认仅计最新一次；hash绑定规则、冻结顺序及当前确认身份／统计，不能把旧记录重复累计。

私有写按actor/session→org/member→Event UPDATE→规则/publication/映射，授权/CAS/Event版本/audit同事务，deferred COMMIT失败也整体回滚。匿名先解析公开身份，再按org SHARE→Event SHARE→publication SHARE取锁，重查机构、赛事和发布有效性；撤销提交后的新读取拒绝。公开GET不写访问计数、不取org_schedule_mutex、不写记分。

实际错误：422 VALIDATION_ERROR／UNSUPPORTED_STANDINGS_FORMAT／STANDINGS_RULES_REQUIRED／SCHEDULE_REQUIRED；409 VERSION_CONFLICT／STANDINGS_RULES_LOCKED／STANDINGS_RULESET_NOT_CURRENT／PUBLIC_VIEWING_ALREADY_ENABLED／PUBLIC_VIEWING_NOT_ENABLED／RESULT_SOURCE_INVALID；隐藏资源404 RESOURCE_NOT_FOUND、可见无动作权403 FORBIDDEN。P05-A记分状态机和授权保持，尚无公开SSE、缓存worker、可靠离线、专业统计、微信、OBS或生产容量验收。

## 10. P06-A独立比分包装合同（DONE / MAIN）

P06-A已通过[PR #7](https://github.com/xyq-dev/small-city-basketball/pull/7)合并main `f8af5c99fba294a40334c49a5d2e32f80c6acbf9`，DONE / MAIN；最终验收source `addeb8f38c016ea60d3a9c3bd7de3e34e1c70d11`、tree `2a719b4b3e8fd4f67996144c687f5bbb72902519`。[最终CI39758913295](https://github.com/xyq-dev/small-city-basketball/actions/runs/39758913295)全部成功：372项源码（admin171／API201）、123项独立PG、001→006隔离执行／复跑checksum、真实PG18.6重启与39表完整指纹、12Mock及桌面7＋手机7真实API官方Chromium151.0.7922.34浏览器。正常及故意失败流程只清本次owned子库，控制库保留。 共享类型见[contracts](../packages/contracts/index.d.ts)，006内容／hash未变。首轮和最终CI均成功，后15份MD仅修恢复来源与记录，详见[TESTING](TESTING.md)。

### 四条实际入口

全部成功200，采用统一`{data,meta:{requestId}}`及no-store。私有GET／命令每次验证当前私人会话、机构成员、资源归属；源入口完全独立，不调用私人登录流程。两个POST仍要求精确APP_ORIGIN，不放宽全局写Origin守卫。

| 方法与完整路径                                             | 输入与data                                                                                                                   |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| GET `/v1/orgs/{orgId}/matches/{matchId}/overlay`           | 无body，返回OverlayWorkbenchData；有本赛事实际staff或OWNER/ADMIN可读，单场授权不等于赛事权限                                 |
| POST `/v1/orgs/{orgId}/matches/{matchId}/overlay-commands` | 下列ISSUE／ROTATE／REVOKE输入，返回OverlayCommandResponse；写仅OWNER/ADMIN或本event实际EVENT_MANAGER／STREAMER且当前成员有效 |
| POST `/v1/overlays/{overlayId}/bootstrap`                  | `{token}`；成功data仅`{overlayId,expiresAt,serverTime}`，session只由Set-Cookie交付，不进JSON                                 |
| GET `/v1/overlays/{overlayId}/snapshot`                    | 仅认专用Cookie；返回OverlaySnapshotData，无读取计数／更新时间／续期写入                                                      |

管理写的精确body如下；未知字段422，TTL无默认值，理由去首尾空白后1–200字符。Event UPDATE从入口持有，ROTATE／REVOKE另检查精确当前overlayId及Grant版本；成功touch Event.version与audit同事务，不更改Match.version、记分projection、确认或lease。

```ts
{
  type: ('ISSUE', expectedEventVersion, expiresInMinutes);
}
{
  type: ('ROTATE', expectedEventVersion, overlayId, expectedGrantVersion, expiresInMinutes, reason);
}
{
  type: ('REVOKE', expectedEventVersion, overlayId, expectedGrantVersion, reason);
}
// expected*为正整数；expiresInMinutes为必填整数1–10080。
```

ISSUE仅在没有有效当前Grant时成功；已过期未撤销记录先以固定SUPERSEDED_AFTER_EXPIRY原子关闭后新建。ROTATE永久关闭当前身份再生成新overlayId／secret；REVOKE只关闭。Grant初始version1，撤销后2，到期本身不写库。当前记录包括EXPIRED，history仅最近20条REVOKED，按createdAt／overlayId降序，LIMIT21判断historyTruncated；没有未实现的历史游标。管理命令无自动重放或secret恢复：响应未知先GET核对；若已签发但secret丢失，显式ROTATE，不盲目再ISSUE。

| 管理DTO                | 完整允许字段                                                                                                                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OverlayGrantData       | overlayId、template固定SCOREBAR_1080P_V1、status为ACTIVE／EXPIRED／REVOKED、version、createdAt、expiresAt、revokedAt:null或时间、revocationReason:null或理由                                                                                                                      |
| OverlayWorkbenchData   | event仅`{id,name,version}`、matchId、preview:null或OverlayPreviewData、previewError:null或`{code:'RESULT_SOURCE_INVALID',message}`、currentGrant:null或未撤销Grant、history、historyLimit:20、historyTruncated、capabilities仅canIssue/canRotate/canRevoke三个boolean、serverTime |
| OverlayCommandResponse | Workbench全部字段加credential；仅成功ISSUE／ROTATE为`{overlayId,token}`，REVOKE为null，GET不能恢复credential                                                                                                                                                                      |

坏FINAL时私有preview=null及有限previewError，仍返回freshEventVersion、Grant历史及能力；ISSUE／ROTATE／REVOKE成功响应也不能因预览来源错误回滚授权命令。仅场次SCORER／RESULT_REVIEWER、TeamAccessGrant或未实际分配的global STREAMER不能管理；其他本赛事实际staff只读，前端只按capabilities显示动作。

### Secret、Cookie与固定截止

overlayId、secret及session token各为服务端256bit随机值的43字符base64url，DB只存secret／session token的SHA-256。源URL为`/overlay/{overlayId}#token=…`；首次读取后立即replaceState清fragment，保留history.state/path/query，secret仅当前内存，不能进Storage、query、日志或错误。secret在Grant有效期内可重复bootstrap，OBS保存的原始源URL可以重新加载；不是一次消费。

bootstrap始终先验证secret，再考虑专用Cookie。有效同Grant Cookie复用session；单一缺失／无效／过期／其他Grant Cookie在正确secret下可创建新session。重复或歧义同名Cookie即使值相同也404；错误secret不能借有效Cookie或scb.sid通过。无fragment页面直接读snapshot；Cookie失效且无内存secret时终止并提示重新加载保存的原始URL，不回退私人登录。

专用Cookie为`scb.overlay`，host-only、HttpOnly、SameSite=Strict，Path精确`/v1/overlays/{overlayId}/`，生产Secure；Max-Age不超过锁后剩余期限，保守向下取整。Path只减少发送范围，不构成同源XSS隔离；同源可信部署是前提。每个session截止由复合FK精确等于Grant截止，不因刷新续期。session INSERT后可能等待正式match FK锁，服务已补最终DB clock_timestamp精确重检共同截止，过期404且回滚、不返回Cookie；成功metadata.serverTime及Max-Age采用最终fresh时间。该修复经独立静态CLEAR，并已由真实PG外键阻塞跨截止回归验证，过期404且没有新session／Cookie残留。

独立读解析overlayId后按org SHARE→Event SHARE→Grant SHARE→overlaySession SHARE重查机构、撤销及截止；管理按actor/session→org/member→Event UPDATE→eventstaff→Grant取锁，资格/CAS/版本/audit同事务。Grant不依赖签发者私人session在线，个人退出／后续撤权不自动撤销既有Grant；机构inactive会拒绝源读取。公开观赛ENABLE／DISABLE与包装授权相互独立，不依赖排名规则或public publication。

### 有限投影与源生命周期

OverlayPreviewData逐层白名单完整为：eventName、home/away各`{teamName}`、status、matchVersion、score:null或`{home,away}`、totals:null或双方ScoringTotals、periods:null或ScoringPeriodTotals数组、rules:null或`ScoringRules & {version}`、clock:null或原始ScoringClock、collected仅teamScore/teamFouls/teamTimeouts三个boolean及playerStatistics:false、resultStatus（UNCONFIRMED／CONFIRMED／REQUIRES_RECONFIRMATION）、serverTime。OverlaySnapshotData仅再加overlayId、template:SCOREBAR_1080P_V1、expiresAt。ScoringTotals为score/fouls/timeouts；periods每项含period及双方totals；raw clock为period/remainingMs/running/anchorServerTime/clockVersion，不预扣倒计时。

未准备的score/totals/periods/rules/clock均null，已准备真实0才展示，球员统计未采集。独立源不含内部org/event/match/team/entry/user／roster ID、工作人员、确认人、事件／receipt、session/lease/fence或个人资料。单条SQL快照取本场全部来源证明后复用P05-B confirmedResult；合法staff升运行版本不误撤正式赛果，坏FINAL严格409 RESULT_SOURCE_INVALID，无私密details，不能伪造0。

前端每次请求完成后2秒串行轮询、单请求8秒超时，避免2秒poll反复取消慢请求。只有完整有效且非降matchVersion的snapshot重置30秒陈旧期限，bootstrap不算；断网立即陈旧，30秒清比分和队名。Grant硬截止从请求发送performance锚保守扣完整RTT，已知截止只提前；404／到期终止、取消请求并拒绝迟到200重新点亮，409来源故障清屏但继续核对。scope变化／卸载清理请求与timer。原生OBS／CEF行为另验，不能把网页透明渲染称为“OBS已连接”。

实际错误：422 VALIDATION_ERROR；409 VERSION_CONFLICT／OVERLAY_ALREADY_ISSUED／OVERLAY_GRANT_NOT_CURRENT／OVERLAY_GRANT_VERSION_CONFLICT／RESULT_SOURCE_INVALID；私有未知／跨scope或无赛事可见权404 RESOURCE_NOT_FOUND、可见只读staff写403 FORBIDDEN、私人未认证401；独立授权失败统一404，不暴露撤销／过期／错secret／错Grant差异。POST Origin拒绝403 ORIGIN_REJECTED。schema与执行边界见[DATA_MODEL第11节](DATA_MODEL.md)、[TESTING](TESTING.md)。

### P06-A两轮成功CI与恢复来源

首CI39756976748在远端source7ba9d01bb46d8c4b7a5ce72081aef50719d05539（tree52f2681a727b9a5ea4944c6019a8f0eaa0cda8cd）也全部成功；后续15份Markdown只修可达恢复点及记录，没有业务或Migration变化。最终CI再次全部成功后合并PR7。首head文档P2已resolved／outdated，最终addeb自动CodeReview completed且无finding（comment6337630278），security未运行。恢复使用上述main合并点或最终远端source；本地19d5801仅作历史来源，不是fresh checkout恢复入口。两轮run／job与边界见[TESTING](TESTING.md)。原生OBS／CEF、生产与备份恢复仍未验收。

## 11. P07-A运行能力与就绪合同（DONE / MAIN，PR8）

`GET /v1/auth/capabilities`无需身份或DB查询，标准data envelope仅`{canRegisterOrganization:boolean,canRegisterParticipant:boolean}`，不返回用户/机构/密钥。服务构造与HTTP入口共用集中配置：production两项默认false，dev/test默认true；Compose显式机构false、个人true。配置读取失败时UI关闭注册入口并保留登录，watch/overlay独立入口不发私人初始化请求。

`GET /health`仍为连接存活检查；`GET /ready`只读核验完整Migration文件名/checksum集合、btree_gist、当前runtime角色及固定39表/列ACL，成功data `{status:'ready'}`，缺失/漂移/extra migration/高权/缺权统一503 SERVICE_UNAVAILABLE，不输出SQL、role或连接字符串。production启动也先核验，不自动迁移或seed。

scrypt保留既有参数及哈希格式，单进程内所有API服务实例共用1槽与最多16等待，超载/底层计算失败固定503 AUTH_UNAVAILABLE，错误释放槽位；不是跨进程的全局队列。限流每次独立自动提交清理最多100条超过1小时的旧key，再执行原窗口原子计数，不携带其它key锁进入upsert，不删除仍有效计数。

首owner旧版CLI合同由下方“首次初始化及修改密码”增量收窄：新部署优先私密离线签发链接，由用户在HTTPS页面自行设置密码；受控`bootstrap-owner`保留，必须遵守相同的新实例检查与持久关闭规则。不会自动提升既有账号、重置已有密码或授予平台权限。原公开/Overlay/管理/记分授权边界不变。

## 12. P04-B正式单场改期合同（DONE / MAIN）

本节合同已按[任务卡](tasks/P04-B.md)验收并由PR9合并；证据见[交接](handoffs/P04-B.md)。私有前缀`/v1/orgs/{orgId}`；GET `/matches/{matchId}/rescheduling`和POST `/matches/{matchId}/reschedule-commands`均返回200标准no-store envelope。POST精确`{type:'RESCHEDULE',expectedEventVersion,expectedMatchVersion,courtId,startsAt,reason}`，版本正整数、startsAt有效带offset ISO、reason trim后1–500字符。服务端按原policy计算结束时间，客户端不能换球队/时长/策略或写比赛状态。

data为MatchReschedulingData：event、当前ScheduledMatchData、原policy、history（最近20条）、historyLimit:20、historyTruncated、capabilities.canReschedule。history仅id/fromMatchVersion/toMatchVersion/from/to/reason/createdAt；from/to仅courtId/courtName/startsAt/endsAt，不带数据库事务标识或操作者私密资料。原publication/revision/fixtures/hash独立只读，不把改期后的当前安排冒充原发布快照。

读按当前event实际工作人员/管理员，写限OWNER/ADMIN或本event实际EVENT_MANAGER，未分配global role/单场SCORER/球队grant不授改期权。Event SCHEDULED/RUNNING、比赛SCHEDULED/READY且无START_MATCH历史才允许。CAS/授权、当前计划复检、history/三预约/Match与Event版本/已有scoring source_version/audit原子完成；READY的分数、时钟、流水和lease/fence不变。私有matches游标绑定Event.version；公开schedule游标绑定本届改期历史版本，不携内部身份ID，改期后旧cursor拒绝而不混合分页结果。

错误沿用401/403 FORBIDDEN/ORIGIN_REJECTED、隐藏或跨scope404 RESOURCE_NOT_FOUND；422 VALIDATION_ERROR；409 VERSION_CONFLICT/RESCHEDULE_UNCHANGED/SCHEDULE_CONFLICT/INVALID_EVENT_STATE/MATCH_CANNOT_RESCHEDULE/RESCHEDULE_SOURCE_INVALID。冲突仅目标fixture及必要Court/Team/时间，不能泄露不可见外部赛事详情。响应未知或版本冲突须fresh GET核对，不自动重放。007将精确运行/恢复期望扩为40表、7Migration，历史P07-A的39表证据仍仅属于该版本。

## C04 单淘汰契约

2026-10-23，已合并PR12，验证状态见[C04](tasks/C04.md)。原调度API按赛事format支持`SE_SEEDED_V1`：首轮生成/分配/校验/发布沿原CAS与冻结来源；既有RR_CIRCLE_V1不变。新私有GET `/v1/orgs/{orgId}/events/{eventId}/knockout`返回`EventKnockoutData`；POST同前缀`knockout-round-commands`严格`PublishKnockoutRoundInput`，reason去空白4–500 Unicode字符，expectedEventVersion及expectedSourceHash必须同时匹配。本轮所有场地/时间精确覆盖nextRound.fixtures，未分配不发布，冲突全回滚。错误含409 KNOCKOUT_SOURCE_CONFLICT/KNOCKOUT_ROUND_NOT_READY/KNOCKOUT_DEPENDENCY_ORDER/SCHEDULE_CONFLICT/VERSION_CONFLICT、既有401/403/404。复用原赛事管理员授权和orgmutex→event锁序。

只有当前有效独立确认才产生胜方；强制OVERTIME，原多次加时流程不变。下游正式发布后源REOPEN_RESULT（含旧命令重放）409 KNOCKOUT_RESULT_CONSUMED，工作台canReopen=false。sources.matchVersion指CONFIRM_RESULT生效固定版本（source_match_version+1），不与后续人员维护版本混淆；当前确认ID、赛果证明与固定签位必须精确一致。子赛不得早于来源结束，原受控改期同样守卫。

循环赛公共event DTO保持兼容；单淘汰公共event带format=SINGLE_ELIMINATION、rules=null，使用新GET `/v1/public/events/{opaque}/knockout`返回`PublicKnockoutData`，不伪造循环赛积分，KO旧standings读明确422。KO私有standings仅公开授权管理且rules/standings=null。只有白名单opaque团队/比赛键、队名、已公开赛程状态和最终名次，不含内部ID、seed、名单、确认/推进凭证或写权。后轮发布在同事务撤销旧LIVE授权，重新显式ENABLE产生全新键；不向旧授权补写links。HISTORY须完整n−1有效赛果与晋级证明。OBS仍独立原授权。私有球员榜分母为n−1，未物化场次不能声称采集完整。

## C23 本人资料与外部保单人工核验（DONE / MAIN，源码与隔离验收）

合同：[C23最小合同](design/C23_PARTICIPANT_MATERIALS.md)，类型 `packages/contracts/participant-materials.d.ts`。报名规则新增可选布尔 `requireParticipantMaterials`；旧客户端省略时保留草稿已有值，新建默认为false，开放后规则仍锁定。无专用加密密钥或密钥与历史资料失配时，新工作流不开放。旧身份/保险要求且未启用本流程仍拒绝开放。

`GET /v1/me/participant-entries` 发现当前本人已列入名单的报名及仅撤宣传的历史入口。`/v1/orgs/:orgId/entries/:entryId/participant-materials` 提供 mine GET/PUT、mine/submit、mine/publicity-withdraw、mine/receipts/:clientRequestId、列表、:memberId、:memberId/private、:memberId/files/:kind、:memberId/review。普通DTO脱敏，原始证件仅明确授权private接口，文件不进入原整队media或匿名目录。当前活跃成员本人/独立审核人与领队进度权限分开；原资料本人退出后仍有数据主体只读与宣传撤回例外，不获得新球队权限。

保存使用原clientRequestId与expectedVersion；未知结果查原回执，不用新ID绕过。照片或保单分次保存，精确PUT mine路由共享12MiB/2并发上传lane，邻接命令仍100KiB。材料通过、队伍提交、独立队伍批准、冻结分别执行；后面三个入口重查当前资料/签署/审核/保障版本。拒绝宣传不影响参赛。在线保险、支付和自动实名核验未开放。

## COS01 媒体存储兼容扩展

原报名/比赛 `media-files`、幂等 `media-file-requests`、分片 `media-upload-sessions`、发布/撤销和content接口形状不变。启用COS后，新文件仍由原服务端完整校验与授权；普通DTO不包含bucket、Key、cos_object_id、云凭据或签名地址，既有数据库文件保持兼容。单文件8MiB及机构共享128MiB不变，本轮不提供前端直传授权接口。

云故障、对象摘要/长度不符或COS读取配置关闭返回503 `MEDIA_STORAGE_UNAVAILABLE`；配置不匹配不回退数据库。原配额及新登记限额返回409 `MEDIA_STORAGE_LIMIT`。content仍支持Range并在每次请求核验私有/公开访问；撤销后不提供云直链绕过限制。`PURGE` 表示关闭业务访问并释放业务额度，COS物理删除由有界后台任务重试，失败不会伪装成物理删除完成。恢复隔离禁止云端读写和清理，详见[运行说明](operations/tencent-cos.md)。

### E08 成年本人资料处理重新确认（042）

`GET /v1/orgs/:orgId/events/:eventId/youth-adult-data-consent?entryId=UUID&memberId=UUID` 仅返回当前本人材料scope的最小操作能力；不返回年龄、生日或身份明文。`POST`同路径接受当前能力给出的精确scope、材料/政策/条款版本和独立年龄证据标识，以及独立幂等request ID；客户端声明年龄不能产生权限。CONSENT只恢复当前本人资料处理，仍须正常当前资格及最终独立审核；WITHDRAW无需重新解密年龄证据。公开档案、照片宣传与直播分别核验其原有独立用途授权，不因本次资料同意自动开放。

成年本人处理许可经历WITHDRAW或当前政策更换后，公开用途还须新独立动作：档案来源同意不能早于当前政策撤回后的首个CONSENT，宣传照片还须当前材料的独立照片同意版本晚于该时点。普通换照片后的资料再同意沿用该轮起点，避免重新上传与处理同意互锁；LIVE继续独立核实际直播/录像内容权利，不由资料处理许可代替。

## 首次初始化及修改密码

| 入口                            | 请求体                                                                | 约束                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/setup/initialize`     | `{token,email,password,confirmPassword,displayName,organizationName}` | 显式开启、真正未初始化实例及有效15分钟一次性令牌同时满足；只创建首位机构`ORG_OWNER`，成功后正常登录，不直接签发会话 |
| `POST /v1/auth/change-password` | `{currentPassword,newPassword,confirmPassword}`                       | 当前有效会话及ACTIVE用户、当前密码正确、新旧不同、二次确认一致；只改当前用户，成功清除Cookie并重新登录              |

两接口沿用严格JSON字段校验、6–128字符且包含英文大写和小写字母的新密码规则、scrypt及同源Origin/CSRF规则和限流，错误响应不包含密码、令牌或哈希。密码及确认值仅用于本次请求。没有匿名签发/补发初始化令牌的HTTP入口。

首次设置令牌由受控`initialization-link`离线命令交付到私密交互终端，API只持runtime凭据；数据库仅保存摘要、持久到期和使用状态。初始化链接为`/setup#token=…`，页面读取后立即清fragment、仅存内存并由请求体提交；禁止query/Storage/遥测，页面`no-store`并限制第三方资源。重签失效旧令牌。用户、机构、成员关系、审计、令牌消费和完成标记同事务；网页与兼容CLI共享锁，成功一次后永久关闭，旧实例升级不会重建账号。

修改密码不接受userId/email/loginName作为目标，不改变账号标识、机构或角色。密码、credential_reset_at、旧会话及未消费找回密码令牌撤销和审计同事务；错误当前密码、表单错误或事务失败均无凭据/会话变化。成功撤销包括当前在内的全部旧会话；前端清理登录态，引导正常登录。并发登录、找回密码及离线维护共用账号锁协议。已有找回密码入口保留；修改密码不依赖邮件、短信或微信。

`/ready`仍只检查结构、Migration及最小权限，尚未初始化不是结构故障。部署操作见[账号安全](operations/account-security.md)及[安装说明](../ops/templates/README.md)。

## TMX01既有排程预演与资源投影增量

2026-11-10；PR52已合入main，精确合并/验收状态见[TMX01](tasks/TMX01.md)。无新增端点或契约结构，无新增Migration。

`POST /v1/orgs/:orgId/schedule-revisions/:id/optimization-preview`继续只接受赛事/修订双expected版本及可选`preserveAssigned`；仅当前未发布且可管理草稿，拒绝客户端伪造fixtures。响应继续`ScheduleOptimizationPreview`，包括完整场次分配/null未排、sourceHash、两版本、有界搜索结果与指标。sourceHash不是预留或并发锁，正式保存/校验/发布仍重验；COMPLETE可与limitReached=true共存。

培训场地投影加入原同城资源只读查询：仅以服务端已授权court资源键读取active培训预约，保留已持久buffer和半开区间；忽略与048一致的到期HOLDING预约，但不调用任何清理/释放函数。暂停不释放，正式取消产生inactive历史后不阻塞。总集合统一10001读取/10000拒绝上限，输出仅COURT资源与时间，不包含班期、教练、学员或订单身份。该共享投影覆盖初稿优化/校验/发布、正式改期及逐轮发布调用路径；调用覆盖的源码审计不替代每条业务路径的真实PG执行。

网页采用预演仅修改本地分配，再显式走原allocations/validate/publish。旧本地补缺与服务器预演分开标明，未保存输入不可暗中提交或被服务器旧稿覆盖。真实PG与浏览器结果在任务交接单列。

## YUWANG01 — 机构场地预约只读工作台

`GET /v1/orgs/:orgId/local-services/bookings` 要求有效会话和当前ACTIVE机构的ORG_OWNER或ORG_ADMIN；先服务端授权，再筛本机构COURT预约。响应 `{items: LocalBookingData[], limit: 200}`，按created_at降序、id稳定排序；不新增身份、联系方式或核销凭据字段。与个人 `/v1/local-bookings` 分开。到期状态仅投影、不写库；paymentStatus保持NOT_ENABLED。无新增数据库Migration。

## AUTH01 · 首次强制改密

`SessionData.passwordChangeRequired?:boolean`：标记账号通过用户名/邮箱或绑定微信认证后仅获受限会话，user保留本人基本信息，organizations/teamContexts为空，省略platformOperator。现有普通会话响应不新增false字段。会话查询/本人改密/退出可用；其余私有业务认证403 `PASSWORD_CHANGE_REQUIRED`。服务端按账号持久状态判定，不信任客户端路由或字段。改密成功原子清除标记并撤销全部旧会话，必须重新登录；恢复不能复用原临时密码解除要求。没有新增公开重置/默认管理员入口。见[AUTH01](tasks/AUTH01.md)。

## LIVEOPS03 · 本场导播

以下私有路径前缀为 `/v1/orgs/:orgId/matches/:matchId`。复用 E01 的登录、机构、已发布场次和执行权限。写操作校验 Origin，响应禁缓存。类型见 `packages/contracts/director.d.ts`、`director-ads.d.ts` 及 `streaming.d.ts`。

| 方法与后缀 | 约束与返回 |
| --- | --- |
| POST `/director` | 当前登录会话与标签页的 directorId 共同持有房间，20 秒租期。POLL 获取候选和已接入源，更新预选、直播标记。INVITE / REVOKE 管理 02–04 各机位邀请。ANSWER、APPROVE、REJECT、REMOVE 绑定机位、设备及连接版本。CLOSE 释放。 |
| GET `/director-ads` | 按场次反查赛事，限当前公开可见、审核通过且版本及有效期匹配的 50 条投放，只返回投放 ID、品牌、标题、截止时间、可选素材摘要与服务器时间。 |
| POST `/program/start` | 仅接收 clientRequestId、sessionId、expectedVersion。复用 START 审批及费用检查。响应返回会话和内存授权 grant。重复请求不能取回新一代输入的授权。 |
| POST `/program/chunk/:index` | 从 0 起顺序上传同一录制器的 WebM 字节流。请求头 X-SCB-Program 携带 grant，application/octet-stream，单片上限 2 MiB。逐片检查登录会话、节目源代次、授权和剩余时长。响应 next 和 publishing 表示下一序号及本地编码器进度。首帧确认后才开始已有云分发流程。 |
| GET `/overlay`、GET `/streaming`、POST `/streaming/commands` | 继续使用原比分、直播状态和审批、停止、核验合同。合成入口通过服务端单独标记，禁止客户端为任意输入跳过比分处理。 |

手机从 `/camera/join` 地址片段接收 120 秒一次性邀请。独立接口 POST `/v1/director/camera` 按 INSPECT、JOIN、OFFER、POLL、LEAVE 处理。试拍只在本机。JOIN 后改用设备临时令牌，30 秒无心跳清退。仅下发机位、场次简要信息、核对码、回传状态及本机应答，不下发机构会话、比分写权或推流地址。服务端不持久化 SDP 或二维码。

本次无 DDL。部署约束和广告计次语义见[导播操作说明](LIVEOPS03.md)。

## LIVEOPS05 · 双平台开播

在 [LIVEOPS03](LIVEOPS03.md) 上复用 [LIVEWX01](design/LIVEWX01/README.md) 的按场配置。参见 [现场操作与验证](LIVEOPS05.md)。

- 本场 `GET /v1/orgs/:orgId/matches/:matchId/streaming` 的渠道增加 `matchId`。按场视频号只匹配当前场次未撤销的 `WECHAT_CHANNELS`，为空或缺失的机构通用目标不作为替代。新申请与启动还须校验时效。历史多目标任务沿用「管理渠道」。
- 会话增加与请求人有关的 `createdByMe`，与 `approvedByMe`、`leaseOwned` 区分。只返回布尔值。含按场目标的 `APPROVE` 禁止申请人自审，旧的自审记录不能再启动，须重新审批。服务端依旧禁止审批人执行 `START`，包括 `program/start`。机构通用渠道原有审批规则不变。
- 管理员沿用本届 `channel-profile` 和 `expectedVersion` 保存本场模板及密钥。申请单目标使用 `CREATE`，时长以秒计，预算以分计，关闭录制。每项操作按当前版本回读，推流凭据只交服务端。审批、费用和开播检查仍由服务端执行。
- 导播的两路人工确认只在本机本场内存中生效。抖音绑定当前输出窗口，视频号绑定本机持有的会话、节目源代次、渠道及转推代次。确认和撤销不调用 `VERIFY_TARGET`、`HIDE_TARGET` 或停流接口。公开核验继续走原授权路径。没有新增平台登录接口或数据库迁移。

## LIVEOPS08 · 推流协议

- `channel-profile` 和机构模板返回 `protocol`，值为 `rtmps` 或 `rtmp`。配置本场密钥的 `push.protocol` 以及机构渠道 `CREATE` 的 `protocol` 用于核对选择，均须与服务器模板相符。省略时按 `rtmps` 验证。客户端无法传任意目标地址、端口或修改协议。清除配置的请求保持不变。
- `streaming` 中的渠道、会话目标与机构渠道按密文和模板复核协议。旧响应省略字段视为 RTMPS，明确为 `null` 代表不可核验，禁止通过前置检查。无需回传原地址、完整流名或签名。只在已授权会话内部使用这些凭据。
- 无新增路由、表或列。创建、审批、启动、重试及派发时复核目标，模板变更不能使旧凭据自动换址或降级。失配仍允许原有停止和对账操作。见[服务器约束](LIVEOPS08.md)。
