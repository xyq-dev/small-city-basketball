# ACCOUNT03 · 我的 V3

## 目标与来源

- 2026-12-15 Asia/Shanghai，面向小城市篮球微信小程序的「我的」主页面。用户授权独立推进设计、代码、检查及合并，不发布。
- 基线：`81bb535189b92bc65e575b0fe5edff0421df0f23`。PR #74 的完整验收与名册修复继续单独评审，本任务不合并或修改其分支。
- 参考的 UI 库原名 workflow-ui-library，现名 [project-playbook，固定版本](https://github.com/xyq-dev/project-playbook/tree/a4bda0a116ca9c524088953be8cd52942d464d4b)。采用 [DESIGN.md](https://github.com/xyq-dev/project-playbook/blob/a4bda0a116ca9c524088953be8cd52942d464d4b/DESIGN.md)、[UI 检查表](https://github.com/xyq-dev/project-playbook/blob/a4bda0a116ca9c524088953be8cd52942d464d4b/checklists/ui-review.md) 的现有组件复用、真实状态、触摸区域和窄屏验证规范。
- 项目现有规则见 [UI005](../UI005_WECHAT_REDESIGN.md)、[UI_SPEC](../../UI_SPEC.md)。四项小程序导航按当前 main 保留。

## 可编辑设计稿

[同一 Figma 文件的「我的 V3」设计区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=192-4564)

| 设计状态 | Figma |
| --- | --- |
| 已登录 | [192:4211](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=192-4211) |
| 游客 / 微信可用 | [192:4360](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=192-4360) |
| 游客 / 微信未配置 | [192:4462](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=192-4462) |
| 四项底栏组件 | [192:4188](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=192-4188) |

设计图采用 390px 宽的完整滚动内容展示，实际页面顶栏与底栏保持项目固定行为。示例使用合成身份，不预设生产角色/赛事/数据。现有 Figma 旧版留档，不删除其他设计。图片见 [Figma 导出](figma-v3.png)。

## 视觉参数

| 项 | 规格 |
| --- | --- |
| 背景、卡片 | #F5F7FA、#FFFFFF；边距 16px；组间 12px；卡片圆角 16px，身份卡 22px |
| 品牌 | 深色身份卡 #111827；主文字 #132C49；次要文字 #64748B；强调色 #FF6B2D、浅橙 #FFF0E8；不使用白字压在低对比橙底上 |
| 类型 | Noto Sans SC，系统中文字体作为回退；身份 24/36，分组 16/24，正文 14/22，说明 12/18 |
| 快捷项 | 四项等宽，图标 24px / 浅灰底 40px；长中文可以换行；控件触摸高至少 44px |
| 菜单 | 行高至少 52px，统一 22px 图标；可换行内容自适应高度；分隔线 #E1E7EF |
| 底栏 | 复用 scb-nav，首页 / 赛事 / 直播 / 我的；原有选中、胶囊与安全区 |

素材使用 `apps/wechat/assets/uir01/icons/` 的现成图标，保持代码与稿件同源。不采集用户微信头像、不新增统计数字。

## 页面与交互

- 已登录：深色身份卡显示实际账号昵称及现有组织/球队身份摘要。事务四项保留已有路由或预约展开；预约选择面板放在快捷项之后。素材卡包含上传素材、我的投稿；篮球活动包含我的球队、比赛记录、关注与收藏、消息通知；服务与设置包含办赛服务、更多服务、账号与隐私、帮助与反馈。低频入口继续折叠，角色工作台、机构管理与独立平台权限仍按原条件显示。已有账号安全、注销、退出、继续操作及订单选择流程保留。
- 游客：实际微信状态先于邮箱入口。微信未配置、读取失败、登录中、失败、未绑定等独立状态保持；游客可浏览公开赛事、同城服务、球队广场和全部服务。阅读和主动勾选继续分开，未同意不会自动登录或绑定。
- 邮箱登录、注册、找回及安全设置复用原业务流程和输入组件，明确错误与禁用状态，不变更 API 与权限。
- 窄屏检查 320/390/430，验证触摸、字重、图标、滚动与底栏；页面预览是 WXML/WXSS 的浏览器兼容渲染，不能视为官方微信运行时或真机验收。

## 实现及验收证据

[实际页面截图和 81 项几何检查](../../evidence/ACCOUNT03/ACCEPTANCE.md) 已归档。真实实现保持原有权限说明、协议状态和原生导航结构，窄屏长文案允许换行，不为匹配静态稿删去业务安全信息。
