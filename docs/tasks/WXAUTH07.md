# WXAUTH07 · 小程序重启恢复登录与微信资料

2026-12-21 Asia/Shanghai · REVIEW · BRANCH_ONLY · 负责人为本次 Cursor 整合会话。

- 在 `D:\Projects\scb-wxauth07-93298ffd` 独立工作区从已核验 `origin/main` 的 `93298ffd70f62d3581bdcbefa55c08eb0c2b82af` 开始，分支 `fix/wechat-session-profile`。唯一 main 检出 `D:\Projects\small-city-basketball` 未切换分支，其未跟踪根配置保留。
- 补丁来源分支 `handoff/wxauth07-patch` 提交 `d89559be2973304031274b324a815679897788f9`，文件 `small-city-basketball-WXAUTH07.patch`，SHA256 `465325b61844f0570008fdaf060d2dfe7fc5fce6f2b509bb0577a9fba66c02c1`。未合并该来源分支，未把 `.patch` 文件纳入提交。
- 允许修改原生小程序登录、会话、展示资料及相关测试、规范与本卡和交接。无部署、迁移和生产数据操作。
- 验收目标为有效会话冷启动恢复，过期、退出、撤销和切号安全，弱网可重试。首次微信登录复用现有自动建号，用户可在登录时选择头像、昵称，无需再单独保存，不覆盖已有展示资料。
- 验证计划为模拟重启、登录交互与状态隔离回归，小程序测试、类型与差异检查、开发者工具原生编译。真机另验。

检查点。补丁已干净应用到 13 个文件。审查确认加密存储、单次 `GET /v1/auth/session` 核验、退出与 401 清凭证、账号隔离，以及 version 0 才写入的选填头像昵称。未发现需改代码的范围内缺陷。

本地验证完成。`npm run test:wechat` 共 1,971 项，1,970 通过、0 失败、1 项因本机无 pwsh 跳过。`npm run typecheck` 与 `git diff --check` 通过。微信开发者工具 CLI 预览编译成功。320、390、430 宽度登录、重试和已登录画面无横向溢出。验证范围及真机验收步骤见[交接](../handoffs/WXAUTH07.md)。尚未合并 main，体验版未更新。
