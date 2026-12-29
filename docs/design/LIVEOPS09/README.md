# 小城市篮球 · 云端四机位导播工作台

LIVEOPS09　｜　2026-12-28　｜　设计与演练，尚未接入真实云服务或平台

[打开可编辑主画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=691-50739) · [从邀请开始演练](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=691-50739&scaling=scale-down&content-scaling=fixed&starting-point-node-id=691%3A50739) · [选择任一场景](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=696-70942&scaling=scale-down&content-scaling=fixed&starting-point-node-id=696%3A70942) · [手机端](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=693-54736) · [全部画板和跳转](SCREENS.md)

![小城市篮球云端四机位导播台，主机位上屏，左侧篮下预选，第四路等待扫码](cloud-01.webp)

**操作目标**　现场四台手机分别向腾讯云回传，导播在一个网页看四路监看、预选、切换、合成和控制输出。网页只发送导播指令、接收预览和回执，云端把同一个节目送到两个独立目的地。关闭网页后，云任务仍需单独停止。

**当前账号边界**　按本次提供的微信视频号助手截图，视频号认证、粉丝 ≥ 500、动态 ≥ 10、直播 ≥ 3 场均显示未满足。上述只记录该账号截图，满足条件后仍要由平台审核。抖音第三方推流资格未核实。真实模式下，任一已选目标缺少授权或有效配置就阻止统一启动。[15 权限不足](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=694-60616) 可回导播台继续本地演练，或只看模拟流程。界面不代替平台授权，不自动宣告官方开播。

## 走完一场演练

在 Figma 演示中从 01 开始。首次点击右侧 04 机位的「手机扫码接入」，在弹窗按「模拟手机扫码」。二维码仅含演示文本 `SCB-04-DEMO`。跨设备跳转模拟拍摄者、导播和审核人分别操作。点击右下「演练导航」可以跳到指定阶段。

| 阶段 | 在哪里操作 | 应看到的结果 |
| --- | --- | --- |
| 1　[手机接入](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=693-55009) | 01 → 02 → 03 → 04 → 05 → 07 → 06。扫码后允许相机，本地横屏试拍并发送申请，导播比对场次、04 号机位和六位核对码，批准后回传。 | 默认关麦。试拍只在本机可见，审核通过才上行。通过审核不会自动上屏。 |
| 2　[腾讯云中转](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=693-55987) | 06 点「查看云端链路」。08 查看 TRTC 房间、四路分辨率、上行码率和延迟，回到 09 或直接预选 04。 | 3/4 变为 4/4，云端继续输出 01。网络数字为示例。 |
| 3　[网页切换](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=691-51628) | 09 点 04 进入 10，确认左侧绿色 PVW 后按「切换 CUT」或「淡入淡出 0.5 s」进入 11。 | 预选期间右侧红色 PGM 仍为 01。切换获云端确认后 PGM 变为 04。09 也可切 02，或选 03 后切换。 |
| 4　[云端合成](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=694-59624) | 11 点下方「云端合成」，在 12 核对比分、角标及解说与现场声，点「应用合成并播放角标」到 13。 | 记分台提供比分和时钟。角标在左上，比分在下方。两平台共用一路成片。示例广告不计真实曝光。 |
| 5　[双平台输出](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=694-60120) | 13 点「统一推流」或「渠道设置」。14 核对抖音、微信视频号，16 独立审批，17 核对后确认，18 等待首帧，19 分别核对平台。 | 20 或 21 表示只确认一路。两路均确认后才到 22。点「切换」可在 22 与 23 之间切换 04 和 01，无需重新开播。 |
| 结束　[停止推流](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=695-61216) | 22 或 23 点右上「停止推流」，先在两个官方端结束直播并逐路确认。到 52 再点「确认停止推流」。 | 28 等待云端回执。29 显示两路停止及合成结束。超时进入 47，查询原任务，不能提前显示结束。 |

### 从试拍到合成

| [邀请](cloud-02.webp) | [手机试拍](cloud-04.webp) | [导播审核](cloud-07.webp) |
| --- | --- | --- |
| ![04 机位邀请](cloud-02.webp) | <img src="cloud-04.webp" width="140" alt="手机后置相机预览" /> | ![接入核对](cloud-07.webp) |
| [四路链路](cloud-08.webp) | [切换前](cloud-10.webp) | [合成预览](cloud-12.webp) |
| ![四路中转](cloud-08.webp) | ![04 待切，01 在播](cloud-10.webp) | ![云端图层](cloud-12.webp) |

### 统一推流和关播

| [输出设置](cloud-14.webp) | [权限拦截](cloud-15.webp) | [启动检查](cloud-17.webp) |
| --- | --- | --- |
| ![分别核对目标](cloud-14.webp) | ![缺少推流权限](cloud-15.webp) | ![启动前检查](cloud-17.webp) |
| [逐路核对](cloud-19.webp) | [双路运行](cloud-22.webp) | [停止确认](cloud-52.webp) |
| ![收流后人工确认](cloud-19.webp) | ![主节目同步输出](cloud-22.webp) | ![关播后停云端任务](cloud-52.webp) |

## 运行与异常规则

以下是待实现的产品约束。当前交付只含设计，不对线上系统、云资源或账号做任何改动。

