# FULLACC01 验收记录

## PR #74 与主干整合复测

整合基线为 `e390f89cd80f3bd356ae4024068b71d1b87aea09`。沿用新版首页、直播比分板和双平台入口。首页比分板禁用时保留深蓝底色 `#102a45` 和白字，直播页只设置操作按钮的禁用态。

- 类型检查通过。小程序测试通过 1,779 项，跳过 5 项。隔离库名册和投稿集成测试通过 6 项。
- 用 Chromium 重新渲染 8 页 × 3 种宽度（320、390、430），检查首页和直播比分板。未进行微信真机测试或生产操作。
- 下方记录及同目录截图对应旧基线，保留作历史对照。用当前版本的 `scripts/capture-fullacc-pages.mjs` 可重现新版布局。

## 原分支验收记录

日期：2026-12-15 Asia/Shanghai。基线 `origin/main` `81bb535189b92bc65e575b0fe5edff0421df0f23`。分支 `cursor/full-acceptance-74f3`。

生产数据未改。生产 Migration 未执行。未部署。微信小程序未上传、未提审、未发布。未合并 `main`。未删除分支。

Migration `056_roster_season.sql` 状态：已编写。隔离库 `scb_test_fullacc` 已由集成测试执行。生产未执行。

除 `roster-album-2480x3508.png` 外，下面的页面 PNG 是 `scripts/capture-fullacc-pages.mjs` 渲染的原生 WXML 静态预览。四个主页面视口宽 320、390 或 430，高 844。合成文案。不是微信开发者工具，不是模拟器点击，也不是真机。

## 四个主页面

底栏四项是首页、赛事、直播、我的。赛事打开 `pages/watch/index`，直播打开同一页并带 `mode=live`，我的打开 `pages/account/index`。320 宽下四项标签都在底栏内，没有改成同城或球队。

| 页面 | 静态预览 | 对照 |
| --- | --- | --- |
| 首页 | `home-320.png` `home-390.png` `home-430.png` | 球场照片海报、标题「城市篮球邀请赛」、深色比分板 68 : 61、看比分。快捷入口是看赛事、找球场、找球员、图片视频。正常状态和预览禁用状态的比分板背景都是 `#111827`。 |
| 赛事 | `events-320.png` `events-390.png` `events-430.png` | 搜索、进行中 / 即将开始 / 历史赛事。卡片含赛程、积分榜、球员榜、参赛球队。底栏选中赛事。 |
| 直播 | `live-320.png` `live-390.png` `live-430.png` | 当前比分、直播预告和提醒、比赛回放。底栏选中直播。 |
| 我的 | `account-320.png` `account-390.png` `account-430.png` | 个人中心、我的报名、我的预约、我的订单、我的入队申请、上传素材。底栏选中我的。 |

Figma 内容稿：首页 `185:4192`（390×576）、赛事 `185:4222`（390×270）、直播 `185:4259`（390×406）、我的 `185:4289`（390×374），文件 `IrrwDct53ICnRQ3YOYwQAE`。这些画板按内容收高，没有手机状态栏和浮动底栏。当前页面是已经合并的球场首页结构：顶栏、分区标题和四项底栏都在。比分仍是独立文字，海报仍是球场照片加标题。

内容稿「我的」切片里的「未勾选，头像不进名册」属于名册资料授权，不在「我的」首屏。相册同意仍默认不勾选，由球员本人勾选后头像才进入名册。本轮没有为了贴合短切片而改布局，也没有去掉四项底栏。

首页比分板曾被 `button[disabled]` 的浅色规则盖住。现在 `button.home-focus[disabled]` 和 `button.watch-scoreboard[disabled]` 明确保留深色底和白色比分。2026-12-15 01:02 Asia/Shanghai 的静态预览已核对计算样式。

## 名册、申请、审核和投稿页面

这些也是静态预览，宽 320、390、430。领队工作台按整页拍摄，以便看到通过、拒绝和核定外援。

| 页面 | 静态预览 |
| --- | --- |
| 入队申请 | `roster-apply-320.png` `roster-apply-390.png` `roster-apply-430.png` |
| 领队审核 | `roster-workbench-320.png` `roster-workbench-390.png` `roster-workbench-430.png` |
| 名册页 | `roster-album-320.png` `roster-album-390.png` `roster-album-430.png` |
| 素材上传 | `fan-upload-320.png` `fan-upload-390.png` `fan-upload-430.png` |

