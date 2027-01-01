# APPV1 · 开发和验证记录

2027-01-01 Asia/Shanghai · [任务卡](../tasks/APPV1.md)。在干净分支核对三个页面、公开契约和既有测试。主赛程只含已发布场次，分组接口另有附加赛席位。保留真实 ID 边界。验证计划为类型和逻辑测试、三端资源和模拟宿主、触控浏览、公开接口只读联调，设备验收单列。未执行打包、部署或数据库操作。

已核验 apps/api/src/{early-public,standings-service,public-viewing-controller,solo-live-public}.ts。使用既有 view=live 和 solo=1 公开投影，不改变契约。直播以官方比分和计时为准，赛后补录单列。用户授权独立分支、PR 和 CI，禁止合并。

第一阶段在 clients/uni-app 用 npm run typecheck、npm test（18/18）、git diff --check 通过。含 48+8、发布瞬间去重、1 月 10 日时间、延期等待与筛选。尚未验证设备。后续接入单场实时更新。
