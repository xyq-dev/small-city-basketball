# FANUI03 设计

文件仍是 [小城市篮球](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/)。没有新建文件，也没有删除原有页面。图层是可编辑的文字、卡片和按钮，不是整张效果图。

视觉沿用上传页：藏青色 `#142b44`，橙色按钮 `#e65b22`，成功绿 `#008b7b`，背景 `#f3f6fa`，正文 Noto Sans SC。

原上传页 [268-6268](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=268-6268) 和拍摄信息 [276-6247](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=276-6247) 保留，给赛事入口使用。首页直传不再展示选赛事、拍摄时间和必填资料。

## 小程序 · 页面 `01 · 用户端 390×844`

区域 [FANUI03 · 首页直传](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4654)。

| 状态                 | 节点                                                                              |
| -------------------- | --------------------------------------------------------------------------------- |
| 空状态 390×844       | [320-4563](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4563) |
| 空状态 320×568       | [320-4571](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4571) |
| 空状态 430×932       | [320-4579](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4579) |
| 选择照片及视频       | [320-4587](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4587) |
| 已选择多份素材       | [320-4599](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4599) |
| 上传进度             | [320-4608](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4608) |
| 部分上传失败         | [320-4615](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4615) |
| 上传成功回执         | [320-4623](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4623) |
| 我的投稿             | [320-4634](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4634) |
| 登录失效             | [320-4640](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4640) |
| 网络异常及存储不可用 | [320-4647](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4647) |

主按钮文案是「选照片或视频」「上传 2 份」「重新上传」「查看我的投稿」「回首页」。成功回执上的时间示例是 `2026-12-18 20:16:08`，表示上传完成时间。

## 后台 · 页面 `02 · 管理端 1440×900`

区域 [FANUI03 · 后台素材库](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5181)。

| 状态                | 节点                                                                              |
| ------------------- | --------------------------------------------------------------------------------- |
| 独立素材库 1440×900 | [320-4992](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-4992) |
| 1366×768            | [320-5009](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5009) |
| 1920×1080           | [320-5025](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5025) |
| 素材列表            | [320-5041](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5041) |
| 图片预览            | [320-5057](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5057) |
| 视频播放            | [320-5074](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5074) |
| 素材详情            | [320-5089](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5089) |
| 素材审核            | [320-5106](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5106) |
| 批量操作            | [320-5123](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5123) |
| 素材筛选            | [320-5137](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5137) |
| 下载及剪辑包        | [320-5151](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5151) |
| COS 配置及存储状态  | [320-5165](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=320-5165) |

导航增加一级「素材库」。分栏是首页直传、赛事投稿、全部素材、剪辑包、使用授权。列表按上传时间从新到旧。
