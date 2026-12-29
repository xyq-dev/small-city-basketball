# LIVEOPS08 · 导播台分发协议兼容

2026-12-29 · DONE · MAIN。已通过 [#134](https://github.com/xyq-dev/small-city-basketball/pull/134) 合入主线，见[整合与验收](../handoffs/MATCHDAYINT01.md)。下文保留原阶段记录。

2026-12-28 北京时间 · Codex 独立负责和集成 · REVIEW · BRANCH_ONLY

- 核对 xyq-dev/small-city-basketball，main 6359f73a。基于未合并的 #128 525f31e6 新建 feat/liveops08-rtmp-rtmps，独立工作树 /workspace/scratch/e3bee71452ba/scb-live08 初始干净。
- 仅调整直播分发模板、目标校验、传输、必要的导播提示、测试及相关规范。保留默认加密、白名单、密钥保护和独立审批，不接受客户端指定地址。
- 授权开发、隔离测试、commit、普通 push 及开 PR。不合并、不部署、不操作生产、真实账号或付费资源。

## 阶段检查

已实现按服务器白名单模板选择协议、明文提示、启动与派发复验、密钥经匿名文件描述符传递。现有腾讯云入口使用相同的固定目标传输。完成本地双协议音视频回环、混合目标派发、隔离数据库和导播台界面验证。保留现有双平台操作和官方确认步骤，无数据库结构变更。

## 分支交接

完成开发与[本地验收](../handoffs/LIVEOPS08.md)。以 #128 分支为 PR 目标，保留对上游四机位和开播总控的依赖。未合并、未部署。真实平台联调和正式配置不在本次授权范围。

## #129 · 联测修正

已开 [PR #129](https://github.com/xyq-dev/small-city-basketball/pull/129)。Node 24 双栈联网可能要求解析回调返回地址列表，原单地址回调会导致 HTTPS 拉流和停流请求失败。已改为直接使用通过公网校验的地址，保留原始 Host、SNI 和证书验证，增加隔离 HTTPS 回归。停止一路后另一路可继续收流。
