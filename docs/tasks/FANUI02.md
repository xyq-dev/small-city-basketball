# FANUI02 · 微信首页一页上传素材

- 状态 REVIEW，integration BRANCH_ONLY。2026-12-16（Asia/Shanghai）由本次 Codex 会话负责设计、开发、测试与交接。
- 仓库 `xyq-dev/small-city-basketball`，基线 `main` @ `49ce92e4f596ccfa4d165575b51a6b9b501dab3e`，分支 `design/fan-upload-v2`。
- 依赖 [FANMEDIA01](./FANMEDIA01.md) 及现有微信端页面。对应 [拍摄信息 03](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=276-6247)、[一页评审稿 02](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=268-6268)、[三步存档 01](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5705)、[交互与实现参考](../design/FANUI02/README.md)、[交接](../handoffs/FANUI02.md)。
- [PR #83](https://github.com/xyq-dev/small-city-basketball/pull/83) 已获设计确认及开发、测试、检查通过后合并与清理本分支授权。保留首页原入口，修改上传页、草稿与分片工具、原片授权边界及相应测试。不改数据库，不部署，不发布小程序。

## 目标与检查点

1. IN_PROGRESS · 2026-12-16（Asia/Shanghai）。检查首页第四快捷入口、投稿长表单、分片上传、审核和撤回逻辑。当前切换页面后容易失去选片上下文，超过 20 份会被直接截断。保留现有入口和其他首页功能。
2. REVIEW · 同日。完成选择比赛、添加原片、确认投稿三步设计，配套逐份反馈、登录回跳、授权展开和退回重投。已检查 12 屏及组件截图，修正窄按钮文本边界。评审重点为选片前登录、失败重试和授权提示是否清楚。
3. REVIEW · 2026-12-16（Asia/Shanghai）。根据村民现场使用需求，将选片和提交合在一页，取消必填文字。已核对三种状态的截图与文字边界。草稿 PR #83 保留原案供对照。
4. REVIEW · 2026-12-16（Asia/Shanghai）。补齐拍摄信息选填，整批填写时间、地点和署名，逐份补画面和视频时间点。已检查入口、空白、填写与保存回显四种设计状态，补充至草稿 PR #83。
5. REVIEW · 2026-12-16（Asia/Shanghai）。按反馈移除选片页整块人物勾选区，保留拍摄信息选填及独立使用授权。已核对 02、03 稿的 5 个相关状态，更新两张预览。
6. IN_PROGRESS · 2026-12-16（Asia/Shanghai）。确认 02、03 设计。核对主干 851b2f80d636cd24d2b6198de280fb2b1909938b，实现原片一页选择与提交、选填信息、独立授权、失败逐份续传和登录隔离。API 限制授权天数，新商业投稿须核验人物许可。
7. REVIEW · 同日。完成定向测试与三种尺寸的页面对照。详见[开发交接](../handoffs/FANUI02.md)。合并前以当前提交的完整 CI 和未解决评审为准。
8. REVIEW · 同日。首轮 CI 报告按钮使用了字符图标，已换为项目的 scb-icon。复跑图标约束、上传测试与三尺寸截图，六组对照的 17 处布局仍对齐。
