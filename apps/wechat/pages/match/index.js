const api = require('../../utils/api');
const day = require('../../utils/spectator-day');
const publicResults = require('../../utils/public-results');
const { hostScore } = require('../watch/host-profile');
const { playableVideo, publicMarkers } = require('../../utils/public-highlights');
// Render only the same verified scoring revision as the total, including overtime.
function periods(snapshot) {
  if (!snapshot.periods?.length) return [];
  return hostScore(
    {
      score: snapshot.score,
      regulationPeriods: snapshot.rules?.regulationPeriods,
      periodScores: snapshot.periods.map((p) => ({
        period: p.period,
        home: p.home?.score,
        away: p.away?.score,
      })),
    },
    { clock: { period: snapshot.clock?.period || snapshot.periods.length } },
  ).columns;
}
Page({
  data: {
    snapshot: null,
    poster: '',
    posterNotice: '',
    columns: [],
    gameRows: [],
    matchDates: [],
    reminders: [],
    selectedDay: '',
    gameStage: '',
    scheduleError: '',
    remindNote: '',
    reserving: '',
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
      if (query.tab === 'media') this.setData({ tab: 'media' });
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
    const returning = this.hidden;
    this.hidden = false;
    if (!this.event || this.poll) return;
    if (returning) this.load();
    else if (this.data.snapshot && this.schedule) this.applyDay();
    let tick = 0;
    this.poll = setInterval(() => {
      tick = (tick + 1) % 3;
      if (this.data.snapshot?.live || !tick) this.load(true);
    }, 2000);
    this.tick = setInterval(() => {
      if (this.data.snapshot && !this.data.stale) {
        const clock = publicResults.clock(this.data.snapshot, this.receivedAt);
        if (clock !== this.data.clock) this.setData({ clock });
      }
    }, 250);
  },
  onHide() {
    this.hidden = true;
    this.posterRead = null;
    if (this.data.snapshot?.report)
      this.setData({
        poster: '',
        posterNotice: '',
        snapshot: { ...this.data.snapshot, report: null },
      });
    this.startPending = false;
    this.clipEnd = null;
    this.busy = this.mediaRead = this.scheduleRead = null;
    clearInterval(this.poll);
    clearInterval(this.tick);
    this.poll = null;
    this.tick = null;
  },
  onUnload() {
    this.closed = true;
    this.onHide();
  },
  async togglePoster() {
    const { snapshot, stale, poster } = this.data;
    if (!snapshot?.report || stale || this.posterRead) return;
    if (poster) return this.setData({ poster: '', posterNotice: '' });
    const op = (this.posterRead = {});
    const same = () =>
      this.posterRead === op &&
      !this.hidden &&
      !this.closed &&
      !this.data.stale &&
      snapshot.version === this.data.snapshot?.version &&
      snapshot.report.version === this.data.snapshot?.report?.version;
    this.setData({ posterNotice: '正在读取海报…' });
    try {
      const { data } = await api
        .getClient()
        .requestPublic(
          '/v1/public/events/' + this.event + '/matches/' + this.matchId + '/report-poster',
        );
      if (!same()) return;
      if (
        data.publicEventId !== this.event ||
        data.publicMatchId !== this.matchId ||
        data.matchVersion !== snapshot.version ||
        data.reportVersion !== snapshot.report.version ||
        !data.posterBase64
      )
        throw new Error();
      this.setData({ poster: 'data:image/png;base64,' + data.posterBase64, posterNotice: '' });
    } catch {
      if (same()) this.setData({ posterNotice: '海报已更新或暂时不可用，请刷新。' });
    } finally {
      if (this.posterRead === op) this.posterRead = null;
    }
  },
  revoke() {
    this.busy = this.mediaRead = this.scheduleRead = null;
    this.schedule = null;
    this.lastSchedule = null;
    this.startPending = false;
    this.clipEnd = null;
    this.setData({
      loading: false,
      snapshot: null,
      poster: '',
      posterNotice: '',
      columns: [],
      gameRows: [],
      matchDates: [],
      reminders: [],
      selectedDay: '',
      gameStage: '',
      scheduleError: '',
      remindNote: '',
      media: [],
      mediaNotice: '',
      clock: '未准备',
      error: '观赛授权已撤销或比赛不可用',
      stale: false,
      unavailable: true,
    });
  },
  async load(background) {
    if (this.busy || !this.event || this.hidden || this.closed) return;
    const request = (this.busy = {});
    if (!this.data.snapshot) this.setData({ loading: true });
    const client = api.getClient();
    const base = '/v1/public/events/' + this.event + '/matches/' + this.matchId;
    try {
      const raw = day.scoped((await client.requestPublic(base)).data, this.event, this.matchId);
      if (this.busy !== request) return;
      const snapshot = { ...day.row(raw, this.event), ...publicResults.marks(raw) };
      if (
        !snapshot.report ||
        snapshot.version !== this.data.snapshot?.version ||
        snapshot.report.version !== this.data.snapshot?.report?.version
      ) {
        this.posterRead = null;
        if (this.data.poster || this.data.posterNotice)
          this.setData({ poster: '', posterNotice: '' });
      }
      this.receivedAt = Date.now();
      this.setData({
        snapshot,
        columns: periods(snapshot),
        clock: publicResults.clock(snapshot, this.receivedAt),
        error: '',
        stale: false,
        unavailable: false,
      });
      if (snapshot.startsAt && this.data.tab === 'info') this.loadSchedule(client);
    } catch (error) {
      if (this.busy !== request) return;
      if ([401, 403, 404].includes(error.status)) this.revoke();
      else {
        this.mediaRead = null;
        this.setData({
          media: [],
          error: error.message || '无法读取比赛',
          stale: !!this.data.snapshot,
        });
      }
      return;
    } finally {
      if (this.busy === request) {
        this.busy = null;
        if (this.data.loading) this.setData({ loading: false });
      }
    }
    // Media may be slow. Free the scoreboard for another poll without
    // starting multiple background media reads or losing a manual refresh.
    if (background === true && (this.mediaRead || Date.now() - this.mediaStarted < 5000)) return;
    this.mediaStarted = Date.now();
    const media = (this.mediaRead = {});
    try {
      const result = (await client.requestPublic(base + '/media')).data;
      if (this.mediaRead === media) this.showMedia(result, base + '/media');
    } catch (error) {
      if (this.mediaRead !== media) return;
      if ([401, 403, 404].includes(error.status)) this.revoke();
      else this.setData({ media: [], error: '比赛数据已更新，媒体暂时无法读取，请稍后刷新。' });
    } finally {
      if (this.mediaRead === media) this.mediaRead = null;
    }
  },
  async loadSchedule(client = api.getClient()) {
    if (this.closed || this.hidden || !this.data.snapshot) return;
    if (this.schedule) this.applyDay();
    if (this.scheduleRead || (this.lastSchedule && Date.now() - this.lastSchedule < 30000)) return;
    const token = (this.scheduleRead = {});
    try {
      const rows = await api.allSchedule(client, this.event, 'live');
      if (this.closed || this.scheduleRead !== token || !this.data.snapshot) return;
      const projected = rows.map((m) => day.row(m, this.event));
      if (!projected.some((m) => m.publicMatchId === this.matchId))
        throw new Error('当前场次不在已公开赛程里');
      this.schedule = projected;
      this.lastSchedule = Date.now();
      this.applyDay();
    } catch {
      if (!this.closed && this.scheduleRead === token) {
        this.schedule = null;
        this.setData({
          matchDates: [],
          gameRows: [],
          reminders: [],
          gameStage: '',
          scheduleError: '赛程暂时无法读取，请稍后重试。',
        });
      }
    } finally {
      if (this.scheduleRead === token) this.scheduleRead = null;
    }
  },
  applyDay(key = this.data.selectedDay) {
    const main = this.data.snapshot;
    if (!this.schedule || !main || this.closed) return;
    // The individual snapshot is refreshed more frequently than the full tournament.
    const rows = this.schedule.map((row) =>
      row.publicMatchId === this.matchId
        ? { ...main, stage: row.groupKey ? row.groupKey + '组' : main.stage }
        : row,
    );
    const matchDates = day.dates(rows);
    const selectedDay = matchDates.some((d) => d.key === key) ? key : main.dayKey;
    const visible = rows.filter((row) => row.dayKey === selectedDay);
    const reminders = day.calendarRows(this.event, main.eventName, visible);
    const slots = new Map(reminders.map((row) => [row.publicMatchId, row]));
    const gameRows = visible.map((row) => ({
      publicMatchId: row.publicMatchId,
      current: row.publicMatchId === this.matchId,
      stage: row.stage,
      tipoff: row.tipoff,
      score: row.score,
      live: row.live,
      statusLabel: row.shortStatus,
      home: row.home?.teamName || '待定',
      away: row.away?.teamName || '待定',
      reminder: day.reminder(slots.get(row.publicMatchId)),
    }));
    const group = rows.find((m) => m.publicMatchId === this.matchId)?.stage || '';
    this.setData({
      matchDates,
      selectedDay,
      gameRows,
      reminders,
      scheduleError: '',
      gameStage: group.endsWith('组') ? group + '小组赛' : group,
    });
  },
  selectDay(e) {
    const key = e.currentTarget.dataset.day;
    if (this.data.matchDates.some((d) => d.key === key)) {
      this.setData({ remindNote: '' });
      this.applyDay(key);
    }
  },
  async reserve(e) {
    await day.reserve(this, e, () => this.data.reminders);
    this.applyDay();
  },
  teams() {
    if (this.data.snapshot) day.fixtures(this.event, 'teams');
  },
  fixtures() {
    if (this.data.snapshot) day.fixtures(this.event);
  },
  another(e) {
    const id = e.currentTarget.dataset.id;
    if (this.matchId === id || !this.data.gameRows.some((r) => r.publicMatchId === id)) return;
    wx.redirectTo({ url: '/pages/match/index?event=' + this.event + '&match=' + api.publicId(id) });
  },
  goBack() {
    wx.navigateBack({
      delta: 1,
      fail: () =>
        this.event && this.data.snapshot
          ? wx.redirectTo({ url: '/pages/event/index?event=' + this.event })
          : this.watch(),
    });
  },
  copyVenue() {
    if (this.data.snapshot?.courtName) wx.setClipboardData({ data: this.data.snapshot.courtName });
  },
  openLive() {
    if (this.data.snapshot?.live && !this.data.stale) day.live(this.event, this.matchId);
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
    if (tab !== 'media') this.clipEnd = null;
    if (['info', 'stats', 'media', 'teams'].includes(tab)) this.setData({ tab });
    if (tab === 'info' && this.data.snapshot?.startsAt) this.loadSchedule();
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
