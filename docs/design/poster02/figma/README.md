# POSTER02 Figma构建与审计记录

这些JS是本轮已在Figma插件执行的构建/定向修正片段，不是应用代码，也不是可直接重跑的安装器。它们引用本轮已回读的真实页/组件ID，创建片段重跑会重复创建；接续必须先核对当前画布和manifest，不能盲目运行。初始变量/基础组件/三张核心画面由同一会话的$fig构建，ID与结构保存在manifest/audit；后续片段按职责保留。

- build-shell：抽出共享后台壳组件，保留旧页面。
- refine-fields：分离日期/派生星期/时间，增加球队色控件及红蓝预览。
- build-screens / build-detail-screens：补齐模板、素材、输出、AI、预演/分组/赛程/排名、导入、抽签及状态。
- bind-text-styles / final-refinements：中文字体样式及字段、恢复文案定向调整。最终14个文本样式已绑定；首次自动匹配未命中的4段文本已按实际ID补正。
- audit：最终只读结构/字体/文本样式/图片填充/横向文字边界检查；audit.json为该次真实结果。

截图在screenshots/，来自本次Figma截图工具的最终选定返回，没有重新抓取短期资源URL，也没有将整页截图放回Figma。它们仅供比较和归档，设计交付为原生可编辑节点。完整页面与限制见上层FIGMA.md。
