# YUWANG01 首批验证

2026-12-02，SCB基线49b9b767，source80d02c6。源码对应[source-hashes.json](source-hashes.json)，不包含真实用户或密钥。

| 验证 | 结果 |
|---|---|
| admin全量Vitest | 900通过 |
| API源码Vitest | 1502通过 |
| 最终前端定向（含旧海报路由） | 48通过 |
| PostgreSQL18.6：yuwang-court-bookings + x12-local | 7+27=34通过 |
| root npm run typecheck / npm run build | 通过；已有主chunk大小提示保留 |
| root npm run format:check / git diff --check | 通过 |
| Chromium桌面1440×900/手机390×844 | 各3项，共6通过 |

PG仅使用一次性scb_test_yuwang，loopback55432；在同一隔离执行环境启动/测试/停止，最终退出0，未执行生产Migration、没有新增Migration文件。测试改动保留原数据库触发器。初轮新测试2失败分别是非法ID期望422与既有404契约不符、夹具更新缺少next version，已修正并完整重跑新7与旧27。

浏览器测试全部API响应为合成数据；实际驱动页面、存储、输入和刷新。未知结果用“写入已提交但500响应”模拟，刷新后查原receipt，POST总数仍1。不将此模拟称为真实生产网络故障验证。

本机系统Chromium包装没有可执行文件，Playwright下载被403阻断；仓库外临时Chromium158运行成功，CI仍按项目Playwright浏览器。未运行全仓微信兼容截图、Safari/微信真机、原源全量测试或生产验证；新页面使用既有SCB壳，没有新Figma稿/源站逐像素还原声明。

## 已实际查看的原始截图

- [桌面](desktop.png)，1440宽，fullPage。
- [手机](mobile.png)，390宽，fullPage；原有宿主顶栏面包屑换行保留，页面主体无横向溢出。

两图均由root实际打开查看，已按既有后台组件补齐标题层级和正文间距；不会借新截图覆盖原小程序/Figma基准。

SHA256：

- desktop.png：73ffcd4f148e82dab78ab4b376bb971958ca75a3481ed81f537c5320852084b3
- mobile.png：d7e3651a283f05ee4641ca5866b00a613452a1f4c2948526a0d75c6f6dce861a

独立审查修复1项P2：持久恢复scope曾混入临时sessionEpoch，刷新可能丢失未确认命令。现按稳定用户+机构恢复，epoch仅用于remount；最终复审无剩余P1/P2。

远端CI仍须核验对应PR精确head；本文件不宣称全部渔网杯业务已迁完或已经上线。
