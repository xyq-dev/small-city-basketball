# FANUI08 · 项目选片与统一后台

2026-12-23 Asia/Shanghai · REVIEW。集成人 Codex /root。xyq-dev/small-city-basketball 的 main 与已核对的 origin/main 均为 d51229cf7ef2acdcf2f8de146415f517dc46a5dc，独立工作区 /workspace/scratch/518bcd0e9e83/scb，feat/fan-selection-projects，初始干净。[设计稿](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=395-4740)已在原后台画布完成，再开始实现。用户确认第一阶段及一次性隔离库、提交、推送、PR、CI 和审查通过后合并并移除本次分支。禁止生产操作、真实 COS、微信发布。

集成人负责 App、主选片页、样式、API 对接与项目操作、说明与验收。独立工作树 fan08-api 仅负责 API、增量 070、权限与对应测试或恢复清单，fan08-preview 仅负责右侧播放器及其独立样式和测试。子任务不提交推送，集成人核对后整合。审核与下载用途不变，个人选片项目按机构和当前账号隔离。见[交接](../handoffs/FANUI08.md)。

10:29 已整合项目 API、070、统一导航与播放器。正在隔离库和浏览器联调，并复核离页草稿、权限与下载完整性。

10:36 桌面与移动菜单往返、保存恢复、并发冲突及跨项目区间重置已通过本地浏览器验收。已补请求账号校验和读取失败后保留未保存草稿。后台专项 81/81，API 单元 99/99，正在复跑隔离库和浏览器。

10:39 REVIEW。最终树的 npm run typecheck、VITE_DATA_MODE=api npm run build、npm run format:check、重启脚本语法和差异检查均通过。后台素材及导航 81/81，API 素材、就绪与注销单元 99/99。首轮隔离库初始化次序不合适，复用库又遇到固定合成微信身份冲突。按应用首次初始化流程用干净一次性 PostgreSQL 18.7 复测五份集成套件 24/24，含运行角色、注销、权限、账号切换与并发，70 条迁移、270 张表。已完成登录态合成浏览器复测与截图对照。后续以[本分支 PR](https://github.com/xyq-dev/small-city-basketball/pulls?q=is%3Apr+head%3Afeat%2Ffan-selection-projects)核对提交、审查、CI 及合并状态。生产与微信未操作。

10:46 PR [#104](https://github.com/xyq-dev/small-city-basketball/pull/104) 首轮提交 ac36f414，远端审查无发现。后台 CI 暴露快速切往已撤回照片时提示未及时更新。改为在绘制前同步默认焦点，保留原断言，补充前后切换、方向键与所有 src 禁载检查。单例加 10 次重复、本地后台全量 98 文件 1052 项、类型检查、API 模式构建、隔离库浏览器及独立复核通过。等待更新提交的 CI 与审查，未部署。
