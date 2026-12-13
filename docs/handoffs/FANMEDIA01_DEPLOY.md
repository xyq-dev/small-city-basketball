# FANMEDIA01 · 生产部署交接

本文件是交给 Hermes 的部署说明，不是已经完成生产部署的证据。部署前必须在服务器上重新核验，不能沿用本文写作时的目录猜测。

## 范围

- 仓库 `xyq-dev/small-city-basketball`，正式域名 `https://basketball.playhubs.cn`。
- 只更新小城市篮球。不要改 FF API、其他项目、Caddy 站点或其他数据库。
- 目标 SHA 以合并后的 `origin/main` 为准，并在部署提示词里写死。不要部署未合并分支。
- 新增 Migration 只有 `apps/api/migrations/055_fan_media.sql`。001–054 的文件和 checksum 必须保持不变。
- 不发布微信小程序。小程序需要另一次上传和审核。

## 现场线索

以下来自既有交接，部署时要重新核对，不能当成永久配置：

- 日常目录可能是 `/opt/projects/small-city-basketball`。实际运行目录可能是无 Git 的发布目录，不能把日常 HEAD 当成运行版本。
- Compose 项目 `scb-basketball`。API 本机端口 3300。数据库 `scb`。
- 基准文件 `compose.production.yaml`，现场可能还有 `/srv/scb/compose.deploy.yaml` 和 `/srv/scb/production.env`。
- Caddy 直出 `/srv/scb/web-current`，并反代 `/v1`。Web 容器保持禁用。
- 迁移命令是现有 `node ops/db/migrate-and-grant.mjs`，由 db-tools 执行。不要手写 GRANT，不要重建数据库。

## 顺序

1. 核对运行版本、容器归属、未提交改动、已执行 Migration 名称和 checksum。已执行序列必须正好是 001–054。若不是，停止。
2. 备份数据库，并保留当前 API 镜像、静态目录和配置快照。备份失败就不要迁移。
3. 确认环境仍有对象存储配置。球迷原片使用现有 COS 配置，对象键前缀为 `${现有prefix}/fan`；若只配置了 `SCB_MEDIA_STORAGE=COS`，前缀是 `scb-fan-media/v1`。没有 COS 时，投稿接口返回 503，不能把大视频写入数据库。
4. 在隔离库演练 054 之后只应用 055，并检查 readiness。通过后再对生产库执行同一种 migrate-and-grant。
5. 用目标 SHA 构建 API 和管理后台。切换 API 后检查 `http://127.0.0.1:3300/ready`。原子切换 `web-current`。不要重启 Caddy 的其他站点，不要动 FF API。
6. 用测试账号走一遍：登录、创建投稿会话被拒绝或成功取决于 COS、后台赛事中心能打开球迷素材、无授权下载被拒绝。不要把真实密钥或个人信息写进日志。
7. 055 提交之后，旧的 054 镜像不能直接连新库回退。迁移事务失败时库会回滚；已经提交但服务起不来时，保持写入口关闭，用备份恢复，不要删除 `schema_migrations` 里的 055 后硬起旧程序。

## 微信

代码合并不会更新已发布的小程序。需要用本 SHA 的 `apps/wechat` 另走上传、体验版和审核。未发布前，线上小程序没有「上传素材」和「我的投稿」。
