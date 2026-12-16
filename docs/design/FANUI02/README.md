# FANUI02 · 小程序首页上传素材

[在 Figma 看 12 屏评审稿](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5705) · [可编辑组件与反馈](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5721) · [任务卡](../../tasks/FANUI02.md) · [交接](../../handoffs/FANUI02.md)

设计评审稿 01，2026-12-16（Asia/Shanghai）。本稿沿用[微信 V4](../WECHAT_DUOTONE_V4.md) 和 [FANMEDIA01](../../tasks/FANMEDIA01.md)。页面中的人名、比赛、时间、文件、审核意见均为示例。以下内容描述拟实现的行为。

## 从首页到原片

![首页入口、选比赛、添加原片和预览说明](./01-select.png)

| 画板 | 用户动作与反馈 |
| --- | --- |
| [01 首页入口](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5811) | 保留第四个快捷入口及下方球员市场。点击整个紫色相机入口进入上传页。“精彩瞬间”仍用于浏览。 |
| [02 选择场次](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5815) | 先选赛事，再点含开赛时间、双方队名的场次。图中是点选后的状态。默认不代选，未选时禁用下一步。右侧“我的投稿”可直达历史记录。 |
| [03 添加原片](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5819) | 从相册选择或现场拍摄。显示该赛事的格式、大小及数量上限。没有文件时不能进入确认页。 |
| [04 预览与说明](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5823) | 点击缩略图预览，右上角移除，继续添加可再次选取。署名、分类和说明对本批生效。先完成校验再进入确认页，返回编辑保留已选内容。 |

**选赛与登录**　首页沿用 `pages/home/index` → `pages/fan-upload/index`。公开赛事目录与 `api.allSchedule` 提供可选值，缺场馆就隐藏副标题。切换赛事清空旧场次，废弃迟到的旧响应。首页进入必须选齐有效且匹配的 `publicEventId` 与 `publicMatchId`。保留原有赛事级和比赛级入口的不同语义。已有文件时先确认再更换比赛，重新获取限制并清除旧授权。开始上传后锁定本批信息。

**选片与校验**　登录后再调用 `wx.chooseMedia`。单次至多 9 份，默认每批 20 份，调用前按剩余容量收窄数量。相册取消不改列表。选择失败、权限被拒、超限或格式不支持时指出文件及原因，其他有效原片保留，禁止静默截断。图片支持 JPG、JPEG、PNG，视频支持 MP4、MOV。图示 10 MB、500 MB 和份数均用 `GET /v1/fan-media/limits` 的实际配置替换，服务端复核文件。读取限制失败提供重试，不带着旧赛事限制提交。

**信息填写**　署名去空格后 1–40 字，说明最多 200 字。分类沿用精彩进球、突破、三分、扣篮、防守、球迷助威、赛场花絮、球队合照、颁奖和其他。仅视频显示精彩时间点，按视频独立填写秒数，提交前转换为毫秒，最多 20 个，超出视频时长或格式错误时明确提示。纯照片不显示时间点。

## 从授权到回执

![独立授权、上传、失败重试和提交回执](./02-submit.png)

| 画板 | 用户动作与反馈 |
| --- | --- |
| [05 逐项确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5828) | 核对场次、数量与署名。赛事宣传和商业广告均默认关闭，各自可查完整条款。两项都不授权也可提交。图中“可识别人物”为用户主动声明后的状态。 |
| [06 上传中](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5832) | 整批显示已提交份数，文件行单列上传百分比。禁用重复提交，离开时说明原片重选风险。 |
| [07 部分失败](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5836) | 示例中两份已待审核，第三份中断。重试仅针对未完成的这一份。若尚有排队项，清楚列出并在恢复后继续。 |
| [08 提交回执](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5840) | 三份都收到服务端完成确认后才显示成功。主按钮去“我的投稿”，次按钮回首页。提交后逐份审核，不自动公开。 |

上传沿用现有 `POST /v1/fan-media/assets`、5 MiB 分片、分片摘要和 `/complete`。同一登录人、场次、文件与授权值不变且本地原片仍可读时，复用原批次和文件标识，核对服务端状态与 `receivedParts`，只传缺失分片。完成响应丢失时先确认服务端状态，不盲目创建新投稿。分片全部接收后仍可能校验失败，只有服务端确认完成才累计成功份数。临时路径失效需重新选片，不承诺跨设备、后台或退出后续传。

## 投稿管理和特殊情况

![逐份退回、商业用途、登录与暂无比赛](./03-manage.png)

| 画板 | 用户动作与反馈 |
| --- | --- |
| [09 我的投稿](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5845) | 沿用 `pages/fan-submissions/index`，按批次归组，逐份显示文件名、状态、授权和退回原因。需修改时仅重投这一份，带回原场次，生成新记录，保留原记录及同批其他文件。 |
| [10 商业授权展开](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5849) | 仅勾选商业广告时展开品牌和渠道。品牌 1–40 字，渠道 1–8 个、每个 1–40 字。缺失时标明必填项，取消授权后清空专属字段并允许正常提交。 |
| [11 登录后继续](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5853) | 访客可先选比赛，添加原片前引导登录。回跳只带公开赛事与比赛标识，重新确认有效性。取消回首页，不在参数中传本地路径、登录凭据或个人信息。 |
| [12 暂无可选场次](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5857) | 已选赛事但无已发布场次时可换赛事。没有公开赛事时给出刷新和返回。接口报错不能显示成空列表。 |

- 条款和期限取当前配置，图中 365 天、90 天仅为默认示例。未成年人和可识别人物两项声明初始均未选，需按实际画面声明。涉及人物的商业使用还须通过人物许可核验。授权、入库、采用与对外发布分别判断。
- 投稿状态沿用上传中、待审核、已入库、需修改、已采用、已拒绝、已撤回。我的投稿使用 `GET /v1/fan-media/mine`。无对阵信息时显示赛事和可用信息，不推测比赛时间。列表使用类型图标，不暴露原片地址。仅在允许的状态下分别提供撤回投稿、撤回宣传授权、撤回商业授权，确认后按对应目的提交并刷新。
- [反馈示例与组件截图](./04-components.png) 包括加载、读取失败、文件未加入和离开确认。读取投稿失败可重试，未登录进入登录引导，无记录时提供“去投稿”。

## 实现参考

沿用[首页参考](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=194-4262)和[原有篮球影像](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=167-2494)。画板 390 × 844，左右边距 16，卡片间距 12–16，卡片圆角 16，按钮高 50，缩略图 114 × 114、间距 8。标题 17–18，正文 14–15，辅助文字 12–13。Figma 用 Noto Sans SC，微信端沿用项目字体与原生安全区。

背景 `#F3F6FA`，正文 `#142B44`，主操作 `#E65B22`，链接 `#2762CF`，完成 `#007971`，错误 `#C3313B`。状态同时提供文字。复用项目图标及 [步骤条](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5735)、[场次卡](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5775)、[原片](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5786)、[主按钮](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5771) 与 [底栏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5804)。固定操作区应预留滚动区下边距，缩略图删除和勾选行的可点击范围至少 44 × 44。

后续实现需在 320、390、430 宽度验收长队名、长文件名、键盘、安全区、20 份滚动和横竖图预览。320 宽度允许换行和按钮文案简化。还需验证系统相册、摄像头权限、会话过期、弱网与服务端状态回读。设计稿只记录视觉与交互约定，未执行这些运行时验证。
