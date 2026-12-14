# UIR01-COMPLETE 最终门禁与合并记录

2026-12-03 Asia/Shanghai；DONE / MAIN；未生产部署。

## 版本与实际 Git

- [PR #66](https://github.com/xyq-dev/small-city-basketball/pull/66)，base `ac34e0ce94c7180afe74d75dc5721f6b34d07020`。
- 最终受检HEAD `260eedf9c1f27f73e66967f7722f5cbe7e949eb6`；tree `2c45f8f085f87bd94de2fc77db92b4dccd3ba6bd`。
- 测试merge `86ed2ff53218b707dac45a8cfcdfbcf7f369f036`；实际merge `653c379cb93efd8b058be15cede5e5765a325eb9`。三个tree完全相同，实际merge父提交为上述base与source。root已fetch后逐项核验，独立审查者核验了source/test-merge。
- 最终本地受检源码338710a与远端产品/测试一致；完整证据2777560与远端全树一致。独立报告、阶段来源及各次源码哈希差异保留，不把旧截图manifest伪改为新执行证据。
- source [CI #290](https://github.com/xyq-dev/small-city-basketball/actions/runs/47097216013) 整体completed/success，以下4作业全部success；完成日志由root与独立审查者分别读取。
- [同HEAD自动复审](https://github.com/xyq-dev/small-city-basketball/pull/66#issuecomment-7375157712) completed，has_any_findings=false、has_unresolved_findings=false；4条历史P2线程均修复、复验并解决。
- 远端feat/uir01-complete-figma在已合并PR页面删除，ls-remote核实不存在。本地该分支与6个task分支、6个task工作树已删除，root仅main；清理前已保留任务补丁、临时文件及验证过的历史bundle。其他远端/设计分支和PR63保留。
- main合并触发的[CI #291](https://github.com/xyq-dev/small-city-basketball/actions/runs/47102927279)在收尾时仍运行。它不同于已通过的PR HEAD门禁，发布前须核验其实际结果；纯文档归档不更改已检产品。

## 精确HEAD实际CI结果

| 作业 | Job ID | 实际通过证据 |
| --- | --- | --- |
| admin | 144221432712 | admin958、API单测1515、微信1708+1 Windows skip；全浏览器1629通过/1689 skip，海报6、场馆16、旧UIR01专项15+1桌面菜单skip、complete四宽84、首次改密10；格式/类型/构建通过，1614份layout与PNG guard通过 |
| api | 144221433043 | 完整既有迁移链及checksum；R6 PG147、会员/签名支付PG26、主PG679；会员真实桌面1/手机1；原生真实API22（0fail/0skip）；通用真实API桌面12/手机12；PG重启恢复、故障owned库清理通过 |
| account-security | 144221433110 | 真实HTTPS桌面1/手机1；身份保留、旧会话撤销、无URL/referrer泄露；3套故障清理只删owned并保留control |
| production（隔离） | 144221433102 | PG22、HTTPS4；TLS/readiness/Cookie/Origin/匿名读/代理头拒绝；API换地址保留私有会话；完整恢复manifest/快照/fencing与恢复授权隔离通过 |

API完成日志12:01:47Z确认重启保留会话、授权、冻结名单、赛程/预约、记分规则/事件/回执/结果/确认历史、时钟及monotonic fence、榜单/source hash、公开身份、独立overlay/OBS授权撤销过期、归档历史、审计和迁移checksum。12:09:05Z确认三套浏览器失败清理只删除owned数据库并保留control。约束负向测试中的预期ERROR输出不等于测试失败；最终测试与作业均明确成功。

默认浏览器新增4个skip是B05多场复制、B01裁定两项在desktop/mobile的环境门禁；它们随后在1440/390/320/430专项各自实际执行，新增8项全部通过。未把skip计为pass。1614原生浏览器截图是WXML/WXSS兼容渲染，不能等同微信运行时。

## 独立验收与修复历史

独立视觉覆盖22类逻辑主界面，76项整合浏览器及20项增量；骨架1/2/3/4/5/12行已真实渲染复核，九视口加载图复拍。后续U05异步修复独立30项通过；最后定位/海报/裁定三P2独立58个不同用例通过，手机文案7项子集复跑。B05新增场次字段四宽8图独立目视通过，保留与原静态稿差异；B01新增四宽入口可见性通过。见[契约](CONTRACT_REVIEW.md)、[视觉](independent/README.md)、[过程实测](LOCAL_TESTS.md)。

#287旧首次改密标题断言失败、#288 U05并发读取缺陷、#289三项P2均有真实修复和复验；这些旧轮成功、失败或因新提交取代的取消结果不拼接为最终260eedf通过。

## 环境与未验证项

没有API源码、共享契约、依赖锁或Migration001–054变更。没有新增Migration文件；仅隔离CI执行既有迁移链，本轮未执行生产Migration、部署、修改账号/密钥/数据或上传微信。历史生产基线d0d9ed8到本HEAD的API/契约/锁文件/compose.production/ops差异为空，但实际线上版本仍须Hermes重新核验。

Figma播放器实际回放、微信工具/真机、Safari、真实高德、生产授权账户未验。F01–F12删停、入口业务合并、批量审核、统一人员后台及新支付仍非本轮授权。下一步按[部署交接](../../handoffs/UIR01_COMPLETE_DEPLOY.md)核验固定merge SHA，只更新兼容的Web静态并进行真实登录后的四宽验收。
