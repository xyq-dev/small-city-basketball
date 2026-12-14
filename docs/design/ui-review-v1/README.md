# 小城市篮球 · 前后端 UI 改版审核 V1

日期：2026-12-03（Asia/Shanghai）。任务：UIR01。状态：**设计候选已生成，等待用户审核功能去留；尚未批准实施**。

本轮只提供 GitHub 修改文档和可编辑 Figma，不修改业务代码、数据、权限、价格或生产配置。用户端指微信小程序；管理端指管理员操作界面，不是重写 API。

- [Figma 文件](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE)
- [功能盘点与待决定矩阵](FUNCTIONS.md)
- [按钮、跳转和状态](INTERACTIONS.md)
- [后续修改范围与验收计划](CHANGE_PLAN.md)
- [交接与可复制提示词](../../handoffs/UIR01.md)
- [机器可读设计索引](manifest.json)
- [任务记录](../../tasks/UIR01.md)

## V2 续作（2026-12-03）

在同一 Figma 文件新建独立页 [V2](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=13-2)，保留本目录 V1 画板与结论。二级页、状态与适配说明见 [ui-review-v2](../ui-review-v2/README.md)。功能去留仍待决定。V2 是设计稿，不是已实现页面。

## 代码依据

已核验 GitHub main：`428ca59fcd53334c0e3aa4fa6c9faaf08934f077`。仓库 `xyq-dev/small-city-basketball`，文档分支 `docs/ui-review-v1`。通过 GitHub/Figma 连接器操作，没有本地 checkout 核验结果；历史 Windows 目录不是本轮执行事实。接手者先核验实际目录、远端、HEAD、当前分支和未提交改动。

小程序 `app.json` 在该 SHA 有 **74 条路由（6 主包＋68 子包）**。本轮六个用户端画板和管理端主要画板不是全量74页重设计，也不决定任何功能删除。未单独画出的二级流程仍沿用现有能力，按用户取舍再补画。

## 画板索引

| 画板 | 尺寸 | Figma |
| --- | --- | --- |
| U01 · 小城市篮球 | 390×844 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-138) |
| U02 · 赛事 | 390×844 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-216) |
| U03 · 赛事详情 | 390×844 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-279) |
| U04 · 同城服务 | 390×844 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-328) |
| U05 · 球队 | 390×844 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-408) |
| U06 · 我的 | 390×844 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=3-474) |
| B01 · 工作台 | 1440×900 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-161) |
| B02 · 赛事工作空间 | 1440×900 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-251) |
| B03 · 同城服务管理 | 1440×900 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-341) |
| B04 · 系统与扩展功能 | 1440×900 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-425) |
| B05 · 海报工具 | 1440×900 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-488) |
| B06 · 球队与球员 | 1440×900 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=4-559) |
| S00 · 两端共用状态 | 1440×1100 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=5-6) |
| D01 · 功能去留审核表 | 1440×1140 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=5-46) |
| B07 · 管理工作台 / 手机 | 390×844 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=5-114) |
| B08 · 定位与地图 | 1440×1000 | [打开画板](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=5-149) |

另有 [导览与组件页](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=0-1)。S00 是八类通用状态说明板，不是八个真实业务状态都已经接通；D01 是功能审核表，所有决定仍为“待决定”。B08 是配置内容区，采用1440×1000，未来应放回系统管理壳。

## 视觉与可编辑资产

页面使用原生文字、Auto Layout、组件实例和项目现有 SVG；未把效果图或页面截图当作整张 Figma 图层。品牌深蓝和橙色沿用项目方向，本稿为新的候选布局，不替换既有已确认基准。

| 项目 | 本稿规则 |
| --- | --- |
| 主色 | 深蓝 `#132C49`，橙 `#FF6B2D` |
| 背景与正文 | `#F5F7FA` / `#FFFFFF`；正文 `#152C43`；弱文字 `#64748B` |
| 边框 | `#E1E7EF` |
| 字体 | Figma：Noto Sans SC，正文14/16，标题20/28，辅助12；大宣传文字另列 |
| 间距 | 4 / 8 / 12 / 16 / 24 / 32 |
| 圆角 | 卡片12，按钮/输入8 |
| 控件 | 常规按钮、输入高44；移动端热区实现时至少44 |
| 用户端 | 390×844；保留首页、赛事、同城、球队、我的五入口 |
| 管理端 | 1440×900；侧栏224、顶栏72；内容区按需滚动 |
| 手机后台 | B07 390×844，侧栏改菜单、表格改卡片 |
| 原图标 | `apps/wechat/assets/figma/*.svg`；具体名单见 manifest |
| 图片 | 未新增摄影或整页图片填充；海报展示为可编辑结构示意 |

变量含原色与语义层；共用按钮、输入、导航、列表、赛事卡、赛程卡、数据卡、服务卡、功能卡、状态卡使用主组件和实例。组件与变量 ID 见 manifest，后续通过 Figma 导出 SVG，优先直接复用仓库原图标。

字体差异：小程序首选栈包含 Noto Sans SC；当前后台为 Inter/PingFang SC/Microsoft YaHei/system-ui 等。本稿后台采用已可用的 Noto Sans SC，不能宣称和生产字体逐像素一致。后续在目标环境同尺寸截图校正字形及换行。

首页由效果图中的摄影区调整为可编辑品牌文字区；没有可授权的实景素材时不填假照片。该调整仍属于候选稿，用户可决定是否恢复摄影封面。

## 原型与验证范围

已配置 **58 条主要导航跳转**：小程序五入口、青锋杯列表到详情及返回；后台七个导航入口在六张主要画板之间切换。“更多应用”暂到系统与扩展总览。没有为未设计的其他赛事绑定到错误的青锋杯详情。

保存、报名、预约、收退款、发布、生成等业务按钮不执行真实操作；未画的二级页面按交互文档继续设计。没有宣称全业务点击原型或业务联调完成。

已检查16张业务/说明画板的结构、字体及横向边界，并查看导出的画面；检查发现后修正相连赛事的状态、部分技术文案和占位跳转。最终复核证据见 [任务卡](../../tasks/UIR01.md) 和 manifest。没有运行应用单测、构建、真实数据库、微信开发者工具/真机或生产测试。本轮无 Migration 编写或执行。

## 审核方式

用户按“功能编号＋保留/合并入口/暂不展示/需要了解”做决定。**暂不展示不等于删除代码、记录或停用服务**。以本稿“提案”标记为准，不把已有能力标成没用，也不因画了按钮就声称后端已有相应接口。

视觉通过、功能取舍和实现授权分别记录。下一位协作者先继续设计与核对；在用户未确认取舍前，不实施功能删减。

## V2.1 链接（仅追加，不改写上文）

V2.1 设计修订说明与审核图片：[`docs/design/ui-review-v2/README.md`](../ui-review-v2/README.md)。V2.1 纠正了全部服务里「赛事招募」「球队档案」与当前代码不一致的去向；该偏差曾出现在 V1 功能说明的归并候选中，V1 历史正文不在本轮改写。
