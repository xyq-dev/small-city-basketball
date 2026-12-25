const api = require('../../utils/api');
const publicResults = require('../../utils/public-results');
const { playableVideo, publicMarkers } = require('../../utils/public-highlights');
Page({
  data: {
    snapshot: null,
    clock: '未准备',
    media: [],
    mediaNotice: '',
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
      if (query.media !== undefined || query.marker !== undefined) {
        this.targetMedia = api.publicId(query.media);
        this.targetMarker = query.marker !== undefined ? api.publicId(query.marker) : '';
        this.startPending = true;
        this.setData({ tab: 'media' });
      }
    } catch {
      this.event = this.matchId = null;
      this.setData({ error: '观赛链接不可用', unavailable: true });
      return;
    }
    this.load();
  },
  onShow() {
    this.hidden = false;
    if (!this.event || this.poll) return;
    this.poll = setInterval(() => this.load(), 5000);
    this.tick = setInterval(() => {
      if (this.data.snapshot)
        this.setData({ clock: publicResults.clock(this.data.snapshot, this.receivedAt) });
    }, 250);
  },
  onHide() {
    this.hidden = true;
    this.startPending = false;
    this.clipEnd = null;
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
        if (!this.closed) this.showMedia(result, base + '/media');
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
  showMedia(result, base) {
    if (
      (result.publicEventId && result.publicEventId !== this.event) ||
      (result.publicMatchId && result.publicMatchId !== this.matchId)
    )
      throw new Error('比赛媒体不匹配');
    const media = (result.media || [])
      .filter(
        (item) =>
          !item.contentPath || item.contentPath === base + '/' + item.publicMediaId + '/content',
      )
      .map((item) => ({
        ...item,
        src: item.contentPath ? api.mediaUrl(item.contentPath) : null,
      }));
    if (!this.targetMedia) return this.setData({ media });
    // Only a fresh public response can select a video and a clip offset.
    const selected = media.find(
      (item) => item.publicMediaId === this.targetMedia && playableVideo(item, base),
    );
    const marker =
      selected &&
      this.targetMarker &&
      publicMarkers(selected).find((m) => m.publicMarkerId === this.targetMarker);
    const valid = selected && (!this.targetMarker || marker);
    const start = valid && this.startPending && this.data.tab === 'media';
    this.startPending = false;
    if (valid) {
      media.unshift(...media.splice(media.indexOf(selected), 1));
      selected.initialTime = marker ? marker.startMs / 1000 : 0;
    }
    if (!valid || marker?.endMs !== this.clipEnd) this.clipEnd = null;
    this.setData(
      { media, mediaNotice: valid ? '' : '所选视频或片段已不可用，请重新选择。' },
      () => {
        if (
          !start ||
          this.closed ||
          this.hidden ||
          this.data.tab !== 'media' ||
          typeof wx.createVideoContext !== 'function'
        )
          return;
        const context = wx.createVideoContext('media-' + selected.publicMediaId, this);
        this.clipEnd = marker?.endMs ?? null;
        context.play();
      },
    );
  },
  clipProgress(e) {
    if (
      this.clipEnd == null ||
      e.currentTarget.dataset.id !== this.targetMedia ||
      !Number.isFinite(e.detail.currentTime) ||
      e.detail.currentTime * 1000 < this.clipEnd
    )
      return;
    this.clipEnd = null;
    wx.createVideoContext('media-' + this.targetMedia, this).pause();
  },
  tab(e) {
    if (this.data.loading) return;
    const tab = e.currentTarget.dataset.tab;
    if (tab === 'info') this.clipEnd = null;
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
    this.clipEnd = null;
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
