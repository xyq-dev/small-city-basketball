# FULLACC01 · 四个主页面与名册投稿验收

状态：REVIEW。基线 `origin/main` `81bb535189b92bc65e575b0fe5edff0421df0f23`（2026-12-14 23:26 Asia/Shanghai）。工作分支 `cursor/full-acceptance-74f3`。不合并 `main`，不删除分支。

负责人：本次验收。只改本任务的测试、截图、Windows 脚本和本卡。不改 `docs/CURRENT_STATUS.md`、`docs/TASKS.md`。

## 范围

- 首页、赛事、直播、我的四个主页面，宽度 320、390、430。
- 隔离库核对领队邀请、球员申请、审核、头像、外援上限、名册生成与导出，以及图片和视频投稿。
- 角色权限、重复报名、邀请失效、未经授权修改他人资料。
- Windows 一键脚本在合并后从 `main` 同步到独立目录，跑小程序测试，并尝试打开微信开发者工具。复核阶段仍可用 `-Branch` 指定未合并分支。

## 禁止项

生产数据未改。生产 Migration 未执行。未部署。微信小程序未上传、未提审、未发布。未合并 `main`。未删除分支。

Migration `056_roster_season.sql` 已编写。本次只在本机隔离库 `scb_test_fullacc` 随集成测试执行。生产库未执行。

## 待验收

微信开发者工具编译、模拟器点击和真机测试没有在这台 Linux 环境执行。`docs/evidence/FULLACC01/` 里除名册原图以外的 PNG 是原生模板静态预览，不能代替上述三项。

`roster-album-2480x3508.png` 是隔离库实际导出的 2480×3508 名册，不是页面截图。12 张合成头像互不相同，外援只有红色五角星，位置为中文。

领队工作台页面显示中文身份和审核状态，接口里的枚举值保留。名册未生成、只有一页或到达最后一页时，下一页禁用，脚本也不会发出越界请求。

一键入口：`docs/tasks/accept-full.cmd` 已包含完整脚本，双击不依赖旁边的 ps1。合并后默认读取 `main`。说明见 `docs/evidence/FULLACC01/ACCEPTANCE.md` 和 `docs/handoffs/FULLACC01.md`。

`FORCE_COLOR` 不再影响 Node 主版本判断。脚本只接受纯数字版本号。`accept-wxnav04.ps1` 使用同一判断。本地验收使用已安装的 Node 和 Windows PowerShell 5.1，不下载其他 Node，也不要求 PowerShell 7。

2026-12-16：Windows PowerShell 5.1 不再把 `git` 或 `npm` 的 stderr 当成脚本失败。退出码仍决定中文错误。本机全量微信测试 1818 通过、0 失败、1 跳过。PowerShell 7 未安装，未验证。改动尚未提交。

深色返回图标按统一换行后的 213 字节和原 SHA-256 核对。原始 SVG 未改。路径或颜色变化仍会使哈希不同。

`883eeb7` 的 7 项 GitHub CI 于 2026-12-15 07:56 Asia/Shanghai 全部成功。Windows PowerShell 5.1 与 Node 23 的 `npm run test:wechat` 为 1747 通过、1 跳过、0 失败。状态仍是 REVIEW。

高清名册预览不再把整张 Base64 放进 `setData`。页面只绑定微信本地文件路径，文件仍是 2480×3508 原图。`保存当前页` 写入系统相册，并处理授权、拒绝、成功和失败。重新生成、翻页和退出页面时，旧请求不能覆盖当前名册，临时文件会清掉。每次写入用 `ui.uuid()` 生成文件名，退出后重新进入时，旧页面的延迟删除不会删掉新页面的图。

`8d931b3` 的 7 项 GitHub CI 于 2026-12-15 08:45 Asia/Shanghai 全部成功。状态仍是 REVIEW。下一步是微信开发者工具编译、模拟器点击和真机，这三项还没有做。
