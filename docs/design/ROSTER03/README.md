# 球队报名 · 一份个人档案，两份当届 Word

[可编辑 Figma 区域](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=341-6389) · [组件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=343-6546) · [尺寸与样式](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=346-7164) · [操作反馈](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=346-7134) · [实现对照](../../evidence/ROSTER03/README.md)

基于确认的三屏方案和第三届渔网杯的两张样表。复用小程序原有导航、藏青色球场背景、白色资料卡和橙色主操作。原生图层可编辑，操作路径以以下说明为准，未连线为交互原型。示例人物与证件尾号仅用于排版。原始报名资料不入库到 Git。

| [确认报名资料](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=342-6389) | [球队报名](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=343-6574) | [报名材料](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=344-6846) |
| --- | --- | --- |
| ![球员核对](01-player.png) | ![领队收表](02-workbench.png) | ![制表预览](03-words.png) |

## ROSTER04 · 入队后建档

沿用本页既有页面和组件。以下为代码增量，原设计画布未更新。

- 扫码入队审核通过后，在成功页点「完善球员资料」。平时从「我的 → 球员档案」、球队列表的「填写或修改球员资料」或球队详情的「我的球员档案」进入。待审不显示本队建档入口。
- 选择近期一寸大头照，填写姓名、身份证号码、户籍地及茂名市内外范围、祖籍地、现工作单位或现居住地。年龄自动计算。再填写身高、体重和位置。后卫、前锋保留原有细分位置，制表归为后卫、前锋或中锋。
- 有多支球队先选队，分别填写球衣号码和类型。无球队可先保存通用资料。点击「保存球员档案」核对用途并明确勾选。档案仅供本人管理，号码不预占。
- 通过正式赛事邀请后，由本人核对填报、确认相册用途并提交。已保存档案页也能进入「赛事入队申请」。领队工作台按本届申请和填报进度显示人员，不向领队披露队员私有档案。截止日规则及材料验收见[交接](../../handoffs/ROSTER04.md)。

## 从入队到交表

1. 领队从「我的球队」进入报名工作台，选本届赛事，补齐参赛单位、领队、教练、联络员及两套球衣颜色。可选助理教练和截止日。邀请入口可转发。[沿用上届](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=347-7167) 只选同机构同队上次锁定的候选显示名。候选须通过本届邀请自主申请，领队审核，不能把上届照片直接贴进新表。
2. 球员点邀请，或从「我的 → 赛事入队申请」进入已通过的申请。首次填报本人资料并上传近期 JPEG / PNG（最多 2 MB）。服务端纠正方向、居中裁成 3∶4、移除元数据。核对当届号码、身份及备注，分别同意报名和相册用途。另勾选才会保存或更新长期档案。再次报名带入资料与照片，证件仅显示掩码，可更换。未成年人和青少年赛事走专用监护流程。
3. 领队优先处理待确认项，核定本土或外聘，号码冲突可退回一人重填。未填或退回者可移出，再入队需重新申请。[未齐提示](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=347-7280) 说明缺项。提交后由主办方退回或锁定，禁止在锁定后替换照片和资料。
4. 「报名材料」展示脱敏样张。锁定后，拥有有效当届权限的领队点「生成两份 Word」，可打包转发 ZIP 或分别在微信打开 DOCX。微信不支持文件分享时可单独打开。主动转发前须确认接收人。无下载权限或材料未齐时说明原因。保留老名册原有的高清相册功能。
5. 「我的 → 球员档案 → 已保存档案 · 查看用途或清除」可[清除](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=347-7130)长期档案，独立保存的已报名赛事资料不跟随修改。见[跨届边界](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=347-7397)及[证件照状态](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=347-7416)。

## 制表规则

| 文件 | 布局与内容 |
| --- | --- |
| [球队报名表.docx](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=344-6462) | A4 横向，单位盖章区、带队人员及两位电话、球衣颜色，十列依次为序号、姓名、身份证号码、年龄、户籍地、祖籍地、工作或住处、球衣号、是否外聘、备注。 |
| [运动员相册.docx](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=344-6738) | A4 纵向，四列三排，嵌入照片、姓名、号码、场上位置、身高体重，表头保留联络员电话。没有身份证、住址或领队电话。 |

按本届号码顺序生成原生可编辑表格，每 12 人换页，空位保留。以本届开赛日计算年龄。本版双表按样表执行本土 30–99、外聘 0–29，茂名籍外聘加 `*`，茂名市外外聘加 `#`。有效资格与人数上限仍按赛事服务端核定。不会将此处的资料或照片公开到球员市场或球迷素材库。

## 开发落点

- `apps/wechat/pages/roster-{apply,profile,workbench,album}`、`styles/roster03.wxss`、`utils/roster03.js`。页面转跳走既有路由。设备文件写入使用局部路径，切换身份或退出时清理，避免把整份文件送入视图层。
- `apps/api/src/roster-personal-*.ts` 处理本人档案、校验与加密。`roster-service.ts` 管辖本届状态与权限。`roster-sheet-details.ts` 装配资料，`roster-word.ts` 生成 OOXML，使用固定依赖 fflate 打包。
- [契约](../../API_CONTRACTS.md) · [数据模型](../../DATA_MODEL.md) · [上线顺序与回退](../../handoffs/ROSTER03.md)

## TEAM04 · 交互更新

在球队档案的现有确认页，选择「保存并在本队展示」会同时在该队成员列表显示姓名和照片缩略图。选择「仅保存，不在本队展示」可保存私有档案并收回本队展示。无球队或仅报名时不显示此操作。正式报名、相册和长期档案分别按原流程确认。
