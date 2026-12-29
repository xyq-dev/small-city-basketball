# WATCHWX01 · 交接

2026-12-29 Asia/Shanghai。main 基线 6359f73a。核对了公开只读入口及赛事级队键，沿用原有地域目录、公开赛程和本机日历。首次接入范围与权限见[任务卡](../tasks/WATCHWX01.md)。未触碰生产或上传体验版。

- 里程碑 1 已完成匿名赛程投影、按届关注、日期与多场馆整届总览模型。watchwx-board 4 项通过。

- 分支首提交 7e3b40ca。首页和地区、公开赛事和比赛、赛程新分包已集成。按日、整届、选择球队、球队主页和关注赛程使用同一公开发布键。新增 101 号路由和隔离预览，未复用主办方排程管理页。

- 集成提交 e41a3f3b、637ee51。新增由小程序页调用隔离 API 的匿名关注、撤销后清空和重发隔离用例。主画布有 23 个界面与状态，58 个原生组件。整合详情见[设计与对照](../design/WATCHWX01/README.md)。触控复测 36 项通过，初次全量小程序回归 2111 通过、5 项因平台跳过，最终检查见下文。

- [PR #133](https://github.com/xyq-dev/small-city-basketball/pull/133)。本地 npm run format:check、npm run typecheck、npm test、npm run build 通过。隔离 PostgreSQL 18.6 + 本地 API 三条端到端回归通过，覆盖游客选队、关注与取消公开、重新发布、媒体及既有赛事流程。新库只用于本地测试，未访问生产。首次对 5 条路由的 162 个浏览器预览检查有 3 项发现积分标签标题缺失，恢复原“赛程与积分”标题后，相关 6 项复测通过。
- 可编辑主画布含 23 屏、58 组件。181 条交互已核对。主包预估 2001.7 KiB，仍需微信开发工具实测。没有部署、未上传体验版。

## 合并与测试记录

2026-12-29 已通过 [PR #133](https://github.com/xyq-dev/small-city-basketball/pull/133) 合并至 main，合并提交 [7f0ab025](https://github.com/xyq-dev/small-city-basketball/commit/7f0ab025c9108599dcd95bed1cc7cfd14612b5ed)。PR 与合并提交各 7 项 CI 通过。

[PR 52438487202](https://github.com/xyq-dev/small-city-basketball/actions/runs/52438487202) · [PR 52438487185](https://github.com/xyq-dev/small-city-basketball/actions/runs/52438487185) · [main 52443782279](https://github.com/xyq-dev/small-city-basketball/actions/runs/52443782279) · [main 52443782226](https://github.com/xyq-dev/small-city-basketball/actions/runs/52443782226)

- 分支提交 `dce727c3e60eb0449cec926e1016f27a89ae6694`，合并提交 `7f0ab025c9108599dcd95bed1cc7cfd14612b5ed`，两者文件树均为 `d48505a454c6f14469cbba9aeb506ba53cea4bf3`。已删除本次本地和远端功能分支。
- 修正积分标题后重新运行 320、390、430 像素的五条页面路由兼容检查，162/162 通过。小程序单元测试 2111 项通过、5 项按本地平台跳过。Windows 兼容工作流 3 项通过。
- 完整小程序 HTTP 回归在隔离 PostgreSQL 18.6 上 23/23 通过，涵盖公开页、游客本地关注、撤销重发、入队审批、多赛事和单淘汰轮空。测试结束回收临时数据库时记录一次空闲连接断开，未影响用例。
- PR 与合并检查中的 production 仅为隔离演练。未修改服务端，未引入数据库迁移，未部署，未上传体验版。真实包体、相册、日历和视频号跳转需在微信开发者工具及真机验收。
