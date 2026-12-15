# WXICON04 · 并入 ACCOUNT03 后的三态回归

合并并行 ACCOUNT03 的「我的」登录/游客功能与 WXICON04 四主页面 V4 视觉后，复用其原有 [九项测量脚本](../../../../scripts/capture-account03.mjs)，在当前实际 WXML/WXSS 上重新捕获，不覆盖 [ACCOUNT03 V3 历史证据](../../ACCOUNT03/ACCEPTANCE.md)。

| 状态                                     | 320×844                              | 390×844                              | 430×844                              |
| ---------------------------------------- | ------------------------------------ | ------------------------------------ | ------------------------------------ |
| 已登录普通参与者（展开其他服务与工作台） | [截图](account-signed-in-320.png)    | [截图](account-signed-in-390.png)    | [截图](account-signed-in-430.png)    |
| 游客、微信入口开放                       | [截图](account-guest-open-320.png)   | [截图](account-guest-open-390.png)   | [截图](account-guest-open-430.png)   |
| 游客、微信入口未开放                     | [截图](account-guest-closed-320.png) | [截图](account-guest-closed-390.png) | [截图](account-guest-closed-430.png) |

[390px 已登录展开末屏](account-signed-in-390-bottom.png) · [原始逐项测量](layout-check.json)。

九组 × 九项 = **81/81 通过**，0 失败：零横向溢出、图标全部加载，内容可操作控件最小高度为已登录 44px/游客 47px，底栏 76px 且四项触摸高度 64px，只高亮「我的」，滚动末项均在底栏上方（已登录末项 y=740 / 游客 y=737，底栏起点 y=768）。

人工对照：已登录保留 WXICON04 的深蓝身份卡、四列事务卡、独立双彩图标/分组；游客身份卡也采用新深蓝风格。微信开放和未开放的可用状态显示准确，邮箱入口、找回账号、阅读协议与主动勾选仍各自独立，完整游客浏览入口可继续滚动。没有为匹配效果稿移除实际登录条件和受保护入口。

仅用合成数据渲染实际 WXML/WXSS 的静态兼容预览，未执行微信登录、真实网络业务、微信开发者工具或真机验收；不代表生产账号或微信开放情况。

## 重跑

```bash
ACCOUNT03_EVIDENCE_DIR=docs/evidence/WXICON04/account03-compatible \
ACCOUNT03_CONTENT_HEIGHT=674 \
node scripts/capture-account03.mjs
```

本环境使用 Chromium 140（`CHROMIUM_BIN`）及 Noto CJK 中文字体；内容高度 674px = 844px 视口减 94px 顶栏与 76px 固定底栏。
