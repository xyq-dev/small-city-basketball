# FULLACC01 交接

日期：2026-12-15 01:02 Asia/Shanghai。基线 `81bb535189b92bc65e575b0fe5edff0421df0f23`。分支 `cursor/full-acceptance-74f3`。状态 REVIEW。未合并，未删除分支。

## 已核对

- 首页和直播比分板在按钮禁用时仍使用 `#111827`。静态预览里正常状态和 `uiPreview` 禁用状态的计算背景都是 `rgb(17, 24, 39)`，比分是白色。四项底栏保留。
- `npm run test:wechat`：1743 通过，1 项跳过（Windows 批处理桥），0 失败。包含比分板测试和 `accept-full-script.test.mjs`。
- `tsc --project apps/api/tsconfig.json --noEmit` 与 `tsc --project tsconfig.tests.json --noEmit` 通过。
- 隔离库 `scb_test_fullacc`：`roster-season.integration.test.ts` 5 项通过。新增 12 名合成球员、3 名外援，实际导出 2480×3508 PNG，电话号码没有写进文件。图片在 `docs/evidence/FULLACC01/roster-album-2480x3508.png`。
- 同一隔离库在清空后重跑：`fan-media.integration.test.ts` 通过。ffmpeg 生成可播放 MP4，预览和授权原片的 SHA-256 与上传字节一致。旁观者和投稿人预览、下载都是 404。内存存储，没有访问对象存储。
- `roster-album.test.ts` 与 `roster-domain.test.ts` 5 项通过。
- 320、390、430 静态预览已重拍，并增加入队申请、领队工作台、名册页和素材上传。对照 Figma `185:4191`。这些页面截图仍是静态预览。

## 一键入口

Windows 双击 `docs/tasks/accept-full.cmd`。cmd 内嵌完整 PowerShell，不要求同目录另有 ps1。合并后默认读取 `main`；复核未合并分支时传入 `-Branch`。脚本快进到 `D:\Projects\small-city-basketball-full-accept`，不读写 `D:\Projects\small-city-basketball`。Windows CI 解析该脚本，并运行 `tests/wechat-tools/accept-full-script.test.mjs`。

## 未做

- 微信开发者工具编译、模拟器点击、真机：待验收。
- 生产部署、生产 Migration、生产数据、小程序上传或发布：未做。
- `main` 未合并，分支未删除。
