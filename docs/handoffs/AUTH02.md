# AUTH02 接续

2026-12-03 Asia/Shanghai；IN_PROGRESS / BRANCH_ONLY。已核验干净的新checkout与最新main428ca59，独立分支fix/new-password-six-mixed-case，负责人root。规则和路径见 [任务](../tasks/AUTH02.md)。当前仅完成盘点和认领，不声称实现或测试通过。

下一步：统一设置新密码6–128码点且至少英文大小写各一个，覆盖API/Admin/小程序和离线入口，保留登录/当前密码兼容；用合法合成夹具及边界测试验证后按已授权流程合并和清理。没有生产操作或Migration需求。
