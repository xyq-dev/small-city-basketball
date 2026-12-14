const api = require('../../utils/api');
const ui = require('../../utils/ui');
Page({
  data: {
    loading: false,
    error: '',
    archive: null,
    entries: [],
    kind: 'PLAYER',
    notice: '',
    eventBoard: false,
    eventName: '',
  },
  onLoad(q) {
    this._alive = true;
    try {
      this.key = q && q.key ? api.publicId(q.key) : null;
      this.eventId = q && q.event ? api.publicId(q.event) : '';
      this.setData({
        kind: q && q.kind === 'TEAM' ? 'TEAM' : 'PLAYER',
        eventBoard: !!this.eventId && !this.key,
      });
      this.load();
    } catch (e) {
      this.setData({ error: '公开档案地址无效。' });
    }
  },
  onUnload() {
    this._alive = false;
    ui.close(this);
  },
  async load() {
    const token = ui.begin(this);
    this.setData({ loading: true, error: '', archive: null, entries: [], notice: '' });
    try {
      const path = this.key
        ? '/v1/public/archives/' + this.key
        : this.eventId
          ? '/v1/public/events/' + this.eventId + '/player-rankings'
          : '/v1/public/archives/rankings?kind=' + this.data.kind;
      const data = (await api.getClient().requestPublic(path)).data;
      if (!ui.live(this, token)) return;
      this.setData({
        loading: false,
        archive: this.key
          ? {
              ...data,
              playingTimeLabel: data.technical
                ? Math.floor(data.technical.playingMs / 60000) +
                  '分' +
                  (Math.floor(data.technical.playingMs / 1000) % 60) +
                  '秒'
                : '',
            }
          : null,
        entries: this.key ? [] : data.entries.map((e) => ({ ...e, key: e.archive.publicKey })),
        eventBoard: !!this.eventId && !this.key,
        eventName: this.eventId && !this.key && data.eventName ? String(data.eventName) : '',
        notice: this.key ? data.coverageNotice : data.notice,
      });
    } catch (e) {
      if (ui.live(this, token))
        this.setData({
          loading: false,
          archive: null,
          entries: [],
          error: e.status === 404 ? '公开档案已撤销、停用或不存在。' : ui.message(e),
        });
    }
  },
  kind(e) {
    this.key = null;
    this.setData({ kind: e.currentTarget.dataset.kind, archive: null, entries: [] });
    return this.load();
  },
  secondaryTab() {
    const archive = this.data.archive;
    this.key = null;
    this.setData({
      kind: archive ? archive.kind : 'TEAM',
      archive: null,
      entries: [],
    });
    return this.load();
  },
  open(e) {
    wx.navigateTo({
      url: '/pages/public-archive/index?key=' + api.publicId(e.currentTarget.dataset.key),
    });
  },
  joinWithCode() {
    if (this.data.archive?.kind === 'TEAM' && !this.data.loading) ui.open('team-join');
  },
  rankings() {
    this.key = null;
    this.eventId = '';
    this.setData({
      eventBoard: false,
      eventName: '',
      kind: this.data.kind === 'TEAM' ? 'TEAM' : 'PLAYER',
    });
    return this.load();
  },
  onShareAppMessage() {
    if (this.key)
      return {
        title: this.data.archive
          ? this.data.archive.displayName + '的篮球公开档案'
          : '篮球公开档案',
        path: '/pages/public-archive/index?key=' + this.key,
      };
    if (this.eventId) {
      const name = String(this.data.eventName || '').trim();
      return {
        title: name ? name + '本届球员榜' : '本届球员榜',
        path: '/pages/public-archive/index?event=' + this.eventId,
      };
    }
    return {
      title: '篮球公开跨届榜单',
      path: '/pages/public-archive/index?kind=' + (this.data.kind === 'TEAM' ? 'TEAM' : 'PLAYER'),
    };
  },
});
