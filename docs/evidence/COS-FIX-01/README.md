# COS-FIX-01 浏览器证据

这些图来自隔离环境的 Chromium，管理后台以 `VITE_DATA_MODE=api` 连接本机 API。API 使用 `scb_runtime` 和合成账号。连接检测走内存模拟存储，不是真实腾讯云 COS。图中桶名 `synthetic-cosfix-12345` 是测试数据。

| 文件                    | 状态                       |
| ----------------------- | -------------------------- |
| storage-empty.png       | 尚未配置，表单可填写       |
| storage-draft.png       | 草稿已保存，密钥不回显     |
| storage-test.png        | 模拟检测通过               |
| storage-test-failed.png | 模拟检测失败，不能启用     |
| storage-active.png      | 模拟启用后服务确认         |
| storage-no-key.png      | 缺少存储根密钥时的阻断提示 |
| storage-denied.png      | 机构管理员被拒绝           |
| fan-intake.png          | 素材库已保存接收机构       |

首次读取 `GET /v1/platform/storage` 返回 200。页面上的「重新读取状态」可以再次读取。
