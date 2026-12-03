# AUTH01 数据与账号维护交接

2026-12-03T00:30:36Z；数据实施Agent；REVIEW / BRANCH_ONLY（真实PG待隔离CI）。

- 目录 `/workspace/scratch/7ac4ead1fd7e/scb-first-password`；远端 `xyq-dev/small-city-basketball`；分支 `feat/admin-first-login-password-change`；核验HEAD `7a2d2700f73357044ab0cc67d774f31d33deecf9`。开工仅root任务/交接文档未提交，保留。
- 本分工只写054、新维护输入/事务、runtime清除守卫、直接相关测试和本交接；不操作Git提交、生产账号、生产数据库或部署。
- 新 `054_required_password_change.sql` 增加 `users.password_change_required boolean NOT NULL DEFAULT false` 与invoker触发器，001–053保持。既有账号默认false，不改变角色/机构归属。
- `requirePasswordChange` 是维护私有JSON的可选严格布尔字段，解析后默认false；与别名、新hash、旧会话及恢复令牌撤销、脱敏审计处于原维护事务及锁序。
- runtime manifest仅增加该列的UPDATE及 `auth01_password_change_guard()` 函数身份（直接EXECUTE为空）。runtime不能INSERT true或设置true；清除时hash必须改变且符合现有scrypt格式，凭据屏障须有限、非空、不回退并处于本语句 `[statement_timestamp(),clock_timestamp()]` 内。允许合法同微秒时戳，不要求和上一屏障严格不同。
- 已告知root：C19历史users新列白名单、C22历史JSON投影需明确接纳false；完整恢复精确列由实际schema重新核验，不改冻结源码/旧迁移。
- 已执行：`npx vitest run apps/api/src/account-maintenance.test.ts` 13/13通过；API workspace typecheck通过；相关TS/JSON prettier与 `git diff --check` 通过；`node scripts/check-migrations.mjs --static` 通过（54迁移、231表、138函数，无数据库连接）。新增一列及一个trigger函数，没有新表；历史迁移无diff。
- 已编写、未执行：`auth01-maintenance.integration.test.ts` 五项，覆盖默认false/选中身份与机构角色保持/无新增活动管理员/会话与恢复令牌撤销/审计脱敏/alias冲突与审计失败原子回滚/真实阻塞下先session再user锁序；`p07-runtime.integration.test.ts` 新增合法runtime清除与回滚、禁止签发true、单独清除/旧hash/非法hash/空/无穷/旧/未来屏障及直接EXECUTE反例。
- 没有本机psql/docker；真实PG验证留隔离环境/CI，不视作已通过。root负责将新增维护集成加入显式CI列表，并核验完整恢复精确schema；本Agent未执行Migration、commit、push、PR或生产操作。
- 交付文件：054迁移、`apps/api/src/account-maintenance.ts` 及其单测、`apps/api/test/auth01-maintenance.integration.test.ts`、`apps/api/test/p07-runtime.integration.test.ts`、`packages/contracts/runtime-privileges.json`、本交接。root下一步先跑新维护及runtime真PG，再做认证端到端和完整恢复检查。