- **机位与导播分权**　邀请只绑定本场单个机位，短期、一次有效。刷新、撤销或消费后旧码失效。手机只能回传本机，不能选切、获取平台凭据或控制其他机位。网页重开先恢复场次和云端状态。
- **云端以回执为准**　选切只改变视频源，比分、主混音和广告保持同步。切换或合成处理中禁止重复提交，核对原命令版本和实际生效机位后才更新节目指示。主机位不健康时不得盲切。演练采用 1080p、30 fps、H.264，接入参数仍需真机和云端验证。
- **平台独立核验**　逐个确认账号、官方推流许可、地址和密钥。仅允许已验证的精确域名及端口。演示中 RTMPS 443 与 RTMP 1935 用于展示两类传输，实际按平台本场下发地址配置。优先 RTMPS，明文 RTMP 需明确提示并确认，禁止自动降级。凭据仅由授权服务端使用，前端、日志、截图和交接资料均不回显。
- **审批与费用**　场次、目标、时长和预算一起核验。申请人不可自审，审批人不能启动自己批准的任务。变更授权目标后重新审批。120 分钟和 60 元为原型上限示例，不代表报价或已批准的真实预算。
- **平台状态独立**　统一推流只向两个已授权目的地送同一 PGM。云端首帧、平台收流、官方开播、观众检查分别记录。去各自官方端按要求确认开播，再从观众端确认画面和声音。撤销核对只撤回现场确认记录。停止时先处理官方端，再回工作台停分发和合成，核对任务和费用。
- **故障分路处理**　不确定的启动、合成或停流结果必须查询原任务。已知仅一路中断时仅恢复该路。界面需保留异常和人工处置入口，禁止把「网络失败」等同「云端已停止」。

| 演练场景 | 操作路径 | 验收重点 |
| --- | --- | --- |
| 邀请失效、相机拒绝、导播拒绝 | 02 → 30 → 43 → 02，03 → 31 → 03，07 → 44 → 43 | 旧码不可复用，拒绝不产生上行，离开手机只释放该机位。 |
| [节目机位掉线](cloud-24.webp) | 22 → 49 → 24 → 32 → 23 | 04 掉线后仅在 01 健康时回主机位。04 恢复后不上屏，需导播再次确认切换。 |
| [视频号单路中断](cloud-25.webp) | 23 → 50 → 25 → 48 → 51 → 23 | 抖音保持原任务。视频号重连后单独核对观众端。 |
| 合成、启动、停止回执未知 | 12 → 37，17 → 26，52 → 47 | 保留上一个有效节目，查原操作，防止重复创建、重复计费或误报成功。 |
| [关播核对](cloud-27.webp) | 27 → 45 或 46，38 → 53 或 54，之后进入 52 → 28 → [29](cloud-29.webp) | 两平台均已结束才允许最终提交。关浏览器或仅确认一路都不算停流。 |
| [其他场景](cloud-33.webp) | 33 → 36、42、31、32 等 | 无导播权限只读，空场提供接入引导。故障演练与正式操作隔离。 |

## 设计与实现交接

[03.08 分区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=689-47856) · [原生组件区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=689-47857) · [按画板找节点](SCREENS.md) · [交互数据](prototype.json) · [验收说明](../../handoffs/LIVEOPS09.md)

- **页面**　原文件「小城市篮球 · 主画布」的「03 赛事管理」。46 个网页状态采用 1586 × 992，8 个手机状态采用 390 × 844。固定尺寸供设计复核。小屏先保证双监看、选切和四路机位可见，调音、合成和输出可向下排列。手机入口为竖版操作页，摄像建议横握。
- **空间**　网页左右外边距约 12 px，主监看区从 y=133 开始，预选在左、转场在中、节目在右。机位区从 y=473 开始，底部控制区从 y=710 开始。间距采用 4、8、12、16、24、32 px，常用圆角 8、12 px。
- **文字与颜色**　Noto Sans SC Medium、Bold、Black 搭配 Roboto Condensed Bold 数字。背景 `#07111D`，面板 `#111F2F`，主文字 `#F5F8FF`，预选绿 `#4EE6A2`，节目红 `#FF575B`，切换橙 `#FF842D`。文字标签同时提示状态。
- **复用**　[顶部栏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=690-47869)、[切换键](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=690-47963)、[04 预选](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=690-48231)、[04 节目](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=690-48237)、[比分条](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=641-39009)、[云端合成](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=690-48373)、[输出渠道](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=690-48443)、[手机试拍](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=693-54726)。替换素材应在机位主组件里改图像填充。预览截图仅用于文档比对。
- **原型范围**　以 04 接入、选切和同一节目分发为主线，补充 02 和 03 切换。演练采用固定场景，切换角色或进入其他示例会载入预设数据。音量、赛事选择、真实记分、平台登录、扫码取流等未绑定业务。1.6 秒启动和 1.8 秒停止是演示等待时间。主画板沿用已确认布局，以项目内比赛素材和字形重建，取景裁切有差别，增加演练导航和停流禁用态。
- **现有实现边界**　此前的 [开播控制设计 #127](https://github.com/xyq-dev/small-city-basketball/pull/127) 和 [RTMP/RTMPS 分支 #129](https://github.com/xyq-dev/small-city-basketball/pull/129) 保持独立。网页合成与云端合成的执行位置不同。上线前仍需单独开发、核实云端合成与分发能力、账号权限、预算、并发与延迟，做真机、真实平台及停流回收联调。
