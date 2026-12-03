# AUTH02 接续

2026-12-03 Asia/Shanghai；REVIEW / BRANCH_ONLY。实际新checkout `/workspace/scratch/7ac4ead1fd7e/scb-password-policy`，基线main428ca59，分支fix/new-password-six-mixed-case，负责人root。认领checkpoint已提交/推送为549bc89163af8bf220b328f5065cb5119299ac77；之后的业务修改尚未提交。

已实现6–128 Unicode码点及英文大小写新策略，API/Admin/微信一致；登录/当前密码、会话、哈希、限流、Migration和ACL保持。六位正例、单大小写负例、旧凭据及合成随机夹具补齐。独立只读安全审查无P1/P2。当前API1515/admin936、类型/构建/格式、微信定向37、浏览器双尺寸10及脚本19通过；真实PG七文件54项及解析六文件47项通过。

本地验证完成，核验任务允许路径后提交当前切片、开PR；同head CI/审查通过后按已授权流程merge并删除任务分支。截图与边界见 [证据](../evidence/AUTH02/README.md)，后续 [Hermes发布](AUTH02_DEPLOY.md) 只针对224小城市篮球，不重置管理员或操作FF API。本轮没有生产操作、无新Migration。

## CI检查点 2026-12-03T11:39:48+08:00

业务及本地证据已提交/推送为 `24035e0eae49d2585f7353b60e26d35046429f66`，PR61，CI280 / 47027791497。admin、production、account-security已完成SUCCESS，完成日志已读；api主集成仍在运行，不能提前记为通过。source与测试merge ee07e57的tree相同（cd44f5f881b840c675f54f1687b659b9e6f9c9ed）。当前仅本地文档增加本检查点，未改变受检应用树；最终完成CI后随main归档同步。未操作生产。

## CI280失败与修复 2026-12-03T11:50:20+08:00

CI280：admin/production/account-security成功；API主组678通过、1失败，后续原生HTTP/重启/API浏览器因前置失败未执行。唯一失败为security.integration旧注册正例仅含12个emoji，违反用户新要求的英文大小写；实现行为正确，但该旧正例漏同步。现已改为含Aa的128码点合法Unicode、129码点/5码点及单大小写负例，并增加六字母注册登录正例，保留越权字段负例。只修改此测试及记录，不放松校验。正执行真实PG定向复验，之后提交同PR并以新精确head重新CI；旧三成功不拼接为新head全通过。

修复后真实PG18.6定向 `security.integration.test.ts` 21/21通过，服务器已停止；格式和diff检查通过。下一步推送仅测试/文档补丁并等待新head完整CI。
