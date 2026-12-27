# LIVEWX01 · 赛事视频号与观众比分

2026-12-27 Asia/Shanghai · IN_REVIEW · feat/event-channels-live · Codex 负责整合、接口、服务端、权限与交接。独立工作树分配管理端（desk）、观众端（mini）。设计仅写 Figma 主画布新增区域。

- 工作目录 /workspace/scratch/518bcd0e9e83/scb，origin https://github.com/xyq-dev/small-city-basketball.git，开工 main 干净，基线 5635fb74e86997087069fb02b2e90d6b8acc530c，任务分支 feat/event-channels-live。
- 范围为两张已确认效果图、apps/admin、apps/wechat、apps/api 赛事视频号和记分只读投影、相关契约、隔离测试、设计及任务文档。保留现有直播与记分流程，不包含 AI 导播。用户授权提交、推送、PR、CI 绿后合并 main 和删除本次分支。禁止生产变更、体验版上传、真实推流。
- 核对赛事与场次权限、并发与撤回、分节和校正、账号和秘密隔离、异常降级、视口截图、构建和 CI。仅以隔离库验证迁移。独立 PR 120、121 不纳入本任务。

- Figma 设计和两端实现已交付，见[设计对照](../design/LIVEWX01/README.md)。服务端 08a16eb0，界面 4f21d1d6。已完成隔离验证和权限复核，合并以本分支 GitHub PR 的 Actions 和实际合并记录为准。
