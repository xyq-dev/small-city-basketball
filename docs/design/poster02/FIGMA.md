# POSTER02 V2 · 可编辑Figma交付

2026-12-03 Asia/Shanghai。用户已确认V2方向并授权设计、实现与验收。此文仅报告设计实际成果，应用实现/CI/生产状态由主任务另记。

## 文件与保留边界

- [POSTER02新页](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=25-539)：31个页面/视图/状态板，17个本地组件、18个语义变量、14个文本样式。
- 原文件中的POSTER01 `0:1`、YUWANG01 `10:553`、AUTH01 `18:568`保持，未覆盖历史稿；本轮没有编辑另一个UIR01/UIR02文件。
- 已读取目标文件的订阅库并按范围检索。未命中海报工作台整页组合，通用Material/Simple组件与既有SCB不一致；采用既有本地品牌SVG和Lucide图标，补充本模块专用组件，没有切换品牌或引入Apple库。
- 仓库未找到本模块Code Connect映射；此轮未新增/发布Code Connect。所有新UI为文字、Auto Layout、组件实例和变量；没有贴整张PNG作为设计稿。

## 页面与节点

| 画面                                  | 真实节点                                                                       | 尺寸     |
| ------------------------------------- | ------------------------------------------------------------------------------ | -------- |
| PS01 · 海报内容 / 桌面                | [26:539](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=26-539)   | 1440×900 |
| PS01 · 海报内容 / 手机H5              | [26:630](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=26-630)   | 390×844  |
| PS04 · 核对与输出 / 手机H5            | [26:680](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=26-680)   | 390×844  |
| PS02 · 更换模板 / 桌面                | [31:646](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-646)   | 1440×900 |
| PS02 · 更换模板 / 手机H5              | [31:728](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-728)   | 390×844  |
| PS03 · 样式与素材 / 桌面              | [31:785](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-785)   | 1440×900 |
| PS03 · 样式与素材 / 手机H5            | [31:846](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-846)   | 390×844  |
| PS05 · 提示词输出 / 桌面              | [31:886](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-886)   | 1440×900 |
| PS05 · 提示词输出 / 手机H5            | [31:943](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-943)   | 390×844  |
| PS06 · AI成图 / 桌面                  | [31:979](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-979)   | 1440×900 |
| PS06 · AI成图 / 手机H5                | [31:1038](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1038) | 390×844  |
| PS07 · 赛事设置与分组 / 桌面          | [31:1076](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1076) | 1440×900 |
| PS07 · 赛事设置与分组 / 手机H5        | [31:1139](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1139) | 390×844  |
| PS08 · 赛程与比分 / 桌面              | [31:1185](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1185) | 1440×900 |
| PS08 · 赛程与比分 / 手机H5            | [31:1249](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1249) | 390×844  |
| PS09 · 导出与备份 / 桌面              | [31:1292](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1292) | 1440×900 |
| PS09 · 导出与备份 / 手机H5            | [31:1344](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1344) | 390×844  |
| PS10 · 抽签准备 / 桌面                | [31:1375](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1375) | 1440×900 |
| PS10 · 抽签准备 / 手机H5              | [31:1425](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1425) | 390×844  |
| PS11 · 抽签揭晓 / 大屏                | [31:1454](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1454) | 1440×900 |
| PS11 · 抽签揭晓 / 手机H5              | [31:1475](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1475) | 390×844  |
| PS12 · 共享状态与恢复动作             | [31:1496](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=31-1496) | 1200×892 |
| PS07B · 球队与分组 / 桌面             | [32:1130](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1130) | 1440×900 |
| PS07B · 球队与分组 / 手机H5           | [32:1206](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1206) | 390×844  |
| PS08B · 排名与晋级 / 桌面             | [32:1260](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1260) | 1440×900 |
| PS08B · 排名与晋级 / 手机H5           | [32:1312](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1312) | 390×844  |
| PS09B · 确认导入备份 / 桌面           | [32:1343](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1343) | 1440×900 |
| PS09B · 确认导入备份 / 手机H5         | [32:1396](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1396) | 390×844  |
| PS06B · AI部分完成与结果未知 / 桌面   | [32:1428](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1428) | 1440×900 |
| PS06B · AI部分完成与结果未知 / 手机H5 | [32:1476](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=32-1476) | 390×844  |
| PS12B · 加载空白与控件语义            | [40:1337](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=40-1337) | 1200×722 |

PS04桌面预览在PS01桌面右栏；PS12两张为状态规范板，尺寸是规范画布而非设备视口。31个节点不等于31个独立产品路由。手机为管理后台响应式H5，不是用户五入口H5或微信小程序。

## 组件、数值与互动

