const ui = require('../../utils/ui');
const local = require('../../utils/local-services');
const cities = require('../../utils/city-preference');

// Keep all eight existing destinations separate.
Page({
  data: {
    cityLabel: '全国',
    items: [
      { key: 'watch', title: '看赛事', description: '浏览公开赛事', icon: 'event' },
      {
        key: 'recruitment',
        title: '赛事招募',
        description: '进入赛事招募（与普通看赛事不同）',
        icon: 'registration',
      },
      {
        key: 'public-archive',
        title: '球队档案',
        description: '公开球队资料',
        icon: 'shield',
      },
      { key: 'media', title: '图片视频', description: '赛事照片与精彩视频', icon: 'camera' },
      {
        key: 'players',
        title: '找球员',
        description: '浏览公开球员资料',
        icon: 'player',
      },
      {
        key: 'teams',
        title: '我的球队',
        description: '登录后管理本人或当前机构的球队',
        icon: 'shield',
      },
      { key: 'court', title: '找球场', description: '进入同城球场', icon: 'court' },
      { key: 'local', title: '同城服务', description: '浏览本地篮球服务', icon: 'local' },
    ],
  },
  onShow() {
    this.setData({ cityLabel: cities.snapshot().label });
  },
  city() {
    ui.open('city-select');
  },
  open(e) {
    const key = e.currentTarget.dataset.key;
    if (!this.data.items.some((item) => item.key === key)) return;
    if (key === 'court') return local.open('local', { kind: 'COURT' });
    if (key === 'local') return local.open('local');
    ui.open(key, key === 'public-archive' ? { kind: 'TEAM' } : {});
  },
});
