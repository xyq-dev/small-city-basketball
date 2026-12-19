# ROSTER03 · 本人档案复用与双表导出

负责人及集成人为本次 Codex 会话。2026-12-20 核验 xyq-dev/small-city-basketball 的 main 与本地干净检出均为 77387c9a8dbc776dfa3be4a1cfd0bf0b9163dc1f。任务分支 feat/roster03-reusable-word。

范围为小程序本届名单、本人按授权复用资料与照片、领队两份 Word、API、065 迁移、最小权限、回归与设计文档。隔离测试，提交、推送、PR 全部检查通过后合并并删除本任务分支。生产、上传小程序均不在本次范围。

## 交付检查点

- [确认稿和当前 Figma](../design/ROSTER03/README.md)包含本人核对、工作台、材料预览、分项授权、缺项、清除、两份模板和尺寸规范。
- [API](../API_CONTRACTS.md)和[数据模型](../DATA_MODEL.md)覆盖跨届边界、交回重报和最小授权。独立复核发现的锁顺序、连接使用、历史访问、旧资格和账户注销问题已补充保护。
- [本地证据](../evidence/ROSTER03/README.md)和[运维交接](../handoffs/ROSTER03.md)保留测试的实际范围。合并以当前 PR 最终提交上的全部 CI 通过为条件。真机、真实微信转发、生产部署、正式迁移与体验版上传不计入本轮验收。
