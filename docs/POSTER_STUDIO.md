# POSTER01：后台海报工作台

渔网杯海报生成器已作为小城市篮球后台的内部模块移植，源码基线为 `8bf23f0caca38dc92d1aa2f4dde91f0f90cf398a`。原 Sites 站点保持不变；页面复用现有视觉和算法，不依赖原站账号、Cookie、Cloudflare Worker 或原站密钥。

## 入口与数据

- 后台「海报制作」：`/posters`；排赛与抽签预演：`/posters/tournament`。
- 平台管理员，以及当前机构的 `ORG_OWNER`、`ORG_ADMIN`、`EVENT_MANAGER` 可以使用本地工具；无机构的平台管理员同样有入口。其他身份及匿名用户不能打开工作台。
- 保留海报类型/视觉预设、信息编辑、背景图、实时预览、提示词复制、Remotion 提示词、赛制/分组、拖拽、抽签、隔日排赛、场次时间编辑、比分预演、CSV/图片导出、备份导入导出等原站功能。
- 本轮数据是宣传草稿与排赛预演，不读写正式赛事、已发布赛程、报名或正式比分。正式赛事原有海报权限与球员肖像授权流程不变。
- 本机草稿按当前用户与机构分区保存，切换身份会重建页面状态。不会自动读取原站共享的 localStorage key；原站草稿可通过原站备份导出后手动导入。AI 图片仅在当前页面内存保存，刷新前需下载。

## AI 成图

仅服务端认定的 ACTIVE 平台管理员可以调用 `GET/POST /v1/platform/poster-studio/images`。复用现有 Cookie 会话、同源写入检查；不接受 Sites 身份头或前端声明的管理员身份。普通机构管理员可制作本地草稿，但不能消耗平台的图片额度。

- GET 返回 `{ configured, size }`，从不返回密钥。
- POST 接收 `{ prompt, quality, backgroundImage? }`，成功返回 PNG；失败返回错误信息。每次只生成一张，多张由页面顺序提交；失败不会自动重试。
- 专用配置：`SCB_POSTER_OPENAI_API_KEY` 或文件形式 `SCB_POSTER_OPENAI_API_KEY_FILE`，不要同时设置。`SCB_POSTER_IMAGE_MODEL` 默认 `gpt-image-2.5-flare`，可选 `gpt-image-2.5-sunburst`、`gpt-image-2`。
- 未配置或配置无效时，API 仍可启动，本地工具仍可用，成图按钮不可用。不得把真实密钥放进 Vite 变量、前端、源码或 Git。
- 固定 1152×2048，medium/high 画质；提示词最多 32000 字符，请求体最多 1100000 字节，参考背景为受限 JPEG。服务端限制响应大小和等待时间，并以 PostgreSQL advisory lock 限制跨实例同时生成。该锁不是计费预算或每日额度管理。
- 超时、网络中断后的上游计费情况不能从页面确定；手动重试可能再次计费。没有供应商自动切换。
- 恢复隔离环境不启用外部成图能力；不新增 Migration。

模型和尺寸参数以 [OpenAI Images API 官方文档](https://developers.openai.com/api/reference/resources/images/methods/generate) 为依据（2026-12-02 核对）。本轮没有使用真实密钥发生成请求，不代表已验证账号权限、余额或实际出图。

## 部署参考（本轮未执行）

不开启 AI 时，按现有流程部署代码即可，无需新增配置。生产部署与真实密钥配置留待单独执行。

如后续启用 AI，可在既有生产 Compose 文件之后追加 `ops/templates/compose.poster-studio.yaml`。它仅挂载专用密钥和开放 API 的出站网络；文件路径由 `SCB_POSTER_SECRET_DIR` 指定，文件名为 `poster_openai_api_key`，沿用私有目录 0700、文件 10001:10001 / 0400 的现有部署约定。不要在命令行、日志或聊天中回显密钥。

Nginx 模板已为该精确路径设置 1100000 字节请求上限、270 秒读取超时、关闭上游自动重试。若生产使用另一个反向代理，需给同一路径配置对应上限与超时；其他接口维持现有限制。部署后先检查未登录 401、非平台账号 403、未配置 `configured:false`，再由管理员决定是否进行付费真实出图验收。