`roster-album-2480x3508.png` 不是上面的页面截图。它是隔离库锁定名单后实际导出的一页，2480×3508。12 名合成球员使用 12 张不同的合成头像，不是纯色块。1、2、3 号姓名旁只有红色五角星，没有红色方块。位置写中文：控卫、分卫、小前、大前、中锋。页眉有领队、教练和联络人。未勾选相册同意时仍显示「未授权头像」。联络电话没有写进 PNG。

静态预览里，领队工作台显示「领队」「待审核」「已通过」，服务端枚举仍是 `CAPTAIN`、`PENDING`、`APPROVED`。名册页在未生成、只有一页或停在最后一页时，「下一页」为禁用。

## 隔离库

库名 `scb_test_fullacc`，只在本机 127.0.0.1。口令未写入仓库。

`roster-season.integration.test.ts` 5 项通过，2026-12-15 01:12 Asia/Shanghai：

- 邀请、审核、外援上限、号码冲突、越权头像、相册同意、锁定后导出、旧下载失效。
- 最后一个名额不能被批准两次。
- 拒绝、未授权相册和被替换的邀请会被拦住。
- 领队授权停用后，旧邀请不能继续使用。
- 12 名合成球员、3 名外援生成一页 2480×3508 名册。12 张头像的 SHA-256 互不相同。旁观者不能下载。电话号码不在 PNG 字节里。

`fan-media.integration.test.ts` 1 项通过，2026-12-15 01:01 Asia/Shanghai。内存对象存储，没有调用云存储。视频是 ffmpeg `testsrc` 生成的可播放 MP4，ffprobe 时长大于 0：

- 投稿人提交 JPEG 和这段 MP4，完成后状态为待审核。
- 主办方可以审核通过。旁观者和投稿人自己审核返回 404。
- 工作人员可以预览待审核视频。预览字节与上传文件的 SHA-256 相同。
- 审核通过后，授权用途 `promo` 的原片下载与上传文件的 SHA-256 相同。旁观者和投稿人预览、下载都返回 404。
- 同一文件再次投稿被标为重复。
- 相同客户端素材编号再次创建不新增行。
- 旁观者不能上传别人的分段，返回 404。
- 内容与类型不符返回 422。

`fan-media-domain.test.ts` 4 项通过。`tsc --project apps/api/tsconfig.json --noEmit` 和 `tsc --project tsconfig.tests.json --noEmit` 通过。

## 小程序测试

`npm run test:wechat`：1749 通过，2 跳过，0 失败，2026-12-15 08:46 Asia/Shanghai。高清名册每次写入用 `ui.uuid()` 命名。两个独立页面实例共用本地目录，旧页面的延迟写入回调只删除自己的文件，新页面仍保留 2480×3508 原图。此前同项测试为 1748 通过。高清名册测试使用 `roster-album-2480x3508.png`，2811769 字节，2480×3508。页面 `setData` 只含本地路径，不含这张图的 Base64；若按旧字段打包，JSON 为 7498122 字节。翻页、重复生成、迟到响应、保存相册、拒绝授权、临时文件清理和退出页面都有断言。深色返回图标 `chevron-left-inverse.svg` 先用现有 `text()` 把 CRLF 收成 LF，再用 `Buffer.byteLength(source, 'utf8')` 核对 213。SHA-256 仍是 `d66368fd46dbd4ae79f8c6a69da9fc63d85f041802d9a25e7200c6d44b6dc465`。LF 通过；临时改成 216 字节的 CRLF 也通过；改路径 `M15` 为 `M16`、改 `stroke="white"` 为 `#123C73` 都被哈希拦住。临时文件已还原，原始 SVG 未提交。`84d30c0` 的 Windows Node 23 作业在这一处失败，实际值 216。跳过项是 Windows 批处理桥，以及实际执行 `accept-full.cmd` 的测试；这两项只在 Windows 上执行。脚本测试覆盖独立目录、从 `main` 快进、指定任务分支、脏目录停止、不能快进时不覆盖、开发目录不被改写、测试失败时不打开工具、找不到工具时打印导入目录并退出 2。名册翻页在未生成、只有一页和最后一页时不会发出越界下载。领队工作台页面显示中文，数据里的角色和状态仍是服务端枚举。cmd 内嵌脚本与 ps1 一致。