- 17个本地组件：primary/secondary/danger/disabled按钮、通用字段、日期/星期/时间、红/蓝球队字段、模板卡、比赛行/手机比赛卡、分组行、状态卡、共享桌面侧栏/页头/手机页头等；重复控件实际为实例。
- 日期拆为date输入、派生只读星期、time输入；队名为自由输入，球服色另有44px选择区；结构预览球队字色与示例红/蓝对应，不把两队都画成白色。
- 桌面1440×900，224px侧栏、72px顶栏、420px编辑与724px预览；手机390×844。1024/320/430为后续实际实现适配验收尺寸，没有把生成图尺寸冒充这些目标尺寸。
- 字体统一Noto Sans SC；本次31视图共检查752处文本引用，字体、样式绑定均通过。真实Web继续既有自托管Noto CJK SC及系统fallback；二进制/动态姓名fallback与Figma字形仍有差异。
- 颜色/间距/圆角绑定18个限定scope变量；文本绑定14种Noto字号/字重样式，不仅仅存放了一套未使用的token。主要动作深蓝白字；选中态不采用小白字压橙底。
- 交互意图：模板/内容/样式/输出保留同一form；手机核对→返回编辑不重建草稿；AI批次保持原快照，未知不自动重试；预演/抽签与正式赛事隔离。具体按钮合同见[PAGES](PAGES.md)与[FUNCTIONS](FUNCTIONS.md)。
- 状态板覆盖20类默认外状态：读取/保存/字段/复制/背景失败、AI配置中/失败/未配/无权/运行/未知/完成、无草稿/无预演、导入失败、未登录/强制改密/撤权及禁用/焦点语义。hover/pressed/focus实际行为由代码与浏览器验证，本稿未冒称Figma播放器回放成功。

## 已执行的结构与视觉检查

### 按钮到节点/代码的追溯

以下为设计与代码交接映射，**不是已配置或已回放的Figma prototype连线**。实际数据动作由实现代码负责，不能用切到成功画板代替请求。

| 来源操作                  | 对应Figma目标（桌面 / 手机）                            | 真实代码入口或动作                                                         |
| ------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------- |
| PS01更换模板              | `31:646 / 31:728`；选择后回`26:539 / 26:630`            | `/posters`同一form切templateId，不新建草稿                                 |
| 内容 / 样式与素材 / 输出  | `26:539 / 26:630`、`31:785 / 31:846`、`31:886 / 31:943` | PosterPage页内区段，切换保留当前输入/滚动上下文                            |
| 手机核对预览 / 返回编辑   | `26:680` ↔ `26:630`                                     | 同路由显示核对视图，返回不重挂form                                         |
| 复制图片/视频/全部        | PS05同画面                                              | 按当前输入生成并复制；失败保留文本可手工选择，不导航到假成功页             |
| AI成图 / 确认生成         | `31:979 / 31:1038`；部分/未知状态`32:1428 / 32:1476`    | `/posters`中原PosterImageGenerator，真实响应决定后续；平台权限与配置核验   |
| 工具导航：赛程预演        | `31:1076 / 31:1139`                                     | `/posters/tournament`，本机预演                                            |
| 球队与分组                | `32:1130 / 32:1206`                                     | 同预演workspace的分组视图，保留现有拖动/点选/顺序控制                      |
| 赛程与比分 / 排名与晋级   | `31:1185 / 31:1249`、`32:1260 / 32:1312`                | 同预演页现有赛程和排名/晋级状态，不创建正式赛果                            |
| 导出与备份 / JSON导入确认 | `31:1292 / 31:1344`、`32:1343 / 32:1396`                | 同页导出/文件读取与原校验；确认后才替换当前预演                            |
| 工具导航：抽签舞台        | `31:1375 / 31:1425`                                     | `/posters/tournament?view=draw`，进入现有抽签准备                          |
| 锁定、揭晓、大屏与返回    | `31:1454 / 31:1475` ↔ `31:1375 / 31:1425`               | 抽签本机状态及原全屏API，不新建云共享路由                                  |
| 异常/空白/加载恢复        | `31:1496`与`40:1337`                                    | 按真实状态重试读取/保存、返回/选取文本；无原任务查询能力时不绘制假查询按钮 |

- [最终结构审计](figma/audit.json)：31视图均有真实文字/实例；image填充0、错误字体0、未绑定文本样式0、横向文字超出画框0。只检查水平边界；长内容在手机画框以下代表需滚动的内容，不据此宣称运行时滚动已验。
- 已实际查看桌面/手机编辑、更换模板桌面、手机赛程、手机AI部分完成与未知、大屏抽签六张代表图；核心date/星期/颜色做定向修正后复看。手机AI提示改成用户可理解的再次计费说明。
- 最终选定图在[截图目录](figma/screenshots/)，PNG签名、尺寸、hash见[截图manifest](figma/screenshots/manifest.json)。没有复抓短期截图URL。
- 构建/修正片段与回读ID保存在[figma记录](figma/README.md)；是过程记录，禁止不核验画布就重跑创建片段。

## 差异与未验证

- 可编辑结构预览使用深蓝、真实文字与整体比赛信息卡，未把概念图中的运动艺术背景、人物或海报图片当实际输出素材；沿实现原HTML预览与用户背景。
- 侧栏是既有七组壳的语义复用示意，未逐个重画现网全部图标或机构切换细节；本任务不以Figma示意替换已确认全局壳。核心编辑保留420/724结构，其他视图按真实业务逐步呈现，不能因为简图删除完整字段。
- 比分/排名/导入/AI状态均为合成示例，未调用付费AI、未生成正式文件或修改任何赛事/账号。导入确认等静态节点不等于真实业务请求已完成。
- 未配置/回放Figma交互原型，未做逐像素同图还原声明；Safari、真实手机键盘、微信、生产与应用截图验收由后续实现另记。本轮Figma不操作数据库或Migration。
