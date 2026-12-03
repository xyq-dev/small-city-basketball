# UIR01-IMPLEMENT · V2.1 既有能力实施

- 状态：IN_PROGRESS；integration：LOCAL_ONLY；2026-12-03 Asia/Shanghai。
- 负责人/集成人：本轮 Codex root；contract_audit、wechat_audit 只读核对，figma_implementation 仅设计与专属设计交接。
- 实际目录：`/workspace/scratch/62df5b551299/scb-uir01`，独立 clone，开工工作区干净。
- origin：`https://github.com/xyq-dev/small-city-basketball.git`。
- 基线：`d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`；分支：`feat/uir01-v2-1-implementation`。
- 设计依据：[PR63](https://github.com/xyq-dev/small-city-basketball/pull/63) `1236e39e4947f2244ba7ac1291114c76ff53f65a`，base `docs/ui-review-v1`；保持设计分支/PR不变。
- 流程库：`xyq-dev/workflow-ui-library` `5010f570a81f4a27bc215c25206837a18fdcb548`；已读 AGENTS、README、DESIGN、workflows/README、ui-review 与 pr-handoff。该提交 projects 下无小城市篮球专属规范，沿用项目既有视觉与 V2.1。

## 范围和权限

全部服务八入口、取消预约、球队管理权限展示、单条报名审核、正式排赛发布确认、关闭时段、手机后台菜单。保留首页及五底栏已确认视觉；F01–F12、入口合并、批量审核、功能去留仍待决定。本轮不改权限合同、价格、密钥或生产数据。

允许相关设计/代码/文档、测试构建、commit、普通 push、实施 PR；同一 HEAD 必需 CI、Grok 独立验收和适用复审通过后才合并并删除本次开发分支。禁止生产部署、正式打包上传、执行 Migration、变更密钥。独立 Codex 复核不冒充 Grok。

## 当前检查点

- 已核验 GitHub main/设计 PR，完成独立 clone、开分支和 npm ci；未修改业务代码。
- 当前代码已有八入口、回执恢复、服务端能力控制、单条审核、显式排赛发布、后台菜单；计划复用，避免另造状态机/API。
- 正补可编辑实施稿和页面/路由/接口映射，设计依据另存 `docs/design/uir01-implementation/FIGMA.md`。
- 尚未运行应用测试、截图、原型回放、CI；尚无 Grok 验收证据或已核验自动接单通道。
- Migration：不计划新增；未编写、未执行。

## 验证计划

`npm run test:wechat`、`npm run typecheck`、涉及的 admin/API 定向测试、浏览器关键流程、仓库必需 CI。390×844、320/430 与1440×900同状态截图对照；浏览器兼容渲染和微信真机分列。回执查询验证原 commandId，不以请求超时判定失败或新建操作。

## 下一步

确定实施节点后按互不重叠路径落地，按切片同步任务与证据；实现 PR 使用流程库交接模板，Grok 待验收不得合并。
