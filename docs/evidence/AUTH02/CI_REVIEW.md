# AUTH02 · 新密码策略合并与CI

2026-12-03 Asia/Shanghai；DONE / MAIN，生产未部署。

## 精确提交

- [PR61](https://github.com/xyq-dev/small-city-basketball/pull/61)普通merge，未force/squash。
- 合并前main：`428ca59fcd53334c0e3aa4fa6c9faaf08934f077`。
- 最终source：`5f98c59a4c164a98c10c11cbd9da61566052d25f`。
- CI实际测试merge：`91feb5c542d1cd7538332105e3b54b857fb10de2`。
- 实际merge：`a08568dc0265e054e33bc7b7f1bf525bfc8fd0ba`，父节点为上述main及source。
- source、测试merge、实际merge的tree均实际读取为 `5e83ed0a0323d990d966c758f45740092f66d125`。
- 远端 `fix/new-password-six-mixed-case` 已在PR UI删除，实看deleted事件，精确ref GET404。本地main先快进到相同tree，再保留CI期间自己的两份文档进度、核对祖先并删除本地分支；未丢弃未提交工作。未访问用户Windows工作区。

## 最终同head CI281

[Application checks / 47030810299](https://github.com/xyq-dev/small-city-basketball/actions/runs/47030810299) completed / SUCCESS；四份完成日志已读取。

| 作业             | job ID       | 直接结果                                                                                                                                                                                                               |
| ---------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| admin            | 143994912571 | 88文件936项、API源码127文件1515项；全仓类型/构建/格式通过。小程序源码1654通过+1平台skip、setup CLI12、storage11+1环境skip；兼容浏览器1587通过/1595配置skip、海报6、场馆6、新密码专用桌面/手机10；1572份布局PNG守卫通过 |
| api              | 143994912956 | 真实PG R6 147、会员26、主集成78文件679全通过（包括修正的security21、AUTH01新6、维护5及旧凭据兼容8）；会员浏览器桌面1/手机1、原生页面真实HTTP22；实际PG重启、真实API桌面12/手机12与owned故障清理通过                    |
| production       | 143994912931 | 隔离固定镜像打包、54项既有迁移链与最小权限、runtime三文件22项；可信HTTPS浏览器4、同卷重建、第二PG完整恢复/精确manifest/quarantine及owned清理通过                                                                       |
| account-security | 143994912982 | HTTPS真实数据库桌面1/手机1：初始化、当前密码错误不改会话、改密/旧cookie与第二会话撤销、旧密码拒绝/新密码接受、身份保持及隔离清理通过                                                                                   |

配置skip不算通过；新密码十项在默认兼容配置skip，在专用配置实际10/10通过。兼容图集不是微信运行时，专用新密码页面浏览器使用合成响应；真实PG及HTTPS结果按上表分别列出，不混成同一组数据库浏览器验收。主chunk既有大于500kB提示保留。

## 首轮失败与修正

[CI280 / 47027791497](https://github.com/xyq-dev/small-city-basketball/actions/runs/47027791497)对应旧source `24035e0eae49d2585f7353b60e26d35046429f66`：三作业成功，API主组678通过/1失败，后续HTTP/重启/API浏览器因前置失败未执行。漏同步的旧注册正例只含12个emoji，违反用户新要求的英文大小写；不能将其记为既有环境失败或完整通过。

仅修正该测试及记录：合法128码点为Aa+126个emoji，并注册登录合法六字母；5码点、缺大写/小写及129码点负例和额外role字段拒绝保留。真实PG此文件21/21后推送新source；应用校验未放松，旧三项成功未拼接成新head的全通过。最终按新head完整CI281重新验证。

## 设计、审查与执行范围

六张1440×900/390×844运行图与源码/hash见 [README](README.md)及 [manifest](browser/manifest.json)。作者实看全部六图，root实看手机默认及桌面错误；手机新提示自然两行，无横向溢出/遮挡。沿用既有设计，AUTH01旧Figma/PNG保留且文案修订有说明；不声称更新了旧Figma画板、逐像素或微信/Safari真机通过，未运行Impeccable检测器。

独立只读复审和最后测试delta复核无P1/P2；最终source自动Code Review completed、has_any_findings=false、has_unresolved_findings=false，审查线程/review为空。自动security_review未运行，不冒称自动安全扫描通过。

无新增Migration或ACL，001–054未改；仅隔离测试执行既有迁移链。本轮不生产部署、改名/重置真实管理员、执行生产Migration、调用真实付费服务或操作FF API。旧密码验证1–128、原文、哈希参数、限流、会话撤销及首次改密标记逻辑保持。

合并后的归档只改docs；应用/测试/CI/ops/依赖锁/Compose/Migration及权限清单保持受检merge，不为纯文档重跑全套应用测试。main合并后的自动复跑另有run，不代替上面的PR同head证据。后续按 [AUTH02_DEPLOY](../../handoffs/AUTH02_DEPLOY.md) 核验现场并发布固定版本，保留已有管理员凭据和首次改密状态。
