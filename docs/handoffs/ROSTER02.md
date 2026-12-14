# ROSTER02 交接

日期：2026-12-14 Asia/Shanghai。

PR #72 已合并到 `d58e1d9001a6a0ee831589aa6dcf64522c96a0ac`，远端分支 `cursor/ps-r2-redesign-74f3` 已删除。本届名单在新分支 `cursor/wechat-team-roster-v2-74f3`。

## 已落地

- `apps/api/migrations/056_roster_season.sql`：本届外援上限、群邀请、申请、名单、头像、审计和短时导出。密钥只存 SHA-256。没有 DELETE 权限。
- 服务按机构、球队和本届分别授权。群邀请停用、过期或领队授权取消后不能继续申请。待审不占名额。最后一名额在事务里锁定，不能并发超发。
- 相册用模板画 SVG，再由 sharp 输出 2480×3508 PNG。导出令牌约 10 分钟，新版本会作废旧令牌。下载重新检查权限。
- 小程序页面：`roster-workbench`、`roster-apply`、`roster-profile`、`roster-album`、`roster-review`。旧加入码页面仍在，但不能代替本届邀请。
- 审查修复：页面读取 `{ data, meta }`；邀请入口指向申请页；申请人用 `GET /v1/me/roster-applications/:id` 查看自己的审核结果；头像先核对登录和本人条目，再做图片处理；导出名册前锁定该队本届名单行并分配版本。
- 名册页控件最小高度为 44px。已填预览夹具带可见的合成标记。

## 未做

- 没有部署生产，没有执行生产 Migration，没有上传或发布微信小程序。
- 没有在微信开发者工具或真机上打开。Linux 上只完成了静态预览和自动化测试。
- Figma 页是可编辑文字和自动布局，不是逐像素视觉稿。字体为 Noto Sans SC。

## 部署注意

见 `docs/handoffs/ROSTER02_DEPLOY.md`。只部署已经合并并核对过的 SHA。上线前由人在目标机器核对 Compose 项目、数据盘和当前运行版本。
