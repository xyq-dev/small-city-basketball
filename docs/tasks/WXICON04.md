# WXICON04 · 原创双色 SVG 图标与微信四项首页视觉统一

状态：READY_FOR_CI；integration：以远端 PR 实际状态为准。开工：2026-12-15 Asia/Shanghai。
负责人/集成人：本轮 Codex。实际 checkout `/workspace/scratch/478695902abd/small-city-basketball`，远端 `https://github.com/xyq-dev/small-city-basketball.git`，干净 main 基线 `81bb535189b92bc65e575b0fe5edff0421df0f23`，唯一远端开发分支预定 `feat/wechat-duotone-v4`。本轮仅小程序外观、图标资源、相关验证与文档，原有业务、权限、数据、接口、依赖锁不变。

用户确认：[微信 V4 原创双色 SVG 图标](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4259)；首页 194:4262、赛事 194:4263、直播 194:4264、我的 194:4265、图标组件 201:4255。16 个独立 SVG 原稿；四页以运行时真实数据和授权条件为准，含加载、空白、错误、登录/游客。子页统一共享配色及图标语言，不增删业务入口。

允许路径：`apps/wechat`、直接相关 `tests/e2e` 与 `scripts`（仅验证和素材）、`docs/design`、本任务证据、任务/交接/集成人汇总。三个本地独立 checkout 分别负责共享图标/主题、首页及赛事直播、个人中心，集成人串行整合。仅授权本次开发、测试、commit/push/PR、检查与独立审查通过后合并 main、清理本任务分支。不部署、不执行生产 Migration、不发布微信、不修改正式数据、不创建付费资源。

验收：16 SVG 原稿及小程序兼容图标资产，无缺失引用，三宽 320/390/430 截图对照（真实环境与静态模拟明确区分），功能和授权回归、全部相关微信测试及 GitHub CI、独立审查；记录视觉差异和未执行项。不得把静态预览冒充微信开发者工具或真机。

验收候选：代码与设计说明完成；16 原始 SVG 逐字节核对，192×192 PNG 运行时资源及 Figma 夜场照片。76 子页旧品牌配色归一，真实入口及状态保持。全量微信测试 1742 通过/0 失败/2 环境跳过；三宽兼容布局 96 项通过；格式、类型、构建通过；独立复核 41 项通过，无已确认 P1/P2。详见 [验收](../evidence/WXICON04/README.md) 与 [交接](../handoffs/WXICON04.md)。合并/远端 CI 只依据该候选的实际 PR 结果，生产与微信未发布。

并行集成：首次通过的远端 CI #344 基线为开工 main；合并前发现 PR #75 ACCOUNT03 已先合入 `985915c14e43e88d23ee56cfde6f67c8df2a2953`。将其纳入开发分支后以确认的 V4 视觉处理冲突，保留 V3 历史文档、真实游客身份和角色/业务回归；新合并候选必须重新通过全部 CI。

合入主干变更后的本地微信测试 1744 通过、0 失败、2 环境跳过；格式/类型/构建通过。ACCOUNT03 三宽三态 81/81 兼容测量及 10 张截图 [新增归档](../evidence/WXICON04/account03-compatible/README.md)。
