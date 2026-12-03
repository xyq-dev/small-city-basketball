# UIR01-IMPLEMENT · V2.1 既有能力实施

- 状态：IN_PROGRESS；integration：BRANCH_ONLY；2026-12-03 Asia/Shanghai。
- 负责人/集成人：本轮 Codex root；contract_audit 在独立 worktree 实施报名/排赛/菜单，wechat_audit 实施原生小程序，figma_implementation 仅设计与专属设计交接；root 负责关闭时段与集成。
- 实际目录：`/workspace/scratch/62df5b551299/scb-uir01`，独立 clone，开工工作区干净。
- origin：`https://github.com/xyq-dev/small-city-basketball.git`。
- 基线：`d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`；分支：`feat/uir01-v2-1-implementation`。
- 设计依据：[PR63](https://github.com/xyq-dev/small-city-basketball/pull/63) `1236e39e4947f2244ba7ac1291114c76ff53f65a`，base `docs/ui-review-v1`；保持设计分支/PR不变。
- 流程库：`xyq-dev/workflow-ui-library` `5010f570a81f4a27bc215c25206837a18fdcb548`；已读 AGENTS、README、DESIGN、workflows/README、ui-review 与 pr-handoff。该提交 projects 下无小城市篮球专属规范，沿用项目既有视觉与 V2.1。

## 范围和权限

全部服务八入口、取消预约、球队管理权限展示、单条报名审核、正式排赛发布确认、关闭时段、手机后台菜单。保留首页及五底栏已确认视觉；F01–F12、入口合并、批量审核、功能去留仍待决定。本轮不改权限合同、价格、密钥或生产数据。

允许相关设计/代码/文档、测试构建、commit、普通 push、实施 PR；同一 HEAD 必需 CI、Grok 独立验收和适用复审通过后才合并并删除本次开发分支。禁止生产部署、正式打包上传、执行 Migration、变更密钥。独立 Codex 复核不冒充 Grok。

## 当前检查点

- GitHub 普通分支已建立。云端 git CLI 推送缺少认证；使用已连接 GitHub 创建相同 tree 的提交并普通更新 ref，fetch 后核对 tree 一致。未强推，保留原设计 PR/分支。
- 关闭时段不再默认选择原因；必须显式选择已有固定原因并勾选影响。保留既有原因白名单与恢复记录最小化，不扩展任意说明文本持久化。
- 原操作核对仍使用原 commandId；浏览器模拟响应丢失后重载并查询回执，未产生第二次 POST。
- 两项定向单测文件 19/19 通过；Chromium 158.0.8127.0 桌面1440×900/手机390×844 Mock API 浏览器8/8通过。系统 chromium wrapper 缺二进制，官方151下载403，改用已有 `/tmp/chromium`；早期启动失败不计应用用例通过。
- 报名、排赛、菜单及小程序由独立 worktree 持续实施，尚未在集成分支验收。新可编辑实施页 `41:120`，最终映射另存 `docs/design/uir01-implementation/FIGMA.md`。
- 全量微信测试、整仓类型检查、构建、CI及同尺寸完整对照未完成；尚无 Grok 验收证据或已核验自动接单通道。
- Migration：不计划新增；未编写、未执行。无 API/数据库合同变更。

## 验证计划

`npm run test:wechat`、`npm run typecheck`、涉及的 admin/API 定向测试、浏览器关键流程、仓库必需 CI。390×844、320/430 与1440×900同状态截图对照；浏览器兼容渲染和微信真机分列。回执查询验证原 commandId，不以请求超时判定失败或新建操作。

## 下一步

确定实施节点后按互不重叠路径落地，按切片同步任务与证据；实现 PR 使用流程库交接模板，Grok 待验收不得合并。
