# 后台页壳与工作台隔离证据

所有数据由 `tests/e2e/uir01-shell.spec.ts` 隔离生成并按现有 API 合同读取，冻结时间 2026-12-03 16:00 Asia/Shanghai；不是线上账号或生产数据。使用部署字体 `SCB UI SC`，截图前等待字体就绪与抽屉到终点。

| 状态         | 1440×900                            | 390×844                            | 320×844                            | 430×844                            |
| ------------ | ----------------------------------- | ---------------------------------- | ---------------------------------- | ---------------------------------- |
| B01/B07 默认 | [图](1440/dashboard-ready.png)      | [图](390/dashboard-ready.png)      | [图](320/dashboard-ready.png)      | [图](430/dashboard-ready.png)      |
| B04 系统卡片 | [图](1440/system-hub.png)           | [图](390/system-hub.png)           | [图](320/system-hub.png)           | [图](430/system-hub.png)           |
| B12 菜单     | 桌面常驻左栏                        | [图](390/drawer-ready.png)         | [图](320/drawer-ready.png)         | [图](430/drawer-ready.png)         |
| 无待办/赛程  | [图](1440/dashboard-empty.png)      | [图](390/dashboard-empty.png)      | [图](320/dashboard-empty.png)      | [图](430/dashboard-empty.png)      |
| 读取错误     | [图](1440/dashboard-error.png)      | [图](390/dashboard-error.png)      | [图](320/dashboard-error.png)      | [图](430/dashboard-error.png)      |
| 读取中       | [图](1440/dashboard-loading.png)    | [图](390/dashboard-loading.png)    | [图](320/dashboard-loading.png)    | [图](430/dashboard-loading.png)    |
| 无平台权限   | [图](1440/dashboard-restricted.png) | [图](390/dashboard-restricted.png) | [图](320/dashboard-restricted.png) | [图](430/dashboard-restricted.png) |

日志：[20 项浏览器](browser.txt)、[36 项单测](unit.txt)、[12 项赛事流程](organizer-browser.txt)、[字体 HTTP 200](font-browser.txt)、[构建](build.txt)。

[切片交接与已知差异](../../../../handoffs/UIR01-COMPLETE-SHELL.md)
