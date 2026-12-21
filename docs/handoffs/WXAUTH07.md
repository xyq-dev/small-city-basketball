# WXAUTH07 · 本地交接

2026-12-21 Asia/Shanghai · Cursor · REVIEW / BRANCH_ONLY

工作目录 `D:\Projects\scb-wxauth07-93298ffd`，origin 为 https://github.com/xyq-dev/small-city-basketball.git。独立分支 `fix/wechat-session-profile`，基线 `93298ffd70f62d3581bdcbefa55c08eb0c2b82af`。唯一 main 检出保持原状。补丁从 `handoff/wxauth07-patch` 的 `d89559be2973304031274b324a815679897788f9` 提取，SHA256 已核对。未合并来源分支。

原客户端仅在模块内存保存 Cookie，重新创建客户端即可复现丢失。移动认证已有按身份建号与协议核验。复用现有接口、微信头像选择与昵称输入，保持球队邀请回跳。不涉及后端或 Migration。

## 审查

- 会话凭证经 `wx.setStorage` / `wx.getStorage` 的 `encrypt: true` 保存；同步缓存只记录待核验标记。能力不足时保持进程内会话，不降级明文。
- 冷启动先 `GET /v1/auth/session`，用户 ID 必须匹配；验证前不展示缓存身份、不重放写操作。
- 退出、过期、401、账号不符或凭证异常清除本机记录。主动退出后不自动恢复。弱网可重试。
- 首次微信登录仅在展示资料 version 0 且昵称头像皆空时写入本次选择；已有资料沿用。头像昵称选填，选择后随登录自动保存。
- 服务端会话默认有效期为 12 小时（`sessionTtlSeconds` 默认 43200）。`readRuntimeConfig()` 未从环境变量覆盖该值。客户端按登录响应 `Max-Age` 限制本机缓存，不延长服务端有效期。本次未登录生产账号，未实测线上 `Set-Cookie`。

## 本地验证

- Node 23.9.0 运行 `npm run test:wechat` 共 1,971 项，1,970 通过、0 失败，1 项因本机未安装 pwsh 跳过。新增 `session-restore.test.cjs` 与 `account-club-entry.test.cjs` 用合成数据验证微信登录再冷启动、身份核验、匿名分流、过期和撤销、切号、弱网和本机退出、解绑、单次资料写入与扫码回跳。
- `npm run typecheck`、`git diff --check` 通过。变更 JS/CJS 在 `--end-of-line auto` 下 Prettier 通过。
- 微信开发者工具 CLI `preview` 使用 AppID `wx05e4bcc543261c66` 编译成功，总包 3.8 MB。
- Chromium 兼容预览检查登录、重试、已登录画面在 320、390、430 宽度无横向溢出。该预览不是微信运行时或真机。
- 状态为 REVIEW / BRANCH_ONLY。未部署、未执行 Migration、无服务端变更。首次更新需要重新登录一次，只有支持加密缓存且写入成功的运行时可跨进程恢复。

## 接续

提交、推送、PR、CI 通过后合并 main，再按合并 SHA 上传体验版。真机验证：勾选协议后可直接登录或自选头像昵称；新账号建号、原账号保留、杀进程重开、断网恢复、主动退出重开、扫码入队回跳。使用测试账号。真实微信加密存储行为待真机确认。
