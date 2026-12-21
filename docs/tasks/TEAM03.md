# TEAM03 · 建队、入队时选好队内头像

2026-12-21 Asia/Shanghai · REVIEW · BRANCH_ONLY。负责人及集成人为本轮 Codex 会话。独立目录 /workspace/scratch/0f901f73dd89/roster，xyq-dev/small-city-basketball，feat/club-avatar-inline。开工时 main 干净，HEAD 与远端 main 均为 1e10bfdb37191204eb587bf4139832525d414d4c。

沿用 TEAM01 布局，建队、申请入队时预览本人头像，并入原提交动作，可选姓名头像。成员页只在本人头像提供切换，移除独立授权卡和弹窗，存量未选照片的成员保持私有。复用 068 的版本绑定与缩略图，报名资料不参与。

仅改 apps/wechat 球队页面与测试、对应合成样例、apps/api 球队输入与服务、接口测试、相关说明。授权开发和验证、一次性隔离库运行已有迁移、推送、PR，CI 和审查通过后合并并清理本次分支。不打发布包、不部署、不上传微信、不碰生产。见[交接](../handoffs/TEAM03.md)。

本地功能与隔离验证完成，已修正复审发现的超时重试和撤回场景。代码与文档一并交付审查，CI 及最终整合状态以对应 GitHub PR 为准。
