# AUTH02 接续

2026-12-03 Asia/Shanghai；REVIEW / BRANCH_ONLY。实际新checkout `/workspace/scratch/7ac4ead1fd7e/scb-password-policy`，基线main428ca59，分支fix/new-password-six-mixed-case，负责人root。认领checkpoint已提交/推送为549bc89163af8bf220b328f5065cb5119299ac77；之后的业务修改尚未提交。

已实现6–128 Unicode码点及英文大小写新策略，API/Admin/微信一致；登录/当前密码、会话、哈希、限流、Migration和ACL保持。六位正例、单大小写负例、旧凭据及合成随机夹具补齐。独立只读安全审查无P1/P2。当前API1515/admin936、类型/构建/格式、微信定向37、浏览器双尺寸10及脚本19通过；真实PG七文件54项及解析六文件47项通过。

本地验证完成，核验任务允许路径后提交当前切片、开PR；同head CI/审查通过后按已授权流程merge并删除任务分支。截图与边界见 [证据](../evidence/AUTH02/README.md)，后续 [Hermes发布](AUTH02_DEPLOY.md) 只针对224小城市篮球，不重置管理员或操作FF API。本轮没有生产操作、无新Migration。
