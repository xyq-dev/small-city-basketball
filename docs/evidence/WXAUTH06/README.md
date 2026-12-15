# WXAUTH06 · 隔离开发与截图证据
基线：`39a1b945b1063806c9f3d6a68b038f3ff869d559`。Figma [V6 登录设计](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/?node-id=210-4820)。所有数据与供应商响应为合成数据；未接真实生产或真实付费服务。

## 验证
| 检查 | 已执行结果 |
|---|---|
| API 源码单测 | 132 文件、1541/1541（新增最后的 cutover 断言前）；随后移动 provider/配置 2 文件、25/25，覆盖最终断言 |
| Admin 单测 | 92 文件、985/985 |
| 小程序完整测试 | 1748 项，1746 通过、0 失败、2 项 Windows/PowerShell 环境跳过（整合及视觉修正之后重跑） |
| 类型检查、build、格式检查、diff --check | 通过 |
| setup CLI | 12 通过 |
| storage settings | 11 通过、1 跳过 |
| PG18.6 隔离升级 | 56→57 迁移、250→255 表；旧合成密码账号保留、重复 migrate 无新增；runtime 禁止建表、修改同意记录和删除手机身份 |
| PG18.6 HTTP/DB 回归 | 6 文件、63/63（mobile-auth-schema、mobile-auth-v6、account-closure-mobile、account-closure、c05-wechat、p03-registration） |
| 安全复审 | 未发现跨账号绑定或重放 P1；补充正式环境 cutover 阻断；独立身份恢复和旧账号真机迁移仍为开放注册前硬门槛 |

最初两次隔离回归使用未完成首次初始化但已含合成用户的测试库（旧 closure 测试直接插入了测试人），正确拒绝重复初始化；最终在新的 `scb_test_*` 库迁移后使用真实 bootstrap 初始化负责人再运行，63/63 通过。未放宽生产安全断言。没有执行生产 Migration。

## 视觉检查
Chromium 对当前 WXML/WXSS 兼容渲染器、合成 fixture，原始 320/390/430 × 844 实际视口；10 个状态，30 张截图，全部无横向溢出，页面期望文本存在。详见 `preview-metrics.json`。测试用短协议不是正式文本。对比 Figma 首次登录的橙色 Logo、藏蓝字、绿色主操作、未同意灰蓝按钮，以及手机表单、双独立链接和安全状态；首轮发现居中纵向 Logo 与画板不符、按钮圆角过大，已改成横向锁定组合与 12px 圆角。保留原四栏客户端导航（而不是画板的模拟单一返回栏）、真实业务菜单和实际无协议提示；协议链接/复选区保持至少44px触控目标。字体、原生组件、动态正文长度可能与画板有差异，不宣称逐像素相同。安全页覆盖绑定动作及真实双凭证状态；成功页为现有业务菜单而不是孤立成功示意稿。

- [登录未勾选](login-390.png) · [已勾选](enabled-390.png) · [手机号](phone-390.png)
- [用户协议](terms-390.png) · [隐私政策](privacy-390.png) · [未批准/关闭](disabled-390.png)
- [账号主页](success-390.png) · [重新核验](security-390.png) · [绑定状态](connected-390.png) · [失败](failure-390.png)

不是真实微信开发者工具、微信客户端或真机；未覆盖真实 jscode2session、付费短信、微信平台隐私授权审核及旧账号实机迁移。未获正式运营主体信息，不开放注册。
