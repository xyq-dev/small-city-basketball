const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const recent = require('../../utils/recent');
const directory = require('../../utils/directory');
const highlights = require('../../utils/public-highlights');
const cities = require('../../utils/city-preference');

const privateDefaults = {
  signedIn: false,
  organizations: [],
  sections: [],
  failures: [],
  truncated: [],
  total: 0,
  teamCount: 0,
  eventsError: '',
  creatable: [],
};
Page({
  onPageScroll: require('../../utils/dock-scroll').dockScroll,
  data: {
    figmaState: '',
    liveOnly: false,
    liveSection: 'current',
    moreOpen: false,
    value: '',
    error: '',
    directoryFiltersOpen: false,
    linkOpen: false,
    loading: false,
    recentEvents: [],
    ...privateDefaults,
    // Public directory: anonymous and independent of the signed-in account's private list.
    dir: { ...directory.initialState(), group: 'ALL' },
    directoryEmpty: false,
    remindNote: '',
    liveBoard: { loaded: false, current: [], preview: [], replays: [] },
    dirGroups: [
      { value: 'ALL', label: '全部赛事' },
      { value: 'LIVE', label: '进行中' },
      { value: 'UPCOMING', label: '待开赛' },
      { value: 'HISTORY', label: '已结束' },
    ],
    citySelection: { label: '全国', source: '全国浏览', guide: true, warning: '' },
  },
  onLoad(query = {}) {
    this._alive = true;
    // LIVE is an event stage. It does not guarantee a published video stream.
    if (query.mode === 'live') this.setData({ liveOnly: true, 'dir.group': 'LIVE' });
  },
  onShow() {
    this._dirHidden = false;
    const selection = cities.snapshot();
    this.setData({
      recentEvents: this.data.liveOnly ? [] : recent.list(),
      citySelection: selection,
      'dir.city': selection.city,
      'dir.cityInput': selection.city,
      'dir.cityError': '',
    });
    if (!this.data.liveOnly) this.load();
    // Re-entering always starts the directory from its first page.
    this.loadDirectory();
  },
  onHide() {
    this._dirHidden = true;
    this._dirGen = (this._dirGen || 0) + 1;
  },
  toggleMore() {
    this.setData({ moreOpen: !this.data.moreOpen });
  },
  chooseCity() {
    ui.open('city-select');
  },
  openSearch() {
    ui.open('search');
  },
  openMessages() {
    ui.open('messages');
  },
  scrollLiveSection(e) {
    const section = e.currentTarget.dataset.section;
    if (!this.data.liveOnly || !['current', 'preview', 'replays'].includes(section)) return;
    this.setData({ liveSection: section });
    if (typeof wx.pageScrollTo === 'function')
      wx.pageScrollTo({ selector: '#watch-live-' + section, duration: 200, fail() {} });
  },
  scrollDirectory() {
    if (typeof wx.pageScrollTo === 'function')
      wx.pageScrollTo({ selector: '#watch-directory', duration: 200, fail() {} });
  },
  scrollPrivate() {
    if (typeof wx.pageScrollTo === 'function')
      wx.pageScrollTo({ selector: '#watch-private', duration: 200, fail() {} });
  },
  scrollRecent() {
    if (typeof wx.pageScrollTo === 'function')
      wx.pageScrollTo({ selector: '#watch-recent', duration: 200, fail() {} });
  },
  toggleDirectoryFilters() {
    this.setData({ directoryFiltersOpen: !this.data.directoryFiltersOpen });
  },
  toggleLink() {
    const open = !this.data.linkOpen;
    this.setData({ linkOpen: open });
    if (open && typeof wx.pageScrollTo === 'function') {
      const scroll = () =>
        wx.pageScrollTo({ selector: '#watch-link-entry', duration: 200, fail() {} });
      if (typeof wx.nextTick === 'function') wx.nextTick(scroll);
      else scroll();
    }
  },
  recruitment() {
    ui.open('recruitment');
  },
  // ---- public directory (anonymous) ----
  // Every reset (filter change, refresh, re-entry) starts a new generation; replies from an
  // older generation are dropped, so a slow earlier filter can never overwrite a newer one.
  async loadDirectory() {
    if (this._alive === false || this._dirHidden) return;
    const gen = (this._dirGen = (this._dirGen || 0) + 1);
    this._dirCursor = null;
    const { group } = this.data.dir;
    const selection = cities.snapshot();
    this._dirSelection = cities.query(selection);
    this.setData({ citySelection: selection });
    // A reset clears the rows first: a failed refresh never shows old rows as current. It also
    // ends the previous generation's pending "load more": that reply is dropped by generation,
    // so leaving loadingMore set would block every later page of the new generation.
    this.setData({
      ...(this.data.liveOnly
        ? { liveBoard: { loaded: false, current: [], preview: [], replays: [] } }
        : {}),
      directoryEmpty: false,
      'dir.items': [],
      'dir.loading': true,
      'dir.loadingMore': false,
      'dir.error': '',
      'dir.moreError': '',
      'dir.done': false,
      'dir.loaded': false,
    });
    try {
      const page = await this.directoryPage(group, this._dirSelection);
      if (gen !== this._dirGen || this._alive === false) return;
      this._dirCursor = page.nextCursor;
      const items = directory.merge([], page.items);
      this.setData({
        'dir.items': items,
        'dir.loading': false,
        'dir.loaded': true,
        'dir.done': !page.nextCursor,
        directoryEmpty: directory.successfulEmpty({
          loaded: true,
          loading: false,
          error: '',
          items,
        }),
      });
      if (this.data.liveOnly) {
        if (items.length) this.loadLiveBoard(items, gen);
        else this.setData({ liveBoard: { loaded: true, current: [], preview: [], replays: [] } });
      }
    } catch (error) {
      if (gen !== this._dirGen || this._alive === false) return;
      this.setData({
        directoryEmpty: false,
        'dir.loading': false,
        'dir.error': directory.failure(error),
      });
    }
  },
  async loadMoreDirectory() {
    const cursor = this._dirCursor;
    const d = this.data.dir;
    if (!cursor || d.loading || d.loadingMore || this._alive === false || this._dirHidden) return;
    const gen = this._dirGen;
    this.setData({ 'dir.loadingMore': true, 'dir.moreError': '' });
    try {
      const page = await this.directoryPage(d.group, this._dirSelection, cursor);
      if (gen !== this._dirGen || this._alive === false) return;
      this._dirCursor = page.nextCursor;
      this.setData({
        'dir.items': directory.merge(this.data.dir.items, page.items),
        'dir.loadingMore': false,
        'dir.done': !page.nextCursor,
      });
    } catch (error) {
      if (gen !== this._dirGen || this._alive === false) return;
      if (
        error &&
        ['INVALID_CURSOR', 'REGION_CATALOG_CHANGED', 'INVALID_REGION'].includes(error.code)
      ) {
        this._dirCursor = null;
        this.setData({ 'dir.done': true });
      }
      // Rows already read stay; only the next page is reported as missing.
      this.setData({
        'dir.loadingMore': false,
        'dir.moreError':
          '后续赛事读取失败，已显示的 ' +
          this.data.dir.items.length +
          ' 届保留：' +
          directory.failure(error),
      });
    }
  },
  async directoryPage(group, selection, cursor) {
    if (group !== 'ALL')
      return directory.fetchPage(api.getClient(), { group, ...selection, cursor });
    const groups = directory.GROUPS.filter((item) => !cursor || cursor[item.value]);
    const pages = await Promise.all(
      groups.map(async (item) => ({
        group: item.value,
        page: await directory.fetchPage(api.getClient(), {
          group: item.value,
          ...selection,
          cursor: cursor && cursor[item.value],
        }),
      })),
    );
    const next = {},
      items = [];
    for (const result of pages) {
      items.push(...result.page.items);
      if (result.page.nextCursor) next[result.group] = result.page.nextCursor;
    }
    return {
      items: directory.merge([], items),
      nextCursor: Object.keys(next).length ? next : null,
    };
  },
  resetDirGroup() {
    if (this.data.liveOnly) return wx.redirectTo({ url: '/pages/watch/index' });
    if (this.data.dir.group !== 'ALL') this.setData({ 'dir.group': 'ALL' });
    this.loadDirectory();
  },
  pickDirGroup(e) {
    if (this.data.liveOnly) return;
    const group = e.currentTarget.dataset.group;
    if (!this.data.dirGroups.some((g) => g.value === group) || group === this.data.dir.group)
      return;
    this.setData({ 'dir.group': group });
    this.loadDirectory();
  },
  dirCityInput(e) {
    this.setData({ 'dir.cityInput': String(e.detail.value || '').slice(0, 40) });
  },
  applyDirCity() {
    const city = directory.normalizeCity(this.data.dir.cityInput);
    if (city === undefined) {
      this.setData({ 'dir.cityError': '城市仅支持中文、字母、数字、空格和“·”，最多20个字。' });
      return;
    }
    this.setData({
      citySelection: cities.choose(city || ''),
      'dir.city': city || '',
      'dir.cityInput': city || '',
      'dir.cityError': '',
    });
    this.loadDirectory();
  },
  clearDirCity() {
    this.setData({
      citySelection: cities.choose(''),
      'dir.city': '',
      'dir.cityInput': '',
      'dir.cityError': '',
    });
    this.loadDirectory();
  },
  async loadLiveBoard(items, gen) {
    const current = [];
    const preview = [];
    const finished = [];
    for (const event of (items || []).slice(0, 3)) {
      let matches = [];
      try {
        matches = await api.allSchedule(api.getClient(), event.publicEventId);
      } catch {
        continue;
      }
      if (gen !== this._dirGen || this._alive === false) return;
      for (const match of matches) {
        const row = {
          eventId: event.publicEventId,
          eventName: event.name,
          publicMatchId: match.publicMatchId,
          label:
            (match.home && match.home.teamName ? match.home.teamName : '主队') +
            ' VS ' +
            (match.away && match.away.teamName ? match.away.teamName : '客队'),
          startLabel: api.publicTime(match.startsAt),
          home: match.home,
          away: match.away,
          status: match.status,
          scoreLabel:
            match.score &&
            Number.isFinite(Number(match.score.home)) &&
            Number.isFinite(Number(match.score.away))
              ? Number(match.score.home) + ' : ' + Number(match.score.away)
              : '',
        };
        if (match.status === 'LIVE' || match.status === 'IN_PROGRESS') current.push(row);
        else if (Date.parse(match.startsAt) > Date.now()) preview.push(row);
        else if (match.status === 'FINISHED' || match.status === 'FINAL') finished.push(row);
      }
    }
    const published = await highlights.videos(
      api.getClient(),
      finished[0] && finished[0].eventId,
      finished,
    );
    if (gen !== this._dirGen || this._alive === false) return;
    const replays = published.map((item) => ({
      ...item,
      title: item.title,
    }));
    this.setData({
      liveBoard: {
        loaded: true,
        current: current.slice(0, 4),
        preview: preview.slice(0, 4),
        replays: replays.slice(0, 4),
      },
    });
  },
  async remind() {
    const client = api.getClient();
    if (!client.hasSession()) {
      ui.login('/pages/watch/index?mode=live');
      return;
    }
    try {
      const settings = await client.request('/v1/me/notifications/settings');
      const data = settings && settings.data ? settings.data : {};
      const starting = (Array.isArray(data.kinds) ? data.kinds : []).find(
        (item) => item && item.kind === 'MATCH_STARTING' && item.templateId,
      );
      if (!data.wechatEnabled || !starting) {
        this.setData({
          remindNote: '开赛提醒暂未开放。关注赛事不会发送开赛提醒。',
        });
        return;
      }
      ui.open('notification-settings');
    } catch (error) {
      this.setData({ remindNote: ui.message(error) });
    }
  },
  openReplay(e) {
    ui.open('match', {
      event: api.publicId(e.currentTarget.dataset.event),
      match: api.publicId(e.currentTarget.dataset.match),
    });
  },
  openSection(e) {
    try {
      const event = api.publicId(e.currentTarget.dataset.id);
      const section = e.currentTarget.dataset.section;
      if (section === 'teams') ui.open('event', { event, panel: 'teams' });
      else if (section === 'ranking') ui.open('event', { event, tab: 'ranking', view: 'points' });
      else if (section === 'stats') ui.open('public-archive', { event });
      else ui.open('event', { event, tab: 'schedule' });
    } catch {
      this.loadDirectory();
    }
  },
  openDirectory(e) {
    try {
      const event = api.publicId(e.currentTarget.dataset.id);
      ui.open('event', this.data.liveOnly ? { event, tab: 'schedule', from: 'live' } : { event });
    } catch {
      this.loadDirectory();
    }
  },
  openRecent(e) {
    try {
      ui.open('event', { event: api.publicId(e.currentTarget.dataset.id) });
    } catch {
      this.setData({ recentEvents: recent.list() });
    }
  },
  clearRecent() {
    recent.clear();
    this.setData({ recentEvents: [] });
  },
  onUnload() {
    this._alive = false;
    this._load = (this._load || 0) + 1;
    ui.close(this);
  },
  // Called through ui.begin's session subscription on 401, logout or account switch.
  // The public watch-link input is not private and is kept.
  onSessionReset() {
    this._load = (this._load || 0) + 1;
    this.setData({ loading: false, ...privateDefaults });
  },
  async load() {
    const client = api.getClient();
    const load = (this._load = (this._load || 0) + 1);
    const current = () => this._alive !== false && load === this._load;
    if (!client.hasSession()) {
      this.setData({ loading: false, ...privateDefaults });
      return;
    }
    this.setData({ loading: true, eventsError: '' });
    let session;
    try {
      session = await events.session(client);
    } catch (error) {
      // Never keep another account's private list on screen.
      if (current())
        this.setData({
          loading: false,
          ...privateDefaults,
          signedIn: error.status !== 401,
          eventsError: error.status === 401 ? '' : ui.message(error),
        });
      return;
    }
    if (!current()) return;
    const token = ui.begin(this);
    try {
      const result = await events.load(client, session, 10);
      // Store only fields listed in privateDefaults, so a session reset clears all of them.
      if (ui.live(this, token) && current())
        this.setData({
          loading: false,
          ...privateDefaults,
          signedIn: true,
          organizations: result.organizations,
          creatable: result.organizations
            .filter((o) => o.role === 'ORG_OWNER' || o.role === 'ORG_ADMIN')
            .slice(0, 3)
            .map((o) => ({ id: o.id, name: o.name })),
          sections: result.sections,
          failures: result.failures,
          truncated: result.truncated,
          total: result.total,
          teamCount: result.teamCount,
        });
    } catch (error) {
      // A session change has already cleared the page through onSessionReset.
      if (ui.live(this, token) && current())
        this.setData({
          loading: false,
          ...privateDefaults,
          signedIn: true,
          eventsError: ui.message(error),
        });
    }
  },
  login() {
    ui.login('/pages/watch/index');
  },
  openEvent(e) {
    const { org, id } = e.currentTarget.dataset;
    try {
      ui.open('org-event', { orgId: api.uuid(org), eventId: api.uuid(id) });
    } catch {
      this.setData({ eventsError: '赛事入口无效，请刷新后重试。' });
    }
  },
  createEvent(e) {
    try {
      ui.open('event-setup', { orgId: api.uuid(e.currentTarget.dataset.org) });
    } catch {
      this.setData({ eventsError: '机构入口无效，请刷新后重试。' });
    }
  },
  teams() {
    ui.open('teams');
  },
  input(e) {
    this.setData({ value: e.detail.value });
  },
  open() {
    try {
      const event = api.eventFromInput(this.data.value);
      this.setData({ error: '' });
      ui.open('event', { event });
    } catch {
      this.setData({ error: '请输入主办方提供的有效观赛链接或43位公开编号。' });
    }
  },
});
