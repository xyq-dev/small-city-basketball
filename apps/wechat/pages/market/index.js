const ui = require('../../utils/ui');
const api = require('../../utils/api');
const sdk = require('../../utils/booking');
const market = require('../../utils/player-market');
const packs = require('./packs');
const model = require('./model');
const base = '/pages/market/index';
const empty = () => ({
  ...packs.state(),
  rows: [],
  duos: [],
  picks: [],
  detail: null,
  statsError: '',
  hasMore: false,
  summaryOpen: false,
  catalogLimited: false,
  filterError: '',
  notice: '',
  service: '',
  fee: '',
  feeRate: '',
  travel: '',
  total: '',
  bundle: '',
});
Page({
  ...packs.actions,
  data: {
    ...empty(),
    packsMode: false,
    positions: model.positions,
    loading: true,
    error: '',
    loginRequired: false,
    filters: model.filters(),
    filtersOpen: false,
    sort: 0,
    sorts: ['默认排序', '价格从低到高', '价格从高到低'],
    leaderboard: '',
    shortcuts: [
      { label: '找比赛', icon: 'calendar', tab: 'jobs' },
      { label: '发招募', icon: 'registration', tab: 'publish' },
      { label: '我的协商', icon: 'booking', tab: 'inbox' },
      { label: '球员榜', icon: 'ranking', tab: 'score' },
    ],
    ranks: [
      { key: 'score', name: '综合榜' },
      { key: 'growth', name: '得分涨幅' },
      { key: 'pairs', name: '默契搭档' },
    ],
  },
  onLoad(query = {}) {
    this._id = query.id ? (market.validId(query.id) ? query.id : 'invalid') : '';
    this._path = base + (this._id && this._id !== 'invalid' ? '?id=' + this._id : '');
    this._selected = [];
    this._limit = 15;
    if (market.positionCodes.includes(query.position))
      this.setData({ 'filters.position': query.position });
  },
  onShow() {
    this._visible = true;
    return this.load();
  },
  onHide() {
    this._visible = false;
    this._loadId++;
    this._ctx = null;
    ui.close(this);
    this.setData({ ...empty(), loading: true });
  },
  onUnload() {
    this.onHide();
    this._selected = [];
  },
  onSessionReset() {
    this._loadId++;
    this._ctx = null;
    this._packPending = null;
    this._selected = [];
    this.setData({
      ...empty(),
      filters: model.filters(),
      loginRequired: true,
      loading: false,
      error: '',
    });
  },
  ready() {
    return !!(this._visible && this._ctx && ui.live(this, this._token));
  },
  async load() {
    if (!this._visible || this.data.packBusy) return;
    const run = (this._loadId = (this._loadId || 0) + 1);
    this._ctx = null;
    this.setData({ ...empty(), loading: true, error: '' });
    if (this._id === 'invalid') {
      this.setData({ error: '名片链接无效，请返回球员市场', loading: false });
      return;
    }
    try {
      const session = await ui.session(this, this._path);
      if (!session || !this._visible || run !== this._loadId) return;
      const token = (this._token = ui.begin(this));
      const workspace = await sdk.workspace();
      if (!ui.live(this, token) || !this._visible || run !== this._loadId) return;
      const viewer = session.user.id;
      if (workspace.viewerUserId !== viewer) throw Error('登录身份已变化');
      if (this._viewer && this._viewer !== viewer) {
        this._packPending = null;
        this._selected = [];
        this.setData({ filters: model.filters(), filtersOpen: false });
      }
      this._viewer = viewer;
      const players = workspace.players.filter((p) => p.status === 'APPROVED');
      if (
        workspace.ownProfile?.status === 'APPROVED' &&
        workspace.ownProfile.userId === viewer &&
        !players.some((p) => p.id === workspace.ownProfile.id)
      )
        players.push(workspace.ownProfile);
      let stats = { index: new Map(), pairs: [] },
        statsError = '';
      try {
        const response = await api.getClient().request('/v1/player-bookings/market/values');
        stats = model.valueIndex(response.data, viewer);
      } catch (e) {
        if (e.status === 401) throw e;
        statsError = '表现数据暂不可用，报价与可约时段仍可查看';
      }
      if (!ui.live(this, token) || !this._visible || run !== this._loadId) return;
      const ctx = { players, ...stats, viewer, bps: workspace.settings.feeBps };
      const feed = this.data.packsMode ? await packs.loadPacks(ctx) : [];
      if (!ui.live(this, token) || !this._visible || run !== this._loadId) return;
      this._ctx = ctx;
      this._selected = (this._selected || []).filter((id) =>
        players.some((p) => p.id === id && p.userId !== viewer),
      );
      const profile = players.find((p) => p.id === this._id);
      if (this._id && !profile) throw Error('名片已下架或超出当前目录，请返回球员市场');
      this.setData({
        statsError,
        feeRate: this._ctx.bps / 100 + '%',
        packs: feed,
        canPack: players.some((p) => p.userId === viewer),
        catalogLimited: workspace.players.length >= 200,
        detail: profile
          ? {
              ...model.card(profile, stats.index.get(profile.id), this._ctx.bps, viewer),
              bio: profile.bio,
            }
          : null,
        loading: false,
        loginRequired: false,
      });
      if (!profile) this.render();
    } catch (e) {
      if (!this._visible || run !== this._loadId) return;
      this._ctx = null;
      this.setData({
        ...empty(),
        loading: false,
        error: ui.message(e),
        loginRequired: e.status === 401,
      });
    }
  },
  render(reset = true) {
    if (!this.ready()) return;
    if (reset) this._limit = 15;
    this.setData(
      model.present(
        this._ctx,
        this.data.filters,
        this._selected,
        this.data.sort,
        this.data.leaderboard,
        this._limit,
      ),
    );
  },
  toggleFilters() {
    this.setData({ filtersOpen: !this.data.filtersOpen });
  },
  position(e) {
    const code = e.currentTarget.dataset.code;
    if (!market.positionCodes.includes(code)) return;
    this.setData({ 'filters.position': this.data.filters.position === code ? '' : code });
    this.render();
  },
  filter(e) {
    const field = e.currentTarget.dataset.field;
    if (!['city', 'budget', 'search', 'date'].includes(field)) return;
    this.setData({ ['filters.' + field]: e.detail.value });
    this.render();
  },
  clear() {
    this.setData({ filters: model.filters(), sort: 0 });
    this.render();
  },
  sort(e) {
    const n = Number(e.detail.value);
    if ([0, 1, 2].includes(n)) {
      this.setData({ sort: n });
      this.render();
    }
  },
  more() {
    this._limit += 15;
    this.render(false);
  },
  tab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (['publish', 'jobs', 'inbox'].includes(tab)) return ui.open('market-board', { tab });
    if (!['score', 'growth', 'pairs', ''].includes(tab)) return;
    this.setData({
      leaderboard:
        this.data.leaderboard === tab && tab === 'score' && e.currentTarget.dataset.shortcut
          ? ''
          : tab,
    });
    this.render();
  },
  toggle(e) {
    if (!this.ready()) return;
    const id = e.currentTarget.dataset.id;
    if (!this._ctx.players.some((p) => p.id === id && p.userId !== this._ctx.viewer)) return;
    if (this._selected.includes(id)) this._selected = this._selected.filter((x) => x !== id);
    else if (this._selected.length >= 5) {
      this.setData({ notice: '最多选 5 人，请先移除一位', summaryOpen: true });
      return;
    } else this._selected.push(id);
    this.setData({ notice: '', summaryOpen: !!this._selected.length && this.data.summaryOpen });
    this.render(false);
  },
  summary() {
    if (!this.ready() || !this._selected.length) return;
    this.setData({ summaryOpen: !this.data.summaryOpen, notice: '' });
  },
  open(e) {
    if (!this.ready()) return;
    const id = e.currentTarget.dataset.id;
    if (this._ctx.players.some((p) => p.id === id)) ui.open('market', { id });
  },
  offer(e) {
    if (!this.ready()) return;
    const d = e.currentTarget.dataset;
    const ids = this._id ? [this._id] : d.a ? [d.a, d.b] : this._selected;
    if (
      !ids.length ||
      ids.length > 5 ||
      ids.some((id) => !this._ctx.players.some((p) => p.id === id && p.userId !== this._ctx.viewer))
    )
      return;
    ui.open('market-board', {
      tab: 'offer',
      ids: ids.join(','),
      listed: d.listed ? '1' : undefined,
    });
  },
  directory() {
    ui.open('players');
  },
  center() {
    ui.open('player-center');
  },
  profile() {
    if (this.ready() && this.data.detail) ui.open('player', { id: this._id });
  },
  login() {
    ui.login(this._path);
  },
  home() {
    ui.open('market');
  },
  onShareAppMessage() {
    return this.ready() && this.data.detail
      ? {
          title: this.data.detail.name + ' · 球员名片',
          path: this._path,
          imageUrl: '/assets/icon-v4/player.png',
        }
      : { title: '小城市篮球 · 球员市场', path: base, imageUrl: '/assets/icon-v4/player.png' };
  },
});
