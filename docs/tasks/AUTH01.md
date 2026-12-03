# AUTH01 — 临时密码与首次强制改密

2026-12-03 Asia/Shanghai；DONE / MAIN（设计、实现和隔离验收完成；生产待Hermes执行）。

- 集成人：本会话Codex root，唯一共享文件/汇总负责人。
- 实际目录：`/workspace/scratch/7ac4ead1fd7e/scb-first-password`；独立新checkout，开工无未提交改动。
- 远端：`xyq-dev/small-city-basketball`；基线main `7a2d2700f73357044ab0cc67d774f31d33deecf9`；分支 `feat/admin-first-login-password-change`。
- 授权：用户明确要求设计、实现、验证、提交/推送/PR、审查后合并main和删除任务分支，最后交付Hermes部署提示词。本轮不操作224生产、不重置实际账号、不操作FF API、共享Caddy或真实外部服务；Migration仅隔离执行。

## 规则与架构

1. 维护现有已核实管理员的userId/邮箱/机构/角色，仅将唯一登录别名设为admin、设置随机临时密码及持久化必须改密标记。admin不是权限判定，不新建管理员、不覆盖其他账号。
2. 新Migration默认false，现有用户不受影响；旧迁移不改。runtime只能在合法更换密码的事务中清除标记，不能设置或单独清除。
3. 登录/微信认证允许建立受限会话；session仅返回本人最小信息、空组织/球队和passwordChangeRequired:true，不泄露业务上下文。一般lockActor拒绝标记账号，仅会话查询/改本人密码/退出使用受控认证入口。审计所有直接session/user SQL，不能靠前端拦截。
4. 改密沿用当前密码哈希核对、12–128新密码、原维护互斥锁、旧会话/恢复令牌撤销、审计；成功原子清除标记并退出，重新登录才可进入业务。失败和竞争不能遗留已授权旧会话。
5. 前端沿用现有蓝橙品牌/密码控件，受限会话独占改密页，不展示工作台或导航；刷新/深链/邮箱/其他客户端不能绕过。付费/资金等范围不变。
6. 临时密码由Hermes在服务器现场生成，通过受控私有文件输入，私密交付；不写入源码、示例、日志、截图或审计。

## 分工与允许路径

- root：service/change-password/account-recovery及必要直接认证调用修正、共享contracts、整合测试/CI、任务及汇总/部署文档。
- 数据维护实施：新Migration、account-maintenance及其单测、runtime-privileges和对应维护/权限guard；不写root的认证文件。
- 前端实施：RuntimeApp、auth组件、API错误恢复、相关前端测试及定向浏览器用例；不写后端/contracts/工作流。
- 设计实施：独立AUTH01 Figma页及docs/design/auth01，不覆盖既有设计；参照前端最终实现记录差异。
- 安全审查：只读检查接口覆盖、绕过、并发、账号归属及Migration/ACL，独立报告。

## 验证与完成门禁

定向API/UI测试、真实隔离PG（维护→受限登录→失败/成功改密→重登录、邮箱/微信/直接接口/权限、admin冲突及并发）、原有相关安全回归、typecheck/build/格式；1440×900和390×844实际浏览器截图。精确head CI及独立审查通过后merge；目标tree和实际merge核对。尚未执行项不得记为通过。

交付仅此功能，生产执行留给针对scb-basketball/3300/scb的Hermes提示词，明确53→54（以最终实际编号为准）及账号维护授权/恢复条件。

## 实施检查点

已实现054、维护CLI可选requirePasswordChange、服务端受限会话/一般业务门禁、注销/赛季独立认证和trade凭据边界、恢复密码复用保护、前端独占改密与退出/重登录。旧001–053不改。可编辑Figma八画板与桌面/手机预览已完成，六张最终运行截图已归档；字体/渐变微小差异单列。

本地API源码1505、admin918、维护/解析15、前端专项57、正式配置Chromium158双尺寸10通过；完整typecheck/build/format通过。独立最终安全审查无剩余P1/P2。真实PG18.6原改密/恢复/兼容及维护回归32项、新AUTH01专项6项均已通过（分次执行），尚不冒称同一个测试进程全38项同时通过。新合成夹具的维护主体字段/微信code问题已修复。此前等待SQL的锁断言已因新投影更新，实际锁序未放松。

精确head `443fa5d79b80e2b103bd2e0d585e097e7d690d31` 的CI278四作业全部SUCCESS，已读取完成日志；AUTH01新6+维护5包含于真实PG主集成组678项。PR60正常merge为 `aa39ae7fce43ef1d1661e6cc317a0805606c0316`，source、测试merge及实际merge tree相同。本任务远端分支删除后精确ref GET为404，本checkout本地分支核对祖先后删除；本地main已快进。完整证据见 [CI_REVIEW](../evidence/AUTH01/CI_REVIEW.md)。没有生产部署、真实账号/密码修改或生产Migration执行；054仅在隔离环境执行。
