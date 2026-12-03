# UIR01 · Claude Code / Grok 设计交接

日期：2026-12-03 Asia/Shanghai。只选一个接手者，避免两个AI同时修改同一Figma文件/文档。

## 当前成果

- 基线：GitHub main `428ca59fcd53334c0e3aa4fa6c9faaf08934f077`，本轮已实读。
- 文档分支：`docs/ui-review-v1`；实际最新提交、PR、工作区状态执行前核验。
- [总说明](../design/ui-review-v1/README.md)、[功能矩阵](../design/ui-review-v1/FUNCTIONS.md)、[交互状态](../design/ui-review-v1/INTERACTIONS.md)、[修改计划](../design/ui-review-v1/CHANGE_PLAN.md)。
- [可编辑Figma V1](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE)：六用户端主要页、六后台主要页，另有手机后台、地图设置、状态板、功能审核表，共16张业务/说明画板；导览和主组件另计。
- 已配置58条主要导航；业务写入按钮未接真实操作。没有运行应用测试、真实数据库、微信真机或生产验收。
- 功能去留均待用户决定。文档提交不等于方案获批、业务完成或上线。

## V2 续作（2026-12-03）

- Figma 同一文件新增独立页 [V2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=13-2)。V1 四页结构未改。
- 二级页与状态索引：[docs/design/ui-review-v2/README.md](../design/ui-review-v2/README.md)。
- 已配置 26 条 V2 同页原型，未播放回放；到 V1 画板的跳转因 Figma 跨页限制未配置，只写在文案中。
- 目视后已去掉 B12 遮罩上多余的「关闭」，并给 B09 手机稿补上「拒绝」。两处仍只是设计稿。
- 功能去留仍待用户决定。不要把设计稿或导航连接说成真实功能已经实现。
- 文档入自己的设计分支，不要推送到 `docs/ui-review-v1`，不要改 PR #61 / #62。不要改 `docs/CURRENT_STATUS.md` 或 `docs/TASKS.md`（集成人 Codex）。

## 第一条操作

核验实际工作目录、仓库远端、分支、HEAD和dirty，保留既有未提交改动。按根AGENTS依次读 CURRENT_STATUS、TASKS、UIR01和COLLABORATION，确认唯一负责人。没有本地访问或Figma编辑能力时如实报告，不声称已读图层、已设计或已改代码。

历史 `D:\Projects\small-city-basketball` 仅供寻找，不是已核验当前目录；本轮Codex通过连接器写GitHub，没有本地Git状态证据。

## 可复制提示词

~~~text
【执行工具：Claude Code 或 Grok（二选一）｜模型：以当前实际配置为准】

你接手 GitHub 仓库 xyq-dev/small-city-basketball 的 UIR01 前后端 UI 设计任务。本轮先做设计审查与细化，不实施业务代码或功能删除。

资料：
- 文档分支 docs/ui-review-v1；执行前核验最新提交和PR状态。
- 入口 docs/design/ui-review-v1/README.md。
- 必读 FUNCTIONS.md、INTERACTIONS.md、CHANGE_PLAN.md、manifest.json、docs/tasks/UIR01.md、docs/handoffs/UIR01.md。
- Figma：https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE
- 基线参考 428ca59fcd53334c0e3aa4fa6c9faaf08934f077；不能当作最新main不变。
- 历史工作目录 D:\Projects\small-city-basketball，仅作线索，执行前核验实际目录、远端、分支、HEAD、dirty和并发负责人。

目标：
1. 以现有功能和V1为起点，逐页审查用户端、管理端的入口、按钮、角色和状态，不从零再做一套无关风格。
2. 按功能矩阵整理“保留、合并入口、暂不展示、需要了解”，用户未决定的保持待决定。全部74条路由不能因只画了主要页面就被删除。
3. 按用户反馈优先补齐必要二级页和状态，特别是全部服务、报名审核、排赛冲突/发布、预约详情、球队成员及手机后台菜单。先复用已有POSTER01/YUWANG01/AUTH01设计。
4. 可编辑Figma要保留V1，在新增V2页迭代；组件、文字、变量、图标可编辑，不能用整页截图充当设计稿。没有Figma能力则先报告，不能冒称完成。
5. 用户端390×844，后台1440×900并补390×844；说明320/430适配规则。列出主要按钮目标，补加载/空白/错误/未登录/无权限/选中/禁用/提交中/版本冲突/结果待核对。
6. 正式排赛与海报预演分开；预约不等于付款；定位保存/检测/启用分开；平台、机构、球队和个人授权不被导航合并抹平。未知接口先查证，不编造已实现能力。

权限与范围：
允许只修改本任务设计文档、新增Figma V2页面，提交和普通推送自己的设计文档分支、开设计PR。只暂存明确路径，保留别人改动。禁止修改apps业务代码、API、数据模型、依赖、价格、鉴权、密钥、数据库或历史Migration；不pack、不部署、不操作生产、不force push、不清理其他分支。若用户随后明确批准实现，再单独认领实现任务，不能把这段提示词当成发布权限。

验收与报告：
检查功能/源码映射、文档链接和Figma节点；查看同尺寸导出画面并修正重叠/裁切/错跳。报告设计版本与节点链接、修改文档、逐项已验证/未验证、尚待用户决定、Git分支/提交/PR以及下一步。不把导航配置说成已完整回放，不把设计稿说成代码实现，不用旧CI冒充本轮测试。
~~~

## 尚未执行

应用代码修改、功能删除、API联调、全量74路由设计、完整业务原型回放、构建/单测/数据库/微信真机、部署、Migration与真实密钥配置。本轮没有接触 Windows 未提交代码或生产账号。

原型只有主要页面导航。Figma上部分“已有/提案/示例”文字是审核标记，生产实现前应移出普通产品流程；保留必要的真实业务提示。

## V2.1 交接（2026-12-03 设计修订）

- 状态：设计修订完成，待用户审核。PR #63 保持 Open、未合并，base 仍为 `docs/ui-review-v1`。
- 代码基线：当前 main `d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`。入口、取消、canManage、报名审核、关闭时段合同文件与 `428ca59f` 相比未改。
- Figma：只改 V2 页 `13:2` 与 V2 组件区 `14:2`。新画板节点见 `docs/design/ui-review-v2/README.md`。
- U07 旧映射（招募→watch、档案→teams）继承自 V1 文案，本轮未改写 V1。
- 原型：已补关键同页连线；**实际回放未执行**（MCP 不能点击播放原型）。
- 未改业务代码，未改 CURRENT_STATUS / TASKS，未部署，Migration 不涉及。
- 视觉修订后：代码路径与实施边界已移到 `30:537`；B09 待审行有可见单选控件；B10「已解除」为绿色；页面内不再出现 canManage。原型仍为结构检查，未回放。
- 后续目视：`29:70` 只保留一个返回按钮；`29:104` 区分预约编号与原操作编号；B09 桌面「祥山联队」待补正选择控件为禁用、无选中跳转。
