const api = require('../../utils/api');
const publicResults = require('../../utils/public-results');
Page({
  data: {
    snapshot: null,
    clock: '未准备',
    media: [],
    error: '',
    stale: false,
    loading: false,
    tab: 'info',
    unavailable: false,
  },
  onLoad(query) {
    try {
      this.event = api.publicId(query.event);
      this.matchId = api.publicId(query.match);
    } catch {
      this.setData({ error: '观赛链接不可用', unavailable: true });
      return;
    }
    this.load();
  },
  onShow() {
    if (!this.event || this.poll) return;
    this.poll = setInterval(() => this.load(), 5000);
    this.tick = setInterval(() => {
      if (this.data.snapshot)
        this.setData({ clock: publicResults.clock(this.data.snapshot, this.receivedAt) });
    }, 250);
  },
  onHide() {
    clearInterval(this.poll);
    clearInterval(this.tick);
    this.poll = null;
    this.tick = null;
  },
  onUnload() {
    this.closed = true;
    clearInterval(this.poll);
    clearInterval(this.tick);
  },
  async load() {
    if (this.busy || !this.event) return;
    this.busy = true;
    this.setData({ loading: true });
    try {
      const client = api.getClient();
      const base = '/v1/public/events/' + this.event + '/matches/' + this.matchId;
      const raw = (await client.requestPublic(base)).data;
      const snapshot = {
        ...publicResults.match(raw),
        startLabel: api.publicTime(raw.startsAt),
      };
      // Capture the scoring receipt immediately; a slow media request must not move the clock anchor.
      this.receivedAt = Date.now();
      if (!this.closed)
        this.setData({
          snapshot,
          clock: publicResults.clock(snapshot, this.receivedAt),
          error: '',
          stale: false,
          unavailable: false,
        });
      try {
        const result = (await client.requestPublic(base + '/media')).data;
        const media = (result.media || []).map((item) => ({
          ...item,
          src: item.contentPath ? api.mediaUrl(item.contentPath) : null,
        }));
        if (!this.closed) this.setData({ media });
      } catch (error) {
        if (error.status === 404) throw error;
        if (!this.closed)
          this.setData({ media: [], error: '比赛数据已更新，媒体暂时无法读取，请稍后刷新。' });
      }
    } catch (error) {
      if (!this.closed) {
        if (error.status === 404)
          this.setData({
            snapshot: null,
            media: [],
            clock: '未准备',
            error: '观赛授权已撤销或比赛不可用',
            stale: false,
            unavailable: true,
          });
        else
          this.setData({
            media: [],
            error: error.message || '无法读取比赛',
            stale: !!this.data.snapshot,
          });
      }
    } finally {
      this.busy = false;
      if (!this.closed) this.setData({ loading: false });
    }
  },
  tab(e) {
    if (this.data.loading) return;
    const tab = e.currentTarget.dataset.tab;
    if (['info', 'media'].includes(tab)) this.setData({ tab });
  },
  watch() {
    wx.navigateTo({ url: '/pages/watch/index' });
  },
  ranking() {
    if (this.event)
      wx.navigateTo({ url: '/pages/event/index?event=' + this.event + '&tab=ranking' });
  },
  uploadFan() {
    if (this.event && this.matchId)
      wx.navigateTo({
        url:
          '/pages/fan-upload/index?event=' +
          encodeURIComponent(this.event) +
          '&match=' +
          encodeURIComponent(this.matchId),
      });
  },
  copyExternal(e) {
    const item = this.data.media.find((m) => m.publicMediaId === e.currentTarget.dataset.id);
    if (item && /^https:\/\//.test(item.externalUrl || ''))
      wx.setClipboardData({ data: item.externalUrl });
  },
  seekMarker(e) {
    const item = this.data.media.find((m) => m.publicMediaId === e.currentTarget.dataset.id);
    const marker =
      item && item.markers.find((m) => m.publicMarkerId === e.currentTarget.dataset.marker);
    if (item && item.kind === 'VIDEO' && marker && Number.isFinite(marker.startMs))
      wx.createVideoContext('media-' + item.publicMediaId, this).seek(
        Math.max(0, marker.startMs / 1000),
      );
  },
  onShareAppMessage() {
    if (!this.event || !this.matchId) return { title: '小城市篮球', path: '/pages/home/index' };
    return {
      title: this.data.snapshot ? this.data.snapshot.eventName + ' · 比赛' : '小城市篮球',
      path: '/pages/match/index?event=' + this.event + '&match=' + this.matchId,
    };
  },
});
