# AUTH01 合并与CI证据

2026-12-03 Asia/Shanghai。本卡确认代码/设计已整合，生产尚未执行。

## 精确版本与分支

- [PR60](https://github.com/xyq-dev/small-city-basketball/pull/60) 普通merge，非squash/force。
- 合并前main：`7a2d2700f73357044ab0cc67d774f31d33deecf9`。
- 受检source：`443fa5d79b80e2b103bd2e0d585e097e7d690d31`。
- CI实际checkout的测试merge：`7ca417d8c7ee800326da7c35c9dc17dd8aa9de6d`。
- 实际merge：`aa39ae7fce43ef1d1661e6cc317a0805606c0316`，父节点是上述main与source。
- source、测试merge、实际merge的tree均已实际读取为 `30946202e206aaabd34f91161e4f10d23c6462cf`。
- 远端任务分支 `feat/admin-first-login-password-change` 已在PR页面删除，实看deleted事件；随后精确Git ref GET为404。此checkout本地同名分支在核对祖先后删除，main已快进。未操作其他任务分支或用户Windows文件。

## 同一source的CI278

[Application checks / 47005604541](https://github.com/xyq-dev/small-city-basketball/actions/runs/47005604541) completed / SUCCESS。四作业均完成成功，集成人已读取完成日志及各检查摘要。

| 作业             | job ID       | 直接结果                                                                                                                                                                                                                     |
| ---------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| admin            | 143909794192 | admin源码918/API源码1505；typecheck/build/format成功；小程序源码1648通过+1平台skip；setup CLI12通过，storage11通过+1环境skip；兼容浏览器1587通过/1595按配置skip；海报6、场馆6、首次改密专用配置10通过；1572份布局PNG守卫通过 |
| api              | 143909793829 | 真实PG R6 147、会员26、主集成组78文件678通过；其中AUTH01受限密码6和维护5均实际执行通过；会员真实浏览器桌面1/手机1；原生页面真实HTTP22；PG重启持久化、真实API桌面12/手机12及owned故障清理成功                                 |
| production       | 143909794062 | 固定镜像打包、54迁移/最小权限、runtime三文件22项、可信HTTPS及浏览器4、同卷重建、第二PG完整恢复/精确manifest/quarantine及owned清理全部成功                                                                                    |
| account-security | 143909794145 | 真实HTTPS桌面1/手机1：双会话、错误当前密码、成功改密、旧cookie重放/第二会话撤销、原身份保持、新旧凭据核对及owned隔离清理成功                                                                                                 |

默认兼容配置中的新AUTH01十项有意skip，由专用 `playwright.first-password.config.ts` 重新执行并10/10成功；不把skip算通过。兼容WXML/WXSS图集不是微信运行时或真机证据。新AUTH01受限UI测试使用合成HTTP响应，后端真实PG专项另列，不将两者混成一组真实浏览器数据库测试。

日志内既有媒体清理失败输出、刻意违反约束的数据库ERROR及主动child失败属于对应失败路径/guard测试；主集成组、恢复与清理最终均成功。没有用grep没有ERROR代替测试结果。001–053迁移未改；054只在隔离空库/CI/历史测试目标执行，生产未执行。

## 审查、设计与限制

独立只读安全复审覆盖一般门禁及直接SQL认证、恢复凭据复用、054 invoker触发器与runtime ACL、维护工具、并发锁序和前端独占页面，无剩余P1/P2。最终source的自动Code Review completed，has_any_findings=false / has_unresolved_findings=false；审查线程及review列表为空。自动security_review未运行，不声称安全扫描通过。

[可编辑Figma八画板](../../design/auth01/README.md)有文本、AutoLayout、组件实例及变量，八画板图片填充数0。六张1440×900/390×844实际运行图及hash见 [README](README.md)。默认/错误/成功已按范围实看；字体、背景渐变、微小纵向位置差异及未取得实际提交中截图均如实记录。未运行Impeccable检测器，不声称自动视觉或逐像素验收通过。

合并后的状态归档仅修改 `docs/**`，应用、依赖锁、CI、Compose、ops、Migration和权限清单保持上述受检merge。应用工作流按paths过滤，不为纯文档归档重复全量测试；合并后的main自动复跑另属新的run，不能用作本PR旧source之外的额外验证。

## 下一步与未执行

未部署224、未维护生产账号/密码、未执行生产Migration、未调用真实付费服务或操作FF API。微信/Safari真机及用户本人首次改密不在本轮证据中。现有生产身份/随机密码不能从测试夹具推断；由Hermes按 [AUTH01_DEPLOY](../../handoffs/AUTH01_DEPLOY.md) 核验并执行53→54及唯一管理员维护，用户完成最终密码设置。