Windows 实际验收曾在 `accept-full.ps1` 第 68 行失败：`Cannot convert value "23" to type "System.Int32"`。原因是 `FORCE_COLOR` 让 `node -p` 给版本号加上颜色控制字符。现在用 `process.stdout.write` 只写纯数字，退出码必须为 0，输出必须整段匹配数字，再用 `TryParse` 转成整数。`accept-full.ps1`、内嵌的 `accept-full.cmd` 和 `accept-wxnav04.ps1` 使用同一段检查。

本地 `npm run test:wechat` 只使用已经安装的 Node，不下载其他版本。Windows 上这段检查使用 Windows PowerShell 5.1，不要求安装 PowerShell 7。`FORCE_COLOR=0/1`、带颜色的非法输出和非零退出码仍会拒绝。Node 22、23、24 与 PowerShell 5.1、7 的完整矩阵由 GitHub Actions 作业 `Node 22-24 and PowerShell 5.1-7` 强制执行。只有 Windows PowerShell 5.1 和 Node 23 的验收由作业 `Windows PowerShell 5.1 and Node 23 acceptance` 执行。`883eeb7` 的该作业于 2026-12-15 07:27 Asia/Shanghai 成功：`npm run test:wechat` 1747 通过、1 跳过、0 失败。深色返回图标测试通过。`Windows cmd entry executes the embedded acceptance script` 与 `PowerShell full acceptance scenarios` 通过。跳过的是 `accept-wxnav04-script.test.mjs` 的 `PowerShell acceptance scenarios`，原因是该作业不安装 `pwsh`。同一脚本在作业 `Node 22-24 and PowerShell 5.1-7` 中覆盖。本机没有 Windows PowerShell 5.1，上述次数来自该作业日志，不是本机结果。

`883eeb7` 的 7 项 GitHub CI 于 2026-12-15 07:56 Asia/Shanghai 全部成功：admin、api、account-security、production、Windows preparation and SDK contract、Node 22-24 and PowerShell 5.1-7、Windows PowerShell 5.1 and Node 23 acceptance。api 与 admin 各有一条既有告警：`actions/upload-artifact` 仍声明 Node.js 20，运行器改用 Node.js 24。检查结论仍是成功。

## 一键验收

双击 `docs/tasks/accept-full.cmd`。这个 cmd 自己带有完整 PowerShell，不依赖旁边的 ps1 文件。合并进 `main` 之后，双击读取 `main`。复核本分支时执行：

`docs\tasks\accept-full.cmd -Branch cursor/full-acceptance-74f3`

`f1b6ff4` 的 Windows CI 失败，是因为测试把 Linux shell 写成了 `cli.bat`，Windows 没有生成 `cli.log`。现在按操作系统分别生成测试脚本。`SCB_DEVTOOLS_SEARCH` 为空时只使用测试给出的路径，不读取本机真实安装目录；正式一键脚本不设置这个变量，仍搜索默认安装目录。Windows 上会实际执行 `accept-full.cmd`。Linux 上的 PowerShell 场景已通过。`4af5ded` 的 GitHub CI 于 2026-12-15 01:44 Asia/Shanghai 全部完成：admin、api、account-security、production、Windows preparation and SDK contract 均为成功。Windows 作业实际执行了 `accept-full.cmd`。api 与 admin 各有一条既有告警：`actions/upload-artifact` 仍声明 Node.js 20，运行器改用 Node.js 24。这不是本次失败。

- 从 `https://github.com/xyq-dev/small-city-basketball.git` 读取所选分支。默认是 `main`。
- 独立目录默认 `D:\Projects\small-city-basketball-full-accept`。
- 不读取、不写入 `D:\Projects\small-city-basketball`。目录重叠、未提交修改或不能快进时停止。
- 检出后核对底栏四项。有 `package-lock.json` 时执行 `npm ci`，再执行 `npm run test:wechat`。
- 找到微信开发者工具 `cli.bat` 时执行 `open --project`，项目目录是检出结果里的 `apps\wechat`。
- 找不到工具时显示「请在开发者工具中导入：」和该 `apps\wechat` 目录，退出码 2。测试失败是退出码 1，此时不打开工具。
- 脚本不登录 `https://basketball.playhubs.cn`，也不提交数据。

## 待验收

- 微信开发者工具编译。
- 开发者工具模拟器里的点击路径。
- 真机。

这三项不能用本目录的静态截图代替。
