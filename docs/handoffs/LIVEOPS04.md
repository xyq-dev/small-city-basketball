# LIVEOPS04 · 设计交接和检查记录

2026-12-28（北京时间）　·　[操作说明与十张预览](../design/LIVEOPS04/README.md)　·　[任务卡](../tasks/LIVEOPS04.md)

## 可编辑交付

沿用「小城市篮球 · 主画布」的[赛事管理 03.06](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=620-26563)，Figma 版本 `2437745033121262811`。[从扫码主屏开始](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=621-26885&starting-point-node-id=621%3A26885&scaling=scale-down&content-scaling=fixed) 或 [从四机位入口开始](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=623-38740&starting-point-node-id=623%3A38740&scaling=scale-down&content-scaling=fixed)。需要演示某一环节，可从 [现场检查表](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=625-38990&starting-point-node-id=625%3A38990&scaling=scale-down&content-scaling=fixed) 直接跳转。

| 画板 | 职责 |
| --- | --- |
| [四机位入口](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=623-38740) / [返回工作台](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=623-38872) | 进入「双平台开播设置」。操作中返回工作台，再点设置返回原进度 |
| [节目净输出](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=623-39004) | 左栏监看的 1920 × 1080 放大示例，点画面返回。真实采集只选节目净窗口 |
| [异常与等待](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=625-39077) | 过期、权限不足、模板缺失、启动中、审批驳回、网络中断共 6 个静态反馈示例 |
| [开发标注](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=625-39128) / [组件区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=620-26564) | 布局、字色、素材、复用组件与安全边界 |

## 独立进度矩阵

按行看同一个视频号状态下的抖音操作，按列看同一个抖音状态下的视频号操作。编号是设计定位符，不能用作后端状态枚举。W7 位于 W2 与 W3 之间，审批通过才能进入预算确认。

| 视频号阶段 | D0 扫码 | D1 窗口采集 | D2 官方确认 | D3 人工确认 | D4 排障 |
| --- | --- | --- | --- | --- | --- |
| W0 扫码 | [D0W0](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=621-26885) | [D1W0](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-27435) | [D2W0](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-27754) | [D3W0](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-28074) | [D4W0](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-28393) |
| W1 推流信息 | [D0W1](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-28710) | [D1W1](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-29028) | [D2W1](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-29348) | [D3W1](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-29669) | [D4W1](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-29989) |
| W2 配置复核 | [D0W2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-30307) | [D1W2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-30625) | [D2W2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-30945) | [D3W2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-31266) | [D4W2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-31586) |
| W7 待审批 | [D0W7](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-38342) | [D1W7](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-38656) | [D2W7](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-38972) | [D3W7](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-39289) | [D4W7](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-39605) |
| W3 确认预算 | [D0W3](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-31904) | [D1W3](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-32218) | [D2W3](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-32534) | [D3W3](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-32851) | [D4W3](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-33167) |
| W4 官方确认 | [D0W4](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-33481) | [D1W4](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-33805) | [D2W4](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-34131) | [D3W4](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-34458) | [D4W4](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-34784) |
| W5 人工确认 | [D0W5](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-35108) | [D1W5](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-35431) | [D2W5](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-35756) | [D3W5](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-36082) | [D4W5](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-36407) |
| W6 排障 | [D0W6](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-36730) | [D1W6](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-37051) | [D2W6](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-37374) | [D3W6](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-37698) | [D4W6](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=622-38021) |

## 设计验收

| 检查项 | 范围与结果 |
| --- | --- |
| 版面 | 40 个设置状态，另有工作台入口、返回页、净画面、现场检查表、反馈、开发标注及分区标题。45 个新增本地组件。旧四机位区原有 157 条交互在新稿装配后仍为 157 条 |
| 图层 | 扫码主屏 316 个后代节点，含 58 个可编辑文本、42 个实例、30 个矢量。7 处图片填充仅用于球场和标志。示意码由图案和平台标识组成，不包含登录网址或会话数据 |
| 布局与字体 | 扫描 47 个直接子框架及其文本。Noto Sans SC 与 Roboto Condensed 符合预期，未发现文字越过直接容器边界、分区重叠、画板或组件越界 |
| 跳转 | 261 条交互均逐条读回，点击、目标、返回及即时转场与预期匹配。从入口可到达 43 个操作画板，包括全部 40 个设置状态。检查表另有 5 个快捷入口，计入上述 261 条 |
| 效果图对照 | 以 1586 × 992 对照三栏、节目预览、扫码区域、按钮、确认数量，抽查审批、预算、单路和双路确认、错误页及净输出。沿用项目原有图标、球场素材，机位裁切与示意码纹理有细微差异。页脚增加排障演示入口 |
| 原型边界 | 原型点击模拟登录，表单与审批使用示例，排障入口模拟故障并将该路置为待核对。真实产品不能只因打开帮助就撤销确认。主界面按各平台实际授权能力落地 |
| 仓库 | 仅设计文档、分支任务信息与 WebP 预览。未修改应用、接口或数据库。没有执行客户端操作、真实扫码、收流测试、付费服务、构建、部署或迁移 |

### 从读回的连线逐步验证

1. 抖音先开。D0W0 → D1W0 → D2W0 → D3W0 → D3W1 → D3W2 → D3W7 → D3W3 → D3W4 → D3W5
2. 视频号先开。D0W0 → D0W1 → D0W2 → D0W7 → D0W3 → D0W4 → D0W5 → D1W5 → D2W5 → D3W5
3. 交错设置、分别撤销与再确认。D0W0 → D1W0 → D1W1 → D2W1 → D2W2 → D3W2 → D3W7 → D3W3 → D3W4 → D3W5 → D2W5 → D3W5 → D3W4 → D3W5
4. 两路排障后恢复。D0W0 → D4W0 → D4W6 → D1W6 → D1W1 → D2W1 → D3W1 → D3W2 → D3W7 → D3W3 → D3W4 → D3W5

### 实现时仍须真机验证

- 分别测试 Mac 与 Windows 上的官方客户端，确保采集独立窗口时不能看到登录码、密钥、导播操作或未选中的机位。检查系统权限、混音、广告和比分延迟。
- 用主办方授权的测试场次，核验视频号模板、审批拒绝、凭据失效、重复启动、断线恢复与停播。不得仅凭推流送达或人工确认改变公开核验状态。
- 两端分别使用观众设备核对音画，在授予真实测试权限和预算前，以上内容仅为验收计划。
