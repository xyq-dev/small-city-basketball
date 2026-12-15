# ACCOUNT03 · 小程序「我的」V3

状态：REVIEW。责任人为本次 Codex 会话，日期 2026-12-15（Asia/Shanghai）。

- 仓库 xyq-dev/small-city-basketball；独立检出 `/tmp/scb-my.ces87M2p`；分支 `codex/account-ui-v3`；基线 `81bb535189b92bc65e575b0fe5edff0421df0f23`；开工工作区干净。
- 允许：account 页面 WXML/WXSS、针对性测试、设计/任务/交接及截图。授权 commit、push、PR、通过检查后合并及删除本次分支。PR #74 保持原样。不部署、不打包、不上传微信、不执行生产 Migration、不修改其他项目和 API。
- [设计文档](../design/account-v3/README.md) 已包含 Figma 三个可编辑状态、可复用底栏和 UI 库固定版本。
- 验收：实际路由与权限不变，预约展开就近；完整小程序测试；320/390/430 兼容预览和手机交互状态；GitHub PR 检查；独立复审。真机/正式微信工具由可用 Windows 环境验收。

- 本地开发完成。完整 test:wechat 1741 通过、2 跳过、0 失败；三种状态 × 三宽 81 项静态几何检查通过，独立复审 66 项通过。见 [验收证据](../evidence/ACCOUNT03/ACCEPTANCE.md)。合并以本次 PR 及 CI 为准。
