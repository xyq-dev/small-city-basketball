# COS-FIX-01 对象存储配置读取

状态：DONE / MAIN。生产未部署。

负责人：本次会话。基线 `3e5b890f39ddc6fe10ce302beda6045aa90fad1f`（2026-12-18，与 `origin/main` 一致）。分支 `fix/cos-storage-settings-runtime-access`。允许路径：对象存储服务、对应最小权限集成测试、本任务文档和证据。不改 `runtime-privileges.json`，不改历史迁移，不新增迁移。

## 范围

修复 `GET /v1/platform/storage` 及同一服务上的草稿、检测、启用和回执。素材接收接口已使用 `governanceOperator()`，本次只在同一运行角色下回归。位置设置里的同类 `FOR SHARE` 只记录，不改。

## 检查点

2026-12-18 18:12 Asia/Shanghai。隔离 PostgreSQL 18.7 上，`scb_runtime` 对 `platform_operators` 没有 UPDATE。修复前同一 `FOR SHARE` 得到 SQLSTATE 42501，接口为 HTTP 500。修复后 `storage-settings-runtime.integration.test.ts` 6 项通过；既有存储与球迷素材集成并入后 29 项通过。本地格式、类型、单元测试（管理后台 1003，API 1581）和两端构建通过。生产静态检查脚本要求 GitHub Actions，本地未执行。Chromium 证据在 `docs/evidence/COS-FIX-01/`。检测使用内存模拟存储，不是真实腾讯云。微信真机未跑。

2026-12-18 19:29 Asia/Shanghai。[PR #87](https://github.com/xyq-dev/small-city-basketball/pull/87) 已合并。合并提交 `a82fbecdd21d07d067e0147e21f24636d7e83a90`，父提交为 `3e5b890f39ddc6fe10ce302beda6045aa90fad1f` 与 `b7665927af2645223dfe29fc14b1c137906cf690`。应用树 `ea77443f9223e05b341c3d66816bf1d6294c2746` 与通过检查的分支头相同。[CI 50279267271](https://github.com/xyq-dev/small-city-basketball/actions/runs/50279267271) 的 admin、api、account-security、production 均为成功。开发分支已删除。生产页面、真实 COS 与微信真机未验。
