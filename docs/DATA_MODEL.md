# 数据模型与状态

## SOLOLIVE01 · 单人直播助手

078_solo_live.sql 新建 solo_live_sessions。主键 (org_id, event_id, match_key)，复合外键指向 events，match_key 区分正式比赛 UUID 及公告的 43 字符公开标识。匹配有效场次后方可读写。运行角色可查询、插入和按列更新，不可删除。版本用于编辑冲突检测。补录分数仅随 report 保存，通过 reviewed_by 和 published_at 表示审核发布状态。不会写正式成绩、资格审核、积分榜或晋级数据。

video 保存上传批次标识、字节进度与 UPLOADING / PROCESSING / READY / FAILED，真实视频在私有目录。过期回收使用 video_updated_at 索引。处理结束后清除源文件，成片限时保存。重新上传需要指定要替换的成片。详见[设计约束](design/SOLOLIVE01/README.md)。

## AISTEWARD01 · 本届赛程表

本次无新迁移。复用 077，未新增 AI 数据表。解析、预览不落原表，不保留服务器会话草稿。预览摘要覆盖操作人、组织、赛事、版本、待新增名单、排赛与场地。发布在同一数据库事务重验并写入 teams、entries（DRAFT）、organizer_entries、event_playin_slots、organizer_settings.schedule_notice、赛事版本和审计。预览临时键不写入报名或公开快照。已有本届球队只匹配明确同名、组别相容的有效报名。跨届同名机构队需要管理员在原有报名流程明确选择，不自动建立关联。球员资格、冻结及正式发布条件沿用 NOTICE01。

## NOTICE01 · 报名与公开赛程分离

[077_schedule_notice.sql](../apps/api/migrations/077_schedule_notice.sql) 在 organizer_settings 增加可空 schedule_notice JSONB，存团队标识、公开随机键、赛程和附加赛名次快照，不保存球员、证件、手机号。机构与赛事复合主键限制每届最多一份，公开标识有部分唯一索引。运行权限只增加该列 UPDATE，机构禁用触发器不对运行角色开放调用。原赛程、原冻结记录无需重写。

公开确认与 8 条 event_playin_slots、版本和审计一起提交。公告不会生成 registration_freezes、schedule_publications、published_matches、资源预订或记分流水。冻结时比对全部公告报名与获批球队，随后执行已有资格、人数、材料和交易校验。发布正式赛程时同事务清除公告，正式观赛另行确认。撤回或停用机构会使旧链接失效。

## YUWANG02 · 正式赛程与附加赛晋级

[076_yuwang02_official_tournament.sql](../apps/api/migrations/076_yuwang02_official_tournament.sql) 为增量迁移，不改历史迁移。生产未执行。

- `organizer_settings.advancement_mode` 默认 `DIRECT_TOP2`。仅显式选择 `GROUP_PLAYIN_TOP16` 时启用小组第一直接晋级、第二和第三名交叉附加赛。短间隔确认写入 `short_gap_confirmed`、原因、操作者和时间。
- `event_playin_slots` 保存附加赛占位：小组名次来源、场地、计划时间和场序。解析前不创建虚假球队。解析后写入 `resolved_match_id`。
- `schedule_fixtures` 与 `published_matches` 增加可空 `official_order`。`published_matches` 另记 `actual_started_at`、`actual_ended_at`，不覆盖计划 `starts_at`。
- `event_rulesets` 的球衣号策略默认关闭。开启后外援和本土号码区间不得重叠。`entry_roster_players.player_kind` 默认 `LOCAL`。
- 运行角色对新表和新列只有所需的读、插入和更新权限，无删除权限。

## ORGWX01 · 主办方与赛后内容

[075_organizer_workbench.sql](../apps/api/migrations/075_organizer_workbench.sql) 新增三张表，[权限清单](../packages/contracts/runtime-privileges.json) 随迁移同步。运行角色无新增删除权限。既有赛事没有设置行时按原有逻辑读取。

- organizer_settings 按机构、赛事保存地区、每方人数、预期队数和封面标记。organizer_entries 增加赛事报名外键，分组和申报人数只用于筹备，正式名单以冻结快照为准。赛程导入在原排赛策略保存配对主客顺序和分组顺序，确认与发布都校验有效性。
- match_reports 的键为机构、赛事、比赛和赛果确认 ID。赛果确认提交后再生成文稿与 PNG，生成失败不回滚分数，下一次有权限的读取可幂等补建。审核者和发布时间同步写入或清空，操作保留审计。撤回、重开及重新确认不会让旧版进入当前公开投影。人工编辑仅改文字。比分海报来源是确定的赛果。
- 本轮迁移只在隔离测试库执行。上线时先按既有迁移流程同步 075 和运行权限，再启用依赖新表的 API 和小程序。未在生产环境运行。

## LIVEWX01 · 视频号与单场推流

[073_event_channel_profiles.sql](../apps/api/migrations/073_event_channel_profiles.sql) 新建 event_channel_profiles，复合主键和赛事外键均使用 (org_id,event_id)。写入时锁定对应赛事并校验版本，事务内完成账号更新、逐场凭据轮换和审计。运行角色仅需读、插入和更新指定列，无删除权限。

live_channel_accounts 增加可空 event_id、match_id。原机构渠道两列都为空。新视频号渠道须同时指定两列，通过 (org_id,event_id,match_id) 外键校验归属，部分唯一索引保证每场最多一条未撤销记录。机构通用模板入口不能列出或操作赛事专属配置。新凭据沿用 E01 加密，撤销保留历史。启动、派发、续租和公开人工核验复核模板、场次及账号。公开比分复用 scoring_states，不另建比分表。

以后发布需要按既有流程校验账本和备份，执行 073 并同步 [运行角色权限](../packages/contracts/runtime-privileges.json)。本轮未执行生产迁移。主页配置独立可用，推流依赖已具备准入的 E01 环境和目标模板。SCB_STREAMING_TARGETS_JSON 中的赛事模板须有成对的 eventId 和 finderUserName，平台为 WECHAT_CHANNELS，模板 key 在机构内唯一。不在仓库提交真实密钥。

## FANUI12 · 归档、回收站与审计

- 071_fan_media_trash.sql 给 fan_media_assets 增加移入时间、操作人、原因和清理请求、重试列。数据库时间满 720 小时到期，恢复不回退原有审核状态，也不复活撤回的授权。移入后从工作台、预览、原片及下载入口排除。进行中的剪辑项目和已纳入剪辑包的素材均受保护，批量写入按 ID 顺序加锁并复核引用。
- 清理任务随正常 API 进程每分钟运行，恢复隔离模式或禁用后台任务时不运行。每轮最多领取 30 项，使用行锁与 SKIP LOCKED。领取事务先提交，随后复核引用、对象键、桶和地域，删除成功后释放摘要占用并记录 purged_at。失败至少 5 分钟后再尝试，避免恢复已删除文件。操作记录和必要的历史行保留。
- 072_fan_media_archive.sql 增加 media_created_at 和独立管理字段。auto 实时读取全库，优先已有有效场次，继而使用投稿拍摄时间或新增视频容器时间匹配唯一已发布场次，左闭右开。跨夜按开赛日，模糊匹配只分到北京时间当天并待确认。缺时间暂按上传日，不用上传时刻推断对阵。旧文件不批量重读 COS。manual 保存管理员调整，原场次改日后提示复核。pending 表示主动移出。后台编辑展示名不改物理文件或投稿人的授权。
- fan_media_operations 与 audit_logs 在同一事务留痕。runtime-privileges.json 同步新表最小权限与原表可更新列。仅按已存摘要或明确的重复审核记录提示重复，不自动丢弃旧投稿。详见 [FANUI12](design/FANUI12/README.md)。

## TEAM04 · 队内档案展示

069_roster_club_displays.sql 仅给 roster_personal_profiles 增加可空 JSONB 列 club_displays 和对应的运行角色列级 UPDATE。旧数据为空，不回填。原密文内的 teamShares 按球队 ID、当前入队 ID 记录选择，队长使用球队 ID。club_displays 按具体成员身份保存独立密文，内含姓名、缩略图、版本与用途，绑定本人、球队和本次入队。写入时从已处理的本人照片生成一次 88×88 JPEG（最多 8192 字节），列表请求仅取本队对应的小图密文，不读取整份个人档案。

展示和收回均以当前档案版本做并发控制，和档案保存/擦除串行。撤回不刷新保存同意时间。只有姓名与照片均未变化的资料可以沿用已有其他队选择。移出后旧 ID 不再匹配，重入不继承。清除及注销同时清空展示密文，赛事快照独立。旧 068 的展示资料仅供兼容。

## TEAM01 · 微信登录、自由建队与报名参赛

066_clubs.sql 新增 clubs、club_applications。创建者是队长，队名不作唯一键。邀请只存摘要和到期时间。申请 PENDING 可转 APPROVED、REJECTED、WITHDRAWN，已批准可转 REMOVED。部分唯一索引保证同一用户在一队仅有一份待审或有效成员记录。正式参赛队通过机构和球队组合外键引用，访问时复核权限。隔离恢复撤销邀请。

067_display_profiles.sql 新增 user_display_profiles，按账号存可清除的昵称、转码头像及乐观版本。禁止修改归属，注销清空展示资料、作废队码并撤回未决申请。两条迁移均只追加表和索引，运行角色限 SELECT、INSERT 及列级 UPDATE，不授 DELETE。

## TEAM02 · 在本队展示本人头像

