# LIVEUI03 · 小程序直播菜单

观众从底栏「直播」进入 `pages/watch/index?mode=live`。首屏先回答三件事，哪场正在打、去哪里看、下一场何时开始。主办方的双平台工作台仍从比赛管理进入。

| 确认效果图 | Figma 主屏 | 小程序模板预览 |
| --- | --- | --- |
| ![用户确认效果图](approved.webp) | ![390 宽设计](figma.webp) | ![390 宽预览](live-390.webp) |

[全部画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=449-8242) · [20 个组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=449-8249) · [开发标注](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=454-9474)

## 交互与状态

| 可编辑画板 | 用户操作与结果 |
| --- | --- |
| [直播主屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=450-8296) | 城市入口沿用地区选择。点赛事名切换公开赛事，点小组选择分组。首页「看直播」带赛事及比赛公开编号进入本页并复核平台。「看比分」直达比赛详情。 |
| [筛选](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=452-8564) | 日期按北京时间，球队按公开队伍标识匹配。重置后点确定才应用。关闭保留原选择。日期、球队、小组共同作用于直播、预告与视频。 |
| [平台选择](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=452-8757) | 「观看直播」重新查询公开平台。列出微信视频号、抖音中核验有效的账号和时间。「复制」再次查询本场，成功后复制账号，观众在对应平台搜索观看。只提供账号时不拼接跳转地址。 |
| [仅比分](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=452-8969) | 进行中的比赛没有核验账号时，只显示看比分。秒钟来自公开计时快照，暂停停止倒计时，缺字段隐藏计时。已撤销、取消、弃权均不能打开平台。 |
| [预约单场](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=453-9219) | 预告首屏两场，更多每次追加六场。点对阵看比赛，全部赛程进入当届赛程。点预约，确认后调用手机日历。正常提前十分钟提醒，临近开场改为开场提醒。待开赛但时间已过时禁用预约。 |
| [回放与集锦](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=453-9050) | 切换比赛回放或精彩集锦。点卡片进入该场视频页，重新核对公开媒体和标记。片段按返回起点播放，已知终点时暂停一次。失效时提示重新选择，不自动播放其他视频。 |
| [空内容](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=453-9394) | 读取完成后才展示空态。可回公开赛事、切换地区或修改筛选。无预告、无回放时分别收起对应区域。 |
| [读取失败](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=453-9483) | 首次读取使用骨架屏。读取失败提供重试，刷新失败提示比分可能过期，停止计时并移除平台与视频。赛事撤销时清空内容。 |

## 还原与适配

以 390 × 844 为基准，背景 `#F3F6FA`，主按钮 `#FA5F1B`。卡片左右各 8 px，比分卡 374 × 234 px，圆角 16 px。主客图标 64 px，窄屏 52 px。比分数字使用 Barlow Condensed 黑体斜体子集，窄屏及三位比分缩小。中文跟随系统字体。主操作和预约点击区至少 44 px。原生导航胶囊、状态栏、日历确认和底部安全区由微信与系统绘制。

- 主屏对照为 [320](live-320.webp)、[390](live-390.webp)、[430](live-430.webp) 三种宽度。预告时间保持一行，长队名可换行。底栏沿用 64 px 加安全区，预览最少留 12 px。
- 其他预览包括[筛选](filter-390.webp)、[观赛平台](channels-390.webp)、[仅比分](score-390.webp)、[精彩集锦](clips-390.webp)和[空状态](empty-390.webp)。
- 对照图使用合成赛况。虎、鹰为主客方示意图标，照片为本地封面插图。公开数据没有提供实际队徽、视频封面和整场时长。整场卡右下角显示视频标题，有起止标记的集锦显示时长。图片、图标及字体授权见 [live03](../../../apps/wechat/assets/live03/)。
- 预览来自仓库实际 WXML/WXSS 和 Chromium 兼容层。微信胶囊及底部手势条的外观、系统字体字宽和系统授权框与设计预览有差异。日历、视频原生控件及外部平台未作真机验收。

## 数据、权限和刷新

- [直播控制器](../../../apps/wechat/pages/watch/index.js)以游客身份读公开目录。默认在进行中赛事中每次并行读取两届，最多六届，优先选择有核验账号的比赛。没有合适场次时尝试预告和历史，其他赛事可手选。前台每 20 秒更新选中赛事，切换或退出废弃旧响应。
- [公开赛程](../../../apps/api/src/standings-service.ts)仅为 `view=live` 扩展可选字段。正常 LIVE 场次返回公开时钟、服务器时间、规则节数以及可用的公开平台。正常 FINAL 场次仅增加 `hasPublicVideo` 提示。普通赛程和数据库结构保持原样。
- [回放列表](../../../apps/wechat/pages/watch/live-media.js)按每批三场复核已发布 MP4，兼容缺少视频提示的旧接口。仅接受对应赛事、比赛和媒体编号的公开路径。前台超过一分钟重新读取首批，点击时比赛详情再查。仅传公开编号，不接收外部播放地址或用户指定的时间偏移。
- [手机日历](../../../apps/wechat/pages/watch/reservations.js)在用户确认并写入成功后才记录「已预约」。本机仅保留公开场次键和时间，不读取日历、不创建后台订阅。再次点击可清除本机标记。改期需重新预约，删除日历事件由用户在手机日历完成。拒绝、取消、不支持或隐私权限未开放均明确反馈。

[任务记录](../../tasks/LIVEUI03.md) · [测试及边界](../../handoffs/LIVEUI03.md)
