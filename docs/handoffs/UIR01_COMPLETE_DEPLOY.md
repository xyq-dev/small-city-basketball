# Hermes · UIR01-COMPLETE 固定版本部署交接

目标仅为224服务器的小城市篮球后台 https://basketball.playhubs.cn 。不得触及同机FF API等其他项目。PR66已合并、任务分支已清理；本文件不是部署执行结果。

- 仓库：https://github.com/xyq-dev/small-city-basketball
- 固定部署merge SHA：`653c379cb93efd8b058be15cede5e5765a325eb9`，不要直接取后来main替换目标。
- 受检PR HEAD：`260eedf9c1f27f73e66967f7722f5cbe7e949eb6`；source/test-merge/actual-merge tree均 `2c45f8f085f87bd94de2fc77db92b4dccd3ba6bd`。
- 已通过CI：[PR #290](https://github.com/xyq-dev/small-city-basketball/actions/runs/47097216013)四作业全success，独立和自动复审通过；[main #291](https://github.com/xyq-dev/small-city-basketball/actions/runs/47102927279)收尾时仍运行，须等待核验该精确merge SHA全部必需检查成功再发布。运行中持续等待；失败/取消则定位原因并报告，不能拿其他SHA替代。
- 完整证据：`docs/evidence/UIR01-COMPLETE/CI_REVIEW.md`；设计/截图：`docs/design/uir01-complete/README.md`。

## 部署前

只读确认实际主机、绝对工作目录、remote/HEAD/dirty、SCB服务及Caddy静态目录、Web当前指向与文件hash、API镜像digest和health、数据库schema及001–054 checksum、磁盘空间、当前可用授权登录。保护已有未提交改动，不输出密码/密钥。历史API为d0d9ed8、schema54只是参考，必须以实测为准。核对当前API与目标前端兼容；不兼容或checksum异常先停，不自动迁移或回退API。

记录实际旧静态目录作为回滚点，确认目录完整可恢复。授权执行本次Web构建、上传和静态原子切换；不授权API/数据库重启、Migration、初始化/种子、生产业务数据或账号密码/密钥变更、付费调用和微信上传提审。不得删除旧发布、数据卷或清理共享Docker缓存。

## 构建与切换

固定SHA建立独立release，不修改现有运行目录。执行 `npm ci` 与 `VITE_DATA_MODE=api npm run build --workspace @small-city-basketball/admin`。产物为 `apps/admin/dist`，字体/图标一并发布，校验运行数据模式api、同源`/v1`，没有mock覆盖。

发布到核验后的 `/srv/scb/releases/<SHA>/web` 或实际等价路径，校验完整性后原子切换既有web-current。本轮API、契约、依赖锁、Migration001–054未改，兼容时仅换Web静态，不重启API或数据库，不改Caddy其他项目。

## 线上验收与回滚

校验线上index及入口JS/CSS/字体hash与产物一致；`/health`、`/ready`须为正确JSON，首页/登录可用，同源`/v1/auth/session`匿名仍401。用已有授权账号登录，不能仅凭匿名200宣称完成；没有登录条件须明确未验，不重置密码。

在1440×900、390×844、320×844、430×844实看并截图对照：七组导航（工作台/赛事中心/球队与球员/同城服务/海报工具/更多应用/系统管理）与角色可见性、手机抽屉打开关闭/键盘焦点/滚动、报名选择和详情、原因/影响确认禁用条件、发布/关闭弹窗取消、行政取消不进可比赛列表及弃权标识。没有符合数据的状态如实写未验，不制造生产数据。多场海报用本机合成草稿验证所选场次编辑/预览与实际复制一致，保留用户现有草稿，不调用付费生图。

不得为了验收实际拒绝报名、取消预约、发布赛程或关闭时段。验证API镜像/重启数、schema/checksum和账号未被本轮改变。微信U01–U09代码已合入，但未上传/提审/发布；Figma播放器、微信真机、Safari等未验需分列。

出现新版本故障，按部署前记录的真实旧目录原子回退静态并复验；不回滚数据库、不重置账号、不影响FF API。最终报告：发布成功/未开始/已回退；完整SHA与CI链接；静态hash、API digest/schema前后；四宽截图与实际流程结果；未验证项；回滚点和证据绝对目录。禁止以编译通过或登录页200替代已登录UI验收。