068_club_member_avatars.sql 在 clubs（队长）及 club_applications（本次入队的队员）添加 avatar_profile_version 和独立的 avatar_revision。TEAM03 沿用这些列。存量成员不回填。新建队伍或入队申请未选照片时版本为空、修订号为 0，确认使用个人头像时绑定所选版本、修订号为 1。仅队长与已批准成员参与成员列表展示。切回姓名头像清空该队的照片选择并递增修订号。移出后旧入队记录不再参与读取或写入，重新加入按本次选择处理。

user_display_profiles.club_avatar_jpeg 在同意时按需生成一份 88×88 JPEG 缩略图，上限 8192 字节。仅版本与本队授权匹配、展示头像存在且账号有效时读取。保存个人展示资料或注销会清空缩略图，旧授权失效。跨队共享缓存不代表跨队同意。仅补充上述五个字段的运行角色更新权限，未修改已有迁移。

## ROSTER04 · 已入队球员建档

沿用 065 的本人密文和版本机制、066 的球队与成员关系，无新增迁移。密文中的 player 可带 clubChoices 数组，包含 clubId、membershipId、kind 和 jerseyNumber。身份键取已通过的 club_applications.id，建队者取 clubs.id。旧密文缺少此项即无预填。每次保存本人档案只保留有效入队记录，退出后重新申请产生的新身份不继承旧号码。清除个人档案会一起清除这些意向。

本人年龄由证件出生日期按上海当日计算。报名快照使用开赛日周岁，未成年场景沿用监护流程。本人保存本届资料时保留其他球队的选择。仅当本人关联唯一同机构、同正式球队且队长仍有有效授权的俱乐部时，首次填报可带入该队意向。已有参赛信息优先，历史快照及报名资格不随个人档案变化。

## ROSTER03 · 球员档案与双表报名

`065_roster_personal_words.sql` 增量迁移，不复制历史档案。`roster_personal_profiles` 按 user_id 保存选填档案，密文绑定账号与版本，清除和注销会清空密文、密钥标识及授权时间，保留版本防止旧页面覆盖。`roster_entry_details` 按 entry_id 独立密封证件、年龄、户籍/祖籍/住址、籍贯标记与备注。照片复用副本随个人档案加密，当届照片按现有 `roster_avatars` 私有路径独立存放。本届资料、授权及头像在同一事务写入。修改或清除长期档案不会修改当届记录。

`roster_sheets` 增加领队电话、两套球衣颜色、截止日、候选条目及锁定的赛事名、赛季和领队授权快照。名单按 DRAFT → SUBMITTED → LOCKED，审核可退回。`roster_entries.withdrawn_at` 标记已移出的未提交条目。先建立同机构、队、届、球员活动记录部分唯一索引，再去掉原唯一约束，保留旧行及关联。重报使用新申请。球员重新提交时原本土资格须重新核验。未扩大既有平台操作员权限，运行角色仅增加本业务所需的读、插入与指定列更新。

## WXAUTH06：057 移动登录（新增 Migration，生产未执行）

`057_mobile_auth_v6.sql` 保留原用户 UUID、角色和业务关系；邮箱及密码散列允许同时为空且不得半空，移动专用用户没有虚构邮箱、密码或强制改密标记。微信仍用原身份表和同一 AppID；手机号采用带密钥 HMAC、后四位及不可重归属的验证身份。新增五表：`mobile_auth_configuration`（密钥指纹钉住）、`mobile_phone_identities`、`mobile_auth_challenges`（用途/会话绑定、过期、有限尝试）、`mobile_policy_consents`（版本摘要及不可变收据）、`mobile_reauth_tokens`（凭证版本/会话/用途单次证明）。正式协议正文来自独立审核配置；恢复隔离撤销移动身份与令牌，不将其重新分配。001–056 保持不变；057 只在隔离环境执行。

## MEMBER02：052机构软件会员增量（已编写并隔离执行，生产未执行）

唯一新增表`software_membership_periods`；原比赛、计时、赛事状态和付款/退款账本复用。001—051原文保持，052执行与验收按[任务卡](tasks/MEMBER02.md)区分代码、隔离及生产事实。

| 持久事实                       | 扩展及来源                                                            | 不变约束                                                               |
| ------------------------------ | --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `billing_plan_versions`        | EVENT默认，或ORG_MEMBERSHIP+PRO/BUSINESS+固定30/365天额度             | 不可变价格版本；旧EVENT报价/hash保持原形                               |
| `billing_orders`               | 会员event_id=NULL，org显式FK，target_kind及可选previous_period来源    | 原订单/支付/独立核验/退款；同机构一个未决会员单、一个有效下期          |
| `software_membership_periods`  | 原已核验订单唯一购买期：org/order/等级/固定秒数窗口/全期届数/每届限制 | 原报价派生、精确付款窗口、同org未撤销期不得重叠；来源与期限/额度不可改 |
| `event_commercial_activations` | 新MEMBERSHIP来源及membership_period_id                                | 原event主键与不可变账本即唯一消费记录；不另建余额或分配事实表          |
| `payment_notifications`        | 原单验签CLOSED的不可变通知proof                                       | 同order/kind/固定original trade ID；没有可信证明不能将Native订单取消   |

激活时在原事务使用机构SHARE→会员mutex→原订单→购买期锁，赛事保留原event/schedule锁且会员路径不反向取赛事锁。mutex UUID统一小写；用量是原激活表全期COUNT，不使用有界DTO数目。发布失败全部回滚；同event重放不再扣；草稿/预演不扣。未决按届款阻止隐式会员扣减；已核验按届先使用。

Native首次period开始为SQL GREATEST(原paid_at,原created_at)，原支付证明不改；manual仍paid_at，renewal精确parent.ends_at，SQL保微秒、固定86400秒天。只有未使用且无有效后续期才能经原独立核对全额退款；period仅允许一次撤销及4—500字非空审计原因。runtime新表SELECT/INSERT，UPDATE仅revoked_at/revoke_reason，无DELETE；新trigger函数无运行时直接EXECUTE，manifest/readiness/完整恢复必须覆盖。

注销的PAID履约判断按目标分流：EVENT保持原权益激活，会员只认本org本单购买期的真实MEMBERSHIP消费；未用下一期/他单/他机构不代替，退款与其他未决款/负责人责任继续阻断。历史恢复原样保留购买期/激活/付款证明；C22旧库夹具仅冻结原历史activation，不能给生产加探表降级或篡改旧schema。

## DOC006：六项数据增量设计入口（未执行DDL）

2026-11-01：[六项设计](design/REMAINING_SIX_FEATURES.md)包含保险准入与核对、撮合需求/席位、派单与差旅暂占、培训课程/权益/消费、广告合同/结算/追偿的候选模型。地图首期复用公开服务点，不强制新增业务表。

本文下方已实现模型不变；新增表名/状态为提案，001—042继续冻结，实施前根据最新main协调新编号，不预占043、不改旧订单/授权/资金事实。共同日历冲突、组织隔离、幂等、金额守恒和恢复隔离须跨源验证。

## LIVEUI01 · 平台核验

复用 stream_command_receipts 的不可变操作结果，按机构、会话和目标取最后一次核验或撤下决定，再验证频道版本、主源与转推代次、批准时间及账号摘要。记录不含明文推流凭据。重新连接、过期、撤权或停止时不沿用之前的确认。公开账号来自当前服务端机构目标配置，组号来自已发布分组，均无新增列。

## EXPANSION8：036—042分支模型（隔离首次执行成功，生产未执行）

本轮49张新表，全链176表/117函数。001—042已冻结，后续DDL从043追加；冻结证据见[清单](tasks/EXPANSION8_FROZEN_MIGRATIONS.json)。以下以实际DDL清单为准。支付/退款/保单/停播外部事实与工作意图分开，不能用界面成功或过期令牌代替真实回执。

| 迁移                           | 新表数 | 表                                                                                                                                                                                                                                                                                                              |
| ------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 036_e01_streaming_media.sql    | 8      | `live_channel_accounts`, `broadcast_sessions`, `live_relays`, `stream_command_receipts`, `stream_jobs`, `stream_usage_ledger`, `live_media_jobs`, `live_media_artifacts`                                                                                                                                        |
| 037_e03_insurance.sql          | 11     | `insurance_configuration`, `insurance_products`, `insurance_quotes`, `insurance_orders`, `insurance_policy_facts`, `insurance_operations`, `insurance_receipts`, `insurance_provider_events`, `participant_qualification_requests`, `participant_qualification_prechecks`, `participant_qualification_receipts` |
| 038_e04_trade.sql              | 10     | `trade_terms`, `trade_orders`, `trade_payment_attempts`, `trade_refunds`, `trade_deductions`, `trade_settlements`, `trade_provider_events`, `trade_operations`, `trade_reconciliations`, `trade_settlement_returns`                                                                                             |
| 039_e05_notifications.sql      | 10     | `notification_configuration`, `notification_source_events`, `notification_messages`, `notification_subscription_intents`, `notification_subscription_grants`, `notification_deliveries`, `notification_fanout_state`, `notification_delivery_attempts`, `notification_commands`, `notification_start_scan`      |
| 040_e07_account_closure.sql    | 3      | `account_closure_requests`, `account_closure_operations`, `account_closure_tombstones`                                                                                                                                                                                                                          |
| 041_e08_youth_guardians.sql    | 6      | `youth_event_policies`, `youth_guardian_preconsents`, `youth_guardian_requests`, `youth_guardian_history`, `youth_guardian_commands`, `youth_preconsent_history`                                                                                                                                                |
| 042_e08_adult_data_consent.sql | 1      | `youth_adult_data_consents`                                                                                                                                                                                                                                                                                     |

