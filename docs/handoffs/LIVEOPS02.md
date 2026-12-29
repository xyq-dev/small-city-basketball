# LIVEOPS02 · 四机位与手机接入验收

2026-12-27　·　[主画布 03.05](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19621)　·　[设计、预览与操作步骤](../design/LIVEOPS02/README.md)　·　[任务边界](../tasks/LIVEOPS02.md)

## 交付核对

| 检查 | 结果 |
| --- | --- |
| 文件与版本 | 沿用 Small City Basketball / 小城市篮球 · 主画布。Figma 保存版本 `2437653112797141310`。新增分区未覆盖 03.03 和 03.04。 |
| 图层 | 38 张业务画板，另有操作路线和扫码说明。新建 35 个本地组件，复用既有比分、角标、开关、品牌、平台标志和颜色变量。01 主屏含 64 个文本节点与 43 个实例，含嵌套层。 |
| 布局 | 回读 38 张画板的尺寸、文本和边界。Noto Sans SC 与 Roboto Condensed 均符合预期。未检出画板碰撞、可见文字出界、文字被直接父容器裁切或未完成占位符。 |
| 外观 | 对照确认图查看主屏、四源缩略图、混音、广告和双平台状态。抽查扫码、申请、权限、试拍、直播与退出截图。四张照片分别裁切，部分相机构图、图标和字体与效果图有小幅差异。手机演示控件只用于原型。 |
| 交互 | 读取 157 条点击连接，含 1 条说明卡入口。按图遍历，38 张画板均可从 01 到达。已确认预选保持节目、直接切换及渐变交换源、回全场以 01 为节目。原分区 53 条连线回读结果与操作前一致。 |
| 二维码 | 对 Figma 导出的 08 PNG 以及仓库 WebP 分别解码，均为 [手机首屏原型](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19649&starting-point-node-id=565%3A19649&scaling=scale-down)。未在真实手机扫码或验证跨端在线同步。 |
| Git 与权限 | 仅文档分支 `docs/liveops02-four-camera`。GitHub API 校验基线。未合并、未改业务代码、未打包、未部署。未编写或执行 Migration。 |

## 路径检查

下列路径已用回读的原型连接检查相邻跳转。画板编号用于对照 Figma，不代表生产状态码。

- 已占用换机　01 → 07 → 08 → 13 → 14 → 17 → 21 → 22 → 09 → 23 → 01 → 02 → 01
- 解绑后发码及断线恢复　01 → 07 → 31 → 12 → 29 → 13 → 14 → 17 → 21 → 22 → 30 → 23 → 24 → 25 → 11 → 25 → 27 → 23
- 拒绝权限后重试　13 → 14 → 15 → 14
- 失效重扫　08 → 10 → 16 → 13
- 导播拒绝　09 → 18 → 13
- 占用保护　07 → 20 → 13
- 直播中申请退出　24 → 28 → 26 → 19 → 13
- 空位关闭后重新进入　12 → 38 → 29 → 30
- 跨手机切换与回全场　01 → 05 → 06 → 37 → 35 → 03

## 画板索引

| 可编辑画板 | 尺寸 | 点击可达的画板 |
| --- | --- | --- |
| [01  预选左侧篮下 · 全场直播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19625) | 1586 × 992 | 02、03、05、07、广告排期、曝光统计 |
| [02  左侧篮下直播 · 可回全场](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19631) | 1586 × 992 | 01、32、33、广告排期、曝光统计 |
| [03  预选右侧篮下](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19627) | 1586 × 992 | 04、01、05、广告排期、曝光统计 |
| [04  右侧篮下直播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19633) | 1586 × 992 | 03、34、35、广告排期、曝光统计 |
| [05  预选场边特写](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19629) | 1586 × 992 | 06、01、03、广告排期、曝光统计 |
| [06  场边特写直播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19635) | 1586 × 992 | 05、36、37、广告排期、曝光统计 |
| [07  手机接入 · 分配与换机](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19637) | 1586 × 992 | 01、31、08、20 |
| [08  为 02 发码 · 保留原机](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19639) | 1586 × 992 | 07、13、10、09 |
| [09  收到新画面 · 核验并接入](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19641) | 1586 × 992 | 07、18、23 |
| [10  二维码已失效](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19643) | 1586 × 992 | 07、08、16 |
| [11  信号中断 · 已回全场](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19645) | 1586 × 992 | 25、12 |
| [12  02 空位 · 首次加入](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19647) | 1586 × 992 | 38、29 |
| [13  扫码后核对场次](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19649) | 390 × 844 | 14、19 |
| [14  摄像头权限](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19651) | 390 × 844 | 15、17、13 |
| [15  未授权 · 重试](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19653) | 390 × 844 | 14、13 |
| [16  已失效 · 重扫](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19655) | 390 × 844 | 13、19 |
| [17  准备横屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19657) | 390 × 844 | 21、13 |
| [18  导播未接入](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19659) | 390 × 844 | 13、19 |
| [19  已停止推送](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19661) | 390 × 844 | 13 |
| [20  机位已占用](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19663) | 390 × 844 | 13、19 |
| [21  横屏试拍 · 仅本机](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19665) | 844 × 390 | 17、22 |
| [22  等待导播核对](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19667) | 844 × 390 | 19、09、30 |
| [23  已接入 · 预选](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19669) | 844 × 390 | 26、24、01 |
| [24  节目中](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19671) | 844 × 390 | 28、25、02 |
| [25  网络中断](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19673) | 844 × 390 | 19、27、11 |
| [26  停止推送确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19675) | 844 × 390 | 19、23 |
| [27  已恢复 · 待命](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19677) | 844 × 390 | 26、23 |
| [28  回全场后退出](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19679) | 844 × 390 | 19、26、24 |
| [29  空位扫码 · 无信号](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19681) | 1586 × 992 | 12、13、30 |
| [30  新设备 · 首次接入核验](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19683) | 1586 × 992 | 12、18、23 |
| [31  解绑确认 · 保留节目](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19685) | 1586 × 992 | 07、12 |
| [32  直播 02 · 预选 03](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=570-21926) | 1586 × 992 | 34、01、02、33、广告排期、曝光统计 |
| [33  直播 02 · 预选 04](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=570-22250) | 1586 × 992 | 36、01、02、32、广告排期、曝光统计 |
| [34  直播 03 · 预选 02](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=570-22561) | 1586 × 992 | 32、03、04、35、广告排期、曝光统计 |
| [35  直播 03 · 预选 04](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=570-22872) | 1586 × 992 | 37、03、04、34、广告排期、曝光统计 |
| [36  直播 04 · 预选 02](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=570-23194) | 1586 × 992 | 33、05、06、37、广告排期、曝光统计 |
| [37  直播 04 · 预选 03](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=570-23492) | 1586 × 992 | 35、05、06、36、广告排期、曝光统计 |
| [38  02 已释放 · 可重新发码](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=572-26362) | 1586 × 992 | 12、29 |

## 交接边界

原型用左侧篮下 02 演示配对，从 01 的「手机接入」进入。手机 22 可选择空位核对或更换核对。导播确认跳到手机 23 以演示接入反馈，由「演示 · 查看导播台」返回电脑。广告入口进入 LIVEOPS01 独立样例，原型不共享真实会话。音量、录像、快捷键、结束直播等未模拟系统调用。

下阶段先由媒体接入负责人确定采集端与控制端协议，验证一台摄像机加三部手机的时间戳、音画对齐、掉线回退和轮换设备。需另测平台推流许可、并发授权、消息乱序、跨机构隔离及两小时稳定性。未运行应用 CI、设备联调、真实登录、扫码推流或直播测试。
