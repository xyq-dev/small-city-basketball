# UIR01-COMPLETE · 跨页面原生回归迁移

2026-12-03 Asia/Shanghai；Codex `full_native_regression`；LOCAL_ONLY / 待 root 整合。

## 实际范围

- 独立目录 `/workspace/scratch/62df5b551299/uir-full-native-regression`，分支 `task/uir01-native-regression`，起点 `dbaad6af0a96cf3c2f3bc72c4d33bdd0744cd283`（core 首片＋共享 chrome/icon）。远端仍为小城市篮球业务仓库。
- 读取当前任务、设计独立审计、协作边界；仅提交测试、夹具、UI006视觉索引及本记录。
- 为整合回归，工作树内复制了 core 六主页面与 detail 六相关页面的当时工作快照及其资产。这些业务快照 **不包含在本提交**，也不冒称是最终受检 HEAD；后续 root 必须在真实整合源码上再跑。
- 更新17份跨页面测试与33份既有夹具：新色板/原生 chrome 的资产引用、默认收起的次要入口、独立团队/成员详情和新派生展示状态。原账号切换、服务端角色/机构边界、读写请求、取消/未知回执、收费约束等行为断言保留。
- 对机构身份，允许个人概览显示本人已有角色名称；管理能力仍检查具体 `data-org` 动作不存在，并保留 `managedOrgs` 仅合法机构断言。
- 更新UI006默认视觉索引对应的6个 UIR01节点与文案；保留75路由、17补充状态的全覆盖。未改为跳过旧路由，也未修改历史PNG冒充新稿。

## 真实回归

检查发现球队“取消输入”按钮因草稿非空而永久 disabled，已交 core 作者修复；其专属测试由作者维护，不通过放宽本轮测试掩盖。另新增成员详情返回后仍显示原有效/已退出绑定历史的行为回归。

## 实测

- 合成工作树 `npm run test:wechat`：1671项，1670通过、1环境skip、0失败、0取消。日志 `/tmp/uir-native-regression-final.log`。不含两个作者仍未跟踪的新专属测试。
- 最后补充成员返回回归后，`node --test apps/wechat/test/ui006-public-team.test.cjs apps/wechat/test/ui006-all-routes.test.cjs`：见 `/tmp/uir-native-regression-delta.log`，13项全通过。
- 对所有本次改动夹具实际展开WXML，核对 expectText / expectAbsentText、启用/禁用按钮和可见选择器；对全部75默认和17补充视觉索引实际展开，当前预期无缺项。
- 本次测试源码已 Prettier 格式化；`git diff --check`通过。未执行微信真机、服务器、数据库、生产Migration、上传/部署或GitHub推送。

## 下一步

root 只 cherry-pick 本测试提交，整合两原生作者最终源码与新增测试后再执行全套微信/构建/CI；截图与像素还原由整体设计验收负责，本记录不把模板展开当作微信真机或视觉通过。

## 整合后浏览器兼容复验（2026-12-03）

- 实际在根工作区 `/workspace/scratch/62df5b551299/scb-uir01` 执行，基于 HEAD `73eb74a1da1743b2f88432cc0fed62dc880b08d2`，另包含根代理尚未提交的公告/反馈按钮 `min-width:44px`、取消原因 textarea `16px/24px` 样式修复及本次 c20 夹具选择器修订；不冒称这些工作文件已有独立提交 SHA。
- `tests/e2e/mini-program.spec.ts` 保留通用 44px 触区、16px 输入文字、横向溢出、实际文本和无网络请求守卫。U01/U02/U04/U05/U06 几何转为对应 UIR01 节点的94px header、76px五项导航、16px内容边距及各页字号/圆角/颜色，其他 UI006 几何分支保留。U09 保留3位成员与可见标签不裁切检查。
- 最初几何定向66项通过；增强U09标签非空与3成员断言后3项通过。随后按 `git diff origin/main...HEAD --name-only -- apps/wechat/pages` 自动取得实际12条改动路由（含U07及U09四身份链路），纳入全部现存 fixture、UI005 alias 与 initial 状态，共113状态 × 320/390/430宽 = **339项**。
- 扩大矩阵首轮333通过、6失败：c20旧宽泛选择器重复匹配三个宽度，取消原因textarea当时14px在320宽的三状态。对 c20 将可见性定位收紧到 `button.watch-field-action[data-mini-bindtap="chooseCity"]`，保留长城名、全国入口、可见性与启用断言；textarea由根代理修复，未放宽守卫。
- 最新全矩阵命令 `npx playwright test --config=/tmp/playwright.uir-changed-native-final.config.cjs`：**339通过、0失败、0跳过**，耗时1.6分钟，退出码0。使用 Chromium `/tmp/chromium`、2 workers、独立输出目录；没有重跑根代理正在执行的全部75路由矩阵，也没有清理根 `test-results`。
- 路由/状态清单 `/tmp/uir-native-changed-manifest.json`；最终日志 `/tmp/uir-native-changed-routes-final.log`；每状态截图与布局JSON `/workspace/scratch/62df5b551299/uir01-native-changed-routes-final/`。首轮失败日志/截图保留在不带 `-final` 的同名位置。
- 本项是使用真实浏览器渲染 WXML/WXSS 的隔离静态兼容验收，**不是微信运行时、原型回放、微信真机或生产验收**。未执行生产、Migration、上传或独立提交；最终整合HEAD全量门禁由根代理记录。
