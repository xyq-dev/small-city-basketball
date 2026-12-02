# POSTER01 生产部署交接（待执行）

2026-12-02 Asia/Shanghai。功能 PR #58 已合并，代码提交 `8735835b34d76831d9acf47896dda240a930271b`。源提交 `ae13428c8b0bb5fe5060d04e60a5255eaf6280a1` 的 CI274 四作业成功，实际 merge tree 与测试 tree 相同。后续文档提交不改变运行代码。部署时固定交接提示词中已核验的完整 main SHA，不自动换成未来新提交。

本文件不是部署完成证据。本轮尚未操作生产、配置新密钥或调用真实生图。用户要求先整合代码，密钥另配；不加入海报出站网络/密钥 Compose override，不复制原 Sites 密钥。

## 先核验目标

读取根 AGENTS、`ops/templates/README.md`、`docs/POSTER_STUDIO.md`。实际服务器目录、Compose 项目、env 文件、叠加文件顺序、域名、运行 SHA、镜像 ID 和数据库状态均须在服务器现场核验，不能照搬文档中的示例路径。保留既有地图、对象存储、微信及账号配置；不输出配置或密钥值。

比较实际运行 SHA 到固定发布 SHA 的 Migration、运行权限清单和部署文件。POSTER01 相对 `f112eac7ae508b952ffe83c1418a498cbd1ad9dc` 没有新增 Migration、运行数据库权限或基础 Compose 变更。如果服务器落后而包含其他任务迁移，列出差异并暂停该次发布，不自动套用通用升级流程执行生产 provision/migrate。

## 备份、发布与回退

1. 保留正在运行的 API/Web 镜像 ID 并打独立回退标签，防止构建覆盖 `:local`；留存旧代码、旧 Compose 和私有配置快照。不能删除持久卷或其他项目资源。
2. 按已核验的项目/env/Compose 文件顺序组成 `scb_compose` Bash 数组。先通过 `config --quiet`。可以提前构建新镜像缩短停机，但保留旧版本匹配的备份工具和配置。
3. 发布前停止 Web/API 和本项目所有其他 writer，用旧版本匹配的 backup 服务完成静止备份。使用新的唯一文件名，不覆盖既有归档：

   ```bash
   "${scb_compose[@]}" stop web api
   "${scb_compose[@]}" --profile ops run --rm --no-deps \
     -e ARCHIVE_PATH="/backups/$SCB_DEPLOY_BACKUP_NAME.dump" backup
   ```

   核对 dump 和伴随的 `.manifest.json` 完整、权限及位置正确。备份失败就恢复旧服务并停止发布，不进入新版本。

4. 无结构/权限变更时仅更新 API/Web。不要执行数据库初始化、seed、provision、migrate 或 `down -v`：

   ```bash
   "${scb_compose[@]}" build api web
   "${scb_compose[@]}" up -d --no-deps --no-build --force-recreate api
   # API健康后才继续
   "${scb_compose[@]}" up -d --no-deps --no-build --force-recreate web
   ```

5. 失败时先保留诊断证据，再按原 Compose 顺序把镜像指回旧 ID/回退标签，恢复 API 后恢复 Web。本次没有 schema 变更时不需要随意回灌数据库；如发现实际有其他结构变更，不可只回退镜像。

## 上线验收

- HTTPS `/ready`、登录、既有工作台和海报两条深链正常；不得跳过 TLS 校验。
- 授权账号在 1440×900、390×844 下检查主要控件、滚动、模板切换、日期/星期、预览、提示词复制、刷新后的本机草稿及不同账号/机构隔离。
- 使用合成预演数据检查分组/抽签、隔日排赛、第二场日期编辑、CSV/JSON/PNG、独立打印；不得把预演写入正式赛事、比分或报名数据。
- 图片状态 GET：匿名 401，普通机构管理员 403；ACTIVE 平台管理员在缺少专用密钥时 `configured:false`，本地功能仍可用。若现场已有配置，只报告 configured 状态，不读取密钥、不发送付费 POST。
- 新 Web 镜像包含 `ops/web/nginx.conf.template`：图片精确路径请求上限 1100000、读取超时 270 秒、关闭自动重试。既有其他反向代理按对应路径核验；不扩大公网端口或修改其他服务。
- 不配置新密钥、不启用额外出站网络、不做真实付费生图、真实赛事写入、账户清理或生产 Migration。

只报告实际运行 SHA、镜像 ID、备份/manifest 路径、验收结果、未完成项和可执行回退方式。缺少可用授权测试账号时标注对应权限/UI项目未验收，不能绕过认证或记为通过。

[设计与组件](../design/poster01/README.md) · [功能合同](../POSTER_STUDIO.md) · [CI 证据](../evidence/poster01/CI_REVIEW.md)
