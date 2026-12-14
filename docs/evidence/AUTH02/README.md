# AUTH02 新密码策略证据

2026-12-03 Asia/Shanghai；DONE / MAIN；PR61已合并，任务分支已删除，最终精确版本与CI见 [CI_REVIEW](CI_REVIEW.md)。生产没有操作，本文不是上线凭证。

## 实现和本地检查

新密码统一6–128 Unicode码点且ASCII英文大小写各一个，不强制数字/符号并保留原文。API所有新密码入口继续使用中心passwordInput；登录/当前密码仍1–128。Admin现有validNewPassword及微信注册/恢复同步；恢复先拒绝本地非法输入再写pending，input容量256但逻辑上限仍128码点。无新Migration，旧001–054/ACL及哈希/会话/权限实现不变。

- API源码127文件1515项通过；随后bootstrap/维护解析新增六位正例和单大小写负例，六文件47项定向复验通过。
- Admin全量88文件936项通过；前端定向69、微信4文件37、admin及全仓typecheck通过；完整build与format检查通过，既有主chunk大于500kB提示保留。
- 应用随机密码夹具保证大小写，DB密码/令牌/历史fixture包不动。脚本定向19项通过、15处应用表达式在全零随机源检查后仍满足规则、8个mjs语法检查通过；prepare生成长度保持64和372位随机熵。
- 真实PG18.6隔离回归七文件54项同一进程全部通过：首次改密/维护/初始化/旧密码兼容/改密并发/找回/runtime身份均执行；首次改密、维护及初始化使用合法六字母值，旧x/abcdef/ABCDEF凭据仍能验证并改密，旧会话失效。测试服务已停止。
- 独立只读安全复核无剩余P1/P2；只读审查不是自动安全扫描。

## 视觉和浏览器

既有 `playwright.first-password.config.ts`、Chromium158：1440×900和390×844共10项通过，API为合成响应。实际覆盖六字母成功、五位/单大小写本地拒绝且不发送请求、错误临时密码、会话清除/重登录、退出及旧业务403恢复；不等于真实数据库浏览器测试。

[browser/manifest.json](browser/manifest.json)记录命令、六图SHA256及相关源码hash。前端作者已逐张实看，root另实看手机默认、桌面错误。新提示桌面一行、手机自然两行约下移22px，无横溢出或按钮遮挡；成功沿用既有登录页，手机底部说明需滚动。旧AUTH01截图和Figma画板保留；本次只改规则和提示，文案修订已写入原设计说明，不声称已更新Figma原图或运行Impeccable检测器。

## 未执行

生产部署、生产账号改名/重置及用户本人设置最终密码未执行；不操作FF API。后续按 [发布交接](../../handoffs/AUTH02_DEPLOY.md) 部署固定版本。

## CI280失败与修复 2026-12-03T11:50:20+08:00

CI280：admin/production/account-security成功；API主组678通过、1失败，后续原生HTTP/重启/API浏览器因前置失败未执行。唯一失败为security.integration旧注册正例仅含12个emoji，违反用户新要求的英文大小写；实现行为正确，但该旧正例漏同步。现已改为含Aa的128码点合法Unicode、129码点/5码点及单大小写负例，并增加六字母注册登录正例，保留越权字段负例。只修改此测试及记录，不放松校验。正执行真实PG定向复验，之后提交同PR并以新精确head重新CI；旧三成功不拼接为新head全通过。

修复后真实PG18.6定向 `security.integration.test.ts` 21/21通过，服务器已停止；格式和diff检查通过。下一步推送仅测试/文档补丁并等待新head完整CI。

最终同head CI281四作业全部SUCCESS；旧CI280失败与修复记录仅为历史。实际版本、作业ID及tree核验见 [CI_REVIEW](CI_REVIEW.md)。
