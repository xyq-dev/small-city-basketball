# YUWANG01 v1 · 场馆预约设计交付

2026-12-02 Asia/Shanghai。首批实现已由 [PR #59](https://github.com/xyq-dev/small-city-basketball/pull/59) 合入 main；代码合并提交 `0c94844f8de41980dd30df29f5d30eec2fa960b8`。这是对首批实际功能的可编辑设计整理，不代表全量渔网杯迁移完成。

[Figma 页面](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=10-553)新增独立 `YUWANG01 v1 · 场馆预约` 页，已有 POSTER01 页和组件保持。画面由文字、Auto Layout、变量和组件实例组成；没有把页面截图作为整张开发图层。

## 画面与尺寸

| 画面           | 尺寸     | 节点                                                                         | 预览                                |
| -------------- | -------- | ---------------------------------------------------------------------------- | ----------------------------------- |
| 桌面工作台     | 1440×900 | [13:541](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=13-541) | [desktop.png](previews/desktop.png) |
| 手机工作台     | 390×844  | [13:699](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=13-699) | [mobile.png](previews/mobile.png)   |
| 未确认操作恢复 | 390×844  | [13:774](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=13-774) | [unknown.png](previews/unknown.png) |
| 关闭影响核对   | 640×377  | [13:855](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=13-855) | [close.png](previews/close.png)     |
| 状态与交互说明 | 1400×725 | [13:872](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=13-872) | [states.png](previews/states.png)   |

工作台为固定视口，内容区纵向滚动，下方保留新增时段和预约订单，不把首屏截图视为全部内容。合成场馆、管理员、2099年日期和订单均为示例。

## 组件、变量与素材

- 复用原有 SCB 矢量品牌、导航、图标和次级按钮；新增主按钮、字段、状态、时段行、预约行五个主组件，其他页面用实例。
- [组件区](https://www.figma.com/design/dQmc6uKRnOLxNp63wR7dil?node-id=11-539)；精确节点和变量 ID 见 [spec.json](spec.json)。页面构建脚本 [figma-build.js](figma-build.js) 记录已使用的结构，依赖同文件现有组件/变量，不是运行时代码或通用一键导入器。
- 原色和语义变量分开；`surface`、`host` 复用旧原色。实际 CSS：背景 `#f5f7fa`、正文 `#152c43`、深蓝 `#132c49`、橙色 `#ff6b2d`、边框 `#e8edf2`、弱文字 `#8391a3`。
- 页面卡片圆角9、间隔20；新表单控件高44、圆角8；桌面边距36/卡片内距24，手机18/16。沿用既定蓝橙品牌，没有重新定义全站主题。
- Figma 可用字体为 Noto Sans SC；当前代码字体栈为 Inter、PingFang SC、Microsoft YaHei、system-ui、-apple-system、sans-serif。二者并非完全相同，未声称逐像素还原。
- 没有新增摄影、第三方付费资产、Code Connect 映射或整页图片填充。

## 按钮与流程

| 操作             | 实际作用及限制                                                                  |
| ---------------- | ------------------------------------------------------------------------------- |
| 场馆预约入口     | 当前机构 ORG_OWNER/ORG_ADMIN 进入 `/yuwang`；访客先登录，其他角色不获得管理权限 |
| 管理机构场地     | 使用原机构场地管理入口；不是创建第二套源项目身份或库存                          |
| 选择场地供给     | 重读该场地、条款与开放时段；最多显示最近200项可管理供给                         |
| 查看当前服务条款 | 沿用现有服务条款展示；条款不是付款确认                                          |
| 晚场参考         | 明确选择19:00或19:30时带入120分钟；自定义20:15不受限制                          |
| 保存开放时段     | 调用既有 API；核验审核、发布、资格、版本和占用；操作中/待核对时阻止重复新请求   |
| 关闭此时段       | 先显示取消关联预约/约赛的影响，选择非敏感原因并勾选确认才允许提交               |
| 核对原结果       | 用原 commandId 查 receipt；仅404后允许显式原编号重试，不自动换编号 POST         |
| 查看预约         | 使用当前机构订单的既有详情；列表仅 COURT、最多200条，不扩展隐私字段             |

加载、空白、错误/409、选中/禁用、未登录/无权限和未知结果见第五画面。付款始终 `NOT_ENABLED`，预约“已确认”不表示已付款。

## 检查与已知差异

已实际查看上述五张 Figma 导出 PNG；文字层级、中文换行、控件间距、视口滚动和关闭确认文案可读，未发现本次画面的相互覆盖。结构读取确认五画面没有 IMAGE 节点，旧 POSTER01 页存在。结构读取的 child-width 检查没有发现溢出，不等于所有隐藏内容或每个嵌套实例的自动检测。

与 [实际运行截图](../../evidence/YUWANG01/README.md) 同为1440×900/390×844基准：字体回退、桌面标题按钮排列、部分导航图标与选中样式、系统日期选择器外观仍有差异；设计稿是可编辑结构参考，运行截图才是本次实现证据。未为了匹配整理稿而改写已验证的后台壳。没有连接提交动作的 Figma 原型，关闭面板不是可执行生产操作。未安装或运行 Impeccable 检测器，以上为人工检查。

本批没有更改微信小程序 UI，也没有进行生产页面或微信/Safari真机验收。球队经费、公益、夜市、成长等后续模块不以本设计宣称完成。见 [融合映射](../YUWANG_INTEGRATION.md)、[CI与合并证据](../../evidence/YUWANG01/CI_REVIEW.md)、[部署交接](../../handoffs/YUWANG01_DEPLOY.md)。
