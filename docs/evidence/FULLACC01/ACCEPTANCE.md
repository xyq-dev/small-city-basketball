# FULLACC01 验收记录

日期：2026-12-15 Asia/Shanghai。基线 `origin/main` `81bb535189b92bc65e575b0fe5edff0421df0f23`。分支 `cursor/full-acceptance-74f3`。

生产数据未改。生产 Migration 未执行。未部署。微信小程序未上传、未提审、未发布。未合并 `main`。未删除分支。

Migration `056_roster_season.sql` 状态：已编写。隔离库 `scb_test_fullacc` 已由集成测试执行。生产未执行。

下面的 PNG 是 `scripts/capture-fullacc-pages.mjs` 渲染的原生 WXML 静态预览，视口宽 320、390 或 430，高 844。合成文案。不是微信开发者工具，不是模拟器点击，也不是真机。

## 四个主页面

底栏四项是首页、赛事、直播、我的。赛事打开 `pages/watch/index`，直播打开同一页并带 `mode=live`，我的打开 `pages/account/index`。320 宽下四项标签都在底栏内，没有改成同城或球队。

| 页面 | 静态预览 | 对照 |
| --- | --- | --- |
| 首页 | `home-320.png` `home-390.png` `home-430.png` | 球场照片海报、标题「城市篮球邀请赛」、独立比分 68 : 61、看比分。快捷入口是看赛事、找球场、找球员、图片视频。 |
| 赛事 | `events-320.png` `events-390.png` `events-430.png` | 搜索、进行中 / 即将开始 / 历史赛事。卡片含赛程、积分榜、球员榜、参赛球队。底栏选中赛事。 |
| 直播 | `live-320.png` `live-390.png` `live-430.png` | 当前比分、直播预告和提醒、比赛回放。底栏选中直播。 |
| 我的 | `account-320.png` `account-390.png` `account-430.png` | 个人中心、我的报名、我的预约、我的订单、我的入队申请、上传素材。底栏选中我的。 |

Figma 内容稿：首页 `185:4192`（390×576）、赛事 `185:4222`（390×270）、直播 `185:4259`（390×406）、我的 `185:4289`（390×374），文件 `IrrwDct53ICnRQ3YOYwQAE`。这些画板按内容收高，没有手机状态栏和浮动底栏。当前页面是已经合并的球场首页结构：顶栏、分区标题和四项底栏都在。比分仍是独立文字，海报仍是球场照片加标题。

内容稿「我的」切片里的「未勾选，头像不进名册」属于名册资料授权，不在「我的」首屏。相册同意仍默认不勾选，由球员本人勾选后头像才进入名册。本轮没有为了贴合短切片而改布局。

## 隔离库

库名 `scb_test_fullacc`，只在本机 127.0.0.1。口令未写入仓库。

`roster-season.integration.test.ts` 4 项通过，2026-12-15 00:17 Asia/Shanghai：

- 邀请、审核、外援上限、号码冲突、越权头像、相册同意、锁定后导出、旧下载失效。
- 最后一个名额不能被批准两次。
- 拒绝、未授权相册和被替换的邀请会被拦住。
- 领队授权停用后，旧邀请不能继续使用。

`fan-media.integration.test.ts` 1 项通过。内存对象存储，没有调用云存储：

- 投稿人提交 JPEG 和 MP4，完成后状态为待审核。
- 主办方可以审核通过。旁观者和投稿人自己审核返回 404。
- 同一文件再次投稿被标为重复。
- 相同客户端素材编号再次创建不新增行。
- 旁观者不能上传别人的分段，返回 404。
- 内容与类型不符返回 422。

`fan-media-domain.test.ts` 4 项通过。`tsc --project apps/api/tsconfig.json --noEmit` 和 `tsc --project tsconfig.tests.json --noEmit` 通过。

## 小程序测试

`npm run test:wechat`：1742 通过，1 跳过，0 失败。跳过项是 Windows 批处理桥，在 Linux 上不执行。新增脚本测试覆盖独立目录、快进、脏目录停止、不能快进时不覆盖、开发目录不被改写、测试失败时不打开工具、找不到工具时打印导入目录并退出 2。

## 一键验收

双击 `docs/tasks/accept-full.cmd`，或在 PowerShell 执行同目录的 `accept-full.ps1`。

- 从 `https://github.com/xyq-dev/small-city-basketball.git` 读取分支 `cursor/full-acceptance-74f3`。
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
