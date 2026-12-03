# UIR01-IMPLEMENT · V2.1 既有能力实施

- 状态：DONE；integration：MAIN；2026-12-03 Asia/Shanghai。
- 负责人/集成人：本轮 Codex root；contract_audit 在独立 worktree 实施报名/排赛/菜单，wechat_audit 实施原生小程序，figma_implementation 仅设计与专属设计交接；root 负责关闭时段与集成。
- 实际目录：`/workspace/scratch/62df5b551299/scb-uir01`，独立 clone，开工工作区干净。
- origin：`https://github.com/xyq-dev/small-city-basketball.git`。
- 基线：`d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`；分支：`feat/uir01-v2-1-implementation`。
- 设计依据：[PR63](https://github.com/xyq-dev/small-city-basketball/pull/63) `1236e39e4947f2244ba7ac1291114c76ff53f65a`，base `docs/ui-review-v1`；保持设计分支/PR不变。
- 流程库：`xyq-dev/workflow-ui-library` `5010f570a81f4a27bc215c25206837a18fdcb548`；已读 AGENTS、README、DESIGN、workflows/README、ui-review 与 pr-handoff。该提交 projects 下无小城市篮球专属规范，沿用项目既有视觉与 V2.1。

## 范围和权限

全部服务八入口、取消预约、球队管理权限展示、单条报名审核、正式排赛发布确认、关闭时段、手机后台菜单。保留首页及五底栏已确认视觉；F01–F12、入口合并、批量审核、功能去留仍待决定。本轮不改权限合同、价格、密钥或生产数据。

允许相关设计/代码/文档、测试构建、commit、普通 push、实施 PR；用户随后明确要求“你直接帮我验收，然后修复或合并，然后给我部署提示词”。据此，本轮独立验收改由未参与实现的 Codex 审查与浏览器验收代理完成；同一 HEAD 必需 CI、独立验收和适用复审通过后才合并并删除本次开发分支。禁止生产部署、正式打包上传、执行 Migration、变更密钥。本轮不再等待 Grok，但不得将 Codex 结果冒充 Grok。

## 实施历史检查点

- [实施 PR65](https://github.com/xyq-dev/small-city-basketball/pull/65) 已建立，目标main，等待独立验收；设计PR63及原分支不变。main复核仍为开工基线。
- 全部服务保留八个独立目的地，新增原生第75路由及“我的”入口；首页/底栏无diff。球队无管理资料权限时只引导公开档案，不扩大私有接口。
- 取消预约要求4–500字原因和影响确认；确认绑定当前预约id/version，会话/对象改变使旧确认失效。结果未知保留原commandId，恢复后重新读实际状态。
- 独立复核发现HTTP408曾误清原编号，已归入未知并补回归；核对原回执前不能创建第二次请求。普通重读/换账号清除旧结果文案。
- 报名单选进入真实明细，按服务端能力单条处理；排赛确认指明对象与版本；手机菜单关闭/跳转/resize释放滚动锁。小尺寸页头和44px单选触区已修正。
- 关闭时段必须显式选择已有固定原因并勾选影响，保持恢复记录最小化；原编号核对已实测。原因下拉适配既有白名单，不扩大任意文本持久化。
- 本地微信1664通过/1 Windows平台跳过；API1515、admin942、typecheck、build、format均通过。浏览器场馆16通过，报名/排赛/菜单15通过/1桌面菜单不适用跳过；Chromium158.0.8127.0、Mock API，不冒充真API。
- 原生13场景×320/390/430共39尺寸、78张兼容截图，0横溢出；非微信运行时/真机。root已实看并修正按钮双框、标题挤压等偏差。
- 可编辑实施页 `41:120`；静态设计与证据已补本轮状态，原型实播仍待验。云浏览器打开编辑器提示WebGL不支持，直达原型持续Loading，实际回放尚未通过。结构检查单列。
- 独立Codex复核受检业务提交`7c19a9366b917c4f58a96541ad506ac27674cf62`，修复408后3项定向复测通过，未见剩余P1/P2；不替代Grok。
- 独立验收正在按最新授权执行。新发现成功响应解析失败/错预约回执误清原编号 P2，已修复为未知结果并绑定原预约；新增回归与独立复验通过。报名/关闭禁用按钮改为对应 Figma 灰态；最终 HEAD 必需 CI 待推送后核验。
- Migration：无新增/修改，未执行；API/契约及001—054不变。仅必需CI按既有隔离测试流程验证旧迁移，不涉及生产。

## 验证计划

`npm run test:wechat`、`npm run typecheck`、涉及的 admin/API 定向测试、浏览器关键流程、仓库必需 CI。390×844、320/430 与1440×900同状态截图对照；浏览器兼容渲染和微信真机分列。回执查询验证原 commandId，不以请求超时判定失败或新建操作。

## 合并与交付

PR65已合并 `fce99f4f0f133be0ae21ff34b5624f489d2c1b3c`；同source的必需CI与独立验收全部通过，最终结果见[CI与Git记录](../evidence/UIR01/CI_REVIEW.md)。远端/本地实施分支与本轮临时worktree已清理，设计分支保留。后续按[Hermes部署交接](../handoffs/UIR01_DEPLOY.md)核验现场并发布，微信上传/真机与Figma实播等未验项保持单列。

## 独立验收历史检查点（提交前）

未参与实现的 Codex 审查及浏览器代理完成验收：取消恢复独立 7+8+2 项、既有 checkin 2 项通过；后台 19/19、冻结延迟聚焦后的立即 Escape 3/3 通过。另发现菜单刚打开即 Escape 的真实竞态，已添加仅菜单开启时的窗口监听并清理；App 单测 13/13，导航独立复测 3 项通过。最终修复源码微信全量 1667 通过、1 Windows 平台跳过，typecheck 通过。详见[验收记录](../evidence/UIR01/ACCEPTANCE.md)，新 HEAD CI 和合并事实留在 PR。
