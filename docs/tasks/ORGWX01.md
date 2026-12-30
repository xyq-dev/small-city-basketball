# ORGWX01 · 主办方小程序八屏

2026-12-29 · IN_PROGRESS。Codex 负责集成与服务端。核对 /workspace/scratch/518bcd0e9e83/scb，origin https://github.com/xyq-dev/small-city-basketball.git，干净 main 333046e1df8d3d3a619f5e1072de94009a03ff91 后新建 feat/organizer-matchday-flow。隔离工作树 setup 负责前五屏，desk 负责比赛日和记分同步，设计仅在既有主画布新增分区。共用路由、API、任务和设计文档由集成人维护。范围限 apps/wechat、apps/api、契约、必要的迁移、运行权限清单、测试及文档。已授权提交、推送、PR、CI 后合并与删除本分支。禁止生产操作、部署及上传体验版。

复用报名审核与冻结、赛程草稿和发布校验、记分命令独占租约、确认赛果与公开投影。核验机构、赛事、单场和角色权限，复核跨届请求、撤回、重试与草稿审核，演示资料不落入生产。验证状态见[交接](../handoffs/ORGWX01.md)。

分支检查点 · 2026-12-29。八个主页面和相关权限、导入、比分投影、赛后草稿已接通。[Figma 和设计说明](../design/ORGWX01/README.md) 已同步。新增 075 和对已有 SAX 解析库的直接依赖。分支验证与环境边界见交接，PR 合并及 CI 以 GitHub 记录为准。

集成检查点 · [#136](https://github.com/xyq-dev/small-city-basketball/pull/136) 运行隔离 CI，已扩充招募与备份恢复测试的合成样本，保留非空断言和最小权限。全量测试、32 队导入回放及运行角色验证见交接。

审查收尾 · 主体功能 [#136](https://github.com/xyq-dev/small-city-basketball/pull/136) 七项通过后合入 c8989211，原分支已删除。本次修复分支 fix/organizer-workbook-and-template 基于干净的该提交，仍由 Codex 在原授权范围内处理建赛模板、首张工作表选择与大赛程预览和确认的边界。无部署或生产操作。

全流程验收修复 · 2026-12-29。在独立 worktree（`fix/orgwx01-full-acceptance`，基线 `a17b8aa2d95c5d9ca58641d793eef4f67ce4368e`）完成 ORGWX01 八屏全流程验收并修复 6 项缺陷：Windows/Linux 海报中文字体兼容探测、1080px 赛果海报长队名/中英混排/长赛事名字号自适应、原生微信 `style: "v2"` 按钮与开关行布局重置、小程序主包图片压缩及 30 项运行期不可达资源打包排除（主包降至 1,756.8 KiB）、以及静态预览 HTML 断言分离内联 Base64 图片字节与可见文本/比分字段（附正反向回归测试）。验收证据与 CI 状态见交接记录。

小程序测试环境构建配置 · 2026-12-29。在独立分支 `feat/wechat-staging-build-config` 新增编译期环境配置工具 `scripts/configure-wechat-origin.mjs`、`apps/wechat/utils/api-origin.js` 与顶部非侵入式“测试环境”角标。仓库提交默认值锁定正式域名 `https://basketball.playhubs.cn`，保留 `API_ORIGIN` 声明以满足 UI006 隔离校验；测试构建仅允许在编译期显式切换为独立 HTTPS 测试域名（`--target staging`）或局域网 RFC1918 地址（`--target lan-dev`），拒绝回环地址、覆盖正式域名及运行期二维码/分享参数改址；测试环境不可达时明确报错且永不回退正式域名，观赛链接解析同步校验当前编译期固定域名。操作流程与检查状态见交接记录。
