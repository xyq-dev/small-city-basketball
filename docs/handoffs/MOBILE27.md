# MOBILE27 交接

[设计、路由与验证](../design/mobile27/README.md) · [PR 68](https://github.com/xyq-dev/small-city-basketball/pull/68)

Web 产物仍由 apps/admin 构建。发版核对 PR 实际合并 SHA 与当前线上差异，独立发布静态目录，保留旧 web-current 目标用于回退。新入口 /m，原 / 保持机构工作台。确认 /m/events 直达刷新能读真实目录、媒体类型正确、/watch 详情可返回。本次无服务器接口、数据库或基础设施改动。224 仅限 scb-basketball，FF API 无关。

微信 apps/wechat 走独立开发者工具预览和真机流程。服务器发布 Web 不会更新微信包。留意胶囊、长地区名、键盘、底部手势区与弱网重试。未上传、提审或发布。

本地 Linux 微信回归 1709 通过、Windows 桥测试跳过。隔离 PostgreSQL 16.16 真实公开接口浏览器 2 通过，初始化仅作用于一次性测试库。完整 CI 结果以 PR 对应提交为准。未运行生产验收或微信真机。

另以 Linux WebKit 26.5 执行手机配置的 7 项浏览器检查，以 miniprogram-compiler 0.2.3 检查 WXML/WXSS 编译。额外用生产模式静态包与一次性数据库走通合成机构和赛事的正常发布、目录进入观赛、搜索、选城、登录读取所属球队和退出。环境与用例说明见 PR。未用真实账号或真实生产数据。

第一轮完整 CI 在超长地区名样本发现首页封面增高。调整内部间距，保留完整文字和 158 px 的布局验收基准。后续完整检查以最终提交为准。
