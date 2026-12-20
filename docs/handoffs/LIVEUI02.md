# LIVEUI02 交接记录

## 上下文

- 更新时刻：2026-12-21 01:18 Asia/Shanghai
- 负责人：Grok / 本会话
- 目录：`D:\Projects\scb-liveui02-b7186d8b`
- 远端：`https://github.com/xyq-dev/small-city-basketball.git`
- 分支：`feat/live-studio-dual-platform`
- 基线 HEAD：`b7186d8b3e51531a67c62846405c27f3896e2a70`
- 当前 HEAD：同上，无新提交
- 原 main 工作区 `D:\Projects\small-city-basketball` 仍停在 `6348ac84`，未跟踪私人配置保留
- 任务状态：IN_PROGRESS / LOCAL_ONLY
- commit / push / pack / 部署 / Migration / 生产数据：本次均禁止

## 本次完成

- 按 Figma LIVEUI02 V1 重做直播工作台：赛前申请、开播准备、现场监播、横屏双平台、单平台异常、平台接入检查。
- 复用现有 GET/POST streaming 命令、独立审批、单路 live-pusher、租约、停流核验和录像授权。
- 比分叠加只读 `GET .../scoring`，失败不影响记分业务。
- 比赛管理页为有权限用户增加明显「直播工作台」入口。
- 未改后端、推流白名单、支付、记分规则。

变化文件：

- `apps/wechat/pages/live-studio/index.{js,wxml,wxss}`
- `apps/wechat/pages/live-studio/studio.js`
- `apps/wechat/pages/org-match/index.{wxml,wxss}`
- `apps/wechat/test/liveui02-studio.test.cjs`
- `docs/tasks/LIVEUI02.md`
- `docs/handoffs/LIVEUI02.md`
- `docs/handoffs/liveui02-capture.cjs`
- `docs/handoffs/liveui02-evidence/`

## 验证证据

| 检查 | 实际命令或操作 | 环境及提交/工作区 | 结果 | 证据位置 |
|---|---|---|---|---|
| Git 核验 | fetch / worktree add / status | 本工作树 b7186d8b | 通过 | 本记录 |
| Figma 读取 | 浏览器打开设计稿 | 未登录只读画布 | 已对照 01–06、08 | `docs/handoffs/liveui02-evidence/figma-*.png` |
| 微信测试 | `npm run test:wechat` | Node 23.9.0，本工作树未提交改动 | 1945 通过，1 跳过，0 失败 | 本记录 |
| 类型检查 | `npm run typecheck` | 同上 | 通过 | 本记录 |
| 格式检查 | `npm run format:check` | 本工作树与干净基线 `scb-experience-b7186d8b` | 均失败，约 1500 个既有文件；本次改动的 JS 单独 `prettier --check` 通过 | 本记录 |
| 空白检查 | `git diff --check` | 本工作树 | 通过，仅 CRLF 提示 | 本记录 |
| 静态截图 | Playwright 兼容预览 390/320/430 与 844×390 | 合成数据，非微信运行时 | 已生成并回看修正 | `docs/handoffs/liveui02-evidence/*.png` |
| 微信开发者工具 | CLI `islogin` / `open` | 已登录；touristappid 无法打开，复用本机已忽略 private config 后打开成功 | 工程已打开；未做原生截图、未上传、未真机试镜 | 本记录 |
| 真实推流 | 未执行 | 禁止正式推流 | 未执行 | 本记录 |

## 遗留与恢复

- 未完成项：微信原生编译截图、真机试镜、视频号/抖音真实开播与人工核验、云端比分烧录画面验收
- 阻断：缺少已核验视频号/抖音推流账号与官方授权；服务端外发仅接受 RTMPS 443；本机试镜和真实平台开播未做
- 最小后端建议：若官方只提供 RTMP 或其他端口，记录不兼容并单独评估，不改写地址、不放宽白名单
- 下一位操作：在微信开发者工具对本工作树做原生截图和本机试镜；仍禁止正式推流，除非另有授权
- Migration：不涉及
- 真实推流：未执行

## Git 与同步结果

- 无新提交。用户禁止本次 commit / push。
- 工作区未提交文件见上方变化列表。`apps/wechat/project.private.config.json` 仅本机复用，已被 exclude，不纳入成果。
