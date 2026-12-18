# COS-FIX-01 交接

对象存储页面在生产最小权限下打不开。修复只改业务查询，不增加数据库权限，不新增 Migration。

## 现象

已登录的平台管理员打开 `/system/storage` 时，页面显示「服务暂时无法完成操作，请稍后重试」和「暂时无法读取配置」。此时还没有填写腾讯云凭据，也没有做连接检测。初始化读取是 `GET /v1/platform/storage`。

## 已复现的根因

`StorageSettingsService.context()` 执行：

```sql
SELECT user_id FROM platform_operators
WHERE user_id=$1 AND status='ACTIVE' FOR SHARE
```

`packages/contracts/runtime-privileges.json` 里 `platform_operators` 只有 `SELECT`，`updateColumns` 为空。PostgreSQL 18 对 `FOR SHARE` 还要求目标表至少有一列 `UPDATE` 权限。隔离库用 `scb_runtime` 连接时，这条语句返回 SQLSTATE `42501`（permission denied for table platform_operators）。接口把它收成 HTTP 500 `INTERNAL_ERROR`。

同一条语句在超级用户或表所有者下不会失败，所以原先用完整权限账号跑的集成测试没有覆盖到。

`fan_media_intake` 已有列级 `UPDATE`，`FOR SHARE` 在运行角色下可以通过。素材接收接口已经使用 `governanceOperator()`，本次没有改它的查询。

## 修复

对象存储身份检查改为调用已有的 `governanceOperator()`。它仍然要求用户 `ACTIVE`、平台运维身份 `ACTIVE`，并用 `FOR SHARE OF u` 锁住 `users`。维护流程在改平台身份前会对同一用户行 `FOR UPDATE`，所以撤权会和正在进行的读取串行，不能在撤权事务中间绕过。

没有给 `platform_operators` 或 `scb_runtime` 增加任何权限。`runtime-privileges.json` 未改。没有新的 Migration，也没有改历史迁移。

## 同类风险，本次不改

`apps/api/src/location-settings/service.ts` 仍对 `platform_operators` 使用同样的 `FOR SHARE`。位置服务页面在同一运行角色下会遇到同类 500。它不在本次对象存储和素材接收链路上，没有顺带改。

## 验证

基线 `3e5b890f39ddc6fe10ce302beda6045aa90fad1f`。隔离库 PostgreSQL 18.7（本机；CI 镜像为 18.6）完成 001–064，再按清单授予 `scb_runtime`。表所有者是执行迁移的测试超级用户，不是生产的 `scb_migrator`；运行角色的授权按 `runtime-privileges.json` 授予。该角色对 `platform_operators` 没有表级或列级 `UPDATE`，直接 `UPDATE` 得到 `42501`。

修复前，同一 `FOR SHARE` 在该角色下得到 `42501`，`GET /v1/platform/storage` 为 HTTP 500 `INTERNAL_ERROR`。修复后 `apps/api/test/storage-settings-runtime.integration.test.ts` 6 项通过：空配置读取 200、身份拒绝、撤权等待用户锁后拒绝、草稿/模拟检测/启用/位置锁定、缺根密钥与恢复隔离、素材库和直传。检测使用内存模拟存储，不是真实腾讯云。

同库还跑过既有 `storage-settings`、`storage-settings-http`、`fan-media`、`fan-direct-upload` 集成测试，与新增用例合计 5 个文件、29 项通过。本地 `npm run format:check`、`npm run typecheck`、`npm test`（管理后台 1003，API 1581）、两端构建和 `npm run test:storage-settings` 通过。`npm run test:production` 在本机按脚本要求拒绝执行，留给 GitHub Actions。

Chromium 打开 `VITE_DATA_MODE=api` 的管理后台，对照隔离 API。截图在 `docs/evidence/COS-FIX-01/`。首次 `GET /v1/platform/storage` 为 200，未配置时能看到表单。保存草稿后密钥不回显。模拟检测成功、失败、启用、重新读取、机构管理员拒绝、缺根密钥提示、素材库接收机构都已看过。截图不含密钥。微信开发者工具和真机未跑。真实 COS 未联调。

## 合并

2026-12-18 19:29 Asia/Shanghai。[PR #87](https://github.com/xyq-dev/small-city-basketball/pull/87) 合并提交为 `a82fbecdd21d07d067e0147e21f24636d7e83a90`。它的应用树与通过 [CI 50279267271](https://github.com/xyq-dev/small-city-basketball/actions/runs/50279267271) 的 `b7665927af2645223dfe29fc14b1c137906cf690` 相同。四项检查 admin、api、account-security、production 均为成功。开发分支已删除。

## 部署影响

需要重建并更新 API。管理后台源码没有改动，不必只为这次修复替换静态文件。不执行生产 Migration，不改运行角色，不改 `storage_config_key`，不覆盖已保存的 COS 凭据，不改腾讯云 CAM 或桶权限。微信小程序没有改动。

回退时恢复本次合并前的 API 版本即可。数据库结构不变。

生产上的对象存储页面、真实 COS 上传下载、默认接收机构和微信体验版，要在部署后由 Hermes 再核验。本次不能写成已经在生产通过。