敏感保单/监护证明/通知目标单独加密，当前同意按来源/用途/版本读取；append-only事实及receipt不允许普通runtime UPDATE/DELETE。`trade_orders.money_version`在新实际账务事实同事务递增，对账精确pin后才可分账。审计表runtime仅INSERT及action/resource_type两列SELECT以检查永久恢复marker，不能读metadata/actor。MP4为独立媒体卷文件，artifact表只保留路径/大小/哈希与授权元数据；数据库备份不包含媒体字节。

## EXPANSION8 分支数据增量

E06不新建搜索身份库或长期索引，直接按当前有效event_directory_listings/public_event_publications及public_archive_profiles/publications/sources投影，在同授权snapshot内验证。候选分页只保公开键和查询scope，源撤回不会因索引延迟继续可见。036—041已在隔离CI41182154976、042已在CI41184782485首次成功执行并冻结，详见[父任务](tasks/EXPANSION8.md)及冻结清单；生产未执行或修改。

## COMPLETION22 当前持久化增量

2026-10-31 Asia/Shanghai；当前整合范围累计35项Migration、127张表，025—035新增44表并扩展既有比赛/采集约束。执行与合并事实见[当前状态](CURRENT_STATUS.md)，仅在隔离CI验证，不代表生产Migration已执行。下方早期阶段的“待新增”“仅三赛制”等历史描述不覆盖本节与第3节当前规范。

| Migration                                                                                         | 新增表/变更范围                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [025_x01_third_place.sql](../apps/api/migrations/025_x01_third_place.sql)                         | 扩展既有表/函数及约束，不新增表                                                                                                                                                                                                                                                                                        |
| [026_x03_scheduling_templates.sql](../apps/api/migrations/026_x03_scheduling_templates.sql)       | `event_templates`, `event_template_versions`, `event_template_instances`, `event_template_commands`                                                                                                                                                                                                                    |
| [027_x05_recruitment_posters.sql](../apps/api/migrations/027_x05_recruitment_posters.sql)         | `recruitment_publications`, `recruitment_applications`, `event_team_import_previews`, `event_invitations`, `recruitment_request_receipts`, `poster_exports`                                                                                                                                                            |
| [028_x08_professional_statistics.sql](../apps/api/migrations/028_x08_professional_statistics.sql) | 扩展既有表/函数及约束，不新增表                                                                                                                                                                                                                                                                                        |
| [029_x12_local_services.sql](../apps/api/migrations/029_x12_local_services.sql)                   | `local_listings`, `local_slots`, `local_bookings`, `local_matchups`, `local_resource_reservations`, `local_command_receipts`, `local_service_history`                                                                                                                                                                  |
| [030_x18_governance.sql](../apps/api/migrations/030_x18_governance.sql)                           | `governance_operations`, `city_operation_grants`, `governance_cases`, `governance_case_messages`, `governance_case_attachments`, `governance_reviews`, `sponsorship_campaigns`, `sponsorship_publications`, `sponsorship_impressions`, `public_ledger_accounts`, `public_ledger_entries`, `public_ledger_publications` |
| [031_x22_account_recovery.sql](../apps/api/migrations/031_x22_account_recovery.sql)               | `account_mail_configuration`, `account_action_requests`, `account_action_tokens`, `account_action_cancellations`, `account_mail_jobs`                                                                                                                                                                                  |
| [032_x08_public_archives.sql](../apps/api/migrations/032_x08_public_archives.sql)                 | `public_archive_profiles`, `public_archive_publications`, `public_archive_sources`, `public_archive_operations`                                                                                                                                                                                                        |
| [033_x02_match_exceptions.sql](../apps/api/migrations/033_x02_match_exceptions.sql)               | `match_exception_rules`, `match_exception_heads`, `match_exception_requests`, `match_exception_receipts`                                                                                                                                                                                                               |
| [034_x08_scoring_offline_intents.sql](../apps/api/migrations/034_x08_scoring_offline_intents.sql) | `scoring_offline_intents`                                                                                                                                                                                                                                                                                              |
| [035_x17_staff_configuration.sql](../apps/api/migrations/035_x17_staff_configuration.sql)         | `staff_configuration_receipts`                                                                                                                                                                                                                                                                                         |

双循环必须在events.format与schedule_revisions.algorithm_version中同时匹配，使用独立DRR_CIRCLE_V1，不能把双回合拼入单循环来源。季军赛复用既有晋级来源及发布结构；半决赛负者proof、闭赛场数和完整赛事权益同时校验。行政结果保存在独立rules/head/request/receipt中，不改写记分事件；READY的有效行政来源必须核scoring_states的当前source_version、暂停时钟及未确认状态。

专业统计与阵容/权威时间在原追加记分及确认快照内扩展，未采集字段不补0；离线意向保留原命令ID、顺序、lease fence及回执。公开档案、招募/海报、赞助和账本分别保留当前授权及不可变版本/发布来源，不互相替代授权。local_resource_reservations与既有排赛/球员预约共享日历守卫，DB到期与取消释放规则不由客户端时间决定。

账号操作只保存token哈希、单次消费/取消墓碑及加密mail envelope，密码重置以users.credential_reset_at撤销旧会话；同账号新有效码可取消未知旧编号，但不延长旧码或授权过期码执行账号动作。经费公示记录线下账务及追加冲正，不作为支付余额。所有新表均进入最小权限、真实非空重启/完整恢复和恢复后授权隔离清单；不修改已成功执行的旧Migration来修补测试。

## C03迁移与生命周期（已合并，隔离CI执行，生产未执行）

010_c03_event_history.sql仅给既有public_event_publications新增purpose（LIVE/HISTORY、非空缺省LIVE），并将其纳入不可变字段守卫；不改001–009，不增加表，仍40表。旧公开记录保留LIVE语义，不能因升级自动成为历史授权。runtime仍只可INSERT用途，不取得purpose UPDATE权；就绪与恢复精确迁移集合已扩为10（隔离验收）。010 SHA256 `a4c2394280bee34e89b9b8add078f0a92fc3ab0908859625cda16ed8cb984433`，PR11/CI39941294620已验证10Migration与40表实际重启和完整恢复；编写与隔离执行证据见[C03交接](handoffs/C03.md)。

复用events已有COMPLETED/ARCHIVED状态和当前正式赛程/确认/排名源。COMPLETE与REOPEN原子更新event.version、审计并撤销旧publication；ARCHIVE不删除数据。显式HISTORY才允许闭赛公开读取，独立OBS授权不复用此用途。私有球员榜只投影当前有效个人确认与冻结名单，一次statement snapshot，不建立汇总表或复制比分/时钟。旧007 FINAL升级缺口仍单列，不能用当前schema闭赛/恢复测试冒充历史升级。

## C02迁移（已合并，隔离CI已执行，生产未执行）

2026-10-23，PR10已合并main e5d4782，最终CI39919192641通过，尚未部署生产。008给原scoring_states/result_confirmations增加collection_mode与nullable player_stats，旧行缺省TEAM_ONLY/null；沿原准备事件锁模式、原事件派生个人投影、原确认保存快照，状态守卫禁止更换模式。名单来源复用published_matches固定的报名revision，不建第二套名单/比分/时钟。009给users增加nullable唯一login_name与ASCII规范约束，保留ID、邮箱、角色；两次迁移不增加业务表，仍为40表，001–007不改。

C02当时仅为scoring_states追加player_stats的UPDATE白名单，不给collection_mode或users.login_name UPDATE；其时未给users.password_hash UPDATE。后续账号找回已增加受限凭据列权限，首次初始化/修改密码增量继续复用当前manifest，本轮不新增users.login_name或DDL权限。离线账号维护使用受控维护角色及不可登录系统审计主体，用户级advisory协议与原session→user锁序共同保证会话撤销和登录串行性，见[维护说明](ACCOUNT_MAINTENANCE.md)。未在正式库执行；真实隔离PG升级/约束/并发、40表重启及完整备份恢复已通过。旧schema升级夹具只含旧用户/凭据，不等于007已落库FINAL完整升级，部署前仍须核验真实旧库副本。

设计版本：0.1；更新：2026-10-22；状态：P02至P06-A的已交付子卡已整合main，DONE / MAIN。001→006在隔离PG18.6执行／复跑checksum并通过39表实际重启；保险附件未建表，无生产执行。完整P05的可靠离线／专业统计、完整P06媒体／直播等仍为后续范围，原生OBS／CEF及备份恢复未验。

## 1. 通用约束

P02主键使用服务端生成的UUID；后续实体沿用不透明ID原则。时间戳使用 UTC，赛事保留 IANA `timezone` 用于展示和排期；`startDate/endDate` 是该时区的赛事日期，场次实际开球使用带时区时间戳。机构范围的业务资源含 `orgId`、创建/更新时间及必要的 `version`；User 等全局身份实体不强行绑定唯一机构。数据库不以本地日期字符串排序代替真实开球时间。

带机构范围的父表建立 `UNIQUE(orgId,id)`；子表用复合外键引用同机构父资源。名单、场次、事件还校验相同赛事归属。业务标识及唯一性以归一化结果约束，不只依赖前端查重。

## 2. 核心实体

