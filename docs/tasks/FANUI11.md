# FANUI11 · 统一素材库和管理后台导航

2026-12-24（Asia/Shanghai）REVIEW。负责人及集成人 Codex。干净基线 `main` 及 `origin/main` 均为 `4e82b693e8700f0b208447fc95a62e79f801bc26`，远端 https://github.com/xyq-dev/small-city-basketball.git，工作目录 `/workspace/scratch/518bcd0e9e83/scb`，本地分支 `fix/fanui11-unify-navigation`。

用户截图与线上同宽对照显示，素材库默认 78px 图标栏和其他页面 224px 文字菜单不一致。复用后台标准导航及手机抽屉。桌面仅在手动进入专注模式时隐藏。保持工作台工具与素材操作可用。

范围限于管理端 App.tsx、fan-media 的相关排版样式、tests/e2e/uir01-shell.spec.ts 及本任务记录。验证在隔离 API 模式下进行，覆盖菜单切换、专注模式、桌面与手机截图、类型与回归。本轮用户已授权提交、推送、开 PR，CI 和独立审查通过后合并 main、删除本次开发分支并交付 Hermes 提示词。禁止自行部署、迁移或生产写入。[交接记录](../handoffs/FANUI11.md)

2026-12-24（Asia/Shanghai）本地修复完成。管理端相关单测 137 项、导航浏览器测试 28 项、类型、格式及 API 模式构建通过。提交及合并记录以对应 PR 为准，生产发布另行安排。
