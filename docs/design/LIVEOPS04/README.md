# 双平台扫码开播

**小城市篮球 · LIVEOPS04 v1.0 · 2026-12-28 · 导播台设计稿**

[编辑扫码主屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=621-26885)　·　[从导播台开始演示](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=623-38740&starting-point-node-id=623%3A38740&scaling=scale-down&content-scaling=fixed)　·　[直接体验扫码与开播](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=621-26885&starting-point-node-id=621%3A26885&scaling=scale-down&content-scaling=fixed)　·　[现场检查表](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=625-38990&starting-point-node-id=625%3A38990&scaling=scale-down&content-scaling=fixed)　·　[组件与素材](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=620-26564)　·　[全部画板与验证记录](../../handoffs/LIVEOPS04.md)

![本场四机位监看与抖音、视频号两个独立的官方登录窗口](login.webp)

**登录和最终开播都由主办方在各自官方窗口完成。** 导播台输出同一份比赛节目，分别引导两路接入。图中的二维码是无登录数据的矢量示意图。演示时**点码图**模拟已经扫码。真实使用时只扫描官方窗口中的动态码，切勿把手机机位接入码当作登录码。

## 一场比赛怎么开播

先选赛事、届次和比赛，核对账号归属、赛事转播授权、四路画面和主混音。点击导播台右下方「双平台开播设置」。左侧常驻预览，点击可看 [独立节目窗口](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=623-39004)，再点一次返回。中间与右侧可任选先后顺序。