| 实体                                  | 主要字段与关系                                                                                                           | 关键约束                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| User                                  | id、登录主体引用、公开昵称                                                                                               | 登录主体唯一；私密身份资料独立保护                                                             |
| Organization                          | id、name、status                                                                                                         | 禁用机构阻止新增写入，保留授权读取策略                                                         |
| OrganizationMembership                | orgId、userId、role、status                                                                                              | 同机构同用户唯一；权限变更审计                                                                 |
| EventStaff                            | orgId、eventId、userId、role、status                                                                                     | 已实现的赛事工作人员授权；场次授权由独立MatchStaff承担                                         |
| MatchStaff                            | orgId、eventId、matchId、userId、role、status                                                                            | P05-A显式SCORER／RESULT_REVIEWER，ACTIVE分配要求有效机构成员；不要求额外EventStaff             |
| EventSeries                           | orgId、name、品牌引用                                                                                                    | 可选的长期赛事品牌，关联多届赛事；P01 不建立                                                   |
| Event                                 | orgId、可选seriesId/seasonLabel/editionLabel、name、startDate、endDate、timezone、可空venueName、format、status、version | 日期有序；format 为约定枚举；创建状态 DRAFT；P01不要求设置系列                                 |
| Division / CompetitionStage / Group   | orgId、eventId；组别/阶段/小组名称、顺序、规则版本与晋级来源                                                             | P04按需新增；阶段与小组均属于同一届赛事，不能将所有小组积分混算                                |
| EventRuleset                          | orgId、eventId、version、rules、lockedAt                                                                                 | 同赛事版本唯一；使用后的版本不可覆盖                                                           |
| Team / TeamMember                     | orgId、name、badge；teamId、可选userId、展示资料                                                                         | 长期球队档案；证件不放公开成员字段                                                             |
| TeamAccessGrant                       | orgId、teamId、userId、role、status、可选expiresAt                                                                       | 领队/球队管理授权独立于机构成员；授权撤销后不能继续操作本队报名                                |
| ParticipantLink / Invitation          | orgId、entryPlayerId、userId、status；邀请用途、受邀对象、资源范围、令牌hash、expiresAt、acceptedAt                      | 本人身份绑定可追溯；邀请限期且一次接受，不能靠客户端userId认领他人资料；接受不授予工作人员身份 |
| EventEntry                            | orgId、eventId、teamId、teamNameSnapshot、status、version                                                                | 同赛事同球队唯一；外部导入先生成本机构授权档案/快照                                            |
| EntryPlayer                           | orgId、eventId、entryId、memberId、nameSnapshot、jerseyNo、eligibilityStatus                                             | 本届名单独立保存；号码在当前有效报名名单内唯一                                                 |
| PrivateParticipantData                | orgId、entryPlayerId、受保护身份/联系信息引用                                                                            | 单独权限；不作为公开球员 DTO 的默认关系                                                        |
| InsuranceEvidence                     | orgId、entryPlayerId、objectKey、source、reviewStatus、reviewerId                                                        | 凭证文件私有；EXTERNAL 仅表示来源，不等于审核通过                                              |
| Venue / Court                         | orgId、name、位置说明；venueId、courtName                                                                                | 场地冲突以 courtId 和时间区间判断                                                              |
| Draw / ScheduleRevision               | orgId、eventId、rulesetVersion、输入/随机结果快照、version、发布人                                                       | 重抽说明原因；发布版本不可原地改写                                                             |
| Match                                 | orgId、eventId、scheduleRevisionId、适用的divisionId/stageId/groupId、双方entryId、courtId、startsAt、status、version    | 双方不同且属于本赛事；阶段/小组归属一致；锁定使用的规则版本                                    |
| MatchRoster                           | orgId、matchId、entryPlayerId、比赛名单快照                                                                              | 只能来自批准报名名单；赛后人员变动不改历史                                                     |
| MatchEvent                            | orgId、matchId、seq、commandId、type、payload、actorId、captureTime、serverTime、correctionOf                            | `(matchId,seq)`唯一；事件追加；修正引用同场合法事件                                            |
| MatchProjection / ClockState          | orgId、matchId、比分/统计、sourceVersion；计时锚点                                                                       | 一场一份当前投影；记录采集模式及未采集字段                                                     |
| ScorekeeperLease                      | orgId、matchId、holderId、deviceId、expiresAt、fencingToken                                                              | 一场一个有效主写租约；转移递增栅栏版本                                                         |
| ResultConfirmation                    | orgId、matchId、matchVersion、确认人、结果快照                                                                           | 每个确认版本不可变；重开保留旧确认历史                                                         |
| StandingProjection                    | orgId、eventId、适用的divisionId/stageId/groupId、rulesetVersion、sourceResultVersion、排名数据                          | 仅基于已确认赛果；重算不能混入旧版本和不同组别/小组                                            |
| IdempotencyRecord / AuditLog / Outbox | 请求作用域及hash/结果；操作者及变更引用；已提交待投递事件                                                                | 与相关业务事务一致；重放仍需重新鉴权                                                           |

BroadcastSession、MediaAnchor、SponsorPlacement、Entitlement和UsageLedger在对应阶段新增；P06-A已交付的OverlayGrant及session表见第11节，已在隔离CI执行。视频存引用与时长/用量，不存二进制；软件权益与视频用量分账。支付、退款、保险交易模型尚未定稿，不把报名审核状态当作支付状态。

P06 的扩展对象至少定义：直播会话所属机构/比赛/云端流引用及状态；媒体锚点所属录制分段、比赛版本、媒体偏移及误差；包装授权的比赛/字段范围、有效期及撤销状态；赞助素材的所属机构、展示位、适用赛事、排期和批准记录；权益的计量单位、限额、有效期与来源；用量台账的业务来源、数量及唯一去重键。额度与计量更正使用追加记录，不能靠覆盖历史用量解决。具体表结构和服务订单、支付状态在专项任务中定稿，不在 P01预建。

## 3. 规则快照

`format` 当前约束为 `ROUND_ROBIN`、`GROUP_KNOCKOUT`、`SINGLE_ELIMINATION`、`DOUBLE_ROUND_ROBIN`，与共享EventFormat及Migration026的events_format_check一致。单循环/双循环分别使用RR_CIRCLE_V1/DRR_CIRCLE_V1；双循环共n(n−1)场并主客互换。季军赛由排赛policy显式thirdPlaceMatch:true控制，不是独立EventFormat，也不自动改变旧赛事。报名、记分、排名和晋级仍按各自版本来源及锁定规则核验。实际赛事逐项设置并确认，不全平台固定“8队16场”“19:30/20:15”或某届户籍条件。

排赛规则区分硬约束与可提示的偏好；系统无解时输出冲突证据及可放宽项，不偷偷放宽。手动调赛生成新版本并重跑校验；已开赛或已确认场次不能被普通排赛覆盖。

## 4. 状态机与守卫

- **赛事**：`DRAFT → REGISTRATION_OPEN → REGISTRATION_CLOSED → SCHEDULED → RUNNING → COMPLETED → ARCHIVED`；允许受控 `CANCELLED`。P01 仅创建/编辑 DRAFT。开放报名、发布赛程、结束和归档分阶段实施；COMPLETED 要求必要比赛已确认或有明确取消/弃权处置，不仅是比分已填。
- **报名**：`DRAFT → SUBMITTED → APPROVED / CHANGES_REQUESTED / REJECTED`；CHANGES_REQUESTED 补齐后重新提交；未锁定前可按规则 WITHDRAWN。审批操作者、理由和版本需保留。
- **保险凭证**：`PENDING → APPROVED / REJECTED`，规则不要求保险时可标 `NOT_REQUIRED`。凭证批准只表示本赛事审核结论，不保证理赔或替代承保方判断。
- **比赛**：`SCHEDULED → READY → LIVE → PENDING_CONFIRMATION → FINAL`；另有 `POSTPONED / CANCELLED`。不能从 LIVE 直接成为正式赛果。READY 校验名单、规则及工作人员；结束计分进入待确认。FINAL 更正需有权限的重开命令回到 PENDING_CONFIRMATION，该状态只允许受控更正及确认，不继续正常实时计分。P05-B已验收榜单只消费当前有效确认；下游晋级未实现。未来若更正影响已排定或已开赛的下游晋级场次，应阻断自动改写并交赛事管理员处置。延期恢复、弃权、争议处置必须记录原因，不直接删除比赛。
- **赛程版本**：P04-A只有当前`DRAFT → PUBLISHED`，重抽把旧DRAFT变为SUPERSEDED并创建新DRAFT；已发布版本不能变为SUPERSEDED或被替换。发布校验冻结球队、时间、场地及规则来源；后续发布后改期另开有恢复方案的任务。

删除已参赛球队、已使用规则或已开赛场次应拒绝或归档，不能级联删除历史。个人数据保留、注销和匿名化策略在真实资料上线前确定，业务历史与敏感原文分别处理。

## 5. 必要索引与验证

优先建立成员 `(orgId,userId,status)`、赛事 `(orgId,status,startDate)`、报名 `(orgId,eventId,status)`、比赛 `(orgId,eventId,startsAt)`、场地时间检索及事件 `(matchId,seq)`。幂等唯一键包含机构、操作者、命令作用域及幂等键；只存业务所需的最小响应。P04-A已用GiST排他约束、机构mutex及真实并发用例验证本机构Court/Team占用；P05-A的同场连续seq、幂等唯一键、永久fence及projection版本约束见第9节。

