# AUTH02 接续

2026-12-03 Asia/Shanghai；DONE / MAIN，生产待发布。负责人root。实际checkout `/workspace/scratch/7ac4ead1fd7e/scb-password-policy`，开工基线428ca59；任务分支fix/new-password-six-mixed-case已合并并删除。

最终source `5f98c59a4c164a98c10c11cbd9da61566052d25f`，PR61普通merge `a08568dc0265e054e33bc7b7f1bf525bfc8fd0ba`；source、测试merge91feb5c及实际merge tree均为5e83ed0a0323d990d966c758f45740092f66d125。远端分支删除事件及精确ref404已核对；本地分支核对祖先后删除，main已快进，CI过程中本地文档检查点保留并随收尾归档。不访问用户Windows目录。

新密码6–128 Unicode码点及英文大小写规则已在API/Admin/微信一致实现；登录/当前密码、哈希、限流、会话撤销、首次改密标记、001–054/ACL不变。源码API1515/admin936；真实PG54及修复后注册边界21分次通过；解析47、脚本19、微信定向37、双尺寸合成API浏览器10及类型/构建/格式通过。最终CI281四作业SUCCESS，真实PG主组679及后续真实HTTP/重启/浏览器/完整恢复均通过，详见 [CI_REVIEW](../evidence/AUTH02/CI_REVIEW.md)。独立只读审查及测试delta复核无P1/P2，自动代码审查完成无finding。

下一步Hermes读取 [AUTH02_DEPLOY](AUTH02_DEPLOY.md)，核验224现场及最终提示词固定SHA，仅发布小城市篮球；没有新Migration，不重复管理员改名/重置，不操作FF API。既有生产版本/数据库/账号状态不能从本地和CI推断；本轮未部署或操作生产。用户自己设置最终密码，保留已有凭据与首次改密状态。

## 历史执行记录

## CI检查点 2026-12-03T11:39:48+08:00

业务及本地证据已提交/推送为 `24035e0eae49d2585f7353b60e26d35046429f66`，PR61，CI280 / 47027791497。admin、production、account-security已完成SUCCESS，完成日志已读；api主集成仍在运行，不能提前记为通过。source与测试merge ee07e57的tree相同（cd44f5f881b840c675f54f1687b659b9e6f9c9ed）。当前仅本地文档增加本检查点，未改变受检应用树；最终完成CI后随main归档同步。未操作生产。

## CI280失败与修复 2026-12-03T11:50:20+08:00

CI280：admin/production/account-security成功；API主组678通过、1失败，后续原生HTTP/重启/API浏览器因前置失败未执行。唯一失败为security.integration旧注册正例仅含12个emoji，违反用户新要求的英文大小写；实现行为正确，但该旧正例漏同步。现已改为含Aa的128码点合法Unicode、129码点/5码点及单大小写负例，并增加六字母注册登录正例，保留越权字段负例。只修改此测试及记录，不放松校验。正执行真实PG定向复验，之后提交同PR并以新精确head重新CI；旧三成功不拼接为新head全通过。

修复后真实PG18.6定向 `security.integration.test.ts` 21/21通过，服务器已停止；格式和diff检查通过。下一步推送仅测试/文档补丁并等待新head完整CI。

## 新head CI检查点 2026-12-03T12:03:49+08:00

修正后head `5f98c59a4c164a98c10c11cbd9da61566052d25f`，测试merge `91feb5c542d1cd7538332105e3b54b857fb10de2`，tree均5e83ed0a0323d990d966c758f45740092f66d125。新CI281 / 47030810299中admin、production、account-security完成SUCCESS且结束日志已读；API主集成仍在运行。旧CI280失败记录保留，不拼接不同head。当前只增加本地文档进度，未改受检应用代码；生产未操作。

## CI收尾检查点 2026-12-03T12:19:03+08:00

同head 5f98c59的CI281中，API主集成组、原生页面真实HTTP及PG重启步骤已成功，正执行最后的真实API桌面/手机浏览器流程；该作业尚未最终完成。其余三作业SUCCESS。此处仅本地记录进度，最终合并后归档同步，不改变远端受检应用树。
