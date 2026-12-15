# ACCOUNT03 交接

2026-12-15 Asia/Shanghai · REVIEW。基线 81bb535，分支 codex/account-ui-v3。设计及实现见 [设计](../design/account-v3/README.md)，测试和截图见 [验收证据](../evidence/ACCOUNT03/ACCEPTANCE.md)；合并需核对同一提交 CI。授权通过检查后合并并删除本次分支。PR #74 保持打开，不属于本任务。

本次唯一业务变更是 apps/wechat/pages/account/index.wxml 与 index.wxss。JS、API、数据库迁移、依赖未变。未部署、未发布微信，未新增或执行 Migration。服务器端先核验运行版本、数据盘挂载及与目标 main 之间的真实差异；若只有本任务小程序/文档测试差异，不必重启 API/数据库或替换 Web。如实际生产尚未合入先前 ROSTER02/FANMEDIA01 等后端版本，则需在独立授权下按其交接和迁移规则执行，不能搭本任务顺带迁移。微信发布单独进行，须先完成真实微信开发工具编译、模拟器和真机。
