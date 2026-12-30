# ORGWX01 · 验证与交接

开工已核对 MULTIEVENT01、LIVEWX01、WATCHWX01、MATCHDAYINT01 及当前服务接口。保留既有业务流程。

## 2026-12-29 · 集成检查点

- [设计说明及八张截图](../design/ORGWX01/README.md)。Figma 同画布新增八张主屏和八张衍生状态，390 × 844，独立可编辑图层和组件。浏览器兼容层布局校验覆盖 320/390/430 px 共 117 项。已对照首屏，修正战报分数对比度、小屏触控区域和按钮图标。未用微信开发者工具或真机运行，本地主包估算 2003.6 KiB，余量约 44.4 KiB，需关注真机分包。
- 本地 npm run typecheck、format:check、build 通过。迁移静态扫描 75 项，临时 PostgreSQL 18.6 隔离库跑 organizer、event-channel-profile、x05-recruitment、c05-group、p04-scheduling、p05b-public、p05-scoring 七组 53 项通过。早期全库试跑期间开发中的 075 校验和发生变化，部分用例缺独立数据库角色及恢复工具，未计作全量通过。完整运行权限、备份恢复和生产配置模拟以 CI 对应作业为准。
- API 单测以合成 32 队 8 组 48 场验证完整对阵和时段。集成覆盖机构和赛事约束、报名、冲突、重放、并发确认、战报审核与撤回、旧稿隔离。小程序侧以模拟请求检查比分变更、撤销、乱序与页面切换。未调用外部付费模型，未接入真实直播推流。上线前另验微信运行时、时延、断网重连、长按保存及海报中文字体。
- 已授权提交、普通推送、CI 通过后合并和清理本分支。禁止部署、改生产库和上传体验版。

## [PR #136](https://github.com/xyq-dev/small-city-basketball/pull/136) · 恢复验收

本地 npm test 最终复跑通过，共 1213 项管理端、1767 项 API、2142 项微信及 24 项工具测试通过，6 项按宿主环境跳过。首次按钮字符图标已换成组件，并发测试期间一项视频号 403 等待超时，整套串行复跑通过。另在一次性隔离副本按运行清单创建普通数据库角色，5 项主办方 HTTP 集成测试通过。合成 32 队冻结名单经 XLSX、预览、确认、发布，管理端和匿名页取全 48 场，已核对主客对阵。原生 event-platform 通过回环 API 与 PostgreSQL 测试。

首轮隔离恢复 CI 正确识别缺少 organizer_entries 非空样本。补充 scripts/x05-recruitment-check.mjs，走原有建赛、导入、重复提交路径写入机构赛事信息及人数、组别，在采集、重启和隔离恢复时验证同一报名的字段。保留完整迁移表清单、非空、隔离和数据指纹校验。最终 CI 及合并状态以 PR 的最新提交为准。

## 模板和工作表审查

已复核 #136 三处审查意见，补充模板命令、Excel 工作表关系及大请求的回归。范围不含部署、生产迁移或微信上传。

- 直接建赛和沿用模板共用元数据校验及同事务写入。按新赛事归属保存，模板重放校验字段，禁止将本届信息带入下一届。
- 解析、预览和确认共用受限请求通道。测试 496 行中文长队名请求，错误路径和超限请求仍被拒绝。按工作簿关系选第一张可见表，未选工作表不解压。
- 本地 6 个文件 75 项服务端检查和 26 项微信原生检查通过，typecheck、build、format:check 通过。另用隔离运行角色回放合成 32 队 8 组 48 场 Excel，在工作簿中把新表调到旧表前，旧表主客互换。导入、预览、确认、发布后，逐场核对公开主客队、场地及时间一致。未改数据库结构、未部署。

## 2026-12-29 · 全流程验收与 6 项缺陷修复（`fix/orgwx01-full-acceptance`）

