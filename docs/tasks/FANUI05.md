# FANUI05 · 简化微信投稿与排查 COS 预览

2026-12-22 Asia/Shanghai，IN_PROGRESS。Codex 负责本轮集成，起点 xyq-dev/small-city-basketball 的 main 与 origin/main 均为 3e9edb5d1641b02a28860760b5680c043131a4da，干净工作树 /workspace/scratch/0f901f73dd89/roster，分支 fix/fan-upload-simple-and-cos-preview。

仅调整小程序上传素材页和相应草稿、测试，核查素材存储和预览相关契约。沿用 FANUI04 页面，去掉授权行及其弹层。新上传保持仅供审核，不能默认为宣传或商业授权，不动已提交记录与撤回能力。私有对象不公开。见[交接](../handoffs/FANUI05.md)。

用户确认故障在腾讯云 COS 控制台文件列表。允许在一次性隔离库执行已有迁移和测试、提交、推送、开 PR，CI 与审查通过后合入 main 并删除本次分支。禁止部署、微信上传、变更线上文件及数据库。当前后端范围限球迷素材服务和对象适配器、格式识别、相关测试与操作说明。仅为新对象生成受控扩展名，保留历史键。

## REVIEW · 分支验证

已完成小程序简化、COS 新文件后缀与类型修正、测试和文档。独立只读审查无阻塞发现。待 PR 检查和线上验收，详见交接。
