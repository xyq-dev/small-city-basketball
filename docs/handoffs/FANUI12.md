# FANUI12 · 交接与验证

2026-12-25。基于 FANUI11 合并点 `4a2ed01f3af79b036e2961e644dcebe4b5cfbda7`，分支 `feat/fanui12-archive-management`。发布对象为 API、数据库与管理 Web。小程序页面、原直传接口契约和上传步骤保持不变。[设计规范与实现对照](../design/FANUI12/README.md)。

## 本地验收

| 运行范围 | 结果 |
| --- | --- |
| npm run typecheck、VITE_DATA_MODE=api npm run build | 通过 |
| scripts/check-migrations.mjs --static，编译 API 后在全新 PostgreSQL 18.6 测试库执行完整检查 | 72 个迁移及校验和通过。静态核验 271 张表和 146 个函数 |
| apps/api 下 5 个 fan-media / direct / storage runtime 集成文件与 trash、created 单元文件 | 7 个文件 48 项通过。真实 PostgreSQL、模拟对象存储，包含 scb_runtime 列权限、跨机构拒绝、跨夜补传、同时间两场、超过 400 条、撤回、清理失败重试和并发引用 |
| apps/admin 下 src/fan-media | 8 个文件 114 项通过。包含旧选片工作台和新素材页 |
| playwright.uir01-shell.config.ts | 1440、390、320、430 各 8 项，32 项通过。使用隔离路由、合成视频，实测播放进度、组合筛选、批量勾选、取消及确认。另见设计目录的桌面与手机截图 |

首次归档联调发现模块循环依赖，已拆出共用 DTO。重叠测试初稿试图直接改已发布比赛，被数据库约束正确拦截。现按正常发布流程在两块场地登记两场同一时刻的比赛。合并和托管 CI 以 GitHub 对应提交为准。上述均非生产实测。

## 生产操作顺序，交给服务器执行人

1. 只从已合并并通过 CI 的确切 SHA 构建。核对现有 Compose 项目、挂载、密钥路径、站点发布方式、当前 API/数据库/管理 Web 版本。不得用默认端口或项目名猜测线上资源。保留旧镜像、静态资源与可恢复的备份。检查 COS 的生命周期规则不会提前删除原片。
2. 在独立工作目录运行 npm ci、静态迁移检查和 API 模式管理端构建。使用现场生产 Compose 清单和原有环境，以目标源码构建 api 和 migrate。不要重建数据库或反向代理。先验证新镜像与静态产物，再进入维护窗口，等待上传完成，停旧 API 写入和后台任务，完成一致性备份并验证可恢复。
3. public.schema_migrations 必须与目标 SQL 从 001 起逐名逐 SHA-256 一致。允许已执行至 070、071 或 072 的完整前缀。遇见更老、漂移、缺号或更高版本停止，先核清影响。只允许新增以下两项。

| 文件 | SHA-256 |
| --- | --- |
| 071_fan_media_trash.sql | `75f65dec1a747ec19ea3a4889b785317a3248c384e3bfca42d5acf9b939ef436` |
| 072_fan_media_archive.sql | `61e132bf87000a2bba6b862b4ac734141008ea5a76f349df08a4934d340bc4e1` |

4. 通过原生产 Compose 参数执行 `run --rm --no-deps migrate`。入口 `ops/db/migrate-and-grant.mjs` 调用编译后的迁移器，在事务内取得 advisory lock、检查前缀与校验和、顺序执行缺项并提交。随后单独应用 runtime-privileges.json。不得手工改账本或用超级用户替代运行身份。授权失败时 SQL 可能已提交，应检查账本与权限后再决定如何补齐。
5. 确认 72 条及权限正确，再 `up -d --no-deps api`。/health、/ready 和原上传路径可用后，原子切换管理 Web。管理端用合法现有会话检查归档、管理、选片、视频预览和下载选择。生产检查不移入、恢复或清理真实素材，不创建假投稿。没有登录、视频或场次时，如实记为未验证。
6. Web 单独失败可恢复旧软链，保留健康的新 API。旧 API 的 /ready 严格比较迁移清单，不能直接连接已升级的库。若数据库已升级且 API 不健康，保持维护，优先前向修复。涉及回库须另行评估新增数据与对象一致性并获授权，不执行清表、强制回滚或覆盖式恢复。

本次仅开发和隔离测试。发布、生产迁移及真实验收尚未执行。
