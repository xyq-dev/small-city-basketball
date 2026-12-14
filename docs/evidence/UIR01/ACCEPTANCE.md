# UIR01 V2.1 直接验收与修复

2026-12-03，Asia/Shanghai；[实施 PR #65](https://github.com/xyq-dev/small-city-basketball/pull/65)。用户最新要求“你直接帮我验收，然后修复或合并，然后给我部署提示词”，本轮由 Codex 直接验收，独立审查与浏览器验收者均未参与业务实现；发现问题交 root 修复后重新验收。这不是 Grok 验收记录。

## 版本边界

实施基线 `d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99`。以下修复在提交前的工作区实测，当时 HEAD 为 `7e334fd21f2d5b3e220128b4c64035134a2df7ef`，因此不能将旧 HEAD 冒充修复后的版本。最终提交、同 HEAD CI、独立审查绑定和合并提交记录在 PR；合并前必须逐一确认下列源文件 blob 未变化。

| 文件 | 修复后受检 blob |
| --- | --- |
| `apps/wechat/utils/local-services.js` | `1f033bf25476cd9299efd3c3aa781d034cae655f` |
| `apps/admin/src/App.tsx` | `bb3656c44059db5797bcc8f34f22f2361f69f3bc` |
| `apps/admin/src/App.test.tsx` | `28e51b7a81793ffd4241759128d188c97d380501` |
| `apps/admin/src/registration/registration.css` | `d650e4e3165fac242b3063477faec003a8dd30a2` |
| `apps/admin/src/yuwang/yuwang.css` | `dd45d6018abb81374e84c270988a9233be959806` |
| `apps/wechat/test/x12-local-services.test.cjs` | `6ae2e6f67e254811c9238a5f6628822702a25322` |

## 发现、修复、复验

| 编号 | 问题与影响 | 修复及验证 |
| --- | --- | --- |
| UIR01-A01 / P2 | 取消预约收到 HTTP 200 但回执格式损坏，或收到其他预约/类型的回执时，原编号可能被清除，错误展示完成或允许新建请求 | 请求后的解析错误统一按未知结果保留原记录；POST 与原编号查询均校验 BOOKING 和原预约 UUID。独立 malformed、错对象、408/503/403/409 矩阵以及再次确认不重发、原编号核对恢复全部通过 |
| UIR01-A02 / P2 | 菜单打开后延迟聚焦之前立即按 Escape，事件落在抽屉外触发按钮，旧 aside 监听漏接，菜单和滚动锁残留 | 仅 menuOpen 时安装窗口 Escape 监听，关闭/卸载清理监听和 rAF，恢复原 overflow 并返回焦点。冻结 rAF 的单元测试与三个手机宽度的确定性浏览器回归均通过 |
| UIR01-A03 / 视觉 | 报名拒绝和关闭时段的禁用确认仍呈淡橙色，与设计灰态不同 | 两个确认区域局部使用 Figma `#eaf0f7` 背景、`#64748b` 文字；四尺寸 CSS 断言与实际截图通过，无全局样式重做 |

旧检查点发现的 HTTP 408 清原编号已在初始实施中修复；此次同时验证了该行为没有回退。未发现本轮剩余 P1/P2。

## 实际验证

Linux、Node 24.22.3、npm 11.19.1、Playwright 1.62.1，浏览器 Chromium 158.0.8127.0。独立浏览器用真实 admin 源码和明确标注的合成 API；原生检查用真实 Page 模块和合成传输。两者都不是生产数据或微信真机验证。

| 命令/检查 | 实际结果 | 证据 |
| --- | --- | --- |
| `npm run test:wechat` | 1668 项，1667 通过、1 Windows 平台跳过 | 全量包含新回执回归；本地原始日志 `/tmp/uir01-acceptance-wechat-final.log` |
| `node --test apps/wechat/test/x12-local-services.test.cjs` | 38/38 通过 | 已提交测试源码 |
| `npm run typecheck` | 退出 0 | `/tmp/uir01-acceptance-typecheck-final.log` |
| `npm run build` | 退出 0；已有 >500kB chunk 提示保留 | `/tmp/uir01-acceptance-build-final.log` |
| `npm run format:check`、`git diff --check` | 均退出 0 | `/tmp/uir01-acceptance-format-final.log` |
| App 组件测试 | 13/13 通过 | `/tmp/uir01-acceptance-menu-unit.log` |
| 独立原生恢复/响应/对象校验 | 7 + 8 + 2 项全部通过 | [恢复](acceptance/native-independent-result.json)、[响应矩阵](acceptance/native-response-matrix-result.json)、[错对象](acceptance/native-wrong-resource-result.json) |
| 独立既有 checkin 回归 | 2/2 通过 | 独立审查报告在 PR；未改变输入预校验 |
| 独立菜单单元复验 | 3 通过、10 按名称过滤跳过 | 独立审查报告在 PR |
| 独立后台浏览器 | 19/19 通过 | [结果与请求体](acceptance/browser-results.json)、[独立报告](acceptance/browser-report.md) |
| 独立延迟聚焦竞态 | 3/3 通过 | [冻结 rAF 的三尺寸结果](acceptance/menu-immediate-results.json) |

后台覆盖 1440×900、390×844、320×844、430×844：第二支球队的真实 entryId、空原因禁用、取消不写入及重新打开清空、报名 409 后重读权限、排赛版本冲突与禁止重试、关闭时段原因和影响门禁、408 重载保留原编号、receipt 404 不自动提交、显式重试使用同编号同请求、手机菜单 resize 与立即 Escape。所有场景断言无 pageerror，截图无页面横向溢出。

复放（仓库根目录，已有依赖及浏览器）：

```sh
node docs/evidence/UIR01/acceptance/native-independent.cjs
node docs/evidence/UIR01/acceptance/native-response-matrix.cjs
node docs/evidence/UIR01/acceptance/native-wrong-resource.cjs
UIR01_OUT=/tmp/uir01-browser-review UIR01_GRAY=1 CHROMIUM_EXECUTABLE=/path/to/chromium node docs/evidence/UIR01/acceptance/browser-independent.mjs
UIR01_OUT=/tmp/uir01-menu-review UIR01_ONLY_MENU=1 UIR01_NO_FOCUS_FRAME=1 CHROMIUM_EXECUTABLE=/path/to/chromium node docs/evidence/UIR01/acceptance/browser-independent.mjs
```

归档的浏览器脚本只将默认仓库路径改为相对自身解析并格式化；断言及夹具不变，`UIR01_ROOT` 仍可覆盖。原报告内 `/tmp` 路径是当次真实执行路径；下表为持久化副本。

## 设计对照与截图

可编辑设计与完整映射：[FIGMA.md](../../design/uir01-implementation/FIGMA.md)，[实施页 41:120](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE?node-id=41-120)。实际查看 U07/U08/B09/B10/B11/B12 同状态设计和运行图，修正禁用灰态。运行图中的资料均为合成。

| 状态 | 修复后运行图 |
| --- | --- |
| 第二支球队拒绝，空原因，390 | [截图](acceptance/second-team-disabled-390.png) |
| 关闭时段，条件不满足，390 | [截图](acceptance/close-disabled-390.png) |
| 手机完整菜单，390 | [截图](acceptance/drawer-390.png) |
| 排赛版本确认，320 | [截图](acceptance/publish-confirm-320.png) |
| 原编号回执暂未查到，390 | [截图](acceptance/close-receipt-not-found-390.png) |
| 报名冲突后重读，390 | [截图](acceptance/registration-conflict-reloaded-390.png) |
| 第二支球队拒绝确认，1440 | [截图](acceptance/second-team-confirm-1440.png) |

保留实际完整导航、报名历史/隐私资料、场馆工作区和已有发布约束，不能因为候选稿简化了周边内容就删除功能。B12 白色分组候选涉及未批准的入口合并，实际保留原深色完整菜单。原生标题、间距、图标受现有组件约束；320 宽排赛确认需要正常纵向滚动，按钮已实际可达并点击。无已观察到的遮挡、错业务对象或不可读裁切；这是可用性与流程验收，不是逐像素一致声明。

## 未验证与发布边界

Figma 原型结构实际读取为 34 条连线（包含 2 条未采用的历史参考），所有目标可定位；播放器持续 Loading，编辑器提示 WebGL 不支持，**实际回放仍未通过**。该环境限制不能写成播放成功；本轮关键交互另由可运行代码独立实际点击验证，不以设计连线代替。

微信开发者工具、iOS/Android 真机、Safari 与生产均未验；小程序源代码合入不等于微信已上传或发布。设计 PR #63、原 V1/V2 分支不动，F01–F12、入口合并、功能去留、批量审核仍未决定。

API/契约/依赖与 Migration 001—054 无变更，无新迁移，未手动执行 Migration、正式打包上传、生产部署或修改密钥/生产数据。CI 中既有隔离 PG、恢复、HTTPS 测试另按其实际结果登记，不冒充生产操作。仅在最终同一 HEAD 必需 CI 和独立复核全部通过后合并；最终 SHA 与清理结果由 PR/任务交接登记。

## 最终整合

PR65已合并 `fce99f4f0f133be0ae21ff34b5624f489d2c1b3c`；最终source `de43aa19976e3772e3b30573652cc44ed37a0d46` 的同HEAD CI及独立验收通过，分支清理完成。完整版本、日志及未验证项见 [CI_REVIEW.md](CI_REVIEW.md)。以上阶段记录不表示生产或微信已发布，Figma实际回放仍未验证。
