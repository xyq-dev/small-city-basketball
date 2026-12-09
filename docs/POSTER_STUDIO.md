# 海报工具使用与功能说明

> 原有功能按main `1640a63b9cd045400843652603d86944846c7440`核对。本文保留原有数据与API边界；[POSTER02 UI V2](design/poster02/README.md)的已通过PR67合并main `cc790be13507f5df9ffc8c2c5518f1f9b4c124e9`；可编辑Figma与[最终CI证据](evidence/POSTER02/CI_REVIEW.md)已归档，生产部署另行执行。

## PS-R2 更新（2026-12）

[PS-R2 重设计](design/ps-r2/README.md) 在已合并 POSTER02 基础上进行以下调整：

- **移动端底部停靠栏**：390px 的内容页与样式页把编辑操作区固定成 76px 底部栏，包含「输出」和「核对预览」。这条操作区留在布局里，比赛地点字段在它上方。输出页不显示底栏，「生成提示词」在手机和桌面都留在编辑操作区。
- **三状态视觉指示**：空状态（虚线边框）、加载状态（淡蓝背景+骨架屏）、失败状态（淡红背景+手动复制回退）
- **桌面状态展示区**：预览面板增加三状态示例卡片（仅 970px 以上可见）

设计文档：`docs/design/ps-r2/README.md`，Figma 节点 `47:539`（PS-R2 页面）、`48:539`（桌面）、`50:629`（移动端）、`51:665`（状态板）。

## 快速查阅

| 你要做什么              | 在哪里操作                       | 能得到什么                                  |
| ----------------------- | -------------------------------- | ------------------------------------------- |
| 制作预告/战报/公益/通知 | `/posters`选模板、填写、核对     | HTML结构预览，图片及Remotion提示词          |
| 下载AI海报              | 同页AI成图，须平台身份及有效配置 | 实际返回的1152×2048 PNG；可能计费           |
| 试排比赛和录入示例比分  | `/posters/tournament`            | 当前设备的赛程、排名/晋级预演，不改正式赛事 |
| 抽签与大屏揭晓          | `/posters/tournament?view=draw`  | 已揭晓结果、归档、完整结果PNG/JSON          |
| 导出/备份预演           | 赛事预演的既有导出操作           | 赛程文字/CSV、打印另存PDF、JSON导入导出     |

完整12模板及逐项能力见[功能映射](design/poster02/FUNCTIONS.md)；后续新布局/状态见[页面清单](design/poster02/PAGES.md)。

### 先分清三种输出

- **结构预览**：HTML内容核对，标注1080×1920；不是AI图片，也没有通用本地下载海报PNG功能。
- **提示词**：复制到需要的创作流程；视频仅为Remotion提示词，本工具没有生成MP4。复制文字不会自动携带上传背景。
- **AI成图**：按权限/配置调用现有图片接口，固定1152×2048 PNG；提示词中的4K不是实际文件规格。结果在当前页面内存，刷新前先下载。

以下保留来源、权限、配置和原有验证细节，不能把概念图或页面200当成真实出图/正式赛事验收。

## 来源与现有实现

渔网杯海报生成器已作为小城市篮球后台的内部模块移植，源码基线为 `8bf23f0caca38dc92d1aa2f4dde91f0f90cf398a`。原 Sites 站点保持不变；页面复用现有视觉和算法，不依赖原站账号、Cookie、Cloudflare Worker 或原站密钥。

## 入口与数据

- 后台「海报制作」：`/posters`；排赛与抽签预演：`/posters/tournament`。
- 平台管理员，以及当前机构的 `ORG_OWNER`、`ORG_ADMIN`、`EVENT_MANAGER` 可以使用本地工具；无机构的平台管理员同样有入口。其他身份及匿名用户不能打开工作台。
- 保留海报类型/视觉预设、信息编辑、背景图、实时预览、提示词复制、Remotion 提示词、赛制/分组、拖拽、抽签、隔日排赛、场次时间编辑、比分预演、CSV/图片导出、备份导入导出等原站功能。
- 本轮数据是宣传草稿与排赛预演，不读写正式赛事、已发布赛程、报名或正式比分。正式赛事原有海报权限与球员肖像授权流程不变。
- 本机草稿按当前用户与机构分区保存，切换身份会重建页面状态。不会自动读取原站共享的 localStorage key；原站草稿可通过原站备份导出后手动导入。AI 图片仅在当前页面内存保存，刷新前需下载。

## 来源功能映射

