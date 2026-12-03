# UIR01 · 前后端 UI 改版审核

- 日期：2026-12-03 Asia/Shanghai。
- 状态：IN_PROGRESS；integration：BRANCH_ONLY；负责人/集成人：本轮 Codex root。
- 基线：`428ca59fcd53334c0e3aa4fa6c9faaf08934f077`，已由 GitHub main 实读核验。
- 远端：`https://github.com/xyq-dev/small-city-basketball`；任务分支：`docs/ui-review-v1`。
- 当前使用 GitHub/Figma 连接器；没有已核验的本地 Git checkout，不能声明 Windows 目录或本地工作区干净。
- 用户要求：先提供用户端与管理端 UI 图片，再整理 GitHub 修改文档和可编辑 Figma，交给用户决定功能去留，最后提供 Claude Code/Grok 交接提示词。

## 范围与权限

只允许本卡、`docs/design/ui-review-v1/`、`docs/handoffs/UIR01.md` 及集成人的状态汇总文档。允许文档 commit/普通同步/PR；本卡不实现业务代码、不删除功能或数据、不改权限、不配置密钥、不执行 Migration、pack 或生产部署。旧设计与既有实现均保留。

## 计划交付

1. 六个小程序主要页面、六个管理端主要页面与必要状态的可编辑设计。
2. 页面/源码/功能映射、待决定矩阵、按钮跳转、尺寸和资产说明。
3. Claude Code 或 Grok 单一接手者的后续设计提示词；未经用户取舍不实施删减。
4. Figma 图层结构和代表画面检查、文档链接与范围复核。

## 当前检查点

已核验 main、根 AGENTS、CURRENT_STATUS、TASKS、COLLABORATION；新建 Figma `https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE`。应用测试、浏览器运行、微信真机、生产验证均未执行。本轮无 Migration 编写或执行。
