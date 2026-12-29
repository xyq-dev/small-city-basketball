# 四机位直播导播工作台与手机接入

**LIVEOPS02　·　v1.0　·　2026-12-27　·　设计交付**

[编辑导播台](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19625)　·　[演示导播切换](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19625&starting-point-node-id=565%3A19625&scaling=scale-down)　·　[电脑发码](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19639&starting-point-node-id=565%3A19639&scaling=scale-down)　·　[手机扫码后的首屏](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19649&starting-point-node-id=565%3A19649&scaling=scale-down)　·　[全部画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19621)　·　[组件与素材](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19622)

![导播台正在播出 01 全场，左侧预选 02 篮下](console.webp)

从比赛日选定一场比赛，核对赛事、场地、球队和账号后打开导播台。图中是石鼓镇第三届“小城市·渔网杯”篮球赛的合成示例。比分、设备、广告和平台状态均为演示。二维码只打开 Figma 原型，沿用文件访问权限。**原型不调用摄像头、不连接真实设备、不推流**。带“演示”的按钮用于跨屏模拟另一端操作，开发时换成真实事件。

## 现场如何切镜头

| 机位 | 来源与位置 | 导播操作 |
| --- | --- | --- |
| 01 全场 | 摄像机经 HDMI 采集卡接入现场主机 | 主镜头与兜底画面。开赛前先检查左右底角、两侧篮筐和主音轨。 |
| 02 左侧篮下 | 手机 A，后置摄像头横拍 | 左篮进攻时点选。换机以 02 为例。 |
| 03 右侧篮下 | 手机 B，后置摄像头横拍 | 对面快攻时提前看构图。左右以导播面对球场的视角为准。 |
| 04 场边特写 | 手机 C，机动拍摄 | 暂停、换人或庆祝时切入。 |

1. 点击下方机位，左窗 **预选 PVW** 与绿框同步变化，右窗 **直播中 PGM** 保持原画面。点击当前节目源不重复发切换指令。
2. 预选后点 **切换** 直接切入，或点 **淡入淡出** 做 0.5 秒转场。以节目输出确认作为红框变化依据，原节目转入预选。超时保留最后确认状态并提示核对，禁止连续重试。
3. 点 **回全场** 优先切回健康的 01。主机异常时禁用此指令，提示选择可用备机或应急场景。不能仅凭指令发送就宣称切换成功。
4. 试用路径为 [01 正播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19625) → 点 04 → 切换 → 点 03 → 淡入淡出 → 回全场。画板覆盖 4 × 3 种不同的直播和预选组合。

手机源默认静音。现场声和解说独立混音，切镜头不切主音轨。导播只有比分条显隐权限，改分及校时回到本场记分台。回放属于节目操作，不占四路输入。广告排期与曝光统计继续使用 [LIVEOPS01](../LIVEOPS01/README.md) 的节间确认、恢复和回执规则。抖音与微信视频号分别核验。同一节目的一轮广告上屏只记一次，观众曝光需平台另行提供可核实数据。

## 接入一部手机

**演示从 [01 导播台](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19625&starting-point-node-id=565%3A19625&scaling=scale-down) 的「手机接入」开始。** 画面已有四路信号，所以先演示替换 02。首次接入可以直接从 [02 空位](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/SCB?page-id=90%3A2&node-id=565-19647&starting-point-node-id=565%3A19647&scaling=scale-down) 开始。原型以 02 为例，03、04 使用同一流程。01 走采集卡。

| 电脑选择机位 | 电脑发码 |
| --- | --- |
| [![四路机位与更换入口](devices.webp)](devices.webp) | [![点击放大后可扫描二维码打开手机原型](pair.webp)](pair.webp) |
| 空位点「生成接入码」。已占用须由导播发起「更换设备」。 | 点击图片放大后扫码。电脑上也可以在原型中点击二维码。 |

1. **导播发码**。确认场次和机位。设计默认一码限用一次、2 分钟有效，倒计时由服务端给出。换机时原信号保持，待新设备经过确认后才解除旧绑定。正在播出的机位须先切到其他健康源并确认。
2. **拍摄者核对**。扫码后核对赛事、对阵、场地和机位。机位错误直接退出。用选定的采集客户端申请相机权限，音频默认关闭。旋转手机并固定机身，看清球员、篮筐和地平线。在本机预览阶段不向导播发送画面。
3. **发起试拍**。点「提交给导播」后进入受限候选通道，手机显示四位核对码，候选画面仅供本场授权导播核对。核对码只用于人与设备对应，不能代替授权。
4. **导播确认**。检查机位、镜头方向、音频、信号、时延及双方核对码。换机演示点「演示 · 导播核对」，空位点「演示 · 空位核对」。授权通过才绑定并预选。拒绝、取消、超时或旧设备已切入直播时中止替换，释放候选通道。
5. **送出画面**。在手机预选页点「演示 · 查看导播台」，导播核对后手动切换。手机按节目回执显示「正在直播」。保持应用在前台。真实产品中手机无权切换节目。

