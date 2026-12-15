# 石鼓镇渔网杯 · 手机直播和观众看台

[可编辑总画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=218-4859) · [原版直播页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4264) · [工程方案](MINI_PROGRAM_MULTIPLATFORM_LIVE.md) · [验收记录](../evidence/LIVEUI01/README.md)

参考 [workflow-ui-library](https://github.com/xyq-dev/workflow-ui-library) 当前指向的 [project-playbook](https://github.com/xyq-dev/project-playbook/tree/a4bda0a116ca9c524088953be8cd52942d464d4b) 的 DESIGN.md、界面检查表和项目现有 V4 组件。示意赛事为石鼓镇 32 支自然村代表队，A–H 各四队。村名、分组、场次、比分、费用、平台账号均为合成示例。正式数据来自当前机构的比赛与公开赛程，不预填示例，不改变赛事规则。

## 从比赛到开播

| Figma 节点 | 操作和结果 |
| --- | --- |
| [直播工作台](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=218-4863) | 从授权场次进入。核对球队、时间、球场，选择两个有效账号，填写分钟与元。费用精确到分。录制默认关，开启须单独确认。申请只创建一个会话。 |
| [批准和预检](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=219-5154) | 由另一位负责人批准。采集员确认设备和权限后才可开播。配置关闭、无账号、授权到期或未批准时显示原因。拒绝权限后可进入设置。 |
| [现场监播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=218-4943) | 一个 live-pusher 采集，云端沿用 E01 的权威比分和独立转推。手机只显示本机预览。切镜、静音和精简面板不改变比赛数据。“更多”管理当前会话。暂停、结束分开放置。 |
| [横屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=219-5100) · [单端异常](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=219-5171) | 横放手机，画面与控制区并排。展开平台行，单独核验、撤下、停推或重连。停止结果未知时保留频道占用并核对原操作。已确认停推后再重连，另一平台独立运行，重连后重新核验。 |
| [直播看台](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=219-4876) · [展开账号](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=219-4993) | 底栏「直播」切赛事和小组。点「观看直播」再读公开赛程，展开可选中的公开账号，在对应平台手动搜索。「看比分」进入比赛详情，提醒走现有订阅设置，回放只列已公开媒体。 |

## 视觉和状态

- 主稿 390 × 844，横屏 844 × 390。复用 V4 顶栏、底栏、分段导航、反馈和骨架屏。主间距 16 px，卡片圆角 16 px，正文 14–16 px，操作热区至少 44 × 44 px。使用系统中文字体。窄屏比分独立占位，长名换行，分组横向滚动。
- 浅色工作台和看台使用深蓝 #102A45 与主按钮橙 #C84914。监播用暗底，连接、未知、停止均有文字，结束按钮红色并二次确认。切后台停止本机采集并请求暂停。请求结果不明保留请求编号，刷新核对后再操作。
- 同画布可编辑组件为平台行 218:4877、监播行 218:4955。平台标识 [视频号](liveui01/wechat-channels.svg)、[抖音](liveui01/douyin.svg) 对应小程序 assets/live 下的 PNG。场馆图复用 assets/home/event-court-v4.jpg。监播示意图只在稿件出现，运行时没有视频则明确显示等待或空态。
- 只有已连接且当前权限、主源、转推及账号配置仍有效的人工核验才可公开。未核验只看比分，失效或读取失败收起账号。前台每 20 秒复查，离开页面停止。未接入第三方自动确认、播放器或跨端跳转。正式平台权限、真机表现、推流、外站画面和计费均须另验。
