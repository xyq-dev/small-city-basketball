# SOLOLIVE01 · AI 直播助手单人模式

2026-12-31 Asia/Shanghai · REVIEW · 未部署。Codex 集成，/workspace/scratch/518bcd0e9e83/scb，origin https://github.com/xyq-dev/small-city-basketball.git，main 基线 9161a1d270741c5812bfe6c7534f0df3c8407eb3，初始干净，分支 feat/solo-live-assistant。用户同意开发测试、提交推送、CI 通过合入 main 后只删除本次分支。禁止部署、生产库写入及上传体验版，不调用付费模型。

按两张已确认图落地微信赛前准备、记分台与赛后补比分、解说词、观众入口、战报与录像集锦。唯一集成人管理 apps/api 赛事权限、AI、数据、契约和文档，独立工作树 solo-wx 负责 apps/wechat，solo-video 负责 apps/api/src/solo-video* 和对应测试，设计只修改现有 Figma 主画布本次区域。用渔网杯定稿和隔离模拟赛果、一次性数据库、真实临时视频和微信页测试验证，交接见 [记录](../handoffs/SOLOLIVE01.md)。
