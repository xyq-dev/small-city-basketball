# UIR01-COMPLETE · 管理端同城、海报、定位交接

## 范围与 Git

- 独立 worktree：`/workspace/scratch/62df5b551299/uir-full-admin-tools`。
- 分支：`task/uir01-admin-tools`；基线 `ac34e0ce94c7180afe74d75dc5721f6b34d07020`。
- 远端：`https://github.com/xyq-dev/small-city-basketball.git`。
- 只修改 yuwang、poster-studio、location-settings 及直接浏览器检查；App 导航、共享 styles.css、API、数据库均未修改。
- 子任务不推送、不合并、不部署、不操作生产。最终提交由集成人 cherry-pick 后核验。

## Figma → 代码

文件 `IrrwDct53ICnRQ3YOYwQAE`；设计内容和截图通过设计接口实际读取。

| 设计 | 已采用节点 | 实现 |
| --- | --- | --- |
| B03 同城服务 | `4:341` | `/yuwang`：标题、服务页签、场地与日期工具栏、提示条、开放时段卡片、预约记录和入口保留 |
| B05 海报工具 | `4:488` | `/posters`：海报/预演/抽签入口，360px 内容卡与深蓝结构预览，快捷内容绑定已有草稿与复制函数 |
| B08 定位配置 | `5:149` | `/system/location`：实际服务、草稿版本、供应商、明确密钥动作、独立保存/检测/启用、停用区 |
| B11 关闭与回执 | `17:1158`、`17:1215`、`30:495`；实施 `41:947`、`41:596`、`45:2347`、`53:2389` | 保留当前真实内联确认、固定原因下拉和勾选、busy 禁用、原操作编号查询与重试合同 |
| B13 检测失败 | `18:1211` | 失败提示保留在页面内；失败版本不能启用；实际服务仍显示生效的供应商 |

素材为原有 lucide 图标与可编辑 HTML/CSS，不使用整页设计截图。海报完整 12 模板、图片模型权限、提示词、多场、奖品、公益、背景素材、导出和完整结构预览都保留在下方扩展区。其内容比 B05 简化画板更完整，不能据简图删功能。

## 真实交互与修正

- 同城非球场页签显示“机构管理暂未接入”，不把球场数据冒充人员服务。后端 workspace 可以返回多种 kind，但现有 `createYuwangApi.courts()` 与机构预约查询限定 COURT，人员统一管理尚不具备该后台合同。原有小程序入口保留；页脚“全部同城服务”接集成人新增 `/services`。
- 日期筛选按 Asia/Shanghai 比较；新增和预约按钮滚动到真实表单/列表。
- B11 关闭原因仍限定既有恢复记录允许的三个值，原因空或未勾选不能提交；未知结果只核对原编号，仍保留回执 404/失败后的恢复能力。
- B05 快捷内容和完整模板编辑共用同一个 form；复制使用原函数。`/posters/tournament?view=draw` 切入既有抽签工具，不修改正式赛程。
- 定位草稿 dirty 时禁用检测/启用，提示先保存；避免表单新输入与所启用旧版本混淆。失败命令消息不再被紧随的状态 reload 清空；RUNNING 回执明确为未完成，不呈现成功。
- Key/签名字段、KEEP/REPLACE/CLEAR 含义均保留。没有存储密钥到浏览器、没有外部连通检测、没有更换生产密钥。

## 验证记录

环境：本云端 Linux worktree、Node/npm、Chromium `/tmp/chromium` 158.0.8127.0、Vite API mode 与合成 API 拦截；不是真实云服务、真机或生产账号。

| 检查 | 实际结果 |
| --- | --- |
| 后台 typecheck | 通过 |
| `npm run test --workspace @small-city-basketball/admin -- src/yuwang src/location-settings src/poster-studio` | 最终 99/99 项通过（包括定位 dirty 与失败回执回归） |
| `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npx playwright test --config playwright.uir01-admin-tools.config.ts` | 20 项通过（1440×900、390×844、320×844、430×844），每次截图检查无页面横向溢出 |
| 既有 poster 浏览器套件 | 首轮 5/6，通过项包含机构隔离、预演导出和抽签；一项在冷加载动态模块时 5 秒等待不足。入口等待改为 15 秒后失败项单独复验通过 |
| 既有 yuwang 浏览器套件 | 16/16 通过，覆盖四宽原编号恢复、只读门禁、自定义时间、关闭条件 |
| `git diff --check` | 通过 |

新工具浏览器覆盖：B03 加载/空/错误/default；B11 原因空/可提交/未知/原编号核对；B08/B13 检测失败和读取错误；B05 编辑同步、真实复制与抽签入口。新配置只在显式 `SCB_UIR01_ADMIN_TOOLS_E2E=1` 下运行，不进入普通 mock 套件。

截图位于此 worktree 的 `test-results/uir01-admin-tools/`，每个 project 目录包含 `b03-default/loading/empty/error`、`b11-reason-empty/confirmed/unknown`、`b08-b13-failed`、`b08-error`、`b05-editor/draw`。已实际看桌面/手机代表图，对照源图调整卡片尺寸、间距、内联字段与 320 关闭按钮竖排。

## 交给集成人的准确边界

这些子任务截图仍是基线 App 壳（旧 sidebar / 顶部环境提示），不能当作完成七组导航后的整页验收。集成人应 cherry-pick 后在新壳重新截图运行。根任务已有独立审计，需以同一最终 HEAD 的验证合并。

Figma 示例数据与合成业务测试数据不完全一致，UI 保留更多版本/权限/条款信息，不能称逐像素一致。Figma 播放器未在子任务回放；真机、Safari、真实高德联调未做。没有 Migration 改动、没有执行 Migration，也无生产部署。
