# AUTH01 · 224小城市篮球部署与管理员维护

2026-12-03 Asia/Shanghai。本文件是待执行交接，不是生产部署或账号已修改的证据。用户已要求将本人现有管理员登录名改为 `admin`、使用随机临时密码并首次强制改密；账号身份及角色保持。最终固定发布SHA由交接提示词给出，不自动追踪未来main。

## 唯一目标与核验

- 服务器：224；项目小城市篮球；仓库 `xyq-dev/small-city-basketball`。
- Compose项目 `scb-basketball`；API本机3300；PG18.6数据库 `scb`，卷 `scb-basketball_postgres_data`；域名 `https://basketball.playhubs.cn`。
- 用户回传盘点：日常目录 `/opt/projects/small-city-basketball` 的Git HEAD是ef62cb1；实际运行来自无Git的 `/opt/projects/scb-release-7a2d2700`，不能把日常HEAD当作运行版本。API/Postgres标签工作目录不同，必须用经核验的绝对Compose文件及显式project/env执行，不从随手cd的目录运行up。
- Compose基准为 `compose.production.yaml` + `/srv/scb/compose.deploy.yaml`，env `/srv/scb/production.env`；Caddy直出 `/srv/scb/web-current` 静态并反代/v1，web容器禁用。以上均为现场核验线索，不是假定持续不变的配置。
- FF API是另一个项目：Compose `ff-api`、3301、PG15数据库 `ffapi`。本次不查询或修改其账号/库/容器，不清理共享Docker缓存、不改其他Caddy站点。

## 先部署054与新能力

1. 读取AGENTS、运维README及本任务文档；核验运行SHA、源码完整性、未提交改动、容器/项目归属、53条已执行Migration及001–053 checksum。不覆盖他人工作。
2. 差异应仅新增 `054_required_password_change.sql` 及相应最小权限清单；如另有未执行迁移、未知结构/配置差异，停止报告，不顺带升级。054新增users布尔列默认false及一个触发器函数，不新增表，不给现有账号自动打标。
3. 保留当前API、db-tools、静态目录/软链接与私有配置快照；提前构建固定SHA产物，使用独立版本标签，避免后台旧构建覆盖发布标签。构建前确认空间和其他构建活动，禁止全局prune。
4. 按既有流程停止本项目全部writer、保持篮球入口维护，使用旧53匹配工具生成新的唯一名dump及manifest。备份与恢复采用匹配版本；在独立隔离目标验证53→54、原账号/业务快照默认不变、权限和readiness、重复迁移无新增。证据保存后才清临时资源。
5. 演练通过后，停写且备份有效时用目标db-tools执行既有migrate-and-grant，只应用054及对应最小权限。无需重跑provision、seed、bootstrap或初始化；不改历史checksum、不重建数据库。
6. API readiness正常后发布同SHA静态目录并按现场方式原子切换web-current。保持web容器禁用，不重新套用基础Compose开启第二个Web入口。
7. 054后旧53镜像不能直接连接新schema回退。迁移事务失败和已提交但权限/启动失败分别处理；已提交则保持写入口关闭，按已演练的匹配库/镜像恢复方案回退，不盲目删除迁移或回灌现库。

## 再维护唯一现有管理员

先核对此前已确认属于用户、用于生产授权验收的管理员userId/邮箱/角色。只操作这个账号，不能从多名管理员中随意选第一人；若目标身份无法唯一确认，只说明缺少哪个标识。检查 `admin` 未被其他userId占用；冲突不覆盖、不删除、不自动换目标。`admin` 只是登录别名，不能取得新权限。

由服务器安全随机源生成临时密码，例如24随机字节base64url形成32字符，检查至少英文大小写各一个，不满足则重新随机采样；当前新密码规则为6–128 Unicode码点且含英文大小写。密码仅放受控临时输入文件，通过私密渠道一次交付本人，不出现在命令参数/inline环境变量、日志、截图、Git、审计原因或普通报告中。文件为运行UID所有、0400/0600、普通文件且无symlink，沿用现有维护CLI要求。

输入为严格JSON，字段：`email`、`loginName`（admin）、`password`（现场随机）、`reason`（不含密码）、`requirePasswordChange:true`。不要复制示例口令或使用生产数据库连接密码。用目标版本的编译入口 `node apps/api/dist/account-maintenance.js`，通过 `ACCOUNT_MAINTENANCE_INPUT_FILE` 与维护身份的 `DATABASE_URL_FILE` 输入；只在一次性受控db-tools环境挂载必要私有文件，不将维护凭据挂给API。不要把真实密码写入shell命令。

工具原子更新别名/hash/标记、撤销旧会话及未消费恢复令牌并审计；失败整体回滚。不要绕过工具手工UPDATE或新建管理员。成功后记录userId、别名及角色未变、标记true、撤销数量；记录中不含密码/hash。

## 生产验收及交付

- 用临时密码通过HTTPS确认admin可登录，响应 `passwordChangeRequired:true`，组织/球队为空、不带平台授权提示；受限页面只有本人改密/退出，直接业务请求403 `PASSWORD_CHANGE_REQUIRED`。邮箱登录同一限制。
- 验收可退出该受限会话，但**不要替用户提交最终新密码**；退出不会清标记。实际成功改密→新密码重新登录闭环已经在隔离合成账号验证，生产留给本人首次登录完成。
- 原用户ID、邮箱、机构、角色和平台授权记录不变；原会话失效。其他普通账号行为、既有业务功能和FF API不受操作。
- 将临时密码只通过已确认的本人私密渠道交付，不发群聊。私有输入文件在交付及核验后按既有流程安全处理，不删除其他凭据。
- 最终回复仅给后台地址、账号admin、临时密码的私密交付方式、实际版本/迁移、备份/证据位置及未验项目。不得声称用户已经完成首次改密。

[设计](../design/auth01/README.md) · [任务](../tasks/AUTH01.md) · [维护合同](../ACCOUNT_MAINTENANCE.md)
