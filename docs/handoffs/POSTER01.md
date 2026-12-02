# POSTER01 接续记录

2026-12-02 Asia/Shanghai；唯一集成人 Codex root。目录 `/workspace/scratch/62df5b551299/scb-poster-integration`，分支 `feat/admin-poster-studio`，开工基线 `f112eac7ae508b952ffe83c1418a498cbd1ad9dc`；源站只读源码 `8bf23f0caca38dc92d1aa2f4dde91f0f90cf398a`。

当前 REVIEW / BRANCH_ONLY。完整海报、排赛、抽签、导入导出/打印、受控成图及后台入口已迁移，详见 [功能与配置](../POSTER_STUDIO.md)。源站不变，正式赛事业务不变。后端切片已同步 `d0bea2661afbb73dd71371096797d220d1a162de`；本地和远端tree逐blob核验一致，完整UI与证据下一笔提交。

最终定向验证：前端58、路由8、后端适配器/请求体39、真实PG18.6 HTTP/双实例/最小运行权限9、1440×900/390×844浏览器6，全部通过；最终全仓typecheck/format/build/diff通过。全量单测此前管理855/API1501，最终CI需重跑。原有chunk警告保留。8张合成截图、实际PNG导出/解码与安全独立打印验收见[浏览器记录](../evidence/poster01/BROWSER_QA.md)。未做源站相同数据像素差分、微信/Safari真机或真实付费生成。

独立复审发现并关闭恢复隔离外呼、成图代理请求/超时限界、双向CSS污染问题；最终前后端复审无阻断。无新增Migration，既有迁移仅在本轮可丢弃PG库执行，临时库已停止。

下一步：同步完整代码/截图/文档到任务分支，开PR并核验同head CI、最新main和审查意见；通过后按用户已授权限合并main。密钥暂不处理，无生产部署/迁移。

完整代码已同步 `b9f943be54f571452cd6dc23a07583f692cf70ad`，PR #58。CI272 的 production 隔离打包在构建前端时发现 Docker 缺少 `scripts/poster-studio-css.mjs`，已补 `.dockerignore` 两个精确白名单与 build 阶段 COPY；不扩大运行镜像内容。旧CI账号安全通过，其他作业结果不替代修复后同head验证。本机无Docker，实际镜像构建与HTTPS/恢复验证由下一轮CI执行。

最后复查补修：海报专项改独立输出子目录，避免删除原有native截图；6/6复跑及父目录哨兵验证通过。提示词不再覆盖当前球队/比分/live状态，58项专项通过；来源保留系用户明确授权，AGENTS已记录狭义例外。平台身份查询去掉不符合runtime最小权限的FOR SHARE，第9项真实低权限角色测试证实旧SQL42501、新接口200且普通机构用户403，9/9最终通过。准备一次提交这些修复后重新等同head完整CI，不拼接旧head成功作业。
