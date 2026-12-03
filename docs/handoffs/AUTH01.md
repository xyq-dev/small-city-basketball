# AUTH01 接续

2026-12-03 Asia/Shanghai；DONE / MAIN（设计、实现、隔离验收），生产待执行。集成人为本会话Codex root。

## 实际交付

PR60已正常merge为 `aa39ae7fce43ef1d1661e6cc317a0805606c0316`。源提交 `443fa5d79b80e2b103bd2e0d585e097e7d690d31`、测试merge及实际merge tree均为 `30946202e206aaabd34f91161e4f10d23c6462cf`，已分别读取核对。原基线为 `7a2d2700f73357044ab0cc67d774f31d33deecf9`。

任务分支 `feat/admin-first-login-password-change` 的远端删除记录已在PR页面实看，精确ref GET返回404；本地核对祖先后删除。实际checkout `/workspace/scratch/7ac4ead1fd7e/scb-first-password` 已快进main。本次未访问用户Windows工作区，不影响其已有文件。

新增054持久标记及runtime触发器/最小ACL，离线维护CLI支持 `requirePasswordChange:true`；保留目标用户身份和角色，仅维护唯一别名及凭据。服务端受限登录/业务403、独立认证路径、恢复密码复用保护、独占改密页面和成功后重新登录均已实现。001–053未改，已有用户默认不打标。[可编辑Figma八画板](../design/auth01/README.md)及六张双尺寸运行图已归档，字体/渐变等差异保留说明。

## 已执行验证

同source [CI278](https://github.com/xyq-dev/small-city-basketball/actions/runs/47005604541) 四作业全部SUCCESS，完整结束日志已读取：源码admin918/API1505；真实PG主组678（含新6+维护5）、R6 147、会员26；runtime22；原生页面真实HTTP22、真实API桌面12/手机12、重启；专用首次改密浏览器10、场馆6/海报6、兼容布局守卫；隔离HTTPS/第二PG完整恢复/owned清理。详细数字、配置跳过及各证据边界见 [CI_REVIEW](../evidence/AUTH01/CI_REVIEW.md)。独立只读安全复审无P1/P2，自动代码审查完成无finding；未运行的自动安全扫描不记为通过。

本地测试记录仍保留为分次结果，不与CI重复相加；初轮夹具错误及修正见任务与证据README。合并后的收尾只改docs，不重复执行同一应用树的全套测试。

## 下一位执行者

Hermes第一步读取 [AUTH01_DEPLOY](AUTH01_DEPLOY.md)，核验224现场而非沿用聊天状态。仅对小城市篮球 `scb-basketball` / 3300 / PG18.6 `scb`，按最终提示词固定SHA执行备份、独立53→54演练、迁移/最小授权和发布；全体API新门禁到位后，用已编译维护CLI将唯一已核实的现有管理员别名设为admin、生成随机临时密码并打标。不得操作FF API / 3301 / ffapi、共享清理或其他Caddy站点。

本轮没有生产部署、生产Migration、真实账号维护或真实口令生成。生产临时密码现场私密交付；验收受限登录后退出，保留标记true，最终新密码由用户首次登录自行设置。身份/别名冲突、非预期迁移或恢复条件不足均按部署文档停止报告，不绕过。
