# FULLACC01 交接

日期：2026-12-15 Asia/Shanghai。基线 `81bb535189b92bc65e575b0fe5edff0421df0f23`。分支 `cursor/full-acceptance-74f3`。状态 REVIEW。未合并，未删除分支。

## 已核对

- `npm run test:wechat`：1742 通过，1 项跳过（Windows 批处理桥），0 失败。包含新增的 `accept-full-script.test.mjs`。
- 隔离库 `scb_test_fullacc`：`roster-season.integration.test.ts` 4 项通过。覆盖邀请、审核、外援上限、重复占座、拒绝后再提交、相册授权、锁定导出、旧下载失效、领队授权停用后的旧邀请。
- 同一隔离库：`fan-media.integration.test.ts` 通过。投稿人上传合成 JPEG 和 MP4，完成后为待审核；主办方通过图片；同一文件再次投稿被判重复；重复的客户端素材编号不新增行；旁观者和投稿人审核返回 404；旁观者不能改别人的分段；内容不符返回 422。内存存储，没有访问对象存储。
- `fan-media-domain.test.ts` 4 项通过。
- `apps/api` 与 `tsconfig.tests.json` 的类型检查在提交前执行，结果写入验收记录。
- 320、390、430 静态预览在 `docs/evidence/FULLACC01/`。对照 Figma `185:4192`、`185:4222`、`185:4259`、`185:4289`。没有发现需要改产品代码的错位。差异写在验收记录里。

## 一键入口

Windows 双击 `docs/tasks/accept-full.cmd`。脚本把 `cursor/full-acceptance-74f3` 快进到 `D:\Projects\small-city-basketball-full-accept`，不读写 `D:\Projects\small-city-basketball`。有锁文件时执行 `npm ci`，然后 `npm run test:wechat`。找到 `cli.bat` 就打开 `apps\wechat`。找不到时打印「请在开发者工具中导入：」和该目录，退出码 2。

## 未做

- 微信开发者工具编译、模拟器点击、真机：待验收。
- 生产部署、生产 Migration、生产数据、小程序上传或发布：未做。
- `main` 未合并，分支未删除。
