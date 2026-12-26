# LIVEUI04 交接

2026-12-26 Asia/Shanghai，基线与边界见[任务卡](../tasks/LIVEUI04.md)。根据 LIVEUI03-SIM-V2 真机截图核对版式。计划验证 320、390、430 宽度以及主线 CI，微信真机测试单列。

09:22 +08:00 检查点。已完成 Figma 四屏、首页独立滚动、直播与共用导航样式，首轮 36 个兼容布局检查通过。独立审查发现同场分段回放需区分标题，已保留在对阵下方并追加回归用例。复验和 GitHub CI 待完成。

## 集成前复验

- 2026-12-26，Node 24.24.0。74 项通过，0 失败。运行微信测试目录中 liveui03-*、liveui04-*、live-simple、home-layout-guard、uir01-chrome、wxicon04-navigation、liveui01-watch、account-simple、ui002-main-navigation、ui002-components、nav-figma-alignment、mineui01-login、home-figma-icons，以及 icons 中原图、首页入口与四项导航用例。新增简称冲突和组别保护、无时长集锦与分段回放测试。
- 本地 Playwright 1.62.1 / Chromium 140，以仓库 tests/e2e/mini-program.spec.ts 的 12 个场景跑 320、390、430 三宽，36 项通过。涵盖四个主导航、首页第三场滚动、赛事入口、直播、仅比分、集锦、筛选、双平台与空态。兼容预览离线，使用临时本地配置。调试时补齐了稀疏工作区的依赖和中文字体配置，并修订旧文案及图标断言。
- 附加检查使用 320×568、390×844、430×932、440×956，模拟 184 px 按钮默认宽度、12 或 34 px 底栏安全区。首页、直播、空态、观赛弹窗共 16 组通过。对照图见[设计文档](../design/LIVEUI04/README.md)。变更代码通过本地 Prettier 检查，Git 差异无空白错误。
- 本地只运行相关测试。全仓格式、类型检查、测试、构建及隔离数据验证由 GitHub Actions 复核。未在云端运行微信开发者工具，未生成预览码，未进行新版本真机验收。无 API 或数据库变更。
- 待主线 CI 全绿，按实际合并提交建立隔离副本。只生成一个模拟临时预览码，其他同 AppID 预览暂停。上次的预览错包原因没有微信服务端直接证据。保持无部署、无体验版、无真实推流。

## PR #114 全仓回归

2026-12-26 09:31 +08:00，首轮 [CI](https://github.com/xyq-dev/small-city-basketball/actions/runs/51877111262) 发现三处旧假设。账号页的素材许可列表仅增加四个导航 SVG，选中态验证改查橙色账号图标及实际选中键。首页不再调用高度回调，改为直接检查页头和底栏占位，并在浏览器中将页头改为 196 px、底栏改为 98 px，断言 844 px 视口剩余滚动高度为 550 px。补跑 c10-account、c11-shared-ui、ui002-nav 共 23 项通过，本地累计 97 项相关测试。三宽 36 项再次通过。未改业务实现。集成与全仓结果以 GitHub PR #114 最终提交及 main 对应的 Actions 为准。
