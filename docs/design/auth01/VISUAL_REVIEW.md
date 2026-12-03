# AUTH01 视觉复核

2026-12-03；设计负责人只写 `docs/design/auth01/**`，业务修改和最终 CI 由 root 整合。

## 已实看范围

Figma 八张原尺寸 PNG 均已逐张查看，修正过徽标默认高度与成功手机蓝区高度，最终成功两图已重新导出并再次实看。图层结构验证为可编辑文字、Auto Layout、组件实例和矢量，八画板图片填充数均为 0。

前端已有六张实际 Chromium 合成 API 截图均已逐张查看并与同尺寸设计对照：

- `test-results/auth01-local/first-password-change-受限会话刷新和业务深链均只显示强制改密页-auth01-desktop/first-password-required.png`
- `test-results/auth01-local/first-password-change-受限会话刷新和业务深链均只显示强制改密页-auth01-mobile/first-password-required.png`
- `test-results/auth01-local/first-password-change-字段校验、显示隐藏、安全错误和改密成功后正常重新登录-auth01-desktop/first-password-error.png`
- `test-results/auth01-local/first-password-change-字段校验、显示隐藏、安全错误和改密成功后正常重新登录-auth01-mobile/first-password-error.png`
- `test-results/auth01-local/first-password-change-字段校验、显示隐藏、安全错误和改密成功后正常重新登录-auth01-desktop/first-password-success.png`
- `test-results/auth01-local/first-password-change-字段校验、显示隐藏、安全错误和改密成功后正常重新登录-auth01-mobile/first-password-success.png`

## 对照结论与边界

| 范围            | 实际结果                                                                       | 保留差异 / 后续                                                                                             |
| --------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 桌面默认 / 错误 | 45% 蓝栏、420px 表单、三密码控件、橙色主操作、退出及提示层级相符；无工作台导航 | Figma 中文字重偏重、径向背景亮部方向不同；原页面 CSS 为实现依据，不要求修改业务页面来迎合字体替代           |
| 手机默认 / 错误 | 单列表单全部可用，无横向溢出；错误不遮挡提交和退出                             | Figma 品牌条 80px，实际约 78px，字段纵向位置约有 2–5px 差别；中文字体及普通排版取整差异保留                 |
| 成功手机        | 既有登录页及绿色成功提示，无自动跳入工作台                                     | 原 Figma 蓝区 420px 已修为实测 343px；最终 PNG 已重导。登录页中文字体、表单纵向位置及主按钮箭头仍有细小差异 |
| 成功提示        | 旧浏览器图存在浅字对比不足，已修复                                             | 代码及Figma均为 `#315d46`；root已重拍正式配置截图并归档，实看最终桌面错误/手机成功，旧本地图未覆盖          |
| 提交中          | Figma 双尺寸禁用态已实看；实施测试报告覆盖禁用行为                             | 本次设计复核未取得实际浏览器提交中截图，不声称该态逐像素视觉通过                                            |

本记录只确认所列 UI 证据，不代替真实数据库、全部 API 绕过、权限、会话竞争或生产验证。前端截图的错误输入为合成测试值的密码掩码；设计画板始终留空，无真实凭据。没有覆盖既有视觉基准、业务代码或旧浏览器截图。

最终六张正式配置图及SHA256见 [browser-files.json](../../evidence/AUTH01/browser-files.json) 和 [browser](../../evidence/AUTH01/browser)。同source CI278的专用首次改密配置桌面/手机10项通过；合成API与真实PG的证据范围分别记录，未运行Impeccable检测器，不声称自动视觉检测通过。
