# UIR01-COMPLETE · 补齐 Figma 全部已画界面

2026-12-03 Asia/Shanghai；IMPLEMENTED / LOCAL_VERIFIED。负责人/集成人：Codex root。

## 已核验与授权

- 目录 `/workspace/scratch/62df5b551299/scb-uir01`，origin `https://github.com/xyq-dev/small-city-basketball.git`。
- 开工 fetch 后 main 为 `ac34e0ce94c7180afe74d75dc5721f6b34d07020`，工作区干净；实施分支 `feat/uir01-complete-figma`。
- 用户指出上一轮未按 Figma 修改导航，随后明确要求“现在把figma上面的全部做完”。本轮覆盖文件 `IrrwDct53ICnRQ3YOYwQAE` 中 UIR01 用户端、管理端与 V2/实施版适用状态；同一页面以最新业务修订为准，不实现历史相互冲突的副本。
- 继续沿用本会话代码、设计、测试、commit、普通 push、PR、独立验收通过后合并与清理本轮分支的授权。生产部署、生产 Migration、密钥和真实数据修改、微信上传发布另行交接。
- F01–F12 的删除/停用、批量审核、支付等业务变更未授权。七类导航重排已获本轮授权，保留原功能、路由与服务端权限，不以“功能去留未决定”继续搁置导航视觉。

## 目标与完成条件

覆盖 U01–U09、B01–B13 的所有已画且适用的真实页面/状态，登记逐节点与路由映射。S00 是共用状态规范、D01 是设计决策表，不创建虚假的生产审核功能。页壳、导航、字体、颜色、间距、卡片和操作区按稿实现；原生端使用 WXML/WXSS/JS。

必须分别核对设计结构与业务真实性；所有原功能均须可达，动态指标来自既有接口，不能将示例数据或不存在的权限做成生产能力。发现缺少后端能力时记录具体差异并继续独立部分，不伪造接通。

验收以 1440×900、390×844 及 320/430 宽真实运行截图与 Figma 对照为准。执行相关测试、`npm run test:wechat`、`npm run typecheck`、构建、格式及必需 CI；独立审查按最终提交复验。微信真机、Figma 回放和生产验收按实际能力单列，不能以浏览器兼容渲染代替。

## 并行所有权

- shell：独立 `uir-full-shell`，App.tsx、styles.css、导航/工作台/聚合入口及定向测试。
- admin-flows：独立 `uir-full-admin-flows`，registration、scheduling 与对应页面样式/测试；不写 App.tsx 或 styles.css。
- admin-tools：独立 `uir-full-admin-tools`，yuwang、poster-studio、location settings 与对应样式/测试；不写公共页壳。
- wechat-core：独立 `uir-full-wechat-core`，U01–U06 原生页面及专属组件/测试；不覆盖 U07–U09。
- wechat-detail：独立 `uir-full-wechat-detail`，U07–U09 与详情状态及专属测试；不修改首页/五主入口。
- root：本任务、全局汇总、设计映射、跨模块整合、CI 和最终交接。共享文件改动由 root 串行整合。

## 当前检查点

U01–U09、B01–B13 与共享组件全部整合；后台七组导航实际替换，保留旧功能子入口。初次视觉受检源码 `c37be94d3c01debd705360ff5a596f9bed5346b1`，后追加U05并发修复 `3dcb15979660309556a44879c524af08d2d20bb6`，后续纯证据文档提交不改变受检产品。

本地最终结果：后台952单测、原生1702通过/1 Windows跳过、全浏览器1629通过/0失败/1685跳过，1614套三宽布局与长页证据守卫通过。四宽后台root76/76、独立76/76及20项增量通过；独立契约审查无剩余已确认P1/P2。类型/格式/构建通过。旧全量浏览器首轮16失败已保留记录，修复后重新全量通过，不拼接失败轮。详见 LOCAL_TESTS 与独立报告。

远端门禁：完整代码和证据同步至本开发分支，实施PR以main为目标；必须在同一HEAD上完成Application checks四作业及适用复审后合并。实际PR、CI、合并SHA与任务分支清理结果登记在PR最终记录。设计PR63和其他分支保留。当前没有合并、生产、Migration、密钥或微信发布操作。

远端复审补充：PR #66 已修复首次改密旧标题测试，并修复U05分页导致参赛卡永久加载的真实P2。独立延迟请求30项复验通过，完整微信1702通过/1平台跳过；界面结构及资产未变。#287有旧标题失败，#288因P2被后续修复版本取代；两轮均不能拼接成最终HEAD通过。当前状态以最终PR精确HEAD的完整CI与复审记录为准。
