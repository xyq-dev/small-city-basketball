# AUTH02 — 六位起且含英文大小写的新密码策略

2026-12-03 Asia/Shanghai；DONE / MAIN（代码及隔离验收；生产待发布）。负责人：本会话Codex root。

实际目录 `/workspace/scratch/7ac4ead1fd7e/scb-password-policy`，新checkout开工干净，远端xyq-dev/small-city-basketball。最新main和本分支基线为 `428ca59fcd53334c0e3aa4fa6c9faaf08934f077`，分支 `fix/new-password-six-mixed-case`。旧scratch经过环境维护回收，未依赖其文件或历史分支状态。

用户要求新密码从12字符改为6字符、含大小写。执行规则：设置新密码为6–128个Unicode码点，至少包含一个ASCII英文大写A–Z与一个小写a–z；无数字/符号必选项，保留密码原文。登录/当前密码仍1–128原文核对已有哈希，不强制旧密码补大小写。首次强制改密、会话撤销、限流、哈希参数和账号权限均不变。

沿用本会话已授权的实现、测试、commit/push/PR、检查通过后merge/main和任务分支清理，最后交Hermes部署提示词。不生产部署、不修改真实账号/密码或数据库、不操作FF API。不需新Migration，不改001–054或权限清单。

允许范围：API新密码校验及相关测试/合法合成夹具、Admin注册/初始化/本人改密与首次改密的既有控件及文案、小程序注册/密码重置的校验和提示、必要契约/维护说明、定向UI截图。只修改策略相关字段，不批量替换无关12/128或历史证据，不重构布局。

root负责API及共享规范、任务、Git；前端实施只负责Admin/小程序对应入口和测试；安全复核只读，不同实施者不写共享文件。

验收：5/6/128/129码点、仅大写/仅小写/数字/emoji、无数字符号的合法六字母、混合Unicode及空格原文；前后端一致。登录旧凭据不变；首次改密错误保持标记及会话、成功清标撤销旧会话。执行相关单测、typecheck/build/格式、真实PG和同head CI；未执行项如实标注。

## 实施检查点

中心校验、Admin/微信现有入口、规则提示及合成夹具已完成；登录/当前密码/哈希/限流/会话撤销/054/ACL未改。API源码1515、admin936、前端定向69、微信定向37、脚本19、专用双尺寸浏览器10通过；typecheck/build/format通过。真实PG七文件54项及解析六文件47项通过，独立最终只读安全审查无P1/P2。截图及来源见 [证据](../evidence/AUTH02/README.md)，部署说明已写；尚未合并，不操作生产。

## CI检查点 2026-12-03T11:39:48+08:00

业务及本地证据已提交/推送为 `24035e0eae49d2585f7353b60e26d35046429f66`，PR61，CI280 / 47027791497。admin、production、account-security已完成SUCCESS，完成日志已读；api主集成仍在运行，不能提前记为通过。source与测试merge ee07e57的tree相同（cd44f5f881b840c675f54f1687b659b9e6f9c9ed）。当前仅本地文档增加本检查点，未改变受检应用树；最终完成CI后随main归档同步。未操作生产。

## CI280失败与修复 2026-12-03T11:50:20+08:00

CI280：admin/production/account-security成功；API主组678通过、1失败，后续原生HTTP/重启/API浏览器因前置失败未执行。唯一失败为security.integration旧注册正例仅含12个emoji，违反用户新要求的英文大小写；实现行为正确，但该旧正例漏同步。现已改为含Aa的128码点合法Unicode、129码点/5码点及单大小写负例，并增加六字母注册登录正例，保留越权字段负例。只修改此测试及记录，不放松校验。正执行真实PG定向复验，之后提交同PR并以新精确head重新CI；旧三成功不拼接为新head全通过。

修复后真实PG18.6定向 `security.integration.test.ts` 21/21通过，服务器已停止；格式和diff检查通过。下一步推送仅测试/文档补丁并等待新head完整CI。

## 新head CI检查点 2026-12-03T12:03:49+08:00

修正后head `5f98c59a4c164a98c10c11cbd9da61566052d25f`，测试merge `91feb5c542d1cd7538332105e3b54b857fb10de2`，tree均5e83ed0a0323d990d966c758f45740092f66d125。新CI281 / 47030810299中admin、production、account-security完成SUCCESS且结束日志已读；API主集成仍在运行。旧CI280失败记录保留，不拼接不同head。当前只增加本地文档进度，未改受检应用代码；生产未操作。

## CI收尾检查点 2026-12-03T12:19:03+08:00

同head 5f98c59的CI281中，API主集成组、原生页面真实HTTP及PG重启步骤已成功，正执行最后的真实API桌面/手机浏览器流程；该作业尚未最终完成。其余三作业SUCCESS。此处仅本地记录进度，最终合并后归档同步，不改变远端受检应用树。

## 最终整合

PR61已正常merge为a08568dc0265e054e33bc7b7f1bf525bfc8fd0ba。最终source5f98c59、测试merge91feb5c及实际merge tree均为5e83ed0a0323d990d966c758f45740092f66d125，已实际读取核对。CI281四作业全部SUCCESS，完成日志已读；任务远端分支UI deleted及精确ref404，本地核对祖先后删除，本地main已快进。此前CI280失败及本地检查点保留为历史，不覆盖最终结果。完整[证据](../evidence/AUTH02/CI_REVIEW.md)与[发布](../handoffs/AUTH02_DEPLOY.md)已整理；本轮生产未执行。
