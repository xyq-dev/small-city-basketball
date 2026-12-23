# FANUI10 · 选片预览、时间轴与下载

2026-12-23，REVIEW，BRANCH_ONLY。负责人及集成人 Codex。工作区 /workspace/scratch/518bcd0e9e83/scb09，origin https://github.com/xyq-dev/small-city-basketball.git，本地与远端 main 均为 b99a7502b2275c1419dd5350246b870b96f28fd0，起始干净。分支 feat/fanui10-smooth-preview。

目标按顺序为流畅预览、相邻镜头预载、封面可靠性、时间轴精细定位、后台下载。沿用 FANUI09 的标准与专注模式，保留管理导航与页面结构。本地使用合成样本。2026-12-23 用户授权提交、普通推送、开 PR，CI 和独立审查通过后合并至 main 并删除本次开发分支。只交付 Hermes 部署提示词，不部署、不执行迁移、不访问生产数据。

- 集成人负责 apps/admin/src/fan-media 播放器、预载、时间轴、下载入口、集成验证及文档。
- api10 在独立工作树实现 apps/api/src/fan-media* 临时预览、预览权限复核与测试。transfers10 独立完成下载队列、弹窗和专项测试。qa10 仅使用隔离页面和合成素材进行基准准备与只读复核。最终集成目录已包含变更，无需合并这些辅助工作树。
- 验收覆盖同一视频开头和片尾之间穿插整张照片、代理延迟和回退、跳转及缩放后的时间码、旧原片取用和新后台队列的取消与重试。结果和局限见[交接记录](../handoffs/FANUI10.md)，接口见[临时视频预览](../API_CONTRACTS.md#fanui10--临时视频预览)。

[PR #106](https://github.com/xyq-dev/small-city-basketball/pull/106) 已提交审查。修复预载淘汰后重复取帧、刷新同长度视频的定位及预载会话失效清理，实测范围见交接。
