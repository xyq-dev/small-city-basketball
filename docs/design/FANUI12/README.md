# FANUI12 · 比赛日归档与素材管理

入口 `/fan-library`。在原有管理工作台内完成找片、整理和批量下载。群众仍从原小程序直接投稿，保留直传 COS、原片审核及授权规则。无需群众选择比赛、球队或补填时间。

## 设计源

[Figma 可编辑稿](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=415-5377) 与原管理端同页，版本 `2436648682603352256`。共 15 块画板、32 个组件和 43 个原型交互。原图为视觉基准，姓名、日期、数量、时长和对阵均为演示数据。

| 场景 | 设计节点 | 操作和去向 |
| --- | --- | --- |
| 找当天视频 | [比赛日归档](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=415-5377) · [待确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=416-6808) | 选择赛事和日期，按球队、场次、投稿人缩小范围。点缩略图预览，勾选多条后下载或加入剪辑包。 |
| 整理 | [管理列表](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=416-5977) · [编辑](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=418-5891) · [移出归档](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=418-6020) | 可编辑展示名、备注、标签，调整比赛日和场次。移出归档进入待确认，仍保留在素材库。 |
| 移入回收站 | [确认抽屉](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=416-5536) · [引用保护](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=418-6065) | 展示数量、大小、每份素材、原因和保留期。有剪辑引用则整批中止。取消不发写请求。 |
| 找回与清理 | [回收站](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=416-6400) · [永久删除](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=418-5846) · [记录](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=418-5977) | 30 天内恢复。提前永久删除仅限单件，二次确认须输入「永久删除」。查看操作人、时间及原因。 |
| 下载与选片 | [下载中心](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=418-5924) | 复用原片授权校验和传输队列。选片工作台保留时间轴、项目、审核和下载记录。 |
| 小屏 | [手机归档](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=421-6027) · [手机管理](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=421-6237) | 纵向预览、横向浏览日期、卡片操作和确认弹窗。 |
| 共用规范 | [组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=413-5377) · [状态和规则](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=421-5846) | 加载、空态、失败重试和登录失效。非管理员沿用原工作台，服务端独立鉴权。 |

## 对照图

| 用户确认的概念图 | 浏览器实装截图 |
| --- | --- |
| ![比赛日基准](approved-archive.webp) | ![比赛日归档](day1586.webp) |
| ![管理基准](approved-manage.webp) | ![选择原因](trash1586.webp) |

[完整管理列表](manage1586.webp) · [390 归档](day390.webp) · [390 删除确认](trash390.webp)

浏览器对照使用本地视频夹具和合成接口，截图来自视觉检查阶段。四宽自动化用例另以可播放的测试视频核验时间推进。截图不代表线上账号、COS 或真实赛事验收。

## 实装细节

- Figma 桌面 1600 × 1000，实装同原图按 1586 × 992 对照。保留 FANUI11 统一侧栏和机构切换，宽屏 224 px。使用已有 SCB UI SC 字体和 Lucide 操作图标，底色 #EFF4FA，白色面板，橙色强调选中和主操作，红色限破坏性操作。桌面内边距 16 px、间隔 12 px，视频区与预览宽度约 59 比 41。
- 同一筛选范围支持跨页勾选，每页 6 项，最多 100 项。「全选本页」只选当前页。更换筛选、切换视图或刷新清空选择，避免跨场次误删。下载仍受原有批次和授权限制。
- 与效果图的差别包括复用已有文字导航、日期卡按真实场次数显示、播放器使用浏览器原生控制条。未提供的拍摄时间显示为空或注明文件时间，不能靠视频内容猜球队。手机端按可用宽度调整列数，确认抽屉改为弹窗。
- [接口](../../API_CONTRACTS.md) · [数据模型](../../DATA_MODEL.md) · [验收与发布步骤](../../handoffs/FANUI12.md)。
