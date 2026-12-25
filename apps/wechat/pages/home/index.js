const api = require('../../utils/api');
const liveBoard = require('../watch/live-board');
const highlights = require('../../utils/public-highlights');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const directory = require('../../utils/directory');
const cities = require('../../utils/city-preference');
const localServices = require('../../utils/local-services');
const publicResults = require('../../utils/public-results');
const figmaPreview = require('../../utils/figma-preview');

const privateEvents = {
  signedIn: false,
  featured: [],
  eventTotal: 0,
  hasOrganizations: false,
  eventsError: '',
};
Page({
  dockScroll: require('../../utils/dock-scroll').dockScroll,
  data: {
    uiPreview: false,
    moreOpen: false,
    featuredMatch: null,
    upcomingMatches: [],
    highlights: [],
    highlightsLoaded: false,
    scheduleLoading: false,
    scheduleError: '',
    contentHeight: 608,
    sponsorVisible: false,
    value: '',
    error: '',
    signedIn: false,
    eventsLoading: false,
    eventsError: '',
    featured: [],
    eventTotal: 0,
    hasOrganizations: false,
    citySelection: {
      mode: 'NATIONWIDE',
      label: '全国',
      source: '全国浏览',
      guide: true,
      warning: '',
    },
    publicEvents: [],
    publicLoading: false,
    publicLoaded: false,
    publicError: '',
    statusBarHeight: 47,
    capsuleGap: 96,
    positions: [
      { code: 'PG', name: '控卫', icon: 'pos-pg' },
      { code: 'SG', name: '分卫', icon: 'pos-sg' },
      { code: 'SF', name: '小前', icon: 'pos-sf' },
      { code: 'PF', name: '大前', icon: 'pos-pf' },
      { code: 'C', name: '中锋', icon: 'pos-c' },
    ],
  },
  onLoad(query = {}) {
    this._alive = true;
    this.uiPreview = figmaPreview.enabled(query, wx);
    this.setData({ uiPreview: this.uiPreview });
  },
  onShow() {
    this._hidden = false;
    this.syncChrome();
    if (this.uiPreview) {
      this.setData({
        sponsorVisible: false,
        citySelection: {
          mode: 'CITY',
          label: '高州',
          source: 'Figma UI 预览',
          guide: false,
          warning: '',
        },
        publicEvents: [
          {
            publicEventId: 'figma-ui-preview',
            name: '城市篮球邀请赛',
            displayCity: '广东 · 高州',
            venueName: '高州',
            dateLabel: '11.08—11.22',
            statusLabel: '报名中',
          },
        ],
        publicLoading: false,
        publicLoaded: true,
        publicError: '',
        eventsLoading: false,
        ...privateEvents,
      });
      return;
    }
    this.setData({ citySelection: cities.snapshot(), sponsorVisible: true });
    this.loadPublicEvents();
    this.loadEvents();
  },
  onResize() {
    this._headerHeight = 0;
    this.syncChrome();
  },
  onHide() {
    this._hidden = true;
    this.setData({ sponsorVisible: false });
    this._publicLoad = (this._publicLoad || 0) + 1;
  },
  onUnload() {
    this._alive = false;
    this._eventsLoad = (this._eventsLoad || 0) + 1;
    this._publicLoad = (this._publicLoad || 0) + 1;
    ui.close(this);
  },
  syncChrome() {
    let statusBarHeight = this.data.statusBarHeight;
    let capsuleGap = this.data.capsuleGap;
    let contentHeight = this.data.contentHeight;
    try {
      const info =
        typeof wx.getWindowInfo === 'function'
          ? wx.getWindowInfo()
          : typeof wx.getSystemInfoSync === 'function'
            ? wx.getSystemInfoSync()
            : null;
      if (
        info &&
        Number.isFinite(info.statusBarHeight) &&
        info.statusBarHeight >= 0 &&
        info.statusBarHeight <= 80
      )
        statusBarHeight = info.statusBarHeight;
      let menu = null;
      if (
        info &&
        Number.isFinite(info.windowWidth) &&
        typeof wx.getMenuButtonBoundingClientRect === 'function'
      ) {
        menu = wx.getMenuButtonBoundingClientRect();
        if (menu && Number.isFinite(menu.left) && menu.left > 0 && menu.left < info.windowWidth)
          capsuleGap = Math.min(160, Math.max(72, info.windowWidth - menu.left + 8));
      }
      if (info && Number.isFinite(info.windowHeight) && Number.isFinite(info.windowWidth)) {
        const screenHeight = Number.isFinite(info.screenHeight)
          ? info.screenHeight
          : info.windowHeight;
        const safeBottom =
          info.safeArea && Number.isFinite(info.safeArea.bottom)
            ? Math.max(0, screenHeight - info.safeArea.bottom)
            : 0;
        const headerHeight =
          Number.isFinite(this._headerHeight) && this._headerHeight > 0
            ? this._headerHeight
            : statusBarHeight + 50;
        contentHeight = Math.max(
          320,
          info.windowHeight - headerHeight - 64 - Math.max(12, safeBottom),
        );
      }
    } catch {
      /* The platform draws the real status bar and capsule. */
    }
    this.setData({ statusBarHeight, capsuleGap, contentHeight });
  },
  headerLayout(e) {
    const height = Number(e && e.detail && e.detail.height);
    if (!Number.isFinite(height) || height <= 0 || height === this._headerHeight) return;
    this._headerHeight = height;
    this.syncChrome();
  },
  chooseCity() {
    if (this.uiPreview) return;
    ui.open('city-select');
  },
  nationwide() {
    if (this.uiPreview) return;
    this.setData({ citySelection: cities.choose('') });
    this.loadPublicEvents();
  },
  async loadPublicEvents() {
    if (this.uiPreview) return;
    if (this._alive === false || this._hidden) return;
    const load = (this._publicLoad = (this._publicLoad || 0) + 1);
    const current = () => this._alive !== false && !this._hidden && load === this._publicLoad;
    const selection = cities.snapshot();
    this.setData({
      citySelection: selection,
      publicEvents: [],
      featuredMatch: null,
      upcomingMatches: [],
      highlights: [],
      highlightsLoaded: false,
      scheduleError: '',
      scheduleLoading: false,
      publicLoading: true,
      publicLoaded: false,
      publicError: '',
    });
    try {
      const result = await directory.fetchPage(api.getClient(), {
        group: 'LIVE',
        ...cities.query(selection),
      });
      if (current())
        this.setData({
          publicEvents: result.items.slice(0, 1),
          publicLoading: false,
          publicLoaded: true,
        });
      if (current() && result.items.length) this.loadSchedule(result.items[0].publicEventId, load);
      else if (current()) {
        const upcoming = await directory.fetchPage(api.getClient(), {
          group: 'UPCOMING',
          ...cities.query(selection),
        });
        if (current() && upcoming.items.length) {
          this.setData({ publicEvents: upcoming.items.slice(0, 1) });
          this.loadSchedule(upcoming.items[0].publicEventId, load);
        }
      }
    } catch (error) {
      if (current()) this.setData({ publicLoading: false, publicError: directory.failure(error) });
    }
  },
  toggleMore() {
    this.setData({ moreOpen: !this.data.moreOpen });
  },
  async loadSchedule(id, generation) {
    const current = () => this._alive !== false && !this._hidden && generation === this._publicLoad;
    this.setData({
      scheduleLoading: true,
      featuredMatch: null,
      scheduleError: '',
      highlights: [],
      highlightsLoaded: false,
    });
    try {
      const matches = await api.allSchedule(api.getClient(), id, 'live');
      const sorted = matches
        .slice()
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
      const live = sorted.find((m) => liveBoard.channels(m).length) || sorted.find(liveBoard.live);
      const future = sorted.find((m) => Date.parse(m.startsAt) >= Date.now());
      const next = live || future || sorted[sorted.length - 1];
      const upcoming = sorted
        .filter((m) => Date.parse(m.startsAt) >= Date.now())
        .slice(0, 4)
        .map((m) => ({
          publicMatchId: m.publicMatchId,
          startLabel: api.publicTime(m.startsAt),
          home: m.home && m.home.teamName,
          away: m.away && m.away.teamName,
        }));
      const published = await highlights.published(
        api.getClient(),
        id,
        sorted.filter(
          (match) => match === next || match.status === 'FINISHED' || match.status === 'FINAL',
        ),
      );
      if (!current()) return;
      const liveVideo = !!liveBoard.channels(next).length;
      const featured = next ? publicResults.match(next) : null;
      if (featured) delete featured.liveChannels;
      this.setData({
        scheduleLoading: false,
        highlightsLoaded: true,
        highlights: published,
        upcomingMatches: upcoming,
        featuredMatch: next
          ? {
              ...featured,
              liveVideo,
              eventId: id,
              startLabel: api.publicTime(next.startsAt),
              watchLabel: liveVideo ? '看直播' : '看比分',
            }
          : null,
      });
    } catch (error) {
      if (current())
        this.setData({
          scheduleLoading: false,
          highlightsLoaded: true,
          highlights: [],
          scheduleError: ui.message(error),
        });
    }
  },
  reloadSchedule() {
    const first = this.data.publicEvents[0];
    if (first && !this.uiPreview) this.loadSchedule(first.publicEventId, this._publicLoad);
  },
  openScores() {
    if (this.uiPreview) return;
    if (this.data.featuredMatch) this.openFeaturedMatch(true);
    else ui.open('watch', { mode: 'live' });
  },
  openUpcoming() {
    if (this.uiPreview) return;
    const first = this.data.publicEvents[0];
    if (!first) return this.openEvents();
    try {
      ui.open('event', { event: api.publicId(first.publicEventId), tab: 'schedule' });
    } catch {
      this.loadPublicEvents();
    }
  },
  openUpcomingMatch(e) {
    if (this.uiPreview) return;
    const first = this.data.publicEvents[0];
    if (!first) return this.openEvents();
    try {
      ui.open('match', {
        event: api.publicId(first.publicEventId),
        match: api.publicId(e.currentTarget.dataset.match),
      });
    } catch {
      this.reloadSchedule();
    }
  },
  openHighlight(e) {
    if (this.uiPreview) return;
    ui.open('match', {
      event: api.publicId(e.currentTarget.dataset.event),
      match: api.publicId(e.currentTarget.dataset.match),
    });
  },
  openFeaturedMatch(scoresOnly) {
    if (this.uiPreview || !this.data.featuredMatch) return;
    const video = scoresOnly !== true && this.data.featuredMatch.liveVideo;
    ui.open(video ? 'watch' : 'match', {
      ...(video ? { mode: 'live' } : {}),
      event: api.publicId(this.data.featuredMatch.eventId),
      match: api.publicId(this.data.featuredMatch.publicMatchId),
    });
  },
  openPublicEvent(e) {
    if (this.uiPreview) {
      wx.showToast({ title: 'Figma UI 预览不发起业务请求', icon: 'none' });
      return;
    }
    try {
      ui.open('event', { event: api.publicId(e.currentTarget.dataset.id) });
    } catch {
      this.loadPublicEvents();
    }
  },
  // Called through ui.begin's session subscription on 401, logout or account switch.
  onSessionReset() {
    this._eventsLoad = (this._eventsLoad || 0) + 1;
    this.setData({ eventsLoading: false, ...privateEvents });
  },
  async loadEvents() {
    if (this.uiPreview) return;
    const client = api.getClient();
    const load = (this._eventsLoad = (this._eventsLoad || 0) + 1);
    const current = () => this._alive !== false && load === this._eventsLoad;
    if (!client.hasSession()) {
      this.setData({ eventsLoading: false, ...privateEvents });
      return;
    }
    this.setData({ eventsLoading: true, eventsError: '' });
    let session;
    try {
      session = await events.session(client);
    } catch (error) {
      if (current())
        this.setData({
          eventsLoading: false,
          ...privateEvents,
          signedIn: error.status !== 401,
          eventsError: error.status === 401 ? '' : ui.message(error),
        });
      return;
    }
    if (!current()) return;
    const token = ui.begin(this);
    try {
      const result = await events.load(client, session);
      if (ui.live(this, token) && current())
        this.setData({
          eventsLoading: false,
          ...privateEvents,
          signedIn: true,
          featured: result.featured,
          eventTotal: result.total,
          hasOrganizations: result.organizations.length > 0,
        });
    } catch (error) {
      // A session change has already cleared the page through onSessionReset.
      if (ui.live(this, token) && current())
        this.setData({
          eventsLoading: false,
          ...privateEvents,
          signedIn: true,
          eventsError: ui.message(error),
        });
    }
  },
  openLocal() {
    if (this.uiPreview) return;
    localServices.open('local');
  },
  openCourt() {
    if (this.uiPreview) return;
    localServices.open('local', { kind: 'COURT' });
  },
  openReferee() {
    if (this.uiPreview) return;
    localServices.open('local', { kind: 'REFEREE' });
  },
  openTeamData() {
    if (this.uiPreview) return;
    ui.open('public-archive', { kind: 'TEAM' });
  },
  openSearch() {
    if (this.uiPreview) return;
    ui.open('search');
  },
  openMessages() {
    if (this.uiPreview) return;
    ui.open('messages');
  },
  openEvents() {
    if (this.uiPreview) return;
    ui.open('watch');
  },
  openEvent(e) {
    if (this.uiPreview) return;
    const { org, id } = e.currentTarget.dataset;
    try {
      ui.open('org-event', { orgId: api.uuid(org), eventId: api.uuid(id) });
    } catch {
      this.setData({ eventsError: '赛事入口无效，请刷新后重试。' });
    }
  },
  login() {
    if (this.uiPreview) return;
    ui.login('/pages/home/index');
  },
  openPlayers() {
    if (this.uiPreview) return;
    ui.open('players');
  },
  position(e) {
    if (this.uiPreview) return;
    const position = e.currentTarget.dataset.position;
    if (['PG', 'SG', 'SF', 'PF', 'C'].includes(position)) ui.open('players', { position });
  },
  input(e) {
    this.setData({ value: e.detail.value });
  },
  open() {
    if (this.uiPreview) return;
    try {
      const event = api.eventFromInput(this.data.value);
      this.setData({ error: '' });
      ui.open('event', { event });
    } catch {
      this.setData({ error: '请输入主办方提供的有效观赛链接或43位公开编号。' });
    }
  },
  account() {
    if (this.uiPreview) return;
    ui.open('account');
  },
  go(e) {
    if (this.uiPreview) return;
    ui.open(e.currentTarget.dataset.page);
  },
});
