# WXNAV04 本地交接

工作区起点为干净的 main `16d6e3010e41a4326d1935a7366f32c4d9fc1920`，任务分支 `cursor/ps-r2-redesign-74f3`。改动前 npm run test:wechat 通过 1711 项，跳过 Windows 专用测试一项。未部署，未改生产数据。

修改后 npm run test:wechat 共 1715 项，1714 通过，1 项 Windows 专用测试跳过。已核对变更文件格式、git diff --check，以及 320、390、430 宽度下每种 7 个原生模板静态预览。直播使用公开赛事目录和既有比分，没有接入新的视频流服务。登录后在「我的」进入「我的球队」，首页「全部 8 项服务」可进入同城服务和我的球队。

在实际开发机检查本地分支和未提交修改，先检查补丁能否无冲突应用。应用后执行 npm run test:wechat 并在微信开发者工具核对四栏切换、空列表和二级页返回。尚未进行微信开发者工具或真机验收。

## 2026-12-14 07:10 北京时间，云端静态复核

工作区干净，HEAD `a95a273d84474ad35a014a6f904b3d2ce9184ed0`。本轮没有改 WXML、WXSS、JS 或 JSON。`npm run test:wechat` 1715 项，1714 通过，1 项 Windows CLI 测试跳过。`app.json` 登记 77 个页面，对应 js、wxml、json、wxss 都在，组件路径可解析。底栏只出现在首页、赛事页和我的；直播与赛事共用 `/pages/watch/index?mode=live`，选中项为直播。同城、球队、图片视频和上传素材仍从原入口进入，页头带返回。工作人员开播仍只从机构比赛进入。

320、390、430 的静态兼容预览已截图。这是 WXML/WXSS 转成 HTML 后的布局，不是微信模拟器，也不是真机。开发者工具编译和真机仍未做。

Windows 双击 `docs/tasks/accept-wxnav04.cmd`。脚本用 UTF-8 BOM，避免 Windows PowerShell 5.1 把中文读乱。验收目录直接读取 GitHub `refs/pull/72/head`，检出的 SHA 必须与该 PR HEAD 相同。原先从本地目录克隆、导致 origin 指向磁盘路径的做法已去掉。`D:\Projects\small-city-basketball` 不会被 git 读取或改写。验收目录有未提交修改，或含有不能快进的本地提交时，脚本停下且不覆盖。通过后运行 `npm run test:wechat`，再打开微信开发者工具导入 `apps\wechat`。PowerShell 7.4.7 已用本地远端核对首次拉取、重复执行、PR 不存在、未提交修改、不能快进，以及把错误的本地 origin 改回 GitHub。另一次直接读取 GitHub `refs/pull/72/head` 的检出 SHA 与当时的 PR HEAD 相同。开发目录里的未提交文件保持原样。

2026-12-14 13:00 北京时间：Windows 验收卡在组件越界测试的 `EPERM: operation not permitted, symlink`。测试文件改为能创建符号链接时仍使用真实链接；仅 EPERM 时用 `t.mock.method` 模拟 `fs.realpathSync` 返回项目外路径，并在结束时恢复。WXML、WXSS、JS 三种越界检查都保留。未改业务代码、预览实现、验收脚本或开发目录。云端 `npm run test:wechat` 为 1719 项，1718 通过，0 失败，1 项 Windows CLI 跳过；真实符号链接和模拟 EPERM 都已执行。