必须验证跨租户外键、外部参与者资源授权及撤销、邀请冒领/重放/过期、重复报名/号码、规则锁定、旧版本写入、租约转移、重复事件/补偿、重开赛果与榜单重算。P02至P05-B适用范围已执行，最终CI106项独立PG通过；001→005执行／复跑及实际重启证据见下文与[TESTING](TESTING.md)。005三表已在隔离CI建立并保留，规划实体不因此成为已建表。

## 6. P02 最小持久化实施

Migration `apps/api/migrations/001_p02_foundation.sql` 已编写、审查并在隔离PostgreSQL18.6测试库真实执行，重复运行及校验和验证通过；PR #2已合并main。具体环境与证据见[P02交接](handoffs/P02.md)。没有生产数据库或生产执行记录，不能将测试执行称为生产已更新。P02使用pg参数化SQL，不引入ORM。

实际表：users、organizations、organization_memberships、sessions、events、event_staff、audit_logs、auth_rate_limits。UUID由服务端生成，UTC时间，赛事日期读为YYYY-MM-DD字符串。角色与status有CHECK；机构内复合唯一/外键保证event_staff所属赛事和成员同机构；一个机构仅一个OWNER，P02接口禁止变更OWNER。

写事务内锁会话/用户、机构、成员、赛事及必要分配；被撤权对象的更新与在途业务写按数据库锁串行。赛事FOR UPDATE后检查expectedVersion，成功递增version并同事务追加审计，审计失败回滚赛事变更。登录/退出也记录最小审计引用，不记录密码、令牌或完整请求。

Migration runner使用事务advisory lock、文件名白名单及SHA-256校验和，重复执行核验并跳过，不在API启动自动运行。开发seed需显式DEV_SEED_PASSWORD，禁止production，幂等不清库、不重置已有密码；生产凭据与开发合成数据分开。GitHub CI隔离PostgreSQL18.6已完成真实验证；数据库重启后会话、赛事、version、授权、审计及迁移校验和保留。当前没有生产数据库；重启持久化不是备份恢复或生产可用性验收。

## 7. P03-A报名持久化（DONE / MAIN，隔离测试库已执行）