| 手机核对 | 从横屏试拍到直播 |
| --- | --- |
| <img src="join.webp" alt="扫码核对赛事和机位" width="285"> | <img src="preview.webp" alt="横屏本机试拍" width="456"><br><img src="pending.webp" alt="等待核对" width="456"><br><img src="live.webp" alt="手机直播中" width="456"> |

[![核对候选画面及手机核对码。接入后不自动上屏](confirm.webp)](confirm.webp)

## 接入边界与异常处理

| 条件 | 用户可见结果与恢复方式 |
| --- | --- |
| [拒绝相机权限](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19653) | 说明开启权限的方法，回到当前场次重试。无相机权限不建立候选通道。 |
| [接入码过期](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19643)、撤销、重复使用 | 失效页不显示可用码。导播重发，新码使旧码立即失效。手机重新扫码。 |
| [占用冲突](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19663)、[拒绝申请](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19659) | 不抢占原机。并发确认只有一个能生效。跨场次、越权或比赛已结束时不下发源信息。 |
| [手机断线](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19673)、[节目保护](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19645) | 非节目源掉线只标记不可切入。节目源掉线且 01 健康时发起回全场，核实回执。若主源也异常，提示导播接管。 |
| [恢复待命](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19677) | 有效会话中校验原绑定并重连，重新缓冲和校准，恢复到待命。过期、解绑或被换机后重新扫码。不会自动抢回直播。 |
| [播出中申请退出](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19679)、[主动解绑](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19685) | 常规退出先请求导播切走并收到回执，再确认停止。紧急停止立即关闭本机采集。释放绑定、关闭媒体轨、撤销临时凭据。退出单个机位不结束比赛直播。 |

## 开发交接

- **授权范围**。接入请求由服务端绑定机构、赛事届次、比赛、直播会话、机位和邀请版本。二维码仅承载短时随机邀请。校验拍摄许可、设备归属和邀请状态后才允许提交。导播发码、确认、替换、解绑均须重新鉴权并记录审计。禁止把 OBS 密码、推流密钥、长期连接信息放进码图、截图或日志。
- **状态分离**。分别维护设备连接、候选申请、预选源、节目源、平台核验。预选不代表播出，推流连接也不等于观众可见。确认用同一申请标识幂等处理，换机按机位绑定版本原子提交，迟到回执不得覆盖新绑定。
- **媒体与控制**。主机用采集卡输入，三部手机提供独立视频。上线前确定采集客户端、接入协议、各路编解码和合成位置。扫码只负责配对。需验证摄像头权限、横屏、弱网、温升、端到端延迟、音画同步、主源降级和 2 小时持续推送。参见 [手机直播专项](../MINI_PROGRAM_MULTIPLATFORM_LIVE.md) 与 [OBS 说明](../../OBS_INTEGRATION.md)。
- **尺寸与组件**。桌面 1586 × 992，顶部 68，双监看容器各 717 × 376，中央控制宽 105，四源区 1568 × 246。实际视频保持原始宽高比，默认完整适配，示意照裁切不作为编码参数。手机核对 390 × 844，横屏 844 × 390，保留安全区和至少 44 的主操作热区。小屏先保留状态、取景和停止入口。字体 Noto Sans SC、Roboto Condensed。沿用 LIVEOPS01 深色变量，底色 `#07111D`、卡片 `#111F2F`、主操作 `#FF842D`、预选 `#4EE6A2`、节目 `#FF575B`。状态均配文字。
- **可编辑范围**。主画布「03 赛事管理 → 03.05」。[组件区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=565-19622)内可替换四路素材。文字、画面、台标、比分、混音、控件和状态分别编辑。[03.03](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=550-18885) 保留原广告和报表链路。所有测试使用合成示例，图中 4826 不能作为上线默认值。

[画板与验收索引](../../handoffs/LIVEOPS02.md) · [任务卡](../../tasks/LIVEOPS02.md)
