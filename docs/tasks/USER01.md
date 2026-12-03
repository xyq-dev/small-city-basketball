# USER01 · 后台用户与权限设计

- 更新：2026-12-03T13:08:57+08:00。
- 负责人/集成人：本轮Codex `/root`；安全协作者只读审查，不写共享文件。
- 状态：REVIEW（文档提案）；integration：BRANCH_ONLY。业务实现：TODO；视觉/Figma：未开始。
- 实际目录：`/workspace/scratch/7ac4ead1fd7e/scb-password-policy`。
- 远端：`https://github.com/xyq-dev/small-city-basketball.git`。
- 开工main=origin/main：`d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`，工作区干净。
- 当前文档分支：`docs/user-permissions-design`，从上述main创建；未沿用其他UI评审分支。
- 授权：用户要求“先写好设计文档在github”；允许本批文档提交/普通推送与文档PR。仅交付提案，不提前合并成已确认设计，不开发业务代码、不pack、不部署、不执行Migration或操作真实账号。
- 允许路径：本卡、`docs/handoffs/USER01.md`、`docs/design/USER01_USER_MANAGEMENT.md`、由root单写的`docs/CURRENT_STATUS.md`与`docs/TASKS.md`本任务索引。其余代码、旧设计/证据与并发分支均不改。

## 交付

[设计V1](../design/USER01_USER_MANAGEMENT.md)：现状与缺口、平台/机构职责、首版A/B范围、页面/交互/状态、密码恢复、拟议API与数据边界、Migration预计影响、验收及待确认项。

明确平台账号状态、机构成员状态和平台权限不同；机构OWNER权限保持；admin只是别名；runtime不能直接执行离线维护权限；保护注销/系统主体、唯一负责人及平台账号。

## 验证计划与记录

- 已完成源码只读核对：App/RuntimeApp导航、members控制器/服务、角色解析、离线账号维护、平台授权工具、054触发器、AUTH01/02文档。
- 已执行：新增三份Markdown格式化、14个相对链接无缺失、git diff --check通过、独立只读规则复核；已补停用屏障和注销冲突决策。仅5个允许的docs路径；已回读远端提交和PR64，head与首批文档提交一致。
- 未执行：新功能应用测试、数据库、Migration、浏览器截图/Figma、Impeccable自动检测、生产验收；均不属于本轮已有成果。

## 当前检查点

设计及独立只读复核已完成，格式、链接与docs范围已检查；首批文档提交`8703dd75aa0105ccd455203c09bbfa5286f1b86e`已同步`docs/user-permissions-design`，并创建[PR64](https://github.com/xyq-dev/small-city-basketball/pull/64)（open、非Draft、base=main、未合并）。当前记录为同步结果补记，最终提交以PR head为准；提案待用户评审，未把文档交付标成业务DONE。main既有AUTH01/02状态不改写为本轮现网验证。

接续见[交接](../handoffs/USER01.md)。
