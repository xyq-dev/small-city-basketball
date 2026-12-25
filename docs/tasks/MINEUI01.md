# MINEUI01 · 小程序「我的」登录

2026-12-25，初始状态 IN_PROGRESS。由 Codex 负责集成。xyq-dev/small-city-basketball，工作目录 /workspace/scratch/518bcd0e9e83/scb，开工时 main 与 origin/main 均为 59491fd58b3e12347a58611230cf333d4b89bee0，工作区干净。独立分支 feat/mineui01-wechat-login。

限定小程序账号页未登录视图、相关图片与测试、Figma、设计和交接文档。复用现有认证、协议、入队返回、手机号验证码及游客跳转，保持登录后页面及共享导航。完成视觉对照和回归测试后提交推送，PR 的 CI 通过后合并并删除本次分支。不发布、不上传体验版、不改后台、服务端、数据库或生产配置。

## 实施与验收

- [设计稿与截图对照](../design/MINEUI01/README.md)。按确认图分离球场照片、标题、登录卡和游客快捷入口。标题栏和底栏保持项目公共组件。
- 账号页仅修改 WXML / WXSS。依旧由原生 checkbox、chooseAvatar 和 nickname 输入框驱动。未改账号 JS、应用路由、认证接口、授权摘要校验和短信验证流程。
- 访客先看比赛或球队无需登录。登录方式、注册说明及选填资料依赖运行时能力，邀请和异常提示沿用真实状态。
- 分支验证通过。检查详情、未测范围及接续步骤见[交接记录](../handoffs/MINEUI01.md)。合并状态和提交以关联 GitHub PR 记录为准。
