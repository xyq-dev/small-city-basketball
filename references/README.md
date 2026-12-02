# 固定来源

`yuwang` 为用户指定的完整渔网杯仓库，使用 Git submodule 固定到 `80d02c6fab67dd85c4ceccda97c3a88b7ee21a8d`，便于保留完整源码及来源历史。源仓库为私有，读取需要该仓库原有权限；SCB 的公开构建、运行和 CI 不需要初始化该引用。

此目录不是应用 workspace，不运行源 Prisma/Core/BFF/Vue 服务，不包含或复制生产配置。源引用不等于其全部功能已融合。已适配和待迁入项见 [领域映射](../docs/design/YUWANG_INTEGRATION.md)。

有源仓库权限时，可显式运行 `git submodule update --init references/yuwang` 阅读固定源码；不要使用 `--remote` 自动追踪新版本。升级来源须重新核验和审查。
