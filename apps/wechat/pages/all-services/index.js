const ui = require('../../utils/ui');
const local = require('../../utils/local-services');

// Keep all eight existing destinations separate.
Page({
  data: {
    items: [
      { key: 'watch', title: '看赛事', description: '浏览公开赛程、比分与结果', icon: 'event' },
      {
        key: 'recruitment',
        title: '赛事招募',
        description: '查看公开招募与报名条件',
        icon: 'recruitment',
      },
      {
        key: 'public-archive',
        title: '球队档案',
        description: '公开球队资料，无需登录',
        icon: 'team-archive',
      },
      { key: 'media', title: '图片视频', description: '查看赛事图片与视频', icon: 'media' },
      {
        key: 'players',
        title: '找球员',
        description: '查看公开球员资料与预约入口',
        icon: 'player',
      },
      { key: 'teams', title: '我的球队', description: '登录后查看本人球队与授权', icon: 'jersey' },
      { key: 'court', title: '找球场', description: '查找球场与可预约时段', icon: 'court' },
      { key: 'local', title: '同城服务', description: '球场、裁判与其他篮球服务', icon: 'local' },
    ],
  },
  open(e) {
    const key = e.currentTarget.dataset.key;
    if (!this.data.items.some((item) => item.key === key)) return;
    if (key === 'court') return local.open('local', { kind: 'COURT' });
    if (key === 'local') return local.open('local');
    ui.open(key, key === 'public-archive' ? { kind: 'TEAM' } : {});
  },
});
