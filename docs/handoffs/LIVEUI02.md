# LIVEUI02 交接记录

## 云端复审 · 2026-12-21

- Codex 云端负责修复与整合。在 `/workspace/scratch/0f901f73dd89/scb` 核对 `xyq-dev/small-city-basketball`，分支 `feat/live-studio-dual-platform`，接手时工作区干净，HEAD 与远端均为 `8b43a5be2d46ad522bd8d5274be534a1703364d9`，main 为 `b7186d8b`。
- 现有接口只提供频道核验期限、撤销状态及云端就绪等信息，不能推断小程序推流权限或双平台同播许可。复审范围还包括多视频号的单账号选择。
- 分支复审完成，用户授权本轮验证后提交、普通推送、PR、CI 通过后合并并删除该分支。最终 CI 与合并 SHA 见[对应 PR](https://github.com/xyq-dev/small-city-basketball/pulls?q=is%3Apr+head%3Afeat%2Flive-studio-dual-platform)。未部署、未推流，不涉及 Migration。
- 修正接入检查，客户端接口、设备授权、云端状态与账号核验分别显示。推流权限和同播许可保留人工核对。缺少有效期、过期、撤销的账号均不可选。仅选视频号时保留唯一已选项，无原选择且只有一个有效视频号才自动选中，其余情况提示手选。不会代为提交或开播。
- 修改限于小程序 live-studio、对应测试及交接资料。按 LiveChannelData 契约补齐旧录像测试夹具的核验时间，未改录制和开播命令、审批策略或服务端。
- 云端 Linux / Node 24 先复现再修复。直播相关 54 项通过，`npm run test:wechat` 1945 通过、5 项 Windows 或 PowerShell 检查因环境跳过、0 失败。类型、全仓格式及 Git 空白检查均通过。
- 用合成数据对照 LIVEUI02 第 06 屏，在 320、390、430 宽度预览检查页，回看多账号返回申请的空选择状态，未发现横向溢出。压缩只读状态行以容纳新增核对项。[390 宽检查页](liveui02-evidence/06-check-390.png) 为浏览器兼容预览。未做微信原生截图或真机试镜。

### PR #94 首轮 CI 复查

修复提交 `b55c3d81` 的浏览器检查在 320、390、430 三种宽度查找了旧版监播占位按钮。新版监播已移除该按钮。更新该场景的断言，要求开播和创建入口均不存在，暂停及结束禁用，仍能核对原操作。另在页面命令层验证未决状态下 START、PAUSE 和 STOP 均不发请求。

本次仅更新相关测试和记录。直播工作台 Playwright 场景 12 项通过，直播相关测试 55 项通过，小程序全量 1946 通过、5 项平台专用检查跳过、0 失败。改动文件的格式与空白检查通过。CI 以 [PR #94](https://github.com/xyq-dev/small-city-basketball/pull/94) 最新提交为准。

### 合并前复核

提交 `529505de` 通过四项 CI。合并前核对 PR 中的监播撤权、试镜切换、比分乱序三条意见，确认均可复现，修复仍在原分支。

- 管理者可在监播「更多」中确认撤销直播与录像授权。复用 REVOKE 命令和权限限制，避免与普通停流混淆。横屏留出底部操作空间。
- 进入平台接入检查前停止本机试镜，使旧的授权回调失效。返回后须主动开启试镜。
- 比分轮询跳过尚未完成的定时请求。新请求、页面退出或停止轮询后，迟到的旧响应与旧错误均不能覆盖当前比分。
- 同一组新增测试在修复前复现三处问题，修复后直播相关 58 项、工作台浏览器兼容测试 12 项通过。小程序全量 1949 通过、5 项平台专用检查跳过、0 失败，类型、格式、空白检查通过。以合成数据回看 390×844 和 844×390 的「更多」面板，撤权按钮未被底栏遮挡。未使用真实推流或生产数据。

### 监播状态复核

根据审查反馈，标题改为展示服务端观测状态，仅在 LIVE 显示直播指示点。新增连接中、部分异常、已中断、未知及推送中五种状态的标题断言。原实现未通过连接中场景，修复后直播相关 59 项及兼容预览 12 项通过，小程序全量 1950 通过、5 项平台专用检查跳过、0 失败。已对照小屏及横竖屏预览，更新 03、04、05 截图。未进行真实推流。

### 接入检查与比赛计时

复现了检查请求完成后覆盖监播页、比赛时钟在轮询之间停住的问题。重新检查只刷新资料，监播期间不能切入接入检查，过期读取不能重启轮询。比赛时钟复用已有时间计算，每秒刷新运行中的倒计时，网络请求仍按五秒间隔执行。回归验证暂停、停止轮询、延迟返回及采集组件可见性。

复测直播相关 61 项、浏览器兼容 12 项全部通过。小程序全量 1952 通过、5 项平台专用检查跳过、0 失败。类型、全仓格式与空白检查通过。

## 初次实施上下文（以下均为历史记录）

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
