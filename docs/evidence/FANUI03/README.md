# FANUI03 验收

## 隔离数据库

本地隔离库是 PostgreSQL 18.7（Ubuntu 18.7-1.pgdg24.04+5），库名 `scb_test_application`。项目 CI 使用 PostgreSQL 18.6。不是生产库。

`apps/api/test/fan-direct-upload.integration.test.ts` 覆盖：

- 接收机构没有任何赛事。
- 未配置接收机构时直传限制接口返回 409。
- 多机构下机构负责人不能自行指定接收机构；平台操作员可以。
- 普通用户不填赛事和拍摄信息，上传照片。同名不同内容各留一份。
- 相同客户端文件编号不重复创建。
- 超过图片上限和文件头不符返回 422，不显示成功。
- 校验抛错时接口失败，素材不进库；模拟存储允许完成后重试并成功。
- 存储拒绝写入时返回 503，状态保持上传中。
- 我的投稿能看到自己的记录。无会话 401。旁观者和另一机构不能读取。
- 预览和宣传下载的 SHA-256 与原文件一致。没有商业授权时商业下载 403。
- 宣传剪辑包只收已授权并入库的文件。
- 对象键包含 `direct/机构/年/月/日/素材编号`。`captured_at` 为空。
- `DIRECT` 行不能写入公开赛事标识。
- 再次执行迁移没有新的应用记录。`064_fan_direct_upload.sql` 在 `schema_migrations`。
- 同一隔离库做过 `pg_dump` / `pg_restore` 到临时库 `scb_test_fanui03_restore`，恢复后仍有 064 和 `DIRECT` 行，随后删除该临时库。这不是生产备份。

既有 `fan-media.integration.test.ts` 的赛事投稿仍通过。存储是 `MemoryFanStore`，不是腾讯云。

## 小程序逻辑

`apps/wechat/test/fan-upload.test.cjs` 确认不带参数打开时不拉赛事目录，提交体里的赛事和比赛为空。带赛事参数的旧流程仍要求选择比赛。

## 界面

下面的 PNG 是本机 Chromium 按设计尺寸打开静态预览页的截图，用来对照文字、按钮和宽度。它们不是微信开发者工具，也不是真机，更不是已经连上 API 的后台会话。

| 视口      | 文件                             |
| --------- | -------------------------------- |
| 320×568   | [mini-320.png](mini-320.png)     |
| 390×844   | [mini-390.png](mini-390.png)     |
| 430×932   | [mini-430.png](mini-430.png)     |
| 1366×768  | [admin-1366.png](admin-1366.png) |
| 1440×900  | [admin-1440.png](admin-1440.png) |
| 1920×1080 | [admin-1920.png](admin-1920.png) |

预览页源码是 [preview.html](preview.html)。
