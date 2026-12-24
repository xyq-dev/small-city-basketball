# FANUI11 · 导航一致性验收

2026-12-24（Asia/Shanghai）。[任务范围与基线](../tasks/FANUI11.md)。改前在 1363×936 的正式页面只读核对，球队页侧栏宽 224px，菜单项 192×46，素材库侧栏宽 78px，菜单项 62×56。工作台单独插入了篮球标志和导航图标，并通过路由专用样式覆盖宽度、排版和账号区域。先补可复现的跨页测试，再移除这些覆盖。

## 本地验证

2026-12-24（Asia/Shanghai）。移除素材库单独的图标、篮球品牌及桌面窄栏和账号区域悬停扩宽规则。复用管理后台原生侧栏、当前页和手机抽屉，保留手动桌面专注模式。工具栏、素材栏及下载任务入口按工作区可用宽度响应。未改权限、后端和数据。

- 原版带新增用例，在桌面重现 78 / 62 / 56 与 224 / 192 / 46 不一致。改后运行 `npx playwright test --config=playwright.uir01-shell.config.ts` 共 28/28 通过，含 1440、390、320、430 宽度、往返工作台、退出专注、桌面账号悬停与抽屉打开。手机不显示保存提示，测试以选中项目值为就绪依据。
- 隔离 API 模式、合成账号、1363×936，分别对照 /teams 与 /fan-library。八个菜单项位置尺寸、品牌区域、选中样式一致，除选中变化的两行，侧栏像素差为 0。侧栏宽 224px，行高 46px，主内容起点 224px，桌面进入专注后为 0。另用本地合成视频检查标准及已选素材且有待下载任务两种状态，320 至 1920 的 26 个宽度下页面均无水平溢出。时间轴的步长说明在宽屏为绝对定位，超出它所在的播放按钮组，仍在播放器内。未验证真实文件下载。
- Node 24，`npm ci`、`npm run typecheck`、变更文件 Prettier 检查、`git diff --check` 和 `VITE_DATA_MODE=api npm run build -w @small-city-basketball/admin` 通过。原有 Vite 大分块提示仍在。执行 `npm run test -w @small-city-basketball/admin -- --maxWorkers=3 src/RuntimeApp.test.tsx src/App.test.tsx src/fan-media`，9 个文件 137/137。jsdom 有媒体 load 未实现提示。系统 Chromium 启动程序缺失可执行文件，Playwright 下载站返回 403，改用仓库外 npm 的 Chromium 158 运行浏览器测试。仓库依赖与锁文件未改。

本次基于已合并的 [FANUI10 #106](https://github.com/xyq-dev/small-city-basketball/pull/106) 交付，仅需更新管理后台 Web。远端核验以 PR 最后一次提交为准，合并需要 CI 与独立审查均通过。未编写或执行迁移，未修改生产数据，未部署。未做修复后的生产检查。后续发布后可在同一桌面窗口切换球队与球员和素材库，核验高亮、专注进退与手机抽屉。