| 操作 | 抖音直播伴侣 | 微信视频号 |
| --- | --- | --- |
| 1　登录 | 打开电脑上的[抖音直播伴侣](https://streamingtool.douyin.com/)，用抖音扫码，手机确认账号 | 在[视频号助手](https://channels.weixin.qq.com/)用微信扫码，选择本届主办方的视频号，创建推流直播 |
| 2　设置 | 点击「打开独立节目窗口」。在伴侣添加窗口采集，只选「节目输出 PGM」。单独检查声音，避免重复采集 | 从助手获取当场推流信息。在本场选择对应的已核验地址模板，输入本场密钥，保存并申请推流。不同管理员审批后，复核预算并启动 |
| 3　开播 | 在伴侣预览画面、比分和音频，点击官方「开始直播」 | 在助手确认已收到画面和声音，再点击官方「开始直播」 |
| 4　确认 | 用观众端复核，回导播台点「我已在抖音确认开播」 | 用观众端复核，回导播台点「我已在视频号确认开播」 |
| 5　收尾 | 先在直播伴侣结束直播，再关闭独立节目窗口 | 先在助手结束直播，确认结束后停止本路推流，核对任务与费用 |

![导播台的双平台开播设置入口](entry.webp)

### 设置画面和推流信息

| [窗口采集与空表单](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-29028) | [地址模板和掩码密钥](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-30625) |
| --- | --- |
| ![抖音采集节目净画面，右侧等待选择推流配置](setup.webp) | ![匹配主办方的模板，密钥始终遮挡](masked.webp) |

- **抖音**　采集画面只含场上镜头、比分条和获准投放的广告。不得展示控制按钮、扫码窗口、账号、推流信息或操作员桌面。窗口采集和音频接入应分别检查。没有可用采集窗口时，保留原节目，提示恢复窗口和系统权限。
- **视频号**　沿用 [LIVEWX01 场次配置](../LIVEWX01/README.md)。只可匹配本届已核验的模板，不接受任意推流目标。密钥只写入本场，保存后不回显。更换赛事、场次或账号时清空草稿并按新范围重新核验。原型的「填入示例配置」仅切换画板，不能粘贴真实密钥。
- **节目与统计**　节目合成一次，共用同一记分台、广告、解说和现场声。切镜头保持主音轨。比分仅从记分台读取，广告按[单次上屏口径](../LIVEOPS01/README.md)计数，不能因有两路输出就翻倍。观众曝光另需平台数据。

### 视频号推流审批

| [等待独立审批](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-38972) | [获批后核对预算](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-32851) |
| --- | --- |
| ![审批未通过前不能启动视频号推流](pending.webp) | ![抖音已确认，视频号等待启动](preflight.webp) |

提交人、开播人不得兼任本次审批人。原型的「演示审批通过」模拟另一位管理员处理，正式操作只读审批结果。画面中的 120 分钟与 30 元为演示预算上限，既非平台报价，也非系统默认值。发起推流前重新核验本场授权、审批时效、费用上限及节目首帧。等待回执时禁用重复启动，超时先查询当前任务。

### 两路分别复核

| [已送出画面，仍需确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-34131) | [两路均已人工确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-36082) |
| --- | --- |
| ![官方预览和现场人工确认，0/2](confirm.webp) | ![两路已人工确认，可撤销单路记录](confirmed.webp) |

底部只计当前场次、当前直播会话的**人工确认**。第一次确认某一路加一，重复点击不累加。只确认一路显示 1/2，均确认显示 2/2。撤销回到对应平台的复核步骤，不发出停播指令。推流连接、导播确认和平台核验必须分别记录，不能凭人工确认将小程序观众入口标为已核验。

## 故障时怎么处理

![抖音采集异常与视频号推流异常的独立恢复](recover.webp)

| 现场情况 | 恢复操作 |
| --- | --- |
| 码过期、账号不符、无权限 | 到官方窗口刷新或换号。无开播资格时暂停本路，另一平台继续。不要索取管理员密码或转发码图 |
| 采集黑屏、意外录到桌面 | 检查独立节目窗口和系统录屏权限，再选 PGM。检查解说和现场声后重新确认 |
| 模板缺失、密钥过期、审批驳回 | 先核对场次和权限。未核验的地址不得启动。旧任务安全结束后重新取得当场配置，按需重新审批 |
| 连接中断或状态不明 | 先核对官方直播间与当前服务端任务，避免重复开播或计费。恢复后只重验受影响的一路 |

[异常与等待反馈](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=625-39077)　·　[开发标注](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=625-39128)　·　[双路故障演练](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=622-38021&starting-point-node-id=622%3A38021&scaling=scale-down&content-scaling=fixed)

![开播前检查、两端确认和收尾顺序](checklist.webp)

## 设计交接

- **来源**　延续 [四机位与手机接入设计 #123](https://github.com/xyq-dev/small-city-basketball/pull/123)，参考 [导播功能分支 #124](https://github.com/xyq-dev/small-city-basketball/pull/124)。两者独立评审。本稿明确抖音采集独立节目窗口，视频号使用受控推流，不要求两个平台都提供第三方推流码。
- **窗口**　官方窗口并排是桌面操作示意，开发时使用官方客户端和官网。网页只提供打开指引、节目窗口、本场配置及确认入口。如果系统不能唤起客户端，给出手动打开方法。不得重制官方登录页、抓取登录二维码、代持平台会话或暗示已获得自动开播权限。
- **布局**　桌面 1586 × 992。顶栏 68、标题 60、面板 780。左中右宽 516、504、518，外边与间距均为 12。独立节目输出 1920 × 1080，16∶9。窄屏允许滚动，保留确认按钮与平台名称。
- **视觉**　沿用直播颜色变量，画布 `#07111D`、面板 `#111F2F`、描边 `#31465D`、主操作 `#FF842D`、已连接 `#4EE6A2`。主字体 Noto Sans SC，比分数字 Roboto Condensed。扫码标题 37、主按钮 24、说明文字 17–21。状态同时使用文字和颜色。
- **保护**　由服务端核验机构、届次、比赛、直播会话、账号和角色。凭据不进 URL、日志、公开包装或持久化前端缓存。失权、换场和过期后丢弃旧草稿，拒绝上一会话的迟到回执。若播出中切换比赛，先提示处理原场任务。
- **交付边界**　这是设计原型，二维码、样例配置、审批和平台状态都只用于演示。未开发新增功能，未接入真实账号，未执行付费推流。

参考资料包括[抖音窗口捕获说明](https://streamingtool.douyin.com/docs/guide_window)、[抖音 Mac 版说明](https://streamingtool.douyin.com/docs/8uxkey2t_mac)及[腾讯视频号推流说明](https://cloud.tencent.com/document/product/1095/53789)。实际操作以账号权限与相应官方窗口为准。
