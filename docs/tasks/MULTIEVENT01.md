# MULTIEVENT01 · 我的赛事与本届工作台

2026-12-26 Asia/Shanghai，主功能已合并。Codex 负责与集成。初始工作区无仓库，检出 https://github.com/xyq-dev/small-city-basketball.git 至 /workspace/scratch/518bcd0e9e83/scb。核对 main 基线 b44ac7b6350798e5554db9c3a7704e5f5d8f5a05，初始干净，分支 feat/multievent01-my-events。
授权本分支开发、测试、普通提交推送、PR、CI 通过后合并 main 及删除本分支。禁止部署、上传体验版、生产操作、AI 接入。范围为小程序账户入口、赛事分包、工作台、隔离所需读写接口及测试、Figma 与相关设计和交接文档。先查现有机构和单场权限，再实现独立赛事入口，保留已有业务流程。

## 设计与权限检查点

[Figma 四屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=526-11248) 已按本轮范围完成。正式赛事继续使用机构、赛事、场次现有模型。读接口补充本人活动岗位、管理资格、已通过球队数。未新增迁移。个人草稿为本机同账号笔记，机构创建需重新授权。隔离 PostgreSQL 18.6 上 security.integration.test.ts 22 项已通过，含本次双赛事用例。正在核对四屏及完整回归。

## 分支验收

完成多赛事读模型、我的赛事分包、四屏交互、跨届授权检查、已有工作流入口和回归。没有改变报名、排赛、记分、赛果、登录和上传的业务命令。分支本地验证和未执行项见[交接](../handoffs/MULTIEVENT01.md)，[设计文档](../design/MULTIEVENT01/README.md)含界面截图。以 GitHub PR 和合并提交上的 Application checks 为最终 CI 凭证。

## 审查跟进

主功能已由 [PR #117](https://github.com/xyq-dev/small-city-basketball/pull/117) 合并。补充范围为本届授权提交和创建模板重试的隔离性，对应回归见[交接](../handoffs/MULTIEVENT01.md)。未扩大授权或更改发布范围。
