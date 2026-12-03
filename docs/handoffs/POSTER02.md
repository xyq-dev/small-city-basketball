# POSTER02 设计交接

2026-12-03 Asia/Shanghai，Codex `/root`。状态REVIEW / BRANCH_ONLY，设计待确认，代码未实施。

实际worktree `/workspace/scratch/7ac4ead1fd7e/scb-poster-redesign`，分支`docs/poster-studio-redesign`，基线main `1640a63b9cd045400843652603d86944846c7440`，开工干净。另一个USER01文档worktree及其他分支保留。

## 本轮范围

- 两张海报编辑桌面/H5概念图，非运行截图、非已确认Figma。
- UI规格、完整功能矩阵、页面/状态清单、固定来源与人工检查；重排当前POSTER_STUDIO功能手册，旧设计和历史证据保留。
- 文档与概念图允许提交同步GitHub并开设计PR；不合并为已确认、不改业务代码、不pack、部署、Migration、生产数据/账号或付费AI。FF API及224共享服务不操作。

## 验证记录

| 检查                        | 状态                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| 工作区/远端/基线            | 已核验，独立文档分支                                                                               |
| 实际功能/权限               | 只读盘点完成；机构本地编辑与平台AI、正式海报边界分别记录                                           |
| 来源                        | workflow-ui-library5010f570、三个锁定版本相关资料已读；SCB项目专属目录不存在                       |
| 预览                        | 两张最终概念图已实际查看，手机AI文案修正；图稿偏差明确登记                                         |
| 文档/色对/链接/独立复核     | 已完成；文档格式、相对链接/UTF-8、PNG元数据和候选色对已核；独立功能复核仅补正既有交换/顺序按钮描述 |
| GitHub/PR                   | 首批c1e6ecd9已同步，PR67已创建；最终补记后回读                                                     |
| Figma/应用/真机/数据库/生产 | 未执行；未新增或执行Migration                                                                      |

## 下一步

先检查[UI规格](../design/poster02/README.md)和[完整功能清单](../design/poster02/FUNCTIONS.md)，确认视觉方向后按[PAGES](../design/poster02/PAGES.md)建立真实可编辑画板，再另行实施；不能直接从PNG裁图当开发稿。模板素材和logo继续用原仓库资源。

接续前重新核验最新main、HEAD和dirty；新布局仍为提案，当前运行功能见[功能手册](../POSTER_STUDIO.md)。无需为文档跑全仓应用测试，也不能用旧CI冒充本轮新UI验收。

## 同步与并发整合

首批文档提交`c1e6ecd9321fb2be5df93ae4e1cc525615ac187e`、[PR67](https://github.com/xyq-dev/small-city-basketball/pull/67)已创建；待评审，未合并main。发布期间main推进`b523f22a6155c5fa519db01e30d105e1fcb7c2c2`，仅新增UIR02范围记录，无应用变化。本分支正常合并该main并解决两个任务索引的同时插入冲突；完整保留UIR02卡片/交接及POSTER02记录，不force覆盖他人工作。最终提交以PR head为准。

UIR02后台/普通用户H5的总范围保持；本卡手机效果仅为后台响应式编辑，不把它当成五入口用户H5或微信小程序。

## 用户确认后的实施启动

2026-12-03用户已确认V2并授权设计、代码、测试、提交推送、合并main和清理本任务分支，最后给Hermes部署提示词。状态改IN_PROGRESS。root为唯一集成人，沿PR67正常提交，不另遗弃设计成果。editor/tournament/output/design/qa各在独立worktree完成明确路径，仅本地提交；root整合并同步。测试范围包括原poster与UIR海报语义迁移及V2四宽，不通过即继续修正。既有API/权限/算法数据格式/001–054/依赖保持；本轮不生产、付费或修改真实账号。上文待视觉确认均为前阶段历史。

## 首批源码验证

root整合三个作者切片后：海报专项91、管理端980、全仓类型/构建/格式均通过。独立源码复核无P1/P2，专属CSS焦点双wrapper已修。Figma核心root已实看；QA四宽及其余Figma/证据进行中。此处不是最终PR head/CI或生产结果，新浏览器用例/CI命令待下一片；无Migration及真实付费调用。

## 设计与浏览器结果（最终视觉前）

可编辑Figma31视图/状态板已归档，root实看已修date三控件、球队色及AI未知文案。候选浏览器V2 14+18skip、原poster6、admin-tools24通过；首屏视觉差异真实保留于LOCAL_QA，继续修改实现，不以改设计基准掩盖。CI新增V2四宽专项及格式清单，原CI步骤保持。待视觉fix与最终同head完整CI/独立delta后才合并。
