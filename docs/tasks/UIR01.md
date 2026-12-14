# UIR01 · 前后端 UI 改版审核

- 日期：2026-12-03 Asia/Shanghai。
- 状态：REVIEW（设计资料已生成，用户视觉/功能取舍未签收）；integration：BRANCH_ONLY。
- 负责人/集成人：本轮 Codex root；只读功能核对协作者 ui_scope_review，没有写业务或共享文件。
- 基线：`428ca59fcd53334c0e3aa4fa6c9faaf08934f077`，已实读GitHub main。
- 远端：`https://github.com/xyq-dev/small-city-basketball`；分支：`docs/ui-review-v1`。
- 本轮通过GitHub/Figma连接器操作，没有可核验的本地checkout/dirty；不声称Windows目录干净。
- 用户要求：先两端UI图片，再GitHub修改文档与可编辑Figma，最后提供Claude Code/Grok交接提示词；功能去留由用户决定。

## 范围与权限

只写本卡、`docs/design/ui-review-v1/`、`docs/handoffs/UIR01.md`及集成人汇总文档。文档提交/普通同步/设计PR；不改业务代码、删除功能/数据、变更权限/价格、配置密钥、pack、部署或执行Migration。旧Figma设计保留。

## 已完成

1. 对当前main的管理端导航、runtime接线、小程序74路由与五底栏入口做范围核对。
2. [Figma V1](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE)16张业务/说明画板：U01–U06、B01–B08、S00、D01；导览/组件另计。
3. 原生文字/Auto Layout/变量/主组件与实例；项目SVG复用，未使用整页截图填充。
4. 配置58条主要导航；保留未画业务按钮的说明，不接真实写操作。
5. [功能矩阵](../design/ui-review-v1/FUNCTIONS.md)、[交互状态](../design/ui-review-v1/INTERACTIONS.md)、[修改计划](../design/ui-review-v1/CHANGE_PLAN.md)、[交接提示词](../handoffs/UIR01.md)已整理。
6. 澄清planned导航runtime替换、场馆与人员管理差异、MEMBER03旧文档与当前入口差异；没有据此擅自重标业务任务完成。

## 检查与证据

- 读取16张画板结构，检查可编辑图层/组件、字体、图片填充与横向边界。
- 导出并查看16张业务/说明画面；对相连示例赛事状态、技术文案和占位跳转作修正；最终检查结果在manifest/README说明。
- 导航先因自跳转被Figma拒绝；读回状态后跳过当前页，成功配置60条；移除两个未设计赛事的错误占位跳转后为58条。没有把失败轮算作通过。
- 原型跳转配置有证据，但未逐条以播放模式回放58条或完整业务。
- 字体：所有构建文字使用Noto Sans SC；后台与生产字体栈不同，未声称逐像素一致。
- 设计核对不等于应用功能验收。业务单测/类型检查/构建/HTTP/PG/微信工具/真机/生产均未运行。
- Migration：未编写、未执行；生产操作：无。

## 未决事项与接续

用户尚未决定功能去留；74路由并未逐页设计。下一步由用户指定Claude Code或Grok其中一位，按[交接](../handoffs/UIR01.md)核验仓库与Figma，继续设计细化。未经用户确认，不修改业务或删除功能。

本分支提交与PR事实以GitHub记录为准；设计资料进入分支不代表已合并main或上线。汇总文档如随分支存在，其本任务条目明确BRANCH_ONLY。

## 最终文档交接记录

设计资料已提交到远端，初次交付提交 `50edcbeb125aaf341650c054229d256200602c01`；[设计审核 PR #62](https://github.com/xyq-dev/small-city-basketball/pull/62) 为 Draft/Open，尚未合并main。此段纯文档记录的最新SHA以PR head为准。

本轮JavaScript文档检查：17个本任务相对链接均可在当前树解析，未发现尾随空白；GitHub compare确认9个变化文件全部在docs内，0业务文件、0删除。没有运行本地git diff --check，不将等价范围检查伪装成shell命令结果。

独立只读复审覆盖 FUNCTIONS、INTERACTIONS、CHANGE_PLAN 和交接提示词，未发现阻断范围/权限问题；该复审未检查Figma画面或回放导航。root已逐张查看16张画面，最终结构复核1067节点、0图片填充、0所检横向越界、全部文字Noto Sans SC；58条导航已配置但未逐条播放。用户取舍与视觉签收仍待完成。

## V2 续作记录（2026-12-03 Asia/Shanghai）

在同一 Figma 文件新建独立页 [V2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=13-2)，未修改 V1 页面、主组件或变量。补齐全部服务、报名审核明细、排赛冲突与发布确认、预约详情与关闭影响、球队三身份与入队申请、手机后台菜单抽屉、定位检测失败，以及各页必要状态和 320/430 适配说明。索引见 [ui-review-v2](../design/ui-review-v2/README.md)。

本轮只改设计稿与设计文档。未改业务代码，未 pack、部署或执行 Migration。已配置 26 条 V2 同页原型，0 条播放回放。F01–F12 仍待决定。本稿不是已实现产品。

## V2.1 设计修订（2026-12-03）

状态：设计修订完成，待用户审核。未开发业务功能，未合并。

对照代码：当前 main `d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`。相关合同文件相对此前核验的 `428ca59f` 没有变化；不得再把 `428ca59f` 称为当前最新 main。

本轮在 Figma V2 页修订 U07 入口映射、U08 取消预约、U09 权限文案、B09 单条审核与报名明细、B11 关闭条件，并补 B10 可发布到发布确认的入口。文档与审核图片草案见 `docs/design/ui-review-v2/`。

F01–F12、入口合并、功能去留仍待用户决定。原型实际回放因 Figma MCP 无法进入播放器而未执行，只做了反应结构检查。应用测试 / 构建 / 数据库 / 真机未执行。
