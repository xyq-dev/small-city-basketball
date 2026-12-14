# UIR01-ADMIN · 管理端实施切片

2026-12-03 Asia/Shanghai；REVIEW / LOCAL_ONLY；负责人：Codex contract_audit，集成人：Codex root。

- 工作目录：`/workspace/scratch/62df5b551299/scb-uir01-admin`；origin：`https://github.com/xyq-dev/small-city-basketball.git`。
- 开工分支：`task/uir01-admin`；HEAD：`ec4a14239534e0f0a4169ab63d02d920d6fb118c`；开工工作区干净。
- 允许：报名列表/详情及相邻样式和测试、排赛发布确认、移动后台菜单及测试、本交接记录。不得改 API、权限规则、yuwang 文件、首页方向或一级栏目；不新增批量审核。
- Git：只做本地定向提交供 root 整合；不 push、开 PR、合并、删分支或部署。依赖软链复用 root 安装，不提交依赖。

## 实施依据与合同

沿 UIR01 V2.1，旧稿 B09 `16:656` / `16:1226`、明细 `30:398`；B10 `17:955` / `17:1029`；B12 `18:1154`。设计负责人已交付独立实施页 [41:120](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=41-120)：桌面列表选中/未选 `41:288` / `41:806`，手机 `41:480` / `41:880`；手机明细石鼓青锋 `42:1950`、祥山待补正 `42:1972`。这些节点已在协作中确认交互，尚未完成运行截图对照。

列表增加单选和“审核所选报名”去实际详情；各行明细仍可独立打开。详情的操作完全由服务端 capabilities 决定，不从列表状态或角色猜测权限。CHANGES_REQUESTED 不等于可批准，仍可按 canReject 拒绝。

排赛复用保存、同版本冲突检查与显式发布确认，保留首次正式发布权益说明。菜单复用现有焦点陷阱、Escape、路由关闭和动态权限导航。

## 验证与未完成

### 切片一：报名选择与实际详情

列表原生 radio 保证单选，行明细与所选报名入口均指向真实 `/entries/:id`；没有列表内第二套审批。确认区明确球队/名单版本/状态，退回和拒绝原因留空或纯空格时禁用确认。待修改状态仍按 canReject 显示拒绝，不伪造批准权限。

2026-12-03 Asia/Shanghai，Node 24.22.3 / npm 11.19.1 / Linux：

- `npm run test --workspace @small-city-basketball/admin -- src/registration/RegistrationPages.test.tsx`：11 项通过。首次运行因帮助文案被包含进 label 造成两个查找失败，已将帮助说明改为独立 aria-describedby，修正后全量定向复跑通过。
- `npm run typecheck --workspace @small-city-basketball/admin`：通过。
- 对本切片四个代码文件执行 Prettier：通过。

本地提交 `f5a762e9b349e76999652ee25b5411c9c02f47d0`，未由本辅助代理推送，待 root 整合。

### 切片二：正式发布对象与手机菜单

正式发布确认增加赛事名称、赛程版本和赛事版本；禁用发布入口旁明确未保存/未检查的前提。原服务端版本、冲突、资格和权益核验不变。

移动菜单展开时锁定背景滚动，关闭、路由跳转、卸载或恢复桌面视口时恢复原滚动状态；原焦点机制和权限导航保持，触发按钮关联导航面板 ID。

2026-12-03 Asia/Shanghai，相同 Linux/Node 环境：

- `npm run test --workspace @small-city-basketball/admin -- src/scheduling/SchedulingPages.test.tsx src/App.test.tsx`：22 项通过，覆盖冲突禁发、取消不写入、明确发布对象，以及菜单 Escape/遮罩/路由/视口变化/卸载恢复。
- `npm run test --workspace @small-city-basketball/admin -- src/RuntimeApp.test.tsx`：19 项通过。
- `npm run typecheck --workspace @small-city-basketball/admin`：通过。
- 对本切片四个代码文件执行 Prettier：通过。

本地提交 `27436b7363eac17bc3f22b719c1f2d0bfc821cbb`，未由本辅助代理推送。

### 切片三：触控、四尺寸浏览器与截图

新增 `playwright.uir01-admin.config.ts` 与 `tests/e2e/uir01-admin.spec.ts`，独立端口4285 / API模式 / 显式合成数据拦截，不连接真实后端。配置设置 `SCB_UIR01_ADMIN_E2E=1`；普通演示套件不执行这份专用测试。原建议路径 `tests/e2e/admin.spec.ts` 实际不存在，参考的是 `organizer-console.spec.ts` 与 `yuwang.spec.ts`。

单选改为44px以上的可点击label，球队文字也能选中；明细链接位于label之外。实看截图发现旧通用输入样式的46px最小高度影响radio焦点外框，已将radio排除；断言原生圆点20×20且label≥44。320宽页头原本将导航标题挤成逐字竖排，已按root批准仅在API模式≤430宽隐藏重复“机构工作台”面包屑，当前页标题单行省略，完整页内标题保留。

验证环境：Linux，Node 24.22.3 / npm11.19.1，`/tmp/chromium` 158.0.8127.0。此浏览器不同于仓库CI官方151，不能混称同环境验收。

- `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium ./node_modules/.bin/playwright test -c playwright.uir01-admin.config.ts`：1440×900、390×844、320×844、430×844，15项通过、1项桌面菜单不适用跳过。覆盖点击队名单选、独立明细/所选详情真实路由、退回取消零写入、拒绝原因及版本请求、无审核能力、冲突禁发/重新检查/发布确认对象与版本、菜单Escape/遮罩/路由和滚动恢复；均断言无页面横溢出，≤430页头标题保持单行。
- 单选触区调整后重跑 RegistrationPages：11项通过；admin类型检查通过。
- `./node_modules/.bin/tsc --project tsconfig.tests.json`：通过。
- `git diff --check`：通过。没有后端或数据库测试执行。

四尺寸31张当前视口PNG位于本worktree `test-results/uir01-admin/`，未纳入本地提交；root可用来归档和独立对照。列表截图已滚动到“球队报名”区域，详情和确认区截图分别展示，不冒称完整报名工作台已按V2重新布局。实看了手机选中、320详情、手机原因空白、1440发布确认及手机抽屉，修复上述两处可复现问题。Figma为独立可编辑设计稿，当前仍保留既有页壳、规则/冻结区域与文案密度，未完成逐像素对照验收。

第一条整合操作：root cherry-pick本辅助代理最后提交，再在同一实施HEAD跑规定CI与独立验收；`package.json`、CI和总任务卡由root单写。本地只有依赖软链未跟踪，不纳入提交。Grok验收仍未执行，本辅助浏览器检查不等同Grok。

没有后端合同或数据库结构变更，Migration 未编写、未执行；没有生产操作。

## Root最终整合记录

上述独立worktree记录为实施阶段历史；成果已整合进PR65最终source `de43aa19976e3772e3b30573652cc44ed37a0d46` 并合并 `fce99f4f0f133be0ae21ff34b5624f489d2c1b3c`，后续验收修复见[最终证据](../evidence/UIR01/CI_REVIEW.md)。本轮临时worktree与本地任务分支已清理，未触碰用户Windows目录或设计分支。