| 原站代码                                               | 后台实现                                      | 保留功能                                                                         |
| ------------------------------------------------------ | --------------------------------------------- | -------------------------------------------------------------------------------- |
| `app/page.tsx`                                         | `apps/admin/src/poster-studio/PosterPage.tsx` | 12类模板、日期/星期、多场/多日、背景优化与下载、预览、图片与Remotion提示词、草稿 |
| `app/tournament/`                                      | `apps/admin/src/poster-studio/tournament/`    | 赛制、分组拖动、种子抽签、归档、改期、隔日与随机时段、比分预演、排名晋级         |
| `lib/tournament*`                                      | `apps/admin/src/poster-studio/lib/`           | 原领域算法、CSV/JSON导入导出、抽签PNG下载                                        |
| 原赛事页面打印                                         | `lib/tournament-print.ts`                     | 独立打印/PDF窗口，安全克隆文本DOM，不向后台注入全局打印规则                      |
| `components/poster-image-generator.tsx`                | `poster-studio/components/`                   | 顺序批次、快照、失败后只恢复余张、下载、切换账号/卸载中断                        |
| `app/api/poster-images`、`lib/poster-image-service.ts` | `apps/api/src/poster-studio-*`                | 现有后台登录鉴权后的文生图与背景图编辑、错误处理和图片响应                       |

只迁移实际使用的8个UI组件及必要样式。Next/Vinext/Cloudflare脚手架、原站部署配置、未使用组件和占位图标不进入本项目；没有另建站点或把原站私有凭据带进来。原站环境专用测试改为本项目领域、交互、HTTP与浏览器专项。已修正原提示词中的固定球队/胜者要求，普通比赛模板以当前输入为准，实时比分不宣告终场胜者；来源品牌和公益专属示例模板保留。

## AI 成图

仅服务端认定的 ACTIVE 平台管理员可以调用 `GET/POST /v1/platform/poster-studio/images`。复用现有 Cookie 会话、同源写入检查；不接受 Sites 身份头或前端声明的管理员身份。普通机构管理员可制作本地草稿，但不能消耗平台的图片额度。

- GET 返回 `{ configured, size }`，从不返回密钥。
- POST 接收 `{ prompt, quality, backgroundImage? }`，成功返回 PNG；失败返回错误信息。每次只生成一张，多张由页面顺序提交；失败不会自动重试。
- 专用配置：`SCB_POSTER_OPENAI_API_KEY` 或文件形式 `SCB_POSTER_OPENAI_API_KEY_FILE`，不要同时设置。`SCB_POSTER_IMAGE_MODEL` 默认 `gpt-image-2.5-flare`，可选 `gpt-image-2.5-sunburst`、`gpt-image-2`。
- 未配置或配置无效时，API 仍可启动，本地工具仍可用，成图按钮不可用。不得把真实密钥放进 Vite 变量、前端、源码或 Git。
- 固定 1152×2048，medium/high 画质；提示词最多 32000 字符，请求体最多 1100000 字节，参考背景为受限 JPEG。服务端限制响应大小和等待时间，并以 PostgreSQL advisory lock 限制跨实例同时生成。运行连接须保持 PostgreSQL 会话（现有直连符合；不适用于 transaction-mode PgBouncer）。该锁不是计费预算或每日额度管理。
- 超时、网络中断后的上游计费情况不能从页面确定；手动重试可能再次计费。没有供应商自动切换。
- 恢复隔离环境不启用外部成图能力；不新增 Migration。

模型和尺寸参数以 [OpenAI Images API 官方文档](https://developers.openai.com/api/reference/resources/images/methods/generate) 为依据（2026-12-02 核对）。本轮没有使用真实密钥发生成请求，不代表已验证账号权限、余额或实际出图。

## 部署参考（本轮未执行）

不开启 AI 时，按现有流程部署代码即可，无需新增配置。生产部署与真实密钥配置留待单独执行。

如后续启用 AI，可在既有生产 Compose 文件之后追加 `ops/templates/compose.poster-studio.yaml`。它仅挂载专用密钥和开放 API 的出站网络；文件路径由 `SCB_POSTER_SECRET_DIR` 指定，文件名为 `poster_openai_api_key`，沿用私有目录 0700、文件 10001:10001 / 0400 的现有部署约定。不要在命令行、日志或聊天中回显密钥。

Nginx 模板已为该精确路径设置 1100000 字节请求上限、270 秒读取超时、关闭上游自动重试。若生产使用另一个反向代理，需给同一路径配置对应上限与超时；其他接口维持现有限制。部署后先检查未登录 401、非平台账号 403、未配置 `configured:false`，再由管理员决定是否进行付费真实出图验收。

## 验证命令

- `npm run typecheck`、`npm run build`、`npm run format:check`。
- `npm exec --workspace @small-city-basketball/admin -- vitest run src/poster-studio src/PosterStudioRouting.test.tsx`：领域、页面、草稿、AI批次、打印、CSS及登录路由。
- `npm exec --workspace @small-city-basketball/api -- vitest run src/poster-studio-image-service.test.ts src/request-body.test.ts`：合成上游、输入输出与错误边界。
- 为单独的可丢弃测试库设置 `TEST_DATABASE_URL` 后，运行 `npm exec --workspace @small-city-basketball/api -- vitest run test/poster-studio.integration.test.ts`：真实Cookie/Origin/权限、两个API实例锁及恢复隔离；不得指向生产。
- `npx playwright test --config=playwright.poster-studio.config.ts`：独立API模式的1440×900/390×844 UI专项，所有API均为合成拦截；不替代上项真实HTTP或真实付费生成。

[浏览器截图与验收记录](evidence/poster01/BROWSER_QA.md)。
