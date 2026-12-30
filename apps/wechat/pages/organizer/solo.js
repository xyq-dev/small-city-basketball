const api = require('../../utils/api');
const ui = require('../../utils/ui');
const clips = require('./solo-video');
const inputs = { home: '', away: '', checked: false, summary: '' };
const blank = {
  ...inputs,
  loading: false,
  error: '',
  busy: '',
  note: '',
  choices: [],
  game: null,
  screen: '',
  tab: 0,
  mode: '',
  started: false,
  stale: false,
  film: '',
  progress: 0,
  reviewed: false,
};
function matchKey(value) {
  return typeof value === 'string' && value.length === 43 ? api.publicId(value) : api.uuid(value);
}
function matchTitle(row, scope) {
  if (
    row?.eventId !== scope.eventId ||
    (row.orgId && row.orgId !== scope.orgId) ||
    !row.home ||
    !row.away
  )
    throw new Error('比赛资料与赛事不符，请重新选择。');
  matchKey(row.matchId);
  const date = ui.datePart(row.startsAt).split('-');
  const time =
    date.length === 3
      ? Number(date[1]) + '月' + Number(date[2]) + '日 ' + ui.timePart(row.startsAt)
      : '时间待定';
  return { ...row, time: time + (row.stage ? ' · ' + row.stage : '') };
}
function preview(g, home, away) {
  if (!/^\d{1,3}$/.test(home) || !/^\d{1,3}$/.test(away)) return '';
  const h = Number(home),
    a = Number(away);
  if (h === a) return g.home + '与' + g.away + '战成' + h + '比' + a + '平。';
  return (
    (h > a ? g.home : g.away) +
    '以' +
    Math.max(h, a) +
    '比' +
    Math.min(h, a) +
    '战胜' +
    (h > a ? g.away : g.home) +
    '。'
  );
}
Page({
  data: { ...blank, tabs: ['赛前准备', '比赛记录', '赛后制作'] },
  ...clips,
  onLoad(q) {
    try {
      const orgId = api.uuid(q.orgId),
        eventId = api.uuid(q.eventId);
      this.selected = q.matchId === undefined ? '' : matchKey(q.matchId);
      this.scope = { orgId, eventId };
      this.root = '/v1/orgs/' + orgId + '/events/' + eventId + '/organizer/solo';
      this.fromList = !this.selected;
    } catch {
      this.setData({ error: '场次入口无效，请从赛事工作台重新进入。' });
    }
  },
  onShow() {
    this.hidden = false;
    if (this.picking) {
      this.pickerReturned?.();
      this.pickerReturned = null;
      return;
    }
    return this.load();
  },
  onHide() {
    this.hidden = true;
    this.stopPoll();
    // The album picker may cover this page. Keep only this user gesture alive.
    if (!this.picking) this.reset();
  },
  onUnload() {
    this.hidden = true;
    this.reset();
  },
  onSessionReset() {
    this.reset();
    this.setData({ error: '登录身份已变化，请重新进入。' });
  },
  reset() {
    this.picking = null;
    this.pickerReturned?.();
    this.pickerReturned = null;
    this.stopPoll();
    this.disposeClip();
    ui.close(this);
    this.setData({ ...blank });
  },
  onPullDownRefresh() {
    return this.load().finally(() => wx.stopPullDownRefresh());
  },
  goBack() {
    if (this.data.busy) return;
    if (this.data.screen) return this.panel('');
    if (this.fromList && this.selected) {
      this.selected = '';
      this.lastTab = 0;
      return this.load();
    }
    wx.navigateBack({ delta: 1, fail: () => ui.open('my-events') });
  },
  current(token) {
    return !this.hidden && ui.live(this, token);
  },
  async load() {
    if (!this.scope || this.hidden || this.data.busy) return;
    this.stopPoll();
    this.disposeClip();
    const client = api.getClient(),
      token = (this.token = ui.begin(this));
    this.setData({ ...blank, loading: true, tab: this.lastTab || 0 });
    this.path = this.selected ? this.root + '/' + this.selected : this.root;
    try {
      if (!client.hasSession()) throw new Error('请先登录主办方账号。');
      const { data } = await client.request(this.path);
      if (!this.current(token)) return;
      if (!this.selected) {
        if (!Array.isArray(data)) throw new Error('场次资料读取失败。');
        return this.setData({
          loading: false,
          choices: data.map((row) => matchTitle(row, this.scope)),
        });
      }
      this.update(data);
      if (!data.opening && this.data.tab === 0) return this.write('OPENING');
      this.poll();
    } catch (e) {
      if (this.current(token)) this.setData({ ...blank, error: ui.message(e) });
    }
  },
  choose(e) {
    const id = e.currentTarget.dataset.id;
    if (
      !this.data.game &&
      !this.data.loading &&
      this.data.choices.some((row) => row.matchId === id)
    ) {
      this.selected = id;
      return this.load();
    }
  },
  update(value, background = false) {
    const g = matchTitle(value, this.scope);
    if (g.matchId !== this.selected || !Number.isSafeInteger(g.version))
      throw new Error('场次资料不匹配。');
    const started = Date.parse(g.startsAt) <= Date.now();
    const mode = g.mode || (g.notice ? 'MANUAL' : 'SYNC');
    const previous = this.data.game;
    const changed =
      background &&
      (g.version !== previous.version ||
        g.mode !== previous.mode ||
        g.home !== previous.home ||
        g.away !== previous.away ||
        g.startsAt !== previous.startsAt ||
        g.canManual !== previous.canManual);
    if (previous?.video?.id !== g.video?.id || g.video?.status !== 'READY') this.disposeClip();
    this.setData({
      game: g,
      started,
      stale: false,
      loading: false,
      progress: this.percentage(g.video),
      ...(!background || changed ? { mode } : {}),
      ...(changed
        ? { ...inputs, screen: '', reviewed: false, note: '比赛资料已更新，请重新核对。' }
        : {}),
    });
  },
  errorFor(e) {
    if ([401, 403, 404].includes(e?.status)) {
      this.reset();
      return this.setData({ error: '当前账号无法访问本场比赛。' });
    }
    this.setData({ note: ui.message(e), stale: true });
  },
  stopPoll() {
    clearTimeout(this.timer);
    this.polling = null;
  },
  poll() {
    this.stopPoll();
    const token = this.token,
      g = this.data.game;
    if (!this.current(token) || !g || this.data.busy || this.data.stale) return;
    const poll = (this.polling = {});
    this.timer = setTimeout(
      async () => {
        try {
          const { data } = await api.getClient().request(this.path);
          if (!this.current(token) || poll !== this.polling) return;
          this.update(data, true);
        } catch (e) {
          if (!this.current(token) || poll !== this.polling) return;
          this.errorFor(e);
        }
        this.poll();
      },
      g.mode === 'SYNC' && g.syncAvailable && !g.canReport
        ? 2500
        : g.video?.status === 'PROCESSING'
          ? 6000
          : 12000,
    );
  },
  tab(e) {
    const tab = Number(e.currentTarget.dataset.tab);
    if (!this.data.game || this.data.busy || ![0, 1, 2].includes(tab)) return;
    this.lastTab = tab;
    this.setData({ tab, screen: '', ...inputs });
  },
  panel(screen) {
    const g = this.data.game;
    if (!g || this.data.busy) return;
    this.setData({
      screen,
      ...inputs,
      reviewed: false,
      mode: g.mode || (g.notice ? 'MANUAL' : 'SYNC'),
    });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
  setup() {
    this.panel('setup');
  },
  read() {
    if (this.data.game?.opening) this.panel('read');
  },
  copy() {
    const text = this.data.game?.opening;
    if (text) wx.setClipboardData({ data: text });
  },
  selectMode(e) {
    const { game: g, screen } = this.data,
      mode = e.currentTarget.dataset.mode;
    if (screen !== 'setup' || this.data.busy || !g || g.report?.published) return;
    if ((mode === 'SYNC' && !g.notice) || (mode === 'MANUAL' && g.canManual))
      this.setData({ mode });
  },
  async save() {
    const { mode, game: g } = this.data;
    if (!g || (mode === 'SYNC' ? g.notice || g.report?.published : !g.canManual)) return;
    if (mode === 'SYNC' && g.report) {
      if (!(await ui.confirmFor(this, '切换到记分台？', '切换后将删除本场未发布的补录战报草稿。')))
        return;
      if (this.data.mode !== mode || this.data.game?.version !== g.version) return;
    }
    return this.write('SAVE', { mode });
  },
  opening() {
    return this.write('OPENING');
  },
  fill() {
    const g = this.data.game;
    if (
      g?.mode !== 'MANUAL' ||
      !g.canManual ||
      !this.data.started ||
      g.report?.published ||
      this.data.busy
    )
      return;
    this.panel('fill');
    if (g.report) {
      const home = String(g.report.homeScore),
        away = String(g.report.awayScore);
      this.setData({ home, away, summary: preview(g, home, away) });
    }
  },
  points(e) {
    const side = e.currentTarget.dataset.side;
    if (!['home', 'away'].includes(side) || this.data.busy || this.data.screen !== 'fill') return;
    const value = String(e.detail.value);
    const { home, away } = { ...this.data, [side]: value };
    this.setData({ [side]: value, checked: false, summary: preview(this.data.game, home, away) });
  },
  check() {
    if (this.data.busy) return;
    if (this.data.screen === 'fill') this.setData({ checked: !this.data.checked });
    if (this.data.screen === 'review') this.setData({ reviewed: !this.data.reviewed });
  },
  report() {
    const { game: g, home, away, screen, checked, started } = this.data;
    if (
      screen !== 'fill' ||
      !g?.canManual ||
      g.mode !== 'MANUAL' ||
      g.report?.published ||
      !started ||
      !checked ||
      !preview(g, home, away)
    )
      return;
    return this.write('REPORT', {
      checked: true,
      homeScore: Number(home),
      awayScore: Number(away),
    });
  },
  review() {
    const g = this.data.game;
    if (!g || this.data.busy || this.data.stale) return;
    if (g.canReport && !g.notice)
      return ui.open('organizer-report', { ...this.scope, matchId: g.matchId });
    if (g.report && g.mode === 'MANUAL') this.panel('review');
  },
  async publish() {
    const { game: g, screen, reviewed, busy } = this.data;
    if (busy || screen !== 'review' || !g?.report || g.mode !== 'MANUAL') return;
    const published = g.report.published;
    if (!published && !reviewed) return;
    if (
      !(await ui.confirmFor(
        this,
        published ? '撤下战报？' : '发布补录战报？',
        g.home +
          ' ' +
          g.report.homeScore +
          ' : ' +
          g.report.awayScore +
          ' ' +
          g.away +
          (published ? '，撤下后观众不再看到本条补录。' : '，仅供观赛参考，不计入积分和排名。'),
      ))
    )
      return;
    if (this.data.screen !== 'review' || this.data.game?.version !== g.version) return;
    return published ? this.write('WITHDRAW') : this.write('PUBLISH', { reviewed: true });
  },
  async write(action, extra = {}) {
    const { game: g, busy, stale } = this.data,
      token = this.token;
    if (!this.current(token) || !g || busy || stale) return;
    this.stopPoll();
    this.setData({ busy: action, note: '' });
    try {
      const { data } = await api
        .getClient()
        .request(this.path, 'POST', { action, expectedVersion: g.version, ...extra }, false, 60000);
      if (!this.current(token)) return;
      this.update(data);
      const screen = action === 'REPORT' ? 'review' : '';
      if (action === 'REPORT') this.lastTab = 2;
      this.setData({ screen, tab: this.lastTab || 0, reviewed: false, ...inputs });
      const title = { SAVE: '准备清单已保存', PUBLISH: '战报已发布', WITHDRAW: '战报已撤下' }[
        action
      ];
      if (title) wx.showToast({ title, icon: 'success' });
    } catch (e) {
      if (this.current(token)) this.errorFor(e);
    } finally {
      if (this.current(token)) {
        this.setData({ busy: '' });
        this.poll();
      }
    }
  },
});
