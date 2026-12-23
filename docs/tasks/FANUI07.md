# FANUI07 · 管理员下载投稿原片用于内部剪辑

2026-12-23 · REVIEW · BRANCH_ONLY。集成人 Codex，工作区 /workspace/scratch/0f901f73dd89/scb，仓库 xyq-dev/small-city-basketball。初始工作区干净，main 与 origin/main 同为 ecf742ab4df9a0a8e4ef7fc31f5caa7481be2093。开发分支 feat/admin-original-download。隔离测试工作树 local/fanui07-tests 的两份 API 测试已核对并集成。

本轮用户授权开发测试、一次性隔离库、提交推送及 PR，CI 与审查通过后合并 main 并删除本次分支。禁止部署、改生产库、访问真实 COS 或上传小程序。

- 范围为 apps/admin/src/fan-media、apps/api/src/fan-media-service.ts 和两份专项集成测试、apps/wechat 上传说明及相关测试、tests/mini-program 对应文案断言。集成人更新任务记录和接口、数据说明。
- 保持 [FANUI06 界面](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=387-5041)。本机构所有者和管理员对已上传完成的有效投稿可直接下载到本机作内部剪辑，历史素材无需重新上传。保留同源流、重新鉴权和下载审计。
- 仅开放内部剪辑。不得自动授权宣传或商业广告，不变更撤回逻辑或对外剪辑包。无数据库结构变更，不改变对象元数据、隐私设置或审核状态。

[接口约定](../API_CONTRACTS.md#fanui07--管理员下载原片) · [验证及交接](../handoffs/FANUI07.md) · [分支对应 PR](https://github.com/xyq-dev/small-city-basketball/pulls?q=head%3Afeat%2Fadmin-original-download)
