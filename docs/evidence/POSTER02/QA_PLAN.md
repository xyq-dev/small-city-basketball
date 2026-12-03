# POSTER02 浏览器验收认领

2026-12-03 Asia/Shanghai，负责人`/root/poster02_qa`，集成人`/root`。

独立目录`/workspace/scratch/7ac4ead1fd7e/poster02-qa`，分支`task/poster02-qa`，开工HEAD `58a9f852a30a7060482327743d633f7b5668d512`。已有未跟踪`node_modules`依赖符号链接保留，不提交。远端`xyq-dev/small-city-basketball`。

## 写入与授权

只写海报浏览器测试、独立poster02配置、本目录证据；另获集成人授权迁移`uir01-admin-tools.spec.ts`中的两条海报用例，其他场馆/地图用例保持。可本地提交，root统一同步与合并。不得修改业务、API、数据库、CI或生产。

## 验收计划（未执行前不得视为通过）

- 四宽1440/390/320/430：唯一内容编辑、区段往返与手机预览返回；赛程导出和抽签入口，页面无横向溢出，关键点击区可达。
- 桌面专门失败路径：12模板与专属字段、复制双失败恢复、本机草稿读取失败保护、平台AI确认/顺序快照/部分失败无自动重试、机构权限无付费接口调用。
- 保留原poster-studio用例中复制、草稿身份隔离、打印无后台壳、JSON导出、PNG签名/解码等断言，迁移到真实V2唯一表单；不保留重复快捷UI只为兼容测试。
- 截图覆盖默认、模板选择、样式、输出、赛程、抽签及实际执行的异常状态。合成API与真实UI交互分开说明，不称真实付费/真机/生产通过。

## 环境

使用现有Playwright及`/tmp/chromium`。配置的webServer在同一测试进程启动Vite；不把独立exec中的服务误当成可跨环境访问。新增配置`playwright.poster02.config.ts`仅显式启用SCB_POSTER02_E2E时运行；CI命令由root添加，不能仅有本地证据。

首轮候选功能验证已执行，命令、来源与限制见`LOCAL_QA.md`。这些结果仅适用于报告记录的候选源码。首屏视觉仍由编辑作者按Figma继续修正，当前截图不作为最终视觉验收通过凭证。

首屏修正后另见`FINAL_VISUAL_QA.md`与`browser-final/`；增加1024×900桌面context，只补跑该project两主链，和四宽本地运行分开记录。
