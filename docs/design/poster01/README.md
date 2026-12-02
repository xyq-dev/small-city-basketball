# POSTER01 v1：可编辑设计与实现映射

2026-12-02 Asia/Shanghai。沿用用户选定的渔网杯海报生成器视觉，嵌入小城市篮球现有后台壳。功能代码已由 PR #58 合入 main，本次补齐可编辑设计和交接，不改动运行代码。

- [Figma：小城市篮球｜海报工作台 POSTER01 v1](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-180)
- 功能合并提交：`8735835b34d76831d9acf47896dda240a930271b`；本次开始时 main：`49b9b76717c87372c6db1e0a2291b8872d81d2a6`。
- 原站源码：`8bf23f0caca38dc92d1aa2f4dde91f0f90cf398a`。源站、Windows 工作区及生产均未改动。

## 页面与跳转

| 设计节点                                                                   | 画面           | 尺寸      | 实现与操作                                               |
| -------------------------------------------------------------------------- | -------------- | --------- | -------------------------------------------------------- |
| [4:180](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-180) | 桌面海报编辑   | 1440×900  | `/posters`；模板、字段、背景、预览、两套提示词           |
| [4:464](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-464) | 手机海报编辑   | 390×844   | 同一路由；模板横向浏览，表单与预览纵向排列               |
| [4:659](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-659) | 桌面赛事预演   | 1440×900  | `/posters/tournament`；分组、赛程、备份、导出            |
| [4:844](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-844) | 手机赛事预演   | 390×844   | 同一路由；控制区纵向排列                                 |
| [4:916](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-916) | 海报结构预览   | 390×844   | 编辑页内预览；合成比赛信息，不代表真实成图               |
| [4:936](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-936) | 抽签舞台       | 1440×900  | 赛事页内抽签标签；锁定名单后逐队/全部揭晓                |
| [4:956](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=4-956) | 状态与交互说明 | 1440×1014 | 加载、空白、无密钥、无权限、生成中、失败、清空、抽签锁定 |

“海报制作”和“赛事赛程”切换内部路由。模板、字段、预览在同页联动；复制分别输出图片和 Remotion 提示词。清空只清当前账号/机构的本机草稿，并须确认。赛事备份/导入用于本地预演；打印使用独立窗口。AI 成图限 ACTIVE 平台管理员，缺少专用密钥时禁用；批次顺序生成，失败后只允许手动恢复未完成部分。所有预演均不写入正式赛程或比分。

状态页是设计说明，不额外向运行页面增加“查看状态”按钮。Figma 交互说明不等于已连接完整点击原型；真实操作以代码及浏览器测试为准。

## 可编辑资产与实现依据

页面由文字、矢量、Auto Layout 和组件实例构成，没有将整页截图作为设计内容。最终结构核对：408 个文字节点、32 个组件、196 个实例。复用区节点 `4:37`，包含导航、按钮四态、字段、模板卡、统计卡、图标和品牌标记。图标取自项目实际 Lucide SVG，品牌取自现有代码；无新增图片生成。

颜色使用 `POSTER01 / 原色` 和 `POSTER01 / 页面` 两层变量；控件圆角 8、面板圆角 17、常用间距 16。尺寸、节点与源码位置见 [spec.json](spec.json)。后台基础色与模块 CSS 是最终实现依据，不更改已有全站主题。

| 内容                          | 源码                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| 后台入口、权限及账号/机构范围 | `apps/admin/src/poster-studio/PosterStudioPage.tsx`、`context.tsx`                                   |
| 海报与提示词                  | `apps/admin/src/poster-studio/PosterPage.tsx`                                                        |
| 赛程、分组、抽签              | `apps/admin/src/poster-studio/tournament/`、`lib/tournament*`                                        |
| 模块样式                      | `apps/admin/src/poster-studio/styles/`                                                               |
| 受控图片生成                  | `apps/admin/src/poster-studio/components/poster-image-generator.tsx`、`apps/api/src/poster-studio-*` |

## 验收与差异

已逐一查看七个 Figma 画面，并修正容器宽度、手机头部、草稿栏、来源标记、抽签舞台布局及统计卡裁切；重复统计卡改为组件实例。实际页面已有八张 1440×900 / 390×844 [浏览器截图](../../evidence/poster01/BROWSER_QA.md)，专项浏览器 6/6 通过，完整 CI 见[最终记录](../../evidence/poster01/CI_REVIEW.md)。本次仅设计与文档，未重复运行应用测试。

这是基于已实现页面的可编辑设计重建，**不宣称逐像素还原**。代码字体栈为 Arial / PingFang SC / Microsoft YaHei；此前验收浏览器中文实际使用 Noto Sans CJK SC，Figma 可用字体采用 Noto Sans SC。字形、换行、局部间距及预览背景存在差异。实时网页捕获脚本因网络 `ERR_EMPTY_RESPONSE` 未提交，使用既有浏览器截图对照；临时入口注入已完整还原。原站同状态像素差分、微信/Safari 真机和真实付费成图未执行。

部署说明见[POSTER01 部署交接](../../handoffs/POSTER01_DEPLOY.md)。密钥后续另配，不把合成预览当作上游连通结果。