P03-A经[PR #3](https://github.com/xyq-dev/small-city-basketball/pull/3)合并main `1c4b352e4277af6a418ae46908d1aed0fcb01827`。`002_p03_registration.sql` 的SHA256为 `13f3729b86305745c5e1a986f7cd533eb99f9cd96052d630de6607e8394576e4`。[最终CI39735150535](https://github.com/xyq-dev/small-city-basketball/actions/runs/39735150535)在隔离PostgreSQL18.6执行001→002，复跑核验并跳过已匹配的迁移，44项独立PG场景通过；真实数据库重启后会话、球队授权、名单版本、freeze、审计及校验和保留。前两轮失败及最终浏览器通过见[TESTING](TESTING.md)；没有生产执行。

新增teams、team_members、team_access_grants、team_invitations、event_rulesets、entries、entry_roster_revisions、entry_roster_players、entry_review_history及registration_freezes。事件追加可空当前/锁定规则指针，兼容001已有赛事；复合FK约束同机构、赛事、球队、报名revision及来源成员。

长期成员移出归档；每次报名名单保存新revision和姓名/号码快照。规则、roster revision/players、review history和freeze通过触发器拒绝UPDATE/DELETE；API只能向刚建立的新revision插入players，不提供向旧revision追加球员接口。名单锁与冻结JSON的一致性由应用事务保证，已通过真实PG并发、审计回滚及重启验证。

报名/审核/冻结写均持同一Event UPDATE锁，再按Team→grant→Entry顺序处理；全部grant创建、启用、撤销及邀请接受持同Team UPDATE锁，审核在锁内检查当前非领队。邀请接受还锁住邀请人的有效membership到提交。freeze由服务端批准entry当前revision及锁定规则生成，与审计同事务；长期成员变动不能回写旧名单。

本卡规则字段为min_players、max_players、zero_and_double_zero_distinct、require_identity、require_insurance；同赛事版本唯一，开放报名后锁定规则指针。后两项要求为true时拒绝开放，因为核验与保险附件尚未集成。TeamAccessGrant只有TEAM_MANAGER，与organization_memberships独立；team_invitations绑定已存在target_user_id，数据库只存令牌hash及用途、期限、消费／撤销时间。已消费邀请仅在全部验证通过且当前grant仍ACTIVE时安全重读上下文，缺失或DISABLED不会复活。

报名列表投影仅返回EntrySummary九字段；完整roster、rules、history由独立鉴权的详情接口返回。这是响应裁剪，不删除数据库中的历史。P03-A名单冻结后事件保持REGISTRATION_CLOSED，不自动生成赛程或比赛；P04-A再显式生成及发布，公开观赛和OBS投影仍未实现。

## 8. P04-A排赛持久化（DONE / MAIN，隔离测试库已执行）

[PR #4](https://github.com/xyq-dev/small-city-basketball/pull/4)合并main `9fc9b3019eeef52d5b7a66643b01f0fe993af09f`；代码 `7336bfa01a6a3b6afb08dd2c90260f8497b1239e` 经[CI39737812114](https://github.com/xyq-dev/small-city-basketball/actions/runs/39737812114)全部成功。`003_p04_scheduling.sql`的SHA256为`6469c7d5783ac1c025c0981addb8da77d0174169556b79e971347cd5ea78122f`。001→002→003已在隔离PostgreSQL18.6执行，复跑校验和并跳过已应用版本；68项独立PG场景通过（P02 20＋P03-A 24＋P04-A 24）。真实数据库重启后已发布排赛、正式场次、预约及原授权／名单／审计／校验和保持，详见[TESTING](TESTING.md)。无生产执行。

| 新增表                | 责任与关键约束                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| courts                | org共享稳定场地，规范化名称唯一、ACTIVE/DISABLED及CAS版本                                                                    |
| org_schedule_mutex    | org_id主键；写场地及发布同事务INSERT ON CONFLICT后FOR UPDATE，覆盖既有和新机构                                               |
| schedule_revisions    | freeze/source/policy/seed/hash/轮次及顺序、DRAFT/SUPERSEDED/PUBLISHED、版本和重抽历史；来源始终不可改                        |
| schedule_fixtures     | 主键(org_id,revision_id,fixture_key)，双方entry/team及轮次固定；仅DRAFT可改场地和时间分配                                    |
| schedule_publications | event唯一发布，绑定revision及publicationHash；禁止更新、删除或发布后追加篡改                                                 |
| published_matches     | 固定双方entry/team/name/rosterRevision、courtName、时间及来源引用；初始SCHEDULED/version1，P05-A受控记分只更新status/version |
| court_reservations    | 每场一条，主键(org_id,match_id)，正式场地及半开时间占用                                                                      |
| team_reservations     | 每场每队一条，主键(org_id,match_id,team_id)，按长期canonical Team防跨赛事重叠                                                |

同时增加events.current_schedule_revision_id及registration_freezes复合唯一键。真实复合FK约束org/event/revision/entry/team/roster来源；每场一Court、两Team，`btree_gist`与`tstzrange(starts_at,ends_at,'[)')`GiST排他约束防同机构同资源重叠。发布后来源、fixtures、publication、reservations不可更新、删除或追加；match计划事实不可变；P05-A已通过受控commands更新status/version，以独立状态实体保存比分及clock，不能借status/version改计划。

发布及Court写按session/user→org→membership→org_schedule_mutex→event（如适用）→revision→Court顺序锁定，不升级org SHARE。发布从服务器freeze与seed重算对阵和占用；同事务写publication→matches→每场1court/2team预约→revision PUBLISHED→event SCHEDULED/version→audit。revision完整性触发器及deferred提交约束阻止半份发布。双赛事争抢Court／同Team、缺mutex行首次并发、Court停用竞态、机构隔离及审计失败整体回滚均经真实PG验证。

本卡只支持2–32队单回合ROUND_ROBIN、显式占用／休息／本地日期间隔及时间窗口、手工分配和一次发布。重抽新建来源、旧稿SUPERSEDED只读；没有自动排时、淘汰／分组、改期或释放预约。机构内canonical Court/Team协调不等于跨机构物理场地共享；本节只验收P04-A；有限正式排名／公开观赛已由第10节P05-B交付，完整P04及P06仍未完成。

## 9. P05-A记分持久化（DONE / MAIN，隔离测试库已执行）

[PR #5](https://github.com/xyq-dev/small-city-basketball/pull/5)合并main `3c0bf8408b181d6e96c00b348d7cebb7bad54aef`；验收代码 `1cb8e41400de4e497580e98c7eb77d6a7a02e079`、tree `9f23899a9e118304db2749b8505d04c5468c5dfe` 经[CI39743710053](https://github.com/xyq-dev/small-city-basketball/actions/runs/39743710053)全部成功。`004_p05_scoring.sql` SHA-256为 `ebf454ab7e5bcb86e9453bab0e9783d792f5c0755fd7621878aa96a3c997ab83`。001→002→003→004已在隔离PostgreSQL18.6执行及复跑校验，88项独立PG通过（P02 20＋P03-A 24＋P04-A 24＋P05-A 20）；真实PG重启保留运行中clock锚点、已释放lease及fence、追加事件／receipt、重开后两份确认，以及原授权／报名／排赛／预约／审计／checksum。没有生产数据库或生产执行。

| 新增表               | 主要字段与提交约束                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| scoring_rulesets     | id、org/event、version及显式节数／节长／允许分值／平分与加时规则；同赛事版本唯一，规则不可UPDATE/DELETE                                                                                          |
| match_staff          | 主键(org_id,match_id,user_id)，SCORER／RESULT_REVIEWER及ACTIVE／DISABLED；复合FK绑定同机构成员与正式比赛，不把全局角色当作场次授权                                                               |
| scoring_states       | 主键(org_id,match_id)，绑定ruleset、source_version、last_event_seq、双方score/fouls/timeouts、period_stats、clock及最新确认指针／requires_reconfirmation；绑定来源不可替换，版本不回退           |
| scoring_leases       | 主键(org_id,match_id)，holder_user_id／holder_session_id／client_instance_id／lease_id、int64 fencing_token和expires_at；永久计数，不DELETE；换绑定需新leaseId及更高fence，触发器核对session归属 |
| scoring_commands     | 主键(org_id,actor_id,match_id,command_id)，规范request_hash、type、applied_version、首末event seq、accepted_at；不可变最小收据，不保存控制凭据或整份历史workbench                                |
| scoring_events       | id、同场连续seq、type/payload、actor/command、captured_at/server_time、target_event_id；同场目标FK、STAT_VOIDED目标唯一、只追加；receipt关联延迟到commit验证                                     |
| result_confirmations | 不可变id、org/event/match、确认人、规则id/version、确认前source_match_version／last_event_seq、双方基础统计及period_stats、confirmed_at；同场来源版本唯一                                        |

events增加current_scoring_ruleset_id／locked_scoring_ruleset_id复合FK；首次READY后锁定指针永久不清除或替换，current必须等于locked。规则整数范围与非空不重复分值子集有CHECK；projection基础计数非负、时钟有界，所有业务引用按org/event/match组合校验。`scoring_states.source_version`必须与`published_matches.version`同事务提交，由两个表上的deferred constraint trigger验证；因此人员变更在已有projection时也同步版本，不改变比分或clockVersion。003的正式计划不可变触发器保持，只有match.status/version允许受控更新。

命令在match UPDATE锁下验证CAS、追加事件并重放统计，再更新match和projection、写receipt及audit；审计或约束失败整体回滚。PREPARE/START还校验Event CAS，并从入口取得Event UPDATE，不从SHARE升级；首次START把Event推进RUNNING，普通命令取Event SHARE。会话／用户→org→membership→event→eventStaff→match→matchStaff→lease为基础锁序；工作人员变更先锁target user/membership，确认在match后按Team ID排序取UPDATE，再查双方当前ACTIVE领队grant，防止新领队穿过负向检查。历史实际记分／时钟／开始／结束／更正者不可确认，撤销统计、换角色或租约都不清除历史。

ACTIVE分配要求target当前用户及成员有效；DISABLED只UPDATE已有本org/match分配，可在机构成员或用户已停用后清理，绝不创建空停用记录。目标UUID归一后参与assignment／holder比较，停用原holder使lease立即过期；当前manager权限、CAS、projection版本及审计仍同事务。该修正已有真实PG回归，并覆盖未知／跨机构／未分配目标拒绝及失败指纹不变。

租约使用锁后DB时间、TTL30秒、心跳10秒，fence为十进制int64字符串对外返回。释放保留绑定和fence，仅更新expires_at；过期续约／释放不会影响继任者。租约操作不计作历史实际记分，也不递增match.version。clock保存period、原始remaining_ms、clock_running、anchor_server_time和clock_version；响应不预先扣减再沿旧锚点扣第二次，客户端据serverTime插值。到0不自动暂停，释放或过期不改clock，实际PG重启后沿同一锚点继续显示。

STAT_RECORDED保存kind/side/value/period及可选reason；更正用STAT_VOIDED关联同场仍有效事件，替换原子追加VOID＋新STAT并保留kind/period。原统计和确认历史永不覆盖。确认前按全部事件重放并核验projection，结果source_match_version及last_event_seq取确认前的版本／序列；确认命令自身新增生命周期event与appliedVersion。FINAL后合法staff调整可增加当前match/sourceVersion而不使既有统计确认失效，不能将两种版本直接判等。

重开仅FINAL→PENDING_CONFIRMATION，保留旧latest确认并设置requires_reconfirmation；修正后重新确认新增结果，不恢复LIVE。OVERTIME平分拒绝结束／确认，待确认修正产生平分时也不伪造正式结果，本卡无恢复LIVE补加时流程。Event不自动COMPLETED；已交付的正式排名／公开读身份模型见第10节，SSE/outbox、可靠离线、专业球员统计、延期／弃权／争议、晋级及OBS仍待后续任务。

私有ScoreSnapshot白名单不含lease/session/control或身份／保险材料；工作人员及受控lease摘要仅在Workbench。P05-A没有匿名读或OverlayGrant，后续公开／OBS须独立授权并使用有限投影，不能直接序列化本节实体。精确HTTP行为见[API契约第8节](API_CONTRACTS.md)，验收与审查状态见[TESTING](TESTING.md)。

## 10. P05-B排名与公开身份模型（DONE / MAIN）

`apps/api/migrations/005_p05_standings_public.sql` SHA-256保持`e6c786b60b2143409b192c47398f951861be0964ac954ea5ebfd5cd2af5ac221`。独立静态CLEAR后，已随PR #6合并main `bd38318fdfdbaeb9cfee1033c0d025e79c6cc797`。[最终CI39751848322](https://github.com/xyq-dev/small-city-basketball/actions/runs/39751848322)按001→005隔离执行／复跑checksum，106项独立PG及实际PG18.6重启通过，指纹覆盖36个migration应用表与schema_migrations共37表，含本卡三表、规则锁、有效／撤销公开身份、全量映射和sourceHash；12Mock＋12真实API官方浏览器通过。首CI429、第二轮取消、第三轮负向checker SQL绑定失败及最终修复均保留[TESTING](TESTING.md)。无生产数据库或生产执行。

| 新表                      | 主键、引用与约束                                                                                                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| standings_rulesets        | UUID id；org_id/event_id/version唯一，复合FK指向本届Event；algorithm_version固定RR_STANDINGS_V1，三种积分各0–1000，tiebreakers允许空或三个受支持项的不重复有序子集；规则禁止UPDATE/DELETE                                                                                                         |
| public_event_publications | UUID id及org/event/schedule_publication_id/ruleset_id；复合FK绑定同届正式赛程和排名规则。public_event_id为全历史唯一43字符公开身份；team_keys为entryId→22字符随机公开teamKey映射，仅服务端内部保存。created_by/at、created_xid、revoked_by/at留历史；同event仅一条revoked_at为空的有效publication |
| public_match_links        | 主键(publication_id,match_id)；org/event/publication/schedule组合FK指向公开publication，org/event/match及org/schedule_publication/match两条复合FK共同绑定本届同一次正式赛程的比赛；public_match_id全历史唯一43字符，禁止UPDATE/DELETE                                                             |

events增加current_standings_ruleset_id及locked_standings_ruleset_id，同org/event复合FK引用规则；locked一旦非null就不能清除／替换，CHECK要求current等于locked。保存追加新草稿并CAS更新current，单独发布当前规则后永久锁定；首次READY锁的是P05-A记分规则，两类指针不能混用。积分和排序策略不改变原记分／报名／正式计划。

公开publication插入时必须有效、created_xid等于`pg_current_xact_id()`。仅允许一次有效→撤销，编码为revoked_at/revoked_by从同时null变为同时非null；其他字段不可变，撤销后任何更新／删除／回活均拒绝。created_xid为内部事务标记，不是公开ID或HTTP字段。mapping插入要求publication的created_xid仍为本事务且未撤销，不能在之后事务补链。

deferred提交守卫读取不可变P04 revision.source.entries：要求2–32个不同entry，team_keys精确覆盖全部entry且值格式正确／本次不重复；官方场数须等于n×(n−1)/2，公开links数量等于全部官方场次。结合主键／复合FK和不可变保护，初始事务不能漏场、重复绑定、串赛事或追加另一正式赛程的比赛。索引包括每event最多一条有效发布的部分唯一索引、按event/created_at/id查询历史；两类public ID的唯一约束覆盖已撤销历史，旧ID不得复用。公开随机性由服务端CSPRNG生成，不把DB字符格式校验误称为熵证明。

私有操作锁序为session/user→org/member→Event UPDATE→规则/publication/映射；public ENABLE同事务写publication、全部links、Event版本和audit，DISABLE同事务撤销并写版本／audit，COMMIT约束失败整体回滚。匿名解析公开身份后按org SHARE→Event SHARE→publication SHARE重查有效性，与P05-A Event SHARE记分及Event UPDATE管理兼容，不占排赛mutex。DISABLE响应跳过榜单计算返回standings:null，损坏FINAL不能阻止撤销。规则锁、动作授权和审计由应用事务执行，DDL不替代身份鉴权。

排名只按同一条批量SQL的全部正式match及LEFT JOIN的state/current confirmation/最后event/receipt/scoring rules计算，无逐场N+1或缓存worker。FINAL必须满足当前state版本、确认指针／规则、完整总数及按节合计、最后CONFIRM_RESULT与receipt来源证明；还必须暂停且剩余0、已完成常规节。独立审查发现的终局三条件缺口已修复并补源码反例。staff合法变更增加match/state版本但不改事件／统计，所以不以confirmation.source_match_version等于当前版本判定，也不把staff时间或当前运行版本加入sourceHash。重开退出榜单，重确认只消费最新一份；坏FINAL整体RESULT_SOURCE_INVALID，不静默略过。

无确认时全队rank=null；有确认后积分及显式排序项均相同则共享1,1,3，冻结来源顺序只稳定显示。公开投影只取随机公开键和冻结展示名、官方时间场地、有限基础统计／规则及raw clock；未准备值为null，不伪造已采集0。嵌套白名单和游标不泄露内部org/event/match/entry/team/user ID、roster、工作人员、确认人、事件／receipt或控制凭据。本节P05-B不含OverlayGrant；已交付P06-A模型见第11节。没有公开SSE、可靠离线、微信或生产发布，精确DTO见[API契约第9节](API_CONTRACTS.md)。

## 11. P06-A包装授权模型（DONE / MAIN，隔离库已执行）

P06-A已通过[PR #7](https://github.com/xyq-dev/small-city-basketball/pull/7)合并main `f8af5c99fba294a40334c49a5d2e32f80c6acbf9`，DONE / MAIN；最终验收source `addeb8f38c016ea60d3a9c3bd7de3e34e1c70d11`、tree `2a719b4b3e8fd4f67996144c687f5bbb72902519`。 `apps/api/migrations/006_p06_overlay.sql` SHA-256保持`94a54d6ae997774fd9b511dd39f5d4e1596b71c97384f2162e5c1dd8a7a39be6`。[最终CI39758913295](https://github.com/xyq-dev/small-city-basketball/actions/runs/39758913295)全部成功：372项源码（admin171／API201）、123项独立PG、001→006隔离执行／复跑checksum、真实PG18.6重启与39表完整指纹、12Mock及桌面7＋手机7真实API官方Chromium151.0.7922.34浏览器。正常及故意失败流程只清本次owned子库，控制库保留。 38个migration应用表及schema_migrations共39表，包含Grant／session、活跃／撤销身份、精确截止和原业务。001–005未修改；没有生产数据库、生产Migration或备份恢复证据。

| 006已在隔离CI建立的表 | 主键、归属与约束                                                                                                                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| overlay_grants        | UUID id主键；org_id/event_id/match_id复合FK指向同机构、同赛事正式published_matches；overlay_id为全历史唯一43字符身份，secret_hash为唯一64字符SHA-256十六进制；固定SCOREBAR_1080P_V1、issuer_id→users、created_at/expires_at、version、revoked_at/revocation_reason。另有(org,event,match,id,expires_at)唯一键供session精确引用 |
| overlay_sessions      | UUID id主键；org/event/match复合FK指向正式场次，(org,event,match,grant_id,expires_at)复合FK引用Grant，截止必须完全相等，不能JS Date截断微秒后重存。token_hash全局唯一，created_at/expires_at有限且有序；UPDATE／DELETE一律拒绝                                                                                                 |

Grant创建固定version=1且未撤销；仅允许一次version1→2并填写撤销时间／理由。除version、revoked_at、revocation_reason外全部字段不可变，删除、重复撤销、回活、更改secret／身份／创建者／TTL均拒绝。expires_at必须晚于created_at且不超过10080分钟；HTTP另要求明确整数1–10080分钟。索引(org_id,match_id) WHERE revoked_at IS NULL保证每场只有一条未撤销记录，包含已过期记录；到期本身不更新DB。ISSUE遇已过期当前记录须同事务以SUPERSEDED_AFTER_EXPIRY撤销后新建；ROTATE撤销当前并新建，REVOKE只关闭当前，历史不删除／复用。历史索引按org/event/match及created_at DESC、overlay_id DESC，管理仅返回最近20条已撤销记录与truncated。

overlayId、bootstrap secret及专用session token都由服务端随机256bit生成，DB只保存后两者hash；DDL格式校验不是随机性证明。secret可在期限内重复bootstrap，不是一次消费；正确secret先核验，随后才考虑复用Cookie。专用session不继承users session，也不能延长Grant期限；新session用INSERT SELECT直接复制PG原截止，有效既有session复用不增行、不更新访问时间。scb.sid、排名规则和public publication均不构成源授权。

应用管理锁序actor/session→org/member→Event UPDATE→eventstaff→Grant；当前资格、Event CAS、ROTATE／REVOKE的Grant CAS、Event.version递增及audit同事务，不改Match.version。独立读解析overlayId后按org SHARE→Event SHARE→Grant SHARE→session SHARE重查机构、撤销及锁后DB截止。独立复读发现session INSERT的正式match FK可能等待记分锁；已补INSERT后MATERIALIZED clock_timestamp精确判Grant/session共同期限，若跨截止则404并回滚新session，不出Cookie。该补丁静态CLEAR，真实FK等待跨截止回归通过，404整事务回滚且没有新session或Cookie残留。

DDL保证归属、固定截止及不可变历史；实际STREAMER／当前成员授权、secret校验、来源投影、审计和等锁后时间由应用守卫证明。单场来源SQL复用P05-B有效FINAL证明，合法staff升版本不使结果失效。私有坏预览保留元数据和freshEvent CAS，公开包装快照仍409。详见[API第10节](API_CONTRACTS.md)及[TESTING](TESTING.md)；P06媒体、视频、云推流及权益账本没有因此建表或完成。

### P06-A两轮成功CI与恢复来源

首CI39756976748在远端source7ba9d01bb46d8c4b7a5ce72081aef50719d05539（tree52f2681a727b9a5ea4944c6019a8f0eaa0cda8cd）也全部成功；后续15份Markdown只修可达恢复点及记录，没有业务或Migration变化。最终CI再次全部成功后合并PR7。首head文档P2已resolved／outdated，最终addeb自动CodeReview completed且无finding（comment6337630278），security未运行。恢复使用上述main合并点或最终远端source；本地19d5801仅作历史来源，不是fresh checkout恢复入口。两轮run／job与边界见[TESTING](TESTING.md)。原生OBS／CEF、生产与备份恢复仍未验收。

## 12. P07-A角色权限与恢复隔离（DONE / MAIN，PR8）

没有新增/修改业务Migration，001–006及39张表结构保持。DB身份为初始化scb_admin、DDL owner scb_migrator、受限scb_runtime与只读scb_backup；表/列权限由`packages/contracts/runtime-privileges.json`显式声明，运行就绪精确核验。

完整restore先CREATE全新scb_restore_*并记录共享数据库COMMENT内nonce及OID；归属门用shobj_description读取pg_shdescription，名称/OID/nonce均须匹配，不能采用已有库。COPY/DDL按完整pg_restore正常顺序恢复并重应用manifest，不在已迁移库data-only覆盖，也不禁用历史守卫。

quarantine使用新DISABLED系统User，无机构成员权及可验证密码；不伪装原owner。撤销旧private sessions、未消费邀请和未撤销public publication；overlay仅v1未撤销→v2/非空理由，不触碰既有撤销历史或不可变overlay_sessions；只提前到期已取得且仍有效lease，保留身份/fence，空lease保持NULL/fence0。组织全部DISABLED、相关Event版本递增，RESTORE_QUARANTINE审计原子保存。第一阶段完整一致与第二阶段预期隔离变化分别验证，不能声称隔离后全库指纹仍相等或fence超过未知备份后最大值。

## P04-B当前正式安排与不可变改期历史（DONE / MAIN）

新增007，001–006不改。`published_matches`保持唯一当前正式计划；原schedule_publications/revisions/fixtures及hash仍不可变，初次发布来源不被改期覆盖。新增第40表`match_reschedules`保存当前事务xid8、old/new Court名称与起止时间、from/to Event及Match版本、理由、created_by与created_at；同match目标版本唯一，tenant/event/match及Court复合FK防串scope，历史只能INSERT不能改删。

数据库只允许同事务精确history证明的比赛计划与预约必要列更新，状态/对阵/来源身份不能借改期变化。history commit守卫核对最终match/event版本及计划、恰一Court与双方两Team预约，现有排他与scoring source_version提交约束保持。策略窗口/日期/休息由锁保护下的现有validateSchedule校验，不在SQL复制第二套算法。无proof、孤立或不一致history、删预约/历史须拒绝；审计及任何阶段失败全部回滚。

runtime新增history SELECT/INSERT与match/court/team预约必要列UPDATE，backup仍只读，未新增高权或SECURITY DEFINER入口。40表与7Migration精确就绪/恢复指纹随本卡更新。007已在隔离CI实际执行，40表实际重启及完整dump恢复通过，证据见[交接](handoffs/P04-B.md)；生产执行为0。

## C04 单淘汰推进凭证

2026-10-23，011_c04_knockout.sql已在隔离CI执行，证据见[C04](tasks/C04.md)，无生产执行。旧001–010字节不变。新增第41表knockout_round_publications：唯一org/event/round，复合FK引用原publication/revision，当前transaction_id xid8、from/to event版本、来源hash、上一轮原match/confirmation身份及胜方、全轮计划fixtures、原因/作者/时间。无新的比分或计时状态；正式场次仍published_matches，轮空不建比赛。

SE首轮比赛数n−nextPow2(n)/2，后轮只能精确同事务凭证追加全部fixture/match/1court+2team预约，deferred guard要求事件增版与完整全轮一并提交；proof禁止改删，runtime仅SELECT/INSERT。原RR发布与007改期不可变语义保持。sources.matchVersion是确认生效固定版本，允许后续安全人员维护提高当前比赛版本，确认ID/原结果仍严格核验。011放宽public ruleset_id为空仅限明确SE；RR仍必须锁定原排名规则，公开links仍只能随初次授权创建、精确覆盖当时全部正式比赛。

就绪、最小ACL、backup/restore与精确指纹同步41表/11Migration。签位与最终名次是原冻结来源+seed+正式比赛+当前确认+不可变推进凭证的读投影。完赛要求恰好n−1比赛及完整有效树；无三四名赛、半决赛同轮败者共享名次。

## C23 私有本人材料（Migration024已编写并在隔离CI执行，生产未执行）

`event_rulesets.require_participant_materials` 默认false，旧锁定规则不自动启用。新 `participant_materials` 按机构/赛事/entry/member关联当前本人binding、key-id、当前revision/status/version和独立宣传许可；`participant_material_revisions` 以不可变revision保存规则/名单/号码/实际terms_version、经过完整解码重编码的照片与外部保单事实，私有文字及文件全部进入资源AAD绑定的AES-GCM密文。身份查重为专用HMAC，当前有效reservation的账号/身份同届唯一；历史无效占用按event锁释放，旧回执不复活。

原clientRequestId、请求patch指纹和旧revision永久保留为回执墓碑，私有密文仅在赛事归档/取消且结束超过90日、无legal_hold时由人工维护清除；没有自动任务。清除不得修改既有revision元数据或冻结参赛事实。冻结snapshot只新增材料revision引用，不包含证件/照片/保单。宣传撤回作用于head的独立权限事实，不撤销参赛审核。当前83表／24迁移，001–023未修改；运行权限、readiness、重启/恢复精确清单已同步，执行证据以任务卡为准。

## COS01 私有对象存储（050已编写，生产未执行）

`media_cos_objects` 保存由服务端生成的随机Key、bucket、region、org、计划文件ID和创建/失败清理尝试/实际删除时间，身份不可变，不含云凭据或签名URL。`cleanup_attempted_at`仅在符合清理资格的失败尝试后单调推进，配合NULLS FIRST排序轮转失败对象；成功删除保留原尝试时间，失败不写deleted_at。登记不设组织FK，以允许已锁组织的上传事务通过独立连接提交登记；真正的 `media_files` 仍维持原组织/赛事/报名/比赛FK，新复合FK `(org_id,cos_object_id)` 绑定同机构登记，且 `cos_object_id=id`。旧文件保留数据库payload，新COS文件payload为空；两者不能并存或同时缺失，上传后不能切换存储源。

媒体与分片预留及本人材料继续共享128MiB配额，COS文件也计入未清除字节；撤销不释放额度，明确清除后才释放。云对象物理删除另有可重试回执；孤儿登记超过24小时且无文件引用才可清理，活跃引用禁止标删除。服务层另有32条未关联待清理、8192条总登记上限。参考[运行与恢复边界](operations/tencent-cos.md)和[任务验证](tasks/COS01.md)；数据库dump不包含COS字节。

### E08 042 成年资料处理事实

新增append-only `youth_adult_data_consents`，绑定actor及performed_by、org/event/team/entry/member/binding、当前material/revision、独立age_evidence_qualification、policy/terms与递增version；decision为CONSENT/WITHDRAW，cause为SELF/ACCOUNT_CLOSURE/RESTORE_QUARANTINE。不保存生日或身份明文，runtime仅SELECT/INSERT；本人同意必须performed_by=actor。注销与恢复隔离追加WITHDRAW，保留旧事实。年龄证据只授权处理资料，不代替当前参赛、保险、照片或公开资格。042已在隔离CI41184782485首次执行并冻结，036—041冻结校验保持；生产未执行。

## 首次初始化与登录后修改密码

新增`049_first_run_setup.sql`保存单行`first_run_setup`状态：令牌仅为SHA-256摘要，附持久到期/使用时间；`initialized_at`为不可重开的完成标记。迁移时已有真实账号或机构的实例写入关闭状态，仅排除现有代码精确识别的DISABLED、不可验证密码系统主体；普通禁用账号、开发示例owner仍算既有实例。历史Migration不修改。

离线维护身份可在全新实例下签发/轮换15分钟令牌；runtime仅可读取并消费初始化所需状态，不能签发、清空或重开。完成后守卫禁止重开或删除完成状态。网页、兼容CLI、签发命令及公开注册共享状态行锁，创建用户、机构、`ORG_OWNER`关系、审计、消费令牌及完成标记原子提交；邮箱验证列保留原缺省值，不因初始化填写邮箱而设置已验证。

修改密码沿用users既有password_hash/credential_reset_at及sessions、account_action_tokens、audit_logs，账号标识、机构和角色保持不变，不新增通用IAM结构。账号独占advisory锁、session→user锁序和候选hash复核与登录/找回/离线维护配合，原子更新密码和时间屏障、撤销全部旧会话及未消费恢复令牌并审计；失败全部回滚。runtime继续复用既有users列权限，本轮只增加初始化状态表必要授权，不新增login_name更新、建表或角色管理权限。Migration执行及隔离验证范围见当前任务交接，不代表生产已执行。

## FANMEDIA01 · 055_fan_media

球迷投稿不写入 `media_files` 或 `match_media`。新增 `fan_media_settings`、`fan_media_batches`、`fan_media_assets`、`fan_media_parts`、`fan_media_consents`、`fan_media_reviews`、`fan_media_packs`、`fan_media_pack_items`、`fan_media_downloads`、`fan_media_withdrawals`。原片只记私有 COS 位置，不保存长期密钥。runtime 对这些表 SELECT/INSERT，UPDATE 仅限清单中的列，没有 DELETE。`fan_media_guard()` 只作触发器，不授予 EXECUTE。同一机构内待审核、需修改、已入库、已采用的 sha256 唯一。审核通过只改为已入库，不自动公开。撤回把授权标为 withdrawn，并挡住新的剪辑包取用；已经下载到外部设备的副本不能由服务器删除。001–054 原文不改。本文件不表示生产已执行 055。

## FANUI08 · 选片项目

增量 `070_fan_media_projects.sql` 新建 `fan_media_projects`。主键为机构、账号及项目 UUID，机构与账号组合引用对应成员，按本人更新时间倒序索引。保存标题、版本、有序镜头 JSONB、更新时间。每条镜头仅保存素材引用、入出点和私人备注，重复引用表达不同区间。当前可见性由每次读取、写入重新判断，原片生命周期与项目独立。注销时在同一事务清空清单并将名称改为「已注销」。运行角色仅可 SELECT、INSERT 和更新 name、shots、version、updated_at，不可删除或改归属。迁移后需要同步运行权限清单，不能用旧 069 就绪检查代替。

## FANUI07 · 管理员内部剪辑

复用 055 中 `fan_media_downloads.purpose` 允许的 `owner` 记录机构管理端内部取用，关联实际 actor_id、org_id 和 asset_id。对应 `fan_media.downloaded` 审计的 metadata.purpose 为 `internal_edit`。不接受客户端传 owner，不生成或更改 fan_media_consents，不回填旧数据，不新增表、列、权限或迁移。

## FANUI03 · 064_fan_direct_upload

055 把 `fan_media_batches`、`fan_media_assets`、`fan_media_consents`、`fan_media_packs` 的 `event_id` 设为必填，列表用赛事内连接，所以没有赛事就看不到投稿。064 不改 001–063。`source` 为 `EVENT` 或 `DIRECT`，历史行默认 `EVENT`。`EVENT` 仍必须有 `event_id`。`DIRECT` 的赛事、比赛和公开赛事标识保持为空，接收机构只来自单行 `fan_media_intake`。已完成状态回填 `uploaded_at=updated_at`。之后 `uploaded_at` 只在 COS 校验通过、进入待审核时写入，拍到的 `captured_at` 仍可为空，审核写入 `reviewed_at`。`assigned_event_id` 只给事后整理，不改 `source` 和原始 `event_id`。复合外键允许空赛事，机构外键和来源、上传时间、整理约束保留。`fan_media_guard()` 继续锁定机构、赛事、投稿人和来源，已写入的上传时间不能再改。runtime 对 `fan_media_intake` 只有 SELECT 和列出的 UPDATE 列。本文件不表示生产已执行 064。

## ROSTER02 · 056_roster_season

本届名单和长期 `team_member_bindings` 分开。新增 `event_roster_rules`、`roster_invites`、`roster_applications`、`roster_sheets`、`roster_entries`、`roster_avatars`、`roster_audit`、`roster_exports`、`roster_export_tokens`。邀请和下载令牌只存 SHA-256。头像是去掉位置信息后的 JPEG，存在数据库里，不公开成静态地址。外援上限存在本届规则里，没有默认成 3。runtime 只有 SELECT、INSERT 和清单中的 UPDATE，没有 DELETE。001–055 原文不改。本文件不表示生产已执行 056。

## AUTH01 · 054_required_password_change

users新增`password_change_required boolean NOT NULL DEFAULT false`，既有行均false，不新增表或回填权限。离线维护身份可签发临时密码要求；scb_runtime仅增加该列UPDATE授权，不能设置true，不能单独清除true。新invoker触发器仅允许同一行新合法hash与当前不回退的credential_reset_at一起清标，函数无显式EXECUTE授予。用户名admin仍是唯一别名，不改变userId/邮箱/机构/角色。Migration只新增054，001–053校验和保持；本轮仅隔离执行，生产另交接。见[维护](ACCOUNT_MAINTENANCE.md)。
