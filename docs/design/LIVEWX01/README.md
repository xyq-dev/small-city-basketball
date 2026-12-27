# LIVEWX01 · 赛事视频号和观众看台

2026-12-27　｜　[小城市篮球主画布](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19467)　｜　[18 个可编辑组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19470)　｜　[交接](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19474)

每届赛事可以用主办方自己的视频号。观众先看权威比分，点击后去该视频号主页，再由观众选择正在播出的内容。页面用“比赛中”描述比赛状态。开播状态、身份核验、媒体分发各有独立条件。

## 主办方

[桌面设计 1440 × 900](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19468) · [场次推流](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19471) · [反馈状态](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19472)

| Figma | Chromium · 模拟 API |
| --- | --- |
| ![主办方设置设计](figma-admin.webp) | ![实际管理页](admin.webp) |

进入机构工作空间的「直播管理」，或在赛事详情打开对应入口。顶部下拉只列出有权管理的赛事。桌面采用左表单、右预览，窄屏收为一列。[查看 390 宽布局](admin-390.webp) · [查看逐场设置](admin-push.webp)

| 操作 | 页面响应 |
| --- | --- |
| 切换赛事 | 丢弃上一届草稿和密钥，重新校验本届权限。无权访问指定赛事时显示提示，不替用户选其他赛事 |
| 填写视频号名称和 ID | 名称供观众查找。ID 为以 sph 开头的 finderUserName。只填写主页也可保存 |
| 展示直播入口 | 保存后对该届已公开、进行中、没有裁定的比赛展示主页入口。关闭入口保留比分和已独立核验的平台 |
| 直播场次 | 选择本届已发布场次，预览双方、时间和比分。切换场次清空未提交的密钥 |
| 更新推流信息 | 只能选择本赛事核验过的地址模板。新密钥仅本次提交，保存后不返回。清除后旧凭据失效。进行中的直播任务须先安全结束 |
| 画面包装 | 跳转已有场次包装或导播入口，沿用已有权限。保存主页不会触发推流 |
| 取消或保存 | 取消恢复上次读取的内容。版本冲突、失权和无法确认提交结果时重新读取，禁止旧表单覆盖新配置 |

预览随表单变化，前台可见时约每 10 秒同步场次。保留产品现有工作区导航、品牌和账号切换。场次显示真实开赛时间及场地。模板缺失时保留主页设置，引导等待渠道核验。

## 微信小程序

[观众页设计 390 × 844](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19469) · [异常状态](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=558-19473)

| Figma | 390 宽 WXML / WXSS 兼容预览 |
| --- | --- |
| ![直播页设计](figma-wechat.webp) | ![小程序模板预览](wechat-390.webp) |

[320 宽](wechat-320.webp) · [390 宽](wechat-390.webp) · [430 宽](wechat-430.webp)

- 底栏「直播」或首页观赛卡进入公开看台。可切换赛事、看各节比分和加时、查看比赛详情与场地。分享只携带公开赛事和场次标识。未配置主页时保留原看台、预告和回放。
- 记分台是唯一比分源。前台进行中每 5 秒读取公开快照，每秒用服务端时间和比赛钟推演显示。暂停、纠错和撤销跟随下次权威快照。未打节次为横杠，数据不齐或与总分冲突时隐藏分节列。空闲或错误约 20 秒刷新，隐藏时停止。
- 仅用户点「去视频号主页」时调用 `wx.openChannelsUserProfile`。按钮数据超过 10 秒先刷新，用户再次点击才跳转。赛事、场次或账号已变化的旧按钮失效。平台拒绝或版本不支持时提示手动搜索，取消时不打扰。没有默认直达直播间、内嵌播放或将视频号开播当成已核验的承诺。
- 赛程中的组别和轮次来自真实数据。示例的封面、主客图标和视频号占位图为内置视觉素材，未接入平台头像或实时视频截图。底栏与原生导航沿用小程序现有组件。

## 交付与验证边界

后台组件在 [apps/admin/src/live](../../../apps/admin/src/live)，小程序在 [pages/watch](../../../apps/wechat/pages/watch)，静态素材在 [assets/livewx](../../../apps/wechat/assets/livewx)。截图由合成数据和离线模板生成。适配检查未发现横向溢出。视觉差异包括工作区侧栏、真实轮次、比分字体和原生胶囊区域。微信真机、跨主体账号跳转、实际开播与转推需在获准后单独核验。

[接口](../../API_CONTRACTS.md) · [数据与权限](../../DATA_MODEL.md) · [任务卡](../../tasks/LIVEWX01.md) · [验收与限制](../../handoffs/LIVEWX01.md) · [后续导播设计](../LIVEOPS01/README.md)
