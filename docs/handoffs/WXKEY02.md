# WXKEY02 · 管理后台控制小程序登录

[任务记录](../tasks/WXKEY02.md) · [原有凭据设置](WXKEY01.md)。禁止将合成协议和测试身份带到生产。正式协议、历史绑定与开放范围由平台管理员确认。

## 部署范围

1. 复核目标提交、制品、当前生产版本和有效 Compose 文件。预期前置 061、258 张表，已有 WXKEY01 凭据和独立加密根密钥。记录各开关、已绑定 AppID 与历史身份是否一致、已有管理员登录通路。不得打印凭据、令牌、正文、手机号或用户标识。备份数据库并验证可恢复，另存配置、镜像、静态目录和独立根密钥备份。切勿覆盖原密钥。
2. 构建同版本 API、db-tools 和 VITE_DATA_MODE=api 管理端。在隔离库还原并执行 migrate-and-grant。唯一新增迁移 062_wechat_login_console.sql 追加 wechat_policy_publications 和 wechat_login_settings。设置表一行，草稿和已发布版本均为空，两开关与 mobile_only 为 false。历史表只准 SELECT/INSERT，设置表只准 SELECT 和清单内列 UPDATE。校验现有凭据版本与权限，迁移不会更换 AppSecret。
3. 已有凭据挂载及 provider_egress 保持不变。在 compose.wechat-credentials.yaml 之后叠加 ops/templates/compose.wechat-login-console.yaml，仅开启后台管理模式。所有 API 实例使用同一套配置。不得叠加 compose.wechat-managed-login.yaml，清点并排除 MOBILE_AUTH_POLICY_FILE 和已启用的 WECHAT_MINI_LOGIN_ENABLED、MOBILE_AUTH_WECHAT_ENABLED、MOBILE_AUTH_PHONE_ENABLED、MOBILE_AUTH_REGISTRATION_ENABLED。已在使用文件协议、短信或其他通路时暂停切换并单独评估。保留 PARTICIPANT_REGISTRATION_ENABLED 原值，它限制新用户注册。恢复隔离环境禁止启用。
4. 获正式上线和迁移授权后停写、做最终备份、执行同一迁移与授权，核对 62 / 260，再替换 API 和切换静态资源。检查入口代理可接收 POST /v1/platform/wechat-credentials/draft 的 512 KiB 请求，其他路径限制不变。验证 /health、/ready、/login、/system/wechat 与原公开目录，匿名配置接口为 401。首次 GET /v1/auth/mobile/capabilities 返回空协议、登录注册与手机能力关闭。授权管理员只读检查来源 ADMIN、canSave、console 和原凭据版本。缺少会话时标记未验证。
5. 若失败，停止写入，保留现场。迁移前可按原镜像、配置和静态资源恢复。迁移后先检查权限清单、版本兼容性和新增数据，不直接降级或执行逆迁移。优先在同版本内关闭异常功能并排障，必要时单独审批隔离还原和一致性切换，防止丢失用户、身份或同意记录。

## 平台管理员验收

进入 /system/wechat，确认原凭据仍有效。核对正式主体、联系方式、服务协议、隐私政策、微信隐私指引与实际功能。录入新版本和生效日期，保存草稿并预览两份正文。发布立即更新公开协议，发布历史不可覆盖，修正需另发版本。新版本使旧协议摘要无法用于后续登录。

手动检测已保存的凭据。成功记录仅供 30 分钟内开启开关，轮换密钥会使旧结果失效。连接成功只表示凭据核验通过。核实历史身份后，先开微信登录，只允许已绑定的有效用户登录。首次开启也会关闭原个人邮箱自助注册，此后关停微信不会恢复该入口，管理员的密码登录保持不变。确认注册范围和服务器上限后再开自动注册。未绑定微信会创建普通个人账号，不按邮箱合并，不授予平台或机构权限。关闭登录同时关闭注册，阻止未完成的微信挑战继续，已有会话按原策略管理。

沿用小程序现有能力接口，用正确 AppID、域名和最新构建在手机验证未同意、已绑定登录、首次注册、再次登录不重复建号、关闭注册和退出。真实登录和开户必须另有授权。不得用测试协议或生产用户做自动化验证。

旧库升级应只有一条默认设置，绝不能出现预置协议、虚假检测或新增身份。PR #82 已补 C19 初始化行与全部默认值断言。以最终提交的 CI 结果为准。
