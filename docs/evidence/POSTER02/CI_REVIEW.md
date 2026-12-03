# POSTER02 · 最终验收与合并证据

完成时间：2026-12-04 00:04:43 Asia/Shanghai。开发验收DONE / MAIN，生产未部署。

## 固定版本与Git

| 项目                              | 实际值                                                                                    |
| --------------------------------- | ----------------------------------------------------------------------------------------- |
| PR                                | [67](https://github.com/xyq-dev/small-city-basketball/pull/67)，正常merge，非squash/force |
| main基线                          | b523f22a6155c5fa519db01e30d105e1fcb7c2c2，保留UIR02                                       |
| 最终source                        | c703ae2ae698522e9cb4285bb5b6d7fb4321800f                                                  |
| CI测试merge                       | 6e07508b1fa73bac2cca25c6babf162e9ecf6ee9                                                  |
| 实际main merge / 固定部署功能版本 | cc790be13507f5df9ffc8c2c5518f1f9b4c124e9                                                  |
| 上述三者tree                      | f386a7d2266e7fb9cbf6143e9d575320d13cff54，逐一读取核对相同                                |
| 海报应用子树                      | ccd1cd2dfffcde78c087c4360d0e1bf6b6c7c311，与独立QA一致                                    |

远端开发分支`docs/poster-studio-redesign`已删除：GitHub显示deleted/Restore branch，精确ref API返回404。本地同分支、task/poster02-editor/tournament/output/design/qa及五个worktree已清理；删除前均无未提交工作，认领路径与main一致，editor仅有root已说明的两行标题文案差异。USER01分支/worktree c58ce791保持。集成人当前在main，本次追加仅docs归档，不改变受检代码。

## 最终CI294，attempt1

[完整run](https://github.com/xyq-dev/small-city-basketball/actions/runs/47137793254)绑定精确source，四作业全部SUCCESS。root已完整处理四份结束日志并核对成功数、预期跳过、错误摘要与清理；admin/安全/production另有独立读取。不是早期CI292/293的拼接结果。

| Job / ID                        | 实际通过结果                                                                                                                                                                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| admin / 144364975630            | format/typecheck/build；admin91文件981测试、API src127文件1515测试；Wechat1708通过+1平台skip，CLI12、storage11+1环境skip；默认浏览器1629通过+1705计划skip；旧poster6，新V2五宽16+24计划skip，court16，UIR admin15+1桌面跳过，UIR complete84，首次改密10；native checker1614份布局/PNG；产物上传成功 |
| api / 144364976337              | 完整隔离迁移链checksum；R6 PG147、会员/合成签名PG26、主PG679；会员真实浏览器桌面1/手机1，原生页面真实HTTP22，数据库重启持久性，真实API浏览器桌面12/手机12；故意失败只删除owned库、控制库保持；最后PG容器/网络清理成功                                                                               |
| account-security / 144364976201 | 真实HTTPS桌面1/手机1：初始化链接、两会话改密/撤销、旧密拒绝新密成功、身份保持；三套浏览器故意失败的owned清理守卫通过，控制库保持，PG清理成功                                                                                                                                                        |
| production / 144364976704       | P07三文件22测试，HTTPS桌面/手机4项实际执行；TLS/cookie/origin、最小权限、同卷故障恢复、静默全备份/第二PG精确全恢复/授权隔离通过；仅owned项目清理，独立控制卷保持再移除                                                                                                                              |

六条V2桌面特殊状态只在1440执行，其余四project跳过24条；两个主链实际执行五宽。默认套件1705跳过包含需专项flag的测试，不能计为通过；新V2由明确专项步骤实际执行。UIR admin桌面跳过手机菜单用例；Wechat Windows桥接和storage宿主UID条件skip均如日志说明，未冒称跨平台全通过。1614是模板布局证据，非微信运行时/真机。

无失败/重试/flaky测试摘要。安装存在既有7项audit、esbuild install-script、大包和旧Action Node20/弃用提示；依赖未变，此批未顺带升级。数据库负例/故意失败守卫中的拒绝日志不代表测试失败，不宣称日志每行都无ERROR。

合并后push自动[CI295](https://github.com/xyq-dev/small-city-basketball/actions/runs/47145440334)在归档时运行中，不预报通过；它不替代受检同tree的CI294。

## 设计、交互与独立复核

[31个可编辑Figma视图与审计](../../design/poster02/FIGMA.md)，17组件/18变量/14文字样式，保留原稿。root实看核心桌面/H5和最终320/1024，390首屏对照；[最后五宽复验](NATIVE_CONTROL_QA.md)、[源码与CSS delta独立复核](SOURCE_REVIEW.md)无剩余P1/P2。最终head的PR reviews与review_threads为空，不能由此声称获得GitHub正式审查批准。

保留旧候选与两轮真实失败证据：首屏地点23px遮挡，以及320原生时间/1024日期裁切；新增几何/可读宽断言先在旧源失败，修复后未降低要求。最后本地单run16通过/24计划跳过，新图/geometry/manifest独立保存；UTF-8/相对链接及manifest hash已核验。结构预览与AI成图、视频提示词与MP4、本机预演与正式赛事仍明确区分。

## 边界与下一步

API、共享契约、依赖锁、Migration001–054、生产配置和小程序无本批改动；未新增Migration，既有链仅在隔离CI执行。真实付费AI、生产、Safari、手机键盘/真机、微信发布未验；Figma未配置回放原型，不声称逐像素还原。

下一步Hermes按[固定SHA部署说明](../../handoffs/POSTER02_DEPLOY.md)仅更新224的小城市篮球Web静态，保留API/数据库/FF API/Caddy站点和现有账号。没有真实生成、生产写入或部署完成声明。
