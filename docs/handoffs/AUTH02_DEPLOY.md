# AUTH02 · 224小城市篮球新密码策略发布

2026-12-03 Asia/Shanghai。待执行交接；最终固定SHA以提示词为准，不追踪未来main。

## 目标和权限

仅小城市篮球：仓库xyq-dev/small-city-basketball、Compose `scb-basketball`、API127.0.0.1:3300、PG18.6数据库scb、https://basketball.playhubs.cn。FF API的ff-api/3301/PG15/ffapi是另一个项目，不查询或修改其账号/库/容器，不清理共享Docker缓存，不改共享Caddy其他站点。

现场线索：日常Git `/opt/projects/small-city-basketball` 与实际release可能不同，Compose标签工作目录也曾不一致。先核验运行镜像、发布目录、工作区、绝对Compose文件、`/srv/scb/compose.deploy.yaml`、`/srv/scb/production.env`和web-current，不从随手cd的旧目录执行up。保留未提交工作，不覆盖未知发布。

本次只发布新密码校验和提示，不执行管理员改名/重置、不替用户设置最终密码、不清除首次改密标记。已有账号密码及哈希完全保留，旧密码仍按1–128码点原文核对；即使不符合新策略也可正常验证。

## 差异与发布

新密码规则：6–128 Unicode码点，包含至少一个英文大写A–Z和小写a–z；不强制数字/符号；不trim/截断/归一化。注册、初始化、恢复重置、本人/首次改密、离线维护及dev seed一致。哈希参数、限流、会话撤销、权限与054标记逻辑不变。

AUTH02没有新增Migration、ACL或数据库结构变更；001–054及权限清单应与AUTH01匹配。若生产已为54且checksum一致，不运行migrate/provision/seed。若仍53，不能直接把要求54的镜像接入；仅在既有AUTH01明确授权及恢复条件满足时，按 [AUTH01_DEPLOY](AUTH01_DEPLOY.md) 单独核验备份、53→54隔离演练和054最小授权。发现其他未执行迁移或未知结构差异则停止报告，不顺带升级。

1. 对固定SHA源码核验差异、CI及文档；发布前保留当前API/db-tools镜像、静态目录、软链接和私有配置快照，确认可用空间及没有其他构建冲突。禁止全局prune、覆盖版本标签或留下后台构建。
2. 按既有流程用独立版本标签构建API、db-tools与静态产物。现网Caddy直出静态、web容器禁用的方式保持。显式指定项目、env和绝对Compose路径，仅更新本项目必要服务，避免触发provision/migrate依赖。
3. 确认全部API实例使用目标SHA且ready后，发布同SHA静态目录并原子切换web-current；核验运行镜像/构建来源及实际静态hash。若schema本来54，本次回退只涉及该兼容schema的API/静态，不回滚数据库或凭据。

## 验收和报告

在独立合成环境验证六位纯大小写字母可成功设置、5位/单大小写拒绝、128/129码点边界、密码原文、旧凭据兼容和首次改密状态。不在生产创建测试账号/订单，不用真实管理员提交测试密码。真实生产只做健康、版本、页面文案、既有授权登录/退出等核验；不能用截图/200替代密码写入证据。

本轮已有源码/真实PG/浏览器及CI证据见 [AUTH02](../evidence/AUTH02/README.md)，生产验收范围应单列。不要为验证规则再次重置管理员、生成新的临时密码或撤销会话；用户自行在正常页面修改自己的最终密码。

最终回复：是否发布成功、实际SHA/镜像与静态、schema/checksum、测试及未验项、备份/证据位置，明确账号与现有密码未修改。不回显密码、hash、cookie、数据库URL或私有配置。
