# WXICON04 · 执行交接

开工主干：`81bb535189b92bc65e575b0fe5edff0421df0f23`。任务分支：`feat/wechat-duotone-v4`。设计：[V4 设计文档与 Figma 节点](../design/WECHAT_DUOTONE_V4.md)。

## 实施范围

- 四个主界面（首页、赛事、直播、我的）、全小程序共享主题和语义图标映射、76 个旧配色子页。
- 16 个独立 SVG 原稿及 192×192 PNG，原稿与运行时资源均本地归档；首页采用获批 Figma 夜场球场照片的缩小 JPEG。
- 不新增后端、API、数据、权限、依赖锁或 Migration。保留比分/真实直播、公开回放、通知、登录和角色控制；原有其他服务在展开入口/原路由下继续可用。
- 不含生产操作、微信登录、上传、提审或发布。

## 验证与接续

本地：`npm run format:check`、`npm run typecheck`、`npm run build` 通过；`npm run test:wechat` 1742 通过、0 失败、2 环境跳过（Linux 无 PowerShell、Windows 批处理桥），96 项 320/390/430 Chromium 原生模板兼容布局通过。独立复核针对账号/路由/权限/公开数据 41/41，通过；已修正实际截图中的全局样式覆盖及图标组件问题。参见 [截图、对照说明及测试边界](../evidence/WXICON04/README.md)。

远端：以当前 PR 的精确 head 和 GitHub Actions 实际结果为准。不能把本地测试或旧提交的检查写成远端 CI 通过。只在 CI 与独立复核通过、当前 main 和 PR 审查无阻塞时合并，核对合并 SHA 之后仅删除本次开发分支；不得部署。

## 服务器与微信的区别

本轮只改 `apps/wechat` 和验证/文档，服务器 API/Admin 不需要因本轮视觉改动重启，数据库无新增迁移。交给 Hermes 时先核验目标主机、仓库、当前实跑 SHA、目标 main 合并 SHA 与差异范围；若服务器落后且包含其他 API／数据库变化，停止并另行核验，不将本轮授权用于其他部署。小程序必须用合并 SHA 的 `apps/wechat` 在微信开发者工具真机编译、确认 AppID 和合法域名后由人上传、提审、发布；服务器更新不等于微信生效。
