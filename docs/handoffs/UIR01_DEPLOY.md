# UIR01 V2.1 · Hermes 部署交接

2026-12-03 Asia/Shanghai。此文件是待执行交接，不是生产验收报告。

## 固定版本与范围

仓库 xyq-dev/small-city-basketball；实施 PR #65；受检 HEAD de43aa19976e3772e3b30573652cc44ed37a0d46；部署固定合并 SHA fce99f4f0f133be0ae21ff34b5624f489d2c1b3c。最终 PR 同 HEAD CI 见 https://github.com/xyq-dev/small-city-basketball/actions/runs/47048476957 与 https://github.com/xyq-dev/small-city-basketball/actions/runs/47048477048；PR验收结果以最终记录为准，不追踪未来 main。合并后目标SHA可能自动复跑主线CI；执行发布前读取该固定SHA的最新检查，仍运行则等待，失败/取消则停止核对原因，必需检查全部成功后再发布，不能将旧SHA结果冒充目标复跑完成。

本轮包括后台单条报名审核、排赛发布确认、场馆关闭确认、手机菜单及小程序全部服务/取消预约/球队权限；八入口分别保留，首页/底栏、API、契约、依赖、密钥与 Migration 001—054 无增量。静态 Web 发布不能发布微信小程序。

## 执行前核验

只处理小城市篮球。历史线索为224主机、域名 https://basketball.playhubs.cn、Compose项目 scb-basketball、API127.0.0.1:3300、PG18.6数据库scb；实际主机/IP、容器标签、运行镜像、静态目录、数据库版本和授权账户须现场核验。FF API是独立项目，不操作其服务、账号、数据库或配置。

日常仓库可能在 /opt/projects/small-city-basketball；生产Compose/env可能在 /srv/scb/compose.deploy.yaml 和 /srv/scb/production.env；静态为 /srv/scb/releases/<SHA>/web 与 web-current。先确认绝对路径、Compose labels和Caddy实际root，不能从旧目录执行up。保留已有未提交修改，不输出env、cookie、密码或密钥。

记录实际旧Web SHA/静态资源hash/软链接、API镜像digest、健康状态及可用空间，保留可直接切回的旧静态目录。核对旧运行版本到目标的真实diff；若与本轮已审查范围不符，停止说明差异，不顺带发布其他业务。

## 发布

若当前API与基线 d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99 对应API/契约/依赖一致，数据库54条迁移checksum一致，本次只构建和原子切换Web静态，无需重启API/PG或运行migrate/provision/seed。迁移落后或checksum不明时停止申请独立处理，不把“本次无新迁移”等同任何旧环境可直接升级。

使用固定SHA的干净独立release源码及锁文件，执行 npm ci，然后 VITE_DATA_MODE=api npm run build --workspace @small-city-basketball/admin，产物为 apps/admin/dist。显式保留 VITE_DATA_MODE=api，因为缺省是mock演示模式；客户端必须同源请求/v1。核对构建产物及目标目录，先做本机入口和静态资源检查（Vite preview没有API代理，不能据此声称API联调通过），再原子更新已核实的web-current。沿用现有Caddy静态直出及/v1代理，不改变共享站点、API端口、防火墙或公开范围；不要无必要重启整个Compose、prune共享缓存、覆盖旧版本标签或删除回滚点。

## 线上验收与回滚

读取实际首页/index资源hash；核对 /health JSON 的 data.status=ok、/ready JSON 的 data.status=ready，不能只验200以免SPA兜底假阳性。若现场Caddy未代理这两路，由127.0.0.1:3300核验API健康，并单独验证HTTPS同源/v1，不顺带变更代理。检查登录/退出及现有权限。用已有获授权账户在1440×900和390×844（兼查320/430）验证菜单关闭/resize/Escape滚动恢复，查看报名选择和对象详情，空原因禁用、发布/关闭确认可取消且无写入。不得在生产运行含注册/PUT/POST的 scripts/check-production-http.mjs。生产不创建测试账号、不拒绝真实报名、不取消真实预约、不发布正式赛程、不关闭正式时段；这些写入流程已在隔离环境验收。只读或打开对话框仍需遵循现有账户授权。

若新静态入口、资源、登录、关键页面或API代理出现回归，立即原子切回记录的旧静态目录并复查健康/资源hash；不回滚数据库、不修改凭据、不重置管理员。记录原因、旧/新目标及实际回退结果。保留失败release用于排查。

微信小程序源码单独报告“已合入，未上传/发布”。若没有已核验的开发者工具、合法appid、发布凭证和本轮明确微信上传授权，不尝试上传/提审；服务器静态成功不能算微信发布成功。Figma实际原型回放、微信iOS/Android真机、Safari均未在本轮通过，保持明确。

## 最终回报

只报发布成功/失败/已回退、目标完整SHA、实际Web SHA和静态hash、API SHA/digest（未更新则明示保留）、数据库迁移数量/checksum核验及本次未执行Migration、现场备份/回滚位置、线上实际通过项与未验项、小程序未发布状态。证据保存在本项目发布记录，不泄露私密配置。此次交接不表示Codex已经部署生产。
