# FANUI13 · 交接

2026-12-25 Asia/Shanghai 开工，基线和范围见[任务卡](../tasks/FANUI13.md)。待按确认图实现并验收。

18:58 CST · 已在现有 Figma 文件完成 9 节点，首轮四宽浏览器专项通过。跨页选择、素材可用性及隐藏审核约束正复核，旧镜头单测并发超时待复跑。未部署。

19:04 CST · 本地验证通过，交付 CI。分支 feat/fanui13-media-library。沿用 FANUI12 合约。Figma 设计节点 434:5846–434:5854 已分别截图核对。Web 对照图见[设计说明](../design/FANUI13/README.md)。同屏对照保留公共侧栏、去除推测的赛段名，实装额外有审核及归档的二级菜单。

| 检查 | 结果 |
| --- | --- |
| npm ci、npm run typecheck、改动区 Prettier、git diff --check | 通过 |
| npm run test -w apps/admin -- src/fan-media src/RuntimeApp.test.tsx --maxWorkers=2 | 9 个文件 142 项通过。并行跑多套工具时旧镜头恢复用例曾超过 5 秒，分开重跑未改超时或断言。 |
| VITE_DATA_MODE=api npm run build -w apps/admin | 通过，Vite 提示现有主入口大于 500 kB。 |
| playwright.uir01-shell.config.ts，Chromium | 32 项通过。增加视频封面像素断言后 FANUI13 再跑 4/4，宽度 1440、390、320、430。校验播放器时间前进、照片加载、各筛选、全选当日、回收确认及取消。|
| 截图及人工复核 | 1586×992、390×844 无水平溢出。修正遮挡、空白封面重试、混合原片和跨页审批保护，保留直传关联赛事。 |

使用合成数据和本地媒体，未连生产接口、未写入真实素材。生产登录、COS 真下载、真实 30 日到期链路均未实测，不执行 Migration，不部署。只在 PR 四项 CI 通过后合并，实际合并 SHA 见合并记录。运维仅需用合并提交干净安装并构建管理端，再按既有静态目录原子切换。禁止调用 FANUI12 部署脚本或重跑 071、072。
