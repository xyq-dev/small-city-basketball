# YUWANG01 首批融合部署交接（待执行）

2026-12-02 Asia/Shanghai。场馆预约由 [PR #59](https://github.com/xyq-dev/small-city-basketball/pull/59) 合入 main `0c94844f8de41980dd30df29f5d30eec2fa960b8`；随后设计/交接归档只改 docs。运行代码与已验证CI276的tree一致，见 [CI记录](../evidence/YUWANG01/CI_REVIEW.md)。部署必须固定最终交接提示词内的完整main SHA，不自动选未来main。

本文件是待执行说明，不是部署成功证据。目标为小城市篮球 API/Web，既有域名 `https://basketball.playhubs.cn` 仍须现场核验。场馆入口 `/yuwang`，海报 `/posters` 和 `/posters/tournament` 已在main。只迁入首批场馆工作台；球队经费、公益、夜市等未迁入。源三库平台只是私有固定gitlink，不需要初始化submodule或启动第二套源服务。

## 发布前核验

读取 AGENTS、`ops/templates/README.md`、本文件、[POSTER01部署交接](POSTER01_DEPLOY.md) 和 [功能映射](../design/YUWANG_INTEGRATION.md)。实际目录、分支/HEAD/未提交改动、Compose项目和文件顺序、env路径、运行SHA、API/Web镜像ID、域名、数据库迁移记录与runtime权限清单必须现场核验。保留他人工作；不能在脏工作区reset/clean或覆盖配置。需要独立干净发布目录时使用固定SHA，不重复开发功能。

对比实际运行版本到固定发布SHA的全部Migration、权限清单和部署配置。YUWANG01本身没有新增Migration、依赖锁、运行权限清单或基础Compose变更；这不代表旧生产基线没有其他任务的待执行变更。发现其他待执行Migration、权限升级或无法确认的schema差异，应在停机发布前停止并报告，不执行生产migrate/provision/seed/bootstrap，也不删账号重建库。

保留原有地图、COS、微信和海报配置；密钥另配，不读取或输出密钥值，不复制渔网杯源JWT/账号/生产数据。海报专用新凭据和额外出站网络本次不配置。

## 备份与发布

1. 留存旧API/Web镜像ID和独立回退标签、旧代码/Compose/私有配置快照。不要让build覆盖唯一旧镜像标签。确认同一数据库的全部writer，不只停止一个前端。
2. 按实际项目、env和叠加文件组成Compose命令，`config --quiet`成功。用旧版本匹配的备份服务，在停止全部本项目writer后生成唯一名静止dump和manifest；遵守POSTER01交接的备份步骤。备份失败立刻恢复旧服务并停止。
3. 仅构建和替换固定SHA的API/Web；不重建PostgreSQL、不修改持久卷、不执行down -v或通用初始化脚本。API readiness成功后再更新Web，确认两者对应同一SHA。
4. 若健康或核心检查失败，保留诊断并按原Compose顺序指回已保留旧镜像/配置，先API后Web。本次没有结构变更时不要为回退镜像而随意回灌数据库。

## 验收

- HTTPS证书、`/ready`、登录、原工作台、`/yuwang`、`/posters`、`/posters/tournament`正常，不跳过TLS验证。
- 现有授权机构负责人/管理员可看本机构场地、时段与COURT预约列表；无数据如实显示空态；普通角色深链拒绝，匿名进入登录。缺少可用测试账号时标记未验收，不绕过认证、不创建生产账号或猜密码。
- 1440×900、390×844下只读截图检查侧栏、滚动、控件与长文案，对照 [实际运行证据](../evidence/YUWANG01/README.md) 和 [可编辑设计/已知差异](../design/yuwang01/README.md)。不要把字体差异或真机未验隐藏掉。
- 不在生产新建/关闭时段、创建预约、取消约赛或更改正式赛事。20:15、关闭确认、未知结果原编号恢复已由隔离CI覆盖；服务器若复验写入链，只能另开隔离夹具和库，不能把合成数据写入生产。
- 线上付款仍未启用，预约“已确认”不表示已付款；不启用募捐、退款、充值或源支付服务。海报按POSTER01交接只验本地预演与只读配置状态，不发真实付费图片POST。

最终只报告实际SHA、API/Web镜像、备份及manifest位置、验收/未验收项和可执行回退方式。不要公开密钥、账号密码或私有配置内容。
