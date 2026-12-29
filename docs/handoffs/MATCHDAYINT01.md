# MATCHDAYINT01 整合交接

[分支与测试明细](../tasks/MATCHDAYINT01.md)。以汇总提交的 CI 作为合并依据，历史分支各自的通过状态仅作参考。

- 提交前核对了 #120 记分台和 #132 导播的依赖、比赛授权与 074 迁移，已复测延迟比分回归。
- 仅在隔离环境运行测试。保留小程序全国观赛和多赛事边界，未修改其业务逻辑。

## #134 审查修正

- 浏览器节目开启录像时，首帧之前一次调度已把录像从 QUEUED 改到 RUNNING。推流尚未可读，早拉取可能使录像失败。现按组织、会话和源代次复用首次开流条件，等待编码器进度及原有缓冲时间。已停止、过期或切代来源继续由原权限和租约检查拦截，其他录像和转码任务仍可领取。
- 用隔离 PostgreSQL 和合成执行器复现后补测。只有心跳时保持排队，首帧后进入 READY，重复通知不重复录制。E01、LIVEOPS03、LIVEOPS10 共 18 项通过。API 类型检查与构建通过。没有新增迁移或修改权限。

## 合并与验收

2026-12-29 · DONE · MAIN。经 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合并至 [dc9a5b7d](https://github.com/xyq-dev/small-city-basketball/commit/dc9a5b7d63332352262c0a1d53bb4bafe2a98f0f)。[PR](https://github.com/xyq-dev/small-city-basketball/actions/runs/52453935493) 和 [main](https://github.com/xyq-dev/small-city-basketball/actions/runs/52458373515) 各 4 项检查通过。未部署、未执行生产迁移、未上传体验版。

- 原 main 为 `f311827760f519f84f01e1e9419e50eeef9d4502`，整合分支最终提交 `bb44ea4662a6551a924d85d039824f1ed1bdd8a5`，合并提交 `dc9a5b7d63332352262c0a1d53bb4bafe2a98f0f`。整合分支最终提交与合并提交的文件树一致，均为 `95cec26cba9698441507bd4de9ba09c68504534e`。
- 12 个原始 PR 均已标记为已合并。#128、#129、#131、#132 按各自目标做快进合并，main 的业务树保持不变。删除前逐项核对原始 13 个分支和临时整合分支的提交均能从 main 到达。已核验远端仅剩 main。
- 本地 1,213 项后台、1,763 项 API、2,111 项小程序、24 项工具测试通过，6 项按环境跳过。最终 API 修正后另跑 1,763 项 API 单测、18 项 PostgreSQL 集成和工作流全套检查。CI 中 production 为隔离打包及恢复演练。
- 使用浏览器模拟四部手机，验证二维码接入、直连传输和两个节目接收端。云导播测试使用本地模拟服务，关闭控制页后 32.5 秒仍能收流，重开后停止，43.721 秒 H.264/AAC 文件完整解码。未连接微信视频号、抖音或付费云服务。本地测试不代表真机或公网联调。
- [074_cloud_director_tests.sql](../../apps/api/migrations/074_cloud_director_tests.sql) 为 #131 引入的唯一新迁移。生产升级须另行核对既有迁移和运行角色授权。云端模式默认关闭，测试授权最长 900 秒。
