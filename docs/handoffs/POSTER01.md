# POSTER01 最终交接

2026-12-02 Asia/Shanghai；DONE / MAIN。用户要求渔网杯海报生成器全部功能接入小城市篮球后台，代码已通过[PR #58](https://github.com/xyq-dev/small-city-basketball/pull/58)合并。

- 功能合并：`8735835b34d76831d9acf47896dda240a930271b`；源候选 `ae13428c8b0bb5fe5060d04e60a5255eaf6280a1`；测试merge `1d45d508cae1c751f152dceeda61276431ac76f6`。三者tree均 `8abb40c16a2badd7aa47da8309be22125e29786d`。
- 当前工作目录 `/workspace/scratch/62df5b551299/scb-poster-integration`，已切回main。原Sites源码 `8bf23f0` 只读，用户Windows目录未操作。
- [CI274](https://github.com/xyq-dev/small-city-basketball/actions/runs/46860324311) 同head四作业全部SUCCESS；完成日志已核对，详见[最终证据](../evidence/poster01/CI_REVIEW.md)。
- [功能与配置](../POSTER_STUDIO.md)：入口 `/posters`、`/posters/tournament`。草稿按账号与机构隔离，仅本设备；排赛与比分为预演，不写正式数据。AI仅ACTIVE平台管理员。
- 修复来源固定队名/胜者、样式冲突、Docker构建脚本、浏览器证据目录和SELECT-only运行权限；独立复审通过，自动线程已处理。
- 无新增Migration；原迁移仅隔离库实际执行。真实密钥、付费成图、生产部署/迁移、微信/Safari真机、源站像素差分均未执行。

代码合并目标已完成。后续若部署，先核验服务器实际代码与既有部署方式，按文档部署后台/API；不开启AI也可使用本地工具。真实密钥配置与付费成图验收单独执行，不把本轮合成接口结果当作真实服务连通。

2026-12-02补充：[Figma v1及源码映射](../design/poster01/README.md)已完成，七个画面、可编辑文字/组件/矢量和关键状态说明已核对；字体及局部间距差异有记录，未完成逐像素对照。本地及远端 `feat/admin-poster-studio` 均已删除，远端仅核验main及该任务分支，不清理其他分支。本次只补文档，不重复应用CI。下一位执行者先读[部署交接](POSTER01_DEPLOY.md)，核验服务器的真实运行版本和部署路径，再按最终提示词固定SHA发布；不配置新密钥、不调用付费成图、不执行生产Migration。
