# WXAUTH06 · 小程序微信 / 手机号双登录与注册协议
- 状态 IN_PROGRESS / LOCAL_ONLY；集成人：本次 Codex 会话；2026-12-15 Asia/Shanghai。
- 仓库 xyq-dev/small-city-basketball；基线 39a1b945b1063806c9f3d6a68b038f3ff869d559，已核验 origin/main 同 SHA；独立分支 feat/wechat-login-v6；本地初始干净。
- 设计：Figma https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=210-4820，Logo 01 为候选采用方向。
- 用户授权开发、验证、检查通过后 commit/push/PR/main merge/删除本次分支。禁止生产部署、正式 Migration、付费资源、真实凭据与生产数据。正式协议运营主体未确认，默认禁用注册。
- 并行分工：核心 schema/兼容/安全；独立移动认证服务；小程序页面；集成人整合设计素材与文档并复审。禁止跨工作树并发改同文件。
- 验收：旧账号和后台不回归，微信/短信真实服务适配但测试以隔离 mock；同意版本落库、并发唯一/单次凭证/限流/注销安全，001–057 schema迁移链专用隔离验证，微信界面与 Figma 对照。

## 本地验收记录
见 [隔离测试及30张截图](../evidence/WXAUTH06/README.md)。本地测试、类型/构建/格式、实际 PG18.6 迁移和六套63项真实隔离回归均通过。必须核对同源 PR 完整 CI 后再合并；不将本地通过预报为 GitHub CI 通过。正式发布需另行批准。
