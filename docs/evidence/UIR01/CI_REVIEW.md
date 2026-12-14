# UIR01 V2.1 · 最终提交验收与合并

2026-12-03 Asia/Shanghai。范围限本轮既有能力UI；独立验收按用户最新“你直接帮我验收，然后修复或合并”授权执行。

## 版本

- PR：https://github.com/xyq-dev/small-city-basketball/pull/65
- 基线：d0d9ed8d3e8b97a5225a746c03a9ea99e13f4b99
- 最终source：de43aa19976e3772e3b30573652cc44ed37a0d46
- CI测试merge：b39f38374e3bb3bec1a2120548439ec3a6ec6714
- 实际merge：fce99f4f0f133be0ae21ff34b5624f489d2c1b3c
- 受检tree：437bd447e7769fbb4e7905d1e10f55aeccbe2f41。合并前后需核对source、测试merge、实际merge一致。

## 同HEAD CI

[Application checks #285](https://github.com/xyq-dev/small-city-basketball/actions/runs/47048476957)，[Windows工具 #65](https://github.com/xyq-dev/small-city-basketball/actions/runs/47048477048)。

| 作业 | 实际结果 |
| --- | --- |
| admin 144054079574 | SUCCESS；admin943/API源码1515；微信1667通过+1平台跳过；CLI12，storage11+1环境跳过；类型/格式/构建通过；通用浏览器1629通过/1647配置跳过，海报6、场馆16、UIR01专项15+1桌面不适用跳过、首次改密10；1614兼容布局PNG守卫通过 |
| api 144054079522 | SUCCESS；R6真实PG147、会员与签名Native26、主PG679、原生页面→真实HTTP22、真实API浏览器桌面12/手机12、PG重启后状态与三个suite故障清理均通过 |
| account-security 144054079246 | SUCCESS；桌面/手机各1条真实HTTPS初始化、改密、撤销与泄露检查；故障清理只处理本次测试库 |
| production 144054079554 | SUCCESS；临时隔离runtime22项，TLS业务链、进程/数据库故障恢复、精确全库备份恢复到第二PG、隔离旧授权与自有资源清理均通过 |
| Windows 144054079405 | SUCCESS；PowerShell/SDK/夹具准备，不是微信运行时 |

以上最终作业均已完成，结束日志已读取。CI只操作临时合成环境；新迁移未增加，生产未操作。通用浏览器配置跳过不算通过，本轮UIR01由专用配置实际执行。

旧7e334fd的CI284最终成功，但不用于替代最终de43aa1的检查；两轮结果不拼接。本次未手动取消、跳过必需检查或降低断言。

## 独立验收与复审

[ACCEPTANCE.md](ACCEPTANCE.md)包含受测源blob、复放命令、原始结果和截图。未参与实现的Codex代码审查17项反例+2核销回归+3菜单定向全部通过；独立后台真实浏览器/合成API19/19，冻结延迟聚焦后的菜单确定性3/3。提交后逐一核对源blob与实测内容一致，工作区干净。两项P2（异常/错对象回执清编号，菜单立即Escape漏接）及禁用颜色偏差已修复。

GitHub自动Codex review在2026-12-03 14:17 Asia/Shanghai完成，精确commit de43aa19976e3772e3b30573652cc44ed37a0d46，无finding、无未处理review thread。不冒充Grok。

## 设计与未验证

[可编辑设计与60节点映射](../../design/uir01-implementation/FIGMA.md)；已实看同状态运行/设计图，保留完整现有导航和有效字段，不擅自批准入口合并/功能删除。Figma播放器仍Loading、编辑器WebGL不可用，34条连线结构检查不等于实际回放通过。关键代码交互已有独立实际点击证据；不声称逐像素一致。

微信开发者工具/iOS/Android真机、Safari、生产与真实外部供应商未由本轮验证。小程序源代码合入不等于微信上传/发布。F01—F12、入口合并、批量审核和功能去留仍待业务决定。设计PR63及其base、V1/V2原分支保留。

## Git与生产边界

2026-12-03 14:46 Asia/Shanghai，PR65正常merge为 `fce99f4f0f133be0ae21ff34b5624f489d2c1b3c`；实际merge父为基线和最终source，tree与source/测试merge完全相同。远端和本地 `feat/uir01-v2-1-implementation` 已删除，本轮两个临时实施worktree及本地 `task/uir01-admin` / `task/uir01-wechat` 已清理；仅删除确认由本轮创建的依赖软链接，未触碰其目标。当前云端仅main与主worktree；用户Windows目录未操作。设计PR63及其V1/V2分支保持原SHA。后续归档仅更新docs，不改变已检应用代码；main合并触发的自动复跑与本PR验收分列，不写成已通过。

API/契约、依赖、Migration001—054和生产配置无本轮增量。无新增迁移；仅CI既有隔离流程执行和验证迁移/恢复，不代表生产Migration。未正式打包上传、部署、改密钥、改真实账号或生产数据。Hermes按[部署交接](../../handoffs/UIR01_DEPLOY.md)核验现场版本，适配时只发布Web静态；不影响FF API。