- 基线：`origin/main` `a17b8aa2d95c5d9ca58641d793eef4f67ce4368e`（含 PR #136、#137）。隔离 PostgreSQL 19.0 + 最小权限角色 `scb_runtime` 完成 `001..075` 迁移验证（T01–T07 全过）、32 队/48 场/496 场压测（1,174 ms）、4 端比分实时同步（黄坡队 78:64 祥山队）、隔离 Mock AI 5 模式与 12 项权限审核矩阵验证。
- 6 项代码修复：
  1. `apps/api/src/poster-domain.ts`：保留非 Windows `fc-list` 探测，增加 Windows CJK 系统字体核验并继续执行 Sharp 栅格差异探针。
  2. `apps/api/src/poster-domain.ts`：按视觉宽度单元动态缩放 1080px 海报常规、超长中文及中英混排队名字号，避免遮挡比分或越界。
  3. `apps/api/src/poster-domain.ts`：按视觉宽度单元动态缩放 1080px 海报赛事标题字号，实测渲染“高州市石鼓镇第三届“小城市·渔网杯”篮球赛”完整无裁切。
  4. `apps/wechat/pages/organizer/{flow,report,day}.wxss`、`apps/wechat/pages/org-event/index.wxss`：补全微信 `style: "v2"` 按钮 `width: auto` / `margin: 0` 与开关行 `width: 100%` 重置。
  5. `apps/wechat/assets/*` 与 `apps/wechat/project.config.json`：无损/视觉无损压缩 12 张本地图片并在 `packOptions.ignore` 排除 30 个零运行期引用的设计源文件/旧图（仓库保留以兼容测试），微信开发者工具实测主包由 `1,996.4 KiB` 降至 `1,756.8 KiB`（剩余 `291.2 KiB`）。
  6. `apps/wechat/test/helpers/native-preview.cjs` 与 `apps/wechat/test/watchwx01-event-match.test.cjs`：新增 `stripEmbeddedImagePayloads` 将 `data:image/...;base64,...` 二进制负载与可见页面文字/属性/比分分开检查，补充正向与反向回归测试，避免随机 Base64 字节含 `NaN` 导致误报。
- 未改生产环境、未执行生产迁移、未上传体验版。全量 Linux CI 与 PostgreSQL 集成结果以本分支 PR 的 GitHub Actions 记录为准。

## 2026-12-29 · 微信小程序编译期测试环境切换配置（`feat/wechat-staging-build-config`）

- 构建与还原流程：
  - 仓库默认提交状态固定为生产：`apps/wechat/utils/api-origin.js` 冻结导出 `{ API_ORIGIN: 'https://basketball.playhubs.cn', IS_STAGING: false, ENV_BADGE: '' }`。
  - 生成独立 HTTPS 测试构建：`node scripts/configure-wechat-origin.mjs --target staging --origin https://test-basketball.playhubs.cn`（仅允许非生产、非回环的规范 HTTPS origin，无路径/查询/凭据）。
  - 生成局域网同 Wi-Fi 测试预览构建：`node scripts/configure-wechat-origin.mjs --target lan-dev --origin http://192.168.x.x:PORT`（仅允许 RFC1918 私网 IPv4，拒绝 `127.0.0.1`、`localhost` 及公网 IP）。
  - 还原正式配置：`node scripts/configure-wechat-origin.mjs --target prod`。切勿将测试态 `apps/wechat/utils/api-origin.js` 提交至 Git。
- 安全边界：`apps/wechat/utils/api.js` 保留原始 `const API_ORIGIN = 'https://basketball.playhubs.cn';` 声明，使 `scripts/wechat-devtools-ui.mjs` 的 UI006 隔离替换与审计守卫原样生效；测试态下网络异常直接提示独立测试环境不可达，绝不自动回退正式域名；`eventFromInput` 仅接受当前编译期固定 `ACTIVE_ORIGIN` 的观赛链接，分享/二维码参数无法改变后端地址；正式构建不渲染 `.env-badge`。
- 已执行检查：`apps/wechat/test/staging-origin-config.test.cjs`、`tests/wechat-tools/devtools-ui.test.mjs`、Prettier 格式校验及 GitHub Actions Linux CI（以 PR 对应提交记录为准）。
- 待真机验证：使用独立测试服务生成微信官方真机预览二维码后，由手机微信扫码验证真机登录、导入、记分与战报审核全流程；未上传体验版或正式版。
