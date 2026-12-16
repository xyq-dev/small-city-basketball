# FANUI02 · 设计交接

2026-12-16（Asia/Shanghai） · REVIEW / BRANCH_ONLY · [任务卡](../tasks/FANUI02.md) · [设计与交互](../design/FANUI02/README.md)

## 最新评审版本

2026-12-16（Asia/Shanghai） · [拍摄信息 03](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=276-6247) · [四屏预览](../design/FANUI02/06-capture-details.png)。基于草稿 PR #83 的 `4e701043316c66985ad00238e1aaf98554ff3e3e` 更新选填入口。已对照现有批次、原片字段并检查四屏 Figma 截图。地点和画面说明拟复用现有文本字段，本次未修改接口或持久化逻辑。

待开发后验证整批留空直交、只填一项、照片隐藏视频秒数、切换和移除文件后说明不串、取消不覆盖、保存后重开能清空、授权与输入互不影响。还需测窄屏、键盘和长文字。当前未做运行时验收。

## 一页流程参考

2026-12-16（Asia/Shanghai） · [一页上传 02](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=268-6268) 取代三步版作为当前方案。打开、选好、提交完成均已检查 Figma 截图与 390 × 844 文本边界。新增预览 [05-one-page.png](../design/FANUI02/05-one-page.png)。旧稿只补充异常、授权详情和审核规则。

实现验证需增加已登录且场次明确时全程不打字、同页选片提交、多场比赛不误选、人物声明未预选、两项授权默认关闭、主动授权后同步显示用途、账户归属不受默认署名影响等场景。本轮未执行代码或终端功能测试。

## 核验范围

- 仓库 `xyq-dev/small-city-basketball`，起点 `main` @ `49ce92e4f596ccfa4d165575b51a6b9b501dab3e`，目标分支 `design/fan-upload-v2`。工作目录 `/workspace/scratch/478695902abd`。本地浅克隆遇 TLS 证书校验失败，`git status --short --branch` 确认无本地检出，分支、HEAD 与 dirty 状态在本地均不适用。通过 GitHub 连接核对远端，使用 Git 对象和独立新分支提交文档。
- 阅读仓库协作规则、当前状态、任务表与 FANMEDIA01。对照 `apps/wechat/pages/{home,fan-upload,fan-submissions}` 的 WXML 和 JS，以及 `apps/api/src/fan-media-domain.ts`、`fan-media-service.ts`。现有页面在提交时才检查登录，上传异常后会退出循环。设计提出前置登录、逐份反馈和恢复处理。
- 在[微信 V2 画布](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=182-4186)新增[评审区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5705)及[组件区](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=256-5721)，未替换原首页或旧版稿。逐排打开 Figma 截图，检查 12 个 390 × 844 画板及组件区，复核按钮文字边界和两处主动换行。三张流程截图与一张组件截图在设计目录中。
- 仅设计与文档变更。未执行小程序构建、单测、API 测试、开发者工具或真机验收，未上传任何真实原片。未更改 API、数据库、存储策略和生产环境。应用 CI 以 GitHub 实际触发结果为准。

## 视觉确认后的实施检查

| 场景 | 验收要点 |
| --- | --- |
| 入口与选赛 | 首页须选赛事和场次，赛事级直达和比赛级直达不回退。快速切换、无赛事、无比赛、加载失败、登录取消及回跳各自有正确结果。 |
| 选片 | 取消、拒绝拍摄、混合文件、多次添加、超过剩余容量、单份过大、移除与文件失效均不误丢其他文件。 |
| 署名与授权 | 校验必填与长度。两个授权都关仍可投，商业字段随选择变化。人物声明独立，切换场次不得沿用旧条款。 |
| 上传 | 模拟分片失败、完成请求响应丢失、过期登录与重试，已完成文件不重复创建。未经确认完成的文件不得计入成功。 |
| 审核 | 同批三份中仅一份需修改，显示原因，重投新建一份。撤回投稿与按用途撤回授权分开验证。 |
| 视觉与运行 | 390 × 844 同状态截图对照，320 和 430 宽度补测。开发者工具与真机检查相册、摄像头、视频预览、弱网和安全区。 |

以上为后续验收计划。当前只请求评审设计，不请求发布、迁移或生产操作。
