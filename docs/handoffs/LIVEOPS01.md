# LIVEOPS01 · 设计验收与交接

2026-12-27 · Codex · [任务范围](../tasks/LIVEOPS01.md) · [操作说明与 4 张原尺寸预览](../design/LIVEOPS01/README.md)

## 设计验收

[项目主画布 03.03](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=550-18885) · [编辑主屏](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705) · [启动演示](https://www.figma.com/proto/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?page-id=90%3A2&node-id=551-18705&viewport=0%2C0%2C0.5&scaling=scale-down&content-scaling=fixed&starting-point-node-id=551%3A18705) · [控件与反馈状态](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=550-18886)

Figma 历史版本 **LIVEOPS01 · 赛事直播控制台 v1.1｜广告排期与曝光统计**，版本号 `2437412383608500652`。保留原页面和其他分区。素材为合成示例，只有视频画面、缩略图和品牌底图使用图像填充，文字、比分、广告、开关及布局均可编辑。

- 对照确认图检查主屏，对 12 张画板、分区与组件区做截图检查。导播区保留左右布局。赞助角标使用项目篮球标志，球衣标记改为橙蓝色块，导播控制增加两个入口。
- 12 个画板共 727 个文字图层、189 个组件实例、560 个自动布局框，按所渲染画板计入实例内部图层。23 个本地组件包含 10 类状态。字体为 Noto Sans SC 与 Roboto Condensed。结构检查中，非实例的可见子层相对父框未发现超过 1 px 的越界。
- 对以下 53 个点击源逐一回读点击触发、目标与即时切换。由 01 可达全部 12 屏。仅覆盖表中场景，素材选择、参数自由输入、导出文件及真实指令未在原型内执行。未进行客户端点击回放。
- 统计样例中三家分别上屏 12、4、2 次，展示 360、80、30 秒。单家报告只显示小城市体育 12 次和 360 秒。缺少平台广告级观众数据时显示「—」。

| 画板 | 点击源数 | 可达画板编号（去重） |
| --- | ---: | --- |
| [01 现场导播](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=551-18705) | 5 | 07、02、04、10 |
| [02 广告排期](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=552-18848) | 6 | 01、04、10、03 |
| [03 排期冲突](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=552-19110) | 6 | 01、04、10、02 |
| [04 曝光统计](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=553-19063) | 6 | 01、02、06、05 |
| [05 播放明细](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=553-19253) | 3 | 04、06 |
| [06 赞助商报告](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=553-19480) | 2 | 04、05 |
| [07 节间确认](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=554-19193) | 5 | 01、02、08 |
| [08 插播与撤下](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=554-19313) | 5 | 01、02、09 |
| [09 OBS 断连](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=554-19432) | 3 | 07、05、12 |
| [10 新增排期](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=555-19306) | 4 | 02、07、11 |
| [11 保存回执](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=555-19474) | 4 | 01、04、10 |
| [12 重连核对](https://www.figma.com/design/IrrwDct53ICnRQ3YOYwQAE/Small-City-Basketball?node-id=555-19563) | 4 | 09、05、01 |

## 交接边界

GitHub 以单次纯文档提交同步，基线为 `14773e60d702412dbdaa400b44eccc65bc30d874`。仅设计与文档，不包含前端接入、OBS 插件、平台授权、真实比赛数据、导出服务、计费或合同变更。未运行应用构建、业务测试、真机推流或原生 OBS 验证。未编写或执行 Migration，未打包、上传或部署。

优先用隔离的合成场次验证 P06-A 只读比分与节目图层、确认上屏与撤下的证据链，再评估自动排期。发现节目可见性无法证明时保持待核对，禁止以按钮或平台连接当作有效曝光。两端同播权限与算法口径独立核验。
