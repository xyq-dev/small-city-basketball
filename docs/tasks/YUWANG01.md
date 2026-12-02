# YUWANG01 — 渔网杯业务融合

- 状态：REVIEW / BRANCH_ONLY（首批）；整体融合仍IN_PROGRESS；2026-12-02 Asia/Shanghai。
- 负责人：本会话 Codex root；唯一集成人。
- 目录：/workspace/scratch/7ac4ead1fd7e/scb-yuwang-integration；分支 `feat/yuwang-integration`。
- 基线：SCB `49b9b76717c87372c6db1e0a2291b8872d81d2a6`，开工时工作区干净。
- 来源：用户明确指定 `xyq-dev/yuwang@80d02c6fab67dd85c4ceccda97c3a88b7ee21a8d`，完整三库平台，不是 POSTER01 海报站。
- 授权：本轮新建分支并融入来源功能；允许实现、隔离测试、任务分支提交推送和 PR；本轮不合并 main、不删除来源仓库、不部署生产、不执行生产 Migration，不创建付费资源或新外部凭据。
- 允许路径：`apps/admin/src/yuwang/**`、相应 API 客户端与后台壳定向接入、`apps/api/src/local-services-{controller,service}.ts` 和本任务测试、固定源引用与来源记录、本任务文档和必要 Docker/CI 过滤、playwright.yuwang.config.ts、tests/e2e/yuwang.spec.ts、根format命令。
- 集成人负责 App/Runtime/共享文档/源引用；frontend agent 只写新前端目录与客户端；backend agent 只写组织预约只读端点与测试。源审计独立只读。

## 交付切片

1. 固定完整来源版本与模块映射，保留源项目独立身份和数据库，不默认运行源服务。
2. 首批实际融合：后台“场馆预约”复用 SCB 的场地/供给/时段/预约和授权；补机构 COURT 订单只读列表；显式可选渔网杯晚场参考，不覆盖通用排程。
3. 对已实现的赛事/球队/记分/媒体/培训/海报复用 SCB 功能；资金、公益募捐、夜市等真正新增域另列迁移清单，不冒称已实现。

## 不可跨越的边界

- 继续使用 SCB 用户 UUID、会话、ACTIVE 机构成员和服务端权限。源 JWT/BigInt ID/通道库/配置不能形成授权。
- 新组织列表只允许 ORG_OWNER/ORG_ADMIN，先授权再按 orgId 筛选，仅 COURT，不暴露身份证/联系方式/支付凭据。
- 付款保持 NOT_ENABLED；不迁入或启动 Jeepay/微信支付、捐赠、退款、充值等真实资金路径。
- 保留版本校验、幂等 commandId、未知结果恢复、日历互斥和原有时段冲突约束；客户端不构造已付款/已确认结果。
- 新界面沿用既有后台壳和组件，局部样式，原小程序五导航与 Figma 品牌不改。

## 验证计划

定向 UI/API/日期转换测试、真实 PostgreSQL 组织隔离集成、admin/API typecheck/build、改动格式；浏览器桌面/手机核验。未运行项单列，源仓库测试不冒称运行。完整三库平台迁移仍须逐域完成，首批不等于全项目运行迁移完成。

## 首批验收检查点

- 机构只读订单端点、后台场馆工作台、创建/关闭时段、稳定用户/机构恢复范围、可选晚场参考已实施。
- 真实PostgreSQL18.6：新7项和原x12同城27项，共34通过；仅一次性scb_test_*空库运行现有迁移链，无新增Migration。最初两个测试夹具断言已按既有404/版本触发器修复，未放松服务端校验。
- admin最终全量900、API全量1502通过；最终前端定向48（含旧海报路由8）通过。typecheck/build和格式检查通过；保留既有主chunk>500kB提示。
- Chromium桌面1440×900、手机390×844共6项通过，验证20:15自定义、已提交但响应未知后刷新/查回执不重复POST、只读角色深链拒绝。截图均为合成API，并非生产订单或微信真机。root已实际查看最终两图。
- 独立审查发现持久恢复键混入sessionEpoch的P2，已拆稳定recoveryScope与remount identityKey；最终复审无剩余P1/P2。
- 本机系统Chromium包装缺失二进制，Playwright CDN下载403；改用仓库外临时安装的@sparticuz/chromium158执行浏览器测试，没有将浏览器依赖加入业务包。测试库首次单独命令网络隔离导致连接失败，最终同一执行环境启动PG/跑测试/停止，退出0。
- 新CI浏览器步骤及现有全量集成命令覆盖本批；远端CI状态须以当前PR精确head为准，本地通过不等于远端CI已完成。
- 证据：[README](../evidence/YUWANG01/README.md)；完整源码sha256清单已归档。

本轮没有将源三库/Vue/JWT或私有配置部署成第二套服务；完整source以固定gitlink保留阅读入口。球队经费、公益、夜市、成长、装修等差额能力仍待迁入，不标全量完成。生产/真实支付/捐赠/微信真机均未执行。
