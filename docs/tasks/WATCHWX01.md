# WATCHWX01 · 全国观赛与球队关注

2026-12-29 Asia/Shanghai · DONE · integration MAIN · feat/watch-local-schedule

- 集成与任务记录由 Codex 负责。开工目录 /workspace/scratch/518bcd0e9e83/scb，origin https://github.com/xyq-dev/small-city-basketball.git，main 6359f73a35d9bdd544f3e4ac524c1b9280ce85ed，初始工作树干净，分支 feat/watch-local-schedule。
- 用户已确认观众端效果图，授权提交、推送、PR、CI 通过后合并 main 并删除本次分支。禁止部署、上传体验版及操作生产数据。
- 允许 apps/wechat 观众入口、地区和赛事页面、赛程分包、对应单元测试、预览夹具、GitHub 设计与交接文档。首页及地区（watchhome）、赛事与单场（watchevents）在独立工作树，设计（spectator_fig）仅写现有主画布新增分区。集成人负责分包、共享契约、验证、整合与回归。
- 复用公开目录、赛程、晋级与比分接口。关注仅存本机公开赛事键与队键，不触碰成员表、报名快照和权限。已核验游客、撤销、跨届同名、多页、状态降级、长图、交互与三种宽度。

- 里程碑 1 已完成匿名赛程投影、按届关注、日期与多场馆整届总览模型。watchwx-board 4 项通过。

- 里程碑 2。9 个业务视图已整合，首次 320/390/430 布局检查发现触控目标和筛选字过小，调整后相关 Playwright 36 项、原生专项 230 项通过。已完成 Figma 主画布观赛分区，准备归档设计对照与 CI。

- 2026-12-29 已通过 [PR #133](https://github.com/xyq-dev/small-city-basketball/pull/133) 合并至 main，合并提交 [7f0ab025](https://github.com/xyq-dev/small-city-basketball/commit/7f0ab025c9108599dcd95bed1cc7cfd14612b5ed)。PR 与合并提交各 7 项 CI 通过。完整合并 SHA `7f0ab025c9108599dcd95bed1cc7cfd14612b5ed`。见[验收与交接](../handoffs/WATCHWX01.md#合并与测试记录)。未部署，未上传体验版。
