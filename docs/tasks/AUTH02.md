# AUTH02 — 六位起且含英文大小写的新密码策略

2026-12-03 Asia/Shanghai；IN_PROGRESS / BRANCH_ONLY。负责人：本会话Codex root。

实际目录 `/workspace/scratch/7ac4ead1fd7e/scb-password-policy`，新checkout开工干净，远端xyq-dev/small-city-basketball。最新main和本分支基线为 `428ca59fcd53334c0e3aa4fa6c9faaf08934f077`，分支 `fix/new-password-six-mixed-case`。旧scratch经过环境维护回收，未依赖其文件或历史分支状态。

用户要求新密码从12字符改为6字符、含大小写。执行规则：设置新密码为6–128个Unicode码点，至少包含一个ASCII英文大写A–Z与一个小写a–z；无数字/符号必选项，保留密码原文。登录/当前密码仍1–128原文核对已有哈希，不强制旧密码补大小写。首次强制改密、会话撤销、限流、哈希参数和账号权限均不变。

沿用本会话已授权的实现、测试、commit/push/PR、检查通过后merge/main和任务分支清理，最后交Hermes部署提示词。不生产部署、不修改真实账号/密码或数据库、不操作FF API。不需新Migration，不改001–054或权限清单。

允许范围：API新密码校验及相关测试/合法合成夹具、Admin注册/初始化/本人改密与首次改密的既有控件及文案、小程序注册/密码重置的校验和提示、必要契约/维护说明、定向UI截图。只修改策略相关字段，不批量替换无关12/128或历史证据，不重构布局。

root负责API及共享规范、任务、Git；前端实施只负责Admin/小程序对应入口和测试；安全复核只读，不同实施者不写共享文件。

验收：5/6/128/129码点、仅大写/仅小写/数字/emoji、无数字符号的合法六字母、混合Unicode及空格原文；前后端一致。登录旧凭据不变；首次改密错误保持标记及会话、成功清标撤销旧会话。执行相关单测、typecheck/build/格式、真实PG和同head CI；未执行项如实标注。
