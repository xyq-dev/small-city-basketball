# YUWANG01 合并与 CI 证据

2026-12-02 Asia/Shanghai。首批场馆预约完成；整体渔网杯功能迁移尚未全部完成。

## 精确提交

- [PR #59](https://github.com/xyq-dev/small-city-basketball/pull/59) 已正常 merge，非 squash/force。
- 受检 head：`ab11556a2433ce249619a90c1ce5a401fa061dc2`。
- 合并前 main：`6f118773495fd4fc62f184b684bbdb5a9c44d576`。
- 测试 merge：`4c234bc681e4e520bbfe5971243ae316860dc847`。
- 实际 merge：`0c94844f8de41980dd30df29f5d30eec2fa960b8`。
- 上述 head、测试 merge、实际 merge 的 tree 均已实际读取核对为 `8db03e0c143e75f036799ea83e8a51865093bac1`。
- 远端任务分支 `feat/yuwang-integration` 已删除：PR UI 显示 deleted / Restore branch，随后精确 Git ref GET 返回404。源仓库与固定 gitlink 未删除。本次新 checkout 的本地同名分支也已在核对祖先后删除；没有访问或清理用户 Windows 工作区。

## 同一 head 的 CI276

[Application checks / 46871311019](https://github.com/xyq-dev/small-city-basketball/actions/runs/46871311019) completed / SUCCESS；集成人已读取四份完整结束日志。

| 作业             | job ID       | 结果与直接证据                                                                                                       |
| ---------------- | ------------ | -------------------------------------------------------------------------------------------------------------------- |
| admin            | 143425910066 | SUCCESS；admin900、API源码1502；兼容浏览器1587通过/1585配置跳过；海报6、场馆桌面/手机6通过；typecheck/build/格式成功 |
| api              | 143425909795 | SUCCESS；真实PG R6 147、会员26、主集成组667；真实页面HTTP、实际API桌面12/手机12、PG重启等原有检查通过                |
| production       | 143425910265 | SUCCESS；隔离运行角色/TLS/readiness、HTTPS浏览器4、第二PG完整恢复及quarantine、owned清理通过                         |
| account-security | 143425910334 | SUCCESS；隔离HTTPS账号安全桌面1/手机1及相关维护检查通过                                                              |

新场馆浏览器直接覆盖20:15自定义、已提交但响应未知后刷新/查回执不重复POST、只读角色深链拒绝。新真实PG专项7包含于主集成组；原局部新7+同城27的34项记录仍在 [README](README.md)，不重复相加成另一组完整CI。

兼容图集不是微信原生运行时；测试中的场馆、账号及预约为合成夹具，不是生产订单。作业名 production 指隔离发布演练，不表示本次已部署生产。

## 审查和设计

独立只读复审核对授权先于机构筛选、稳定用户/机构恢复范围、原编号重试、关闭影响确认和20:15规则，未发现剩余P1/P2。此前 sessionEpoch 混入持久恢复键的问题已经修复。最终精确head的审查线程为空；PR自动Code Review显示Completed，没有新增finding。没有把未运行的安全扫描记为通过。

[可编辑 Figma 五画面](../../design/yuwang01/README.md)已逐张导出查看，旧POSTER01页保留。字体、导航和标题排列等差异已明确记录；没有声称逐像素一致或自动Impeccable检查通过。

合并后的归档只改 `docs/**`。发布前应核对归档提交相对上述merge的 `apps`、`packages`、`ops`、依赖锁、Compose 和Migration未变；已有CI不冒称在未来新业务提交上通过。仅设计文档不会触发当前Application checks路径过滤，不因此重复全量测试。

## 未执行与后续

无新增Migration；已有迁移仅隔离空库/CI运行。未生产部署、修改生产账户/数据、配置新密钥、启用支付/募捐或调用真实付费生图。微信/Safari真机、源项目全部测试与全量业务迁入未完成。

下一步按 [部署交接](../../handoffs/YUWANG01_DEPLOY.md) 在真实服务器核验基线；如果实际服务器包含其他未执行迁移，停止该次发布并报告差异。
