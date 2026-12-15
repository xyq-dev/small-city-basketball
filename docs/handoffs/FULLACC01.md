# FULLACC01 交接

日期：2026-12-15 08:46 Asia/Shanghai。基线 `81bb535189b92bc65e575b0fe5edff0421df0f23`。分支 `cursor/full-acceptance-74f3`。状态 REVIEW。未合并，未删除分支。

## 已核对

- 首页和直播比分板在按钮禁用时仍使用 `#111827`。静态预览里正常状态和 `uiPreview` 禁用状态的计算背景都是 `rgb(17, 24, 39)`，比分是白色。四项底栏保留。
- `npm run test:wechat`：1749 通过，2 项跳过（Windows 批处理桥、实际执行 `accept-full.cmd`），0 失败，2026-12-15 08:46 Asia/Shanghai。本地版本检查只用已安装的 Node，不下载其他版本。Windows 使用 PowerShell 5.1，不要求 PowerShell 7。
- 高清名册用 `docs/evidence/FULLACC01/roster-album-2480x3508.png` 验收。原图 2811769 字节，2480×3508。旧的 `setData` JSON 是 7498122 字节。现在只写入本地 PNG 路径，`setData` 不含 Base64。保存走系统相册。下载期间重复操作不会发出第二次请求。迟到响应、换队和退出页面都会丢掉旧文件。
- 临时文件名改为 `ui.uuid()`。两个独立页面实例共用同一本地目录时，旧页面延迟到达的写入回调只删除自己的文件。新页面的 2480×3508 原图还在。
- `8d931b3` 的 7 项 GitHub CI 于 2026-12-15 08:45 Asia/Shanghai 全部成功。微信开发者工具编译、模拟器点击和真机仍待验收。
- `chevron-left-inverse.svg` 的长度按 `text()` 统一成 LF 后再用 `Buffer.byteLength` 核对 213。原始 SVG 未改。LF 与 CRLF 都通过；改路径或颜色仍被 SHA-256 拦住。`84d30c0` 的 Windows Node 23 作业失败值是 216。`883eeb7` 的同一作业里这项测试通过，整套 `npm run test:wechat` 为 1747 通过、1 跳过、0 失败。跳过的是 `accept-wxnav04-script.test.mjs` 里要求 `pwsh` 的场景；该作业按设计不安装 PowerShell 7。`accept-full.ps1` 场景和 `accept-full.cmd` 实际执行都通过。
- `tsc --project apps/api/tsconfig.json --noEmit` 与 `tsc --project tsconfig.tests.json --noEmit` 通过。
- 隔离库 `scb_test_fullacc`：`roster-season.integration.test.ts` 5 项通过，2026-12-15 01:12 Asia/Shanghai。12 名合成球员使用 12 张不同头像，3 名外援姓名旁只有红色五角星。位置为中文。实际导出 2480×3508 PNG，电话号码没有写进文件。未授权头像仍显示「未授权头像」。图片在 `docs/evidence/FULLACC01/roster-album-2480x3508.png`。
- 同一隔离库在清空后重跑：`fan-media.integration.test.ts` 通过。ffmpeg 生成可播放 MP4，预览和授权原片的 SHA-256 与上传字节一致。旁观者和投稿人预览、下载都是 404。内存存储，没有访问对象存储。
- `roster-album.test.ts` 与 `roster-domain.test.ts` 5 项通过。
- 320、390、430 静态预览已重拍，并增加入队申请、领队工作台、名册页和素材上传。对照 Figma `185:4191`。这些页面截图仍是静态预览。

## 一键入口

Windows 双击 `docs/tasks/accept-full.cmd`。cmd 内嵌完整 PowerShell，不要求同目录另有 ps1。合并后默认读取 `main`；复核未合并分支时传入 `-Branch`。脚本快进到 `D:\Projects\small-city-basketball-full-accept`，不读写 `D:\Projects\small-city-basketball`。

Windows 验收曾因 `FORCE_COLOR` 给 `node -p` 的版本号加颜色而无法转成整数。三个入口现在只接受 `process.stdout.write` 写出的纯数字，并先核对退出码。`fa71649` 把 PowerShell 7 和额外 Node 下载放进了本地 `test:wechat`。现已移出。完整矩阵和「只有 Windows PowerShell 5.1 与 Node 23」的验收在 GitHub Actions 强制执行。`883eeb7` 的 7 项 GitHub CI 于 2026-12-15 07:56 Asia/Shanghai 全部成功。api 与 admin 仍有既有的 Node.js 20 artifact 告警，检查结论是成功。

`f1b6ff4` 的 Windows CI 失败：测试用 Linux shell 冒充 `cli.bat`，Windows 无法写出 `cli.log`。现按操作系统生成测试脚本，并用 `SCB_DEVTOOLS_SEARCH` 把真实安装目录隔开。Windows 测试会实际执行 `accept-full.cmd`。正式脚本不设置该变量。`4af5ded` 的 5 项 GitHub CI 于 2026-12-15 01:44 Asia/Shanghai 全部成功，其中 Windows 作业执行了 `accept-full.cmd`。api 与 admin 的 Node.js 20 artifact 告警是既有运行器提示，检查结论仍是成功。

## 2026-12-16 Windows PowerShell 5.1 标准错误

本机 `npm run test:wechat` 曾为 1815 通过、3 失败、1 跳过。3 个失败都在 `tests/wechat-tools/accept-full-script.test.mjs`。Windows PowerShell 5.1 在 `ErrorActionPreference = Stop` 时把 `git` 的 stderr 收成终止错误，脚本还没执行退出码判断和中文 `Fail`。PowerShell 7 的 `PSNativeCommandUseErrorActionPreference = $false` 覆盖不到 5.1。

`accept-full.ps1`、内嵌的 `accept-full.cmd` 和 `accept-wxnav04.ps1` 现在用 `Receive-Native` 单独接收原生命令的标准输出、错误输出和退出码。进度和引擎警告不再中断脚本。命令退出码不为 0 时仍走原来的中文错误。脚本其余语句继续使用 `Stop`。同一轮本地 `npm run test:wechat` 为 1818 通过、0 失败、1 跳过；跳过项仍是未安装 PowerShell 7 的 `accept-wxnav04` 场景。PowerShell 7 本机未安装，没有验证。尚未提交。

## 未做

- 微信开发者工具编译、模拟器点击、真机：待验收。
- 生产部署、生产 Migration、生产数据、小程序上传或发布：未做。
- `main` 未合并，分支未删除。
