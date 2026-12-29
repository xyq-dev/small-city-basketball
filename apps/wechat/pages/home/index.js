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
    nextMatch: null,
    highlights: [],
    highlightsLoaded: false,
    scheduleLoading: false,
    scheduleError: '',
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
    areaName: '',
    areaLabel: '全市',
    areaMode: 'national',
    town: '',
    selectingFollow: false,
    nearbyEvents: [],
    directoryExpanded: false,
    directoryNext: false,
    directoryBusy: false,
    directoryError: '',
    posterCaption: '',
    publicEvents: [],
    publicLoading: false,
    publicLoaded: false,
    publicError: '',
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
    this.setData({ sponsorVisible: true });
    this.loadPublicEvents();
    this.loadEvents();
  },
  onHide() {
    this.stopScore();
    this._hidden = true;
    this.setData({ sponsorVisible: false });
    this._publicLoad = (this._publicLoad || 0) + 1;
  },
  onUnload() {
    this.stopScore();
    this._alive = false;
    this._eventsLoad = (this._eventsLoad || 0) + 1;
    this._publicLoad = (this._publicLoad || 0) + 1;
    ui.close(this);
  },
  chooseCity() {
    if (this.uiPreview) return;
    ui.open('city-select');
  },
  openArea() {
    if (this.uiPreview) return;
    const region = this.data.citySelection;
    wx.navigateTo({
      url: '/pages/city-select/index?context=spectator',
      events: {
        spectatorArea: ({ regionId, catalogVersion, town }) => {
          this._chosenArea = { regionId, catalogVersion, town };
        },
      },
      success: (result) => {
        if (region.level === 'COUNTY' && this.data.areaMode === 'local') {
          result?.eventChannel?.emit('currentArea', {
            regionId: region.regionId,
            catalogVersion: region.catalogVersion,
            town: this.data.town,
          });
        }
      },
    });
  },
  nationwide() {
    if (this.uiPreview) return;
    this.setData({ citySelection: cities.choose('') });
    this.loadPublicEvents();
  },
  // Local keywords narrow the selected county, never the national catalogue.
  // The public region catalogue currently stops at county-level cities.
  selectScope(e) {
    if (this.uiPreview) return;
    const mode = e.currentTarget.dataset.scope;
    if (!['local', 'region', 'national', 'following'].includes(mode)) return;
    if (mode === 'following') {
      this.setData({ selectingFollow: !this.data.selectingFollow });
      return;
    }
    const selection = cities.snapshot();
    if (
      (mode === 'local' && selection.level !== 'COUNTY') ||
      (mode === 'region' && selection.mode === 'NATIONWIDE')
    )
      return this.openArea();
    if (mode === 'local' && (!this.data.town || this.data.areaMode === mode))
      return this.openArea();
    this.setData({ areaMode: mode, selectingFollow: false });
    this.loadPublicEvents();
  },
  loadPublicEvents() {
    if (this.uiPreview || this._alive === false || this._hidden) return;
    const selection = cities.snapshot();
    const key = JSON.stringify(cities.query(selection));
    const chosen = this._chosenArea;
    this._chosenArea = null;
    if (this._selectionKey !== key || chosen) {
      const town =
        chosen &&
        selection.level === 'COUNTY' &&
        chosen?.regionId === selection.regionId &&
        chosen.catalogVersion === selection.catalogVersion
          ? directory.normalizeCity(chosen.town) || ''
          : '';
      this._selectionKey = key;
      this.setData({
        areaMode: selection.mode === 'NATIONWIDE' ? 'national' : town ? 'local' : 'region',
        town,
        selectingFollow: false,
      });
    }
    const { areaMode, town } = this.data;
    const area = selection.label.split(' / ').pop();
    const qualifier = areaMode === 'local' ? town : '';
    const scope = areaMode === 'national' ? {} : cities.query(selection);
    this.stopScore();
    const load = (this._publicLoad = (this._publicLoad || 0) + 1);
    this._feed = {
      load,
      scope,
      qualifier,
      pending: [{ group: 'LIVE' }, { group: 'UPCOMING' }, { group: 'HISTORY' }],
      seen: new Set(),
    };
    this.setData({
      citySelection: selection,
      areaLabel: /[省区县市]$/.test(area)
        ? '全' + area.slice(-1)
        : selection.level
          ? '全域'
          : '全市',
      areaName: qualifier ? area + '·' + qualifier : area,
      posterCaption: '',
      publicEvents: [],
      nearbyEvents: [],
      directoryExpanded: false,
      directoryNext: false,
      directoryBusy: false,
      directoryError: '',
      featuredMatch: null,
      nextMatch: null,
      upcomingMatches: [],
      highlights: [],
      highlightsLoaded: false,
      scheduleError: '',
      scheduleLoading: false,
      publicLoading: true,
      publicLoaded: false,
      publicError: '',
    });
    return this.readDirectory();
  },
  expandDirectory() {
    if (this.uiPreview || !this._feed) return;
    const directoryExpanded = !this.data.directoryExpanded;
    this.setData({ directoryExpanded });
    if (directoryExpanded && this.data.directoryNext) return this.readDirectory();
  },
  async readDirectory() {
    const feed = this._feed;
    if (this.uiPreview || !feed || this.data.directoryBusy) return;
    const current = () => this._alive !== false && !this._hidden && feed.load === this._publicLoad;
    if (!current()) return;
    this.setData({ directoryBusy: true, directoryError: '' });
    // Keep the initial window small. A sparse keyword filter can explicitly
    // continue where this batch stopped, including completed tournaments.
    let rows = this.data.publicEvents.concat(this.data.nearbyEvents);
    const originalCount = rows.length;
    let failure = '';
    try {
      for (let page = 0; page < 3 && feed.pending.length; page++) {
        const query = feed.pending[0];
        if (this.data.publicLoading && query.group === 'HISTORY') break;
        const result = await directory.fetchPage(api.getClient(), { ...feed.scope, ...query });
        if (!current()) return;
        const cursor = result.nextCursor;
        const cursorKey = query.group + ':' + cursor;
        if (cursor && feed.seen.has(cursorKey))
          throw Object.assign(new Error('分页重复'), { code: 'INVALID_CURSOR' });
        const incoming = result.items.filter(
          (item) =>
            !feed.qualifier ||
            [item.name, item.displayCity, item.venueName].some(
              (value) => value && value.normalize('NFC').includes(feed.qualifier),
            ),
        );
        if (incoming.length) rows = directory.merge(rows, incoming);
        feed.pending.shift();
        if (cursor) {
          feed.seen.add(cursorKey);
          const history = feed.pending.findIndex((item) => item.group === 'HISTORY');
          feed.pending.splice(history === -1 ? feed.pending.length : history, 0, {
            group: query.group,
            cursor,
          });
        }
        if (rows.length - originalCount >= 3) break;
      }
    } catch (error) {
      if (!current()) return;
      failure = directory.failure(error);
    }
    if (!current()) return;
    const first = rows[0];
    const startSchedule = first && !this.data.publicEvents.length;
    this.setData({
      publicEvents: rows.slice(0, 1),
      nearbyEvents: rows.slice(1),
      posterCaption: liveBoard.eventCaption(first?.name, rows),
      publicLoading: false,
      publicLoaded: true,
      publicError: first ? '' : failure,
      directoryBusy: false,
      directoryError: first ? failure : '',
      directoryNext: !!feed.pending.length,
    });
    if (startSchedule) this.loadSchedule(first.publicEventId, feed.load);
  },
  openDirectoryItem(e) {
    if (this.data.selectingFollow) return this.eventFixtures(e);
    this.openPublicEvent(e);
  },
  eventFixtures(e) {
    if (this.uiPreview || this._hidden || this._alive === false) return;
    const { id } = e.currentTarget.dataset;
    if (
      !this.data.publicEvents
        .concat(this.data.nearbyEvents)
        .some((item) => item.publicEventId === id)
    )
      return;
    const following = this.data.selectingFollow || e.currentTarget.dataset.view === 'following';
    ui.open('fixtures', { event: api.publicId(id), ...(following ? { view: 'following' } : {}) });
  },
  toggleMore() {
    this.setData({ moreOpen: !this.data.moreOpen });
  },
  async loadSchedule(id, generation) {
    if (this.uiPreview || this._hidden || this._alive === false) return;
    this.stopScore();
    const request = (this._scheduleRequest = (this._scheduleRequest || 0) + 1);
    const current = () =>
      this._alive !== false &&
      !this._hidden &&
      generation === this._publicLoad &&
      request === this._scheduleRequest;
    this.setData({
      scheduleLoading: true,
      nextMatch: null,
      upcomingMatches: [],
      featuredMatch: null,
      scheduleError: '',
      highlights: [],
      highlightsLoaded: false,
    });
    try {
      const matches = await api.allSchedule(api.getClient(), id, 'live');
      if (!current()) return;
      const sorted = matches
        .filter(
          (m) =>
            m &&
            !m.adjudication &&
            (!m.eventId || m.eventId === id) &&
            (!m.publicEventId || m.publicEventId === id) &&
            /^[A-Za-z0-9_-]{43}$/.test(m.publicMatchId) &&
            ['LIVE', 'IN_PROGRESS', 'READY', 'SCHEDULED', 'FINISHED', 'FINAL'].includes(m.status),
        )
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
      const live =
        sorted.find((m) => liveBoard.channels(m).length) ||
        sorted.find(liveBoard.profileFor) ||
        sorted.find(liveBoard.live);
      const future = sorted.filter(
        (m) => ['READY', 'SCHEDULED'].includes(m.status) && Date.parse(m.startsAt) >= Date.now(),
      );
      const next = live || future[0] || sorted[sorted.length - 1];
      const upcoming = future.slice(0, 4).map((m) => ({
        publicMatchId: m.publicMatchId,
        startLabel: api.publicTime(m.startsAt),
        home: m.home && m.home.teamName,
        away: m.away && m.away.teamName,
      }));
      const clock = live ? liveBoard.board({}, [live], '', api.publicTime).view.current[0] : null;
      const liveVideo = !!liveBoard.channels(next).length;
      const featured = next ? publicResults.match(next) : null;
      const hasHost = !!liveBoard.profileFor(next);
      if (featured) {
        delete featured.liveChannels;
        delete featured.channelProfile;
        delete featured.periodScores;
      }
      this.setData({
        scheduleLoading: false,
        nextMatch: upcoming.find((m) => m.publicMatchId !== next?.publicMatchId) || null,
        upcomingMatches: upcoming,
        featuredMatch: next
          ? {
              ...featured,
              ...publicResults.marks(featured),
              liveVideo,
              timing: clock?.periodLabel ? clock.periodLabel + ' ' + clock.clockLabel : '',
              hasHost,
              eventId: id,
              startLabel: api.publicTime(next.startsAt),
              watchLabel: liveVideo ? '看直播' : hasHost ? '去看台' : '看比分',
            }
          : null,
      });
      if (live) this.followScore(id, live, current);
      const published = await highlights.published(
        api.getClient(),
        id,
        sorted.filter(
          (match) => match === next || match.status === 'FINISHED' || match.status === 'FINAL',
        ),
      );
      if (!current()) return;
      this.setData({ highlightsLoaded: true, highlights: published });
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
  stopScore() {
    if (this._scoreTimer) clearInterval(this._scoreTimer);
    this._scoreTimer = null;
  },
  followScore(eventId, game, current) {
    // Only poll the featured match. The public match response has no stream
    // credentials and cannot supersede the directory or its event selection.
    const url =
      '/v1/public/events/' + api.publicId(eventId) + '/matches/' + api.publicId(game.publicMatchId);
    let received = Date.now(),
      tick = 0,
      busy = false;
    let clock = game;
    this._scoreTimer = setInterval(async () => {
      if (!current() || this.data.selectingFollow) return;
      if (++tick % 5 !== 0 || busy) {
        if (clock?.clock?.running && this.data.featuredMatch?.timing) {
          const period = this.data.featuredMatch.timing.split(' ')[0];
          this.setData({
            'featuredMatch.timing': period + ' ' + liveBoard.clockLabel(clock, received),
          });
        }
        return;
      }
      busy = true;
      try {
        const row = (await api.getClient().requestPublic(url)).data;
        if (!current()) return;
        if (row?.publicMatchId !== game.publicMatchId || row.publicEventId !== eventId)
          throw new Error('场次不匹配');
        if (!liveBoard.live(row)) {
          this.reloadSchedule();
          return;
        }
        received = Date.now();
        const [snapshot] = liveBoard.board(
          {},
          [{ ...row, regulationPeriods: row.rules?.regulationPeriods }],
          '',
          api.publicTime,
          {},
          received,
        ).view.current;
        clock = snapshot.periodLabel ? row : null;
        this.setData({
          'featuredMatch.score': row.score || null,
          'featuredMatch.timing': clock ? snapshot.periodLabel + ' ' + snapshot.clockLabel : '',
        });
      } catch (error) {
        if (!current()) return;
        if ([403, 404].includes(error.status)) {
          this.stopScore();
          this._scheduleRequest++;
          this.setData({
            featuredMatch: null,
            nextMatch: null,
            upcomingMatches: [],
            highlights: [],
            scheduleError: '比赛暂不可用，请重新读取。',
          });
        } else {
          clock = null;
          this.setData({ 'featuredMatch.timing': '比分同步延迟' });
        }
      } finally {
        busy = false;
      }
    }, 1000);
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
    const source = e.currentTarget.dataset.event;
    if (
      source &&
      (source !== this.data.publicEvents[0]?.publicEventId ||
        !this.data.upcomingMatches.some((m) => m.publicMatchId === e.currentTarget.dataset.match))
    )
      return;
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
    if (
      this.uiPreview ||
      !this.data.highlights.some(
        (row) =>
          row.eventId === e.currentTarget.dataset.event &&
          row.publicMatchId === e.currentTarget.dataset.match,
      )
    )
      return;
    ui.open('match', {
      event: api.publicId(e.currentTarget.dataset.event),
      match: api.publicId(e.currentTarget.dataset.match),
    });
  },
  openFeaturedMatch(scoresOnly) {
    if (this.uiPreview || !this.data.featuredMatch) return;
    const video =
      scoresOnly !== true && (this.data.featuredMatch.liveVideo || this.data.featuredMatch.hasHost);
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
    if (
      !this.data.publicEvents
        .concat(this.data.nearbyEvents)
        .some((row) => row.publicEventId === e.currentTarget.dataset.id)
    )
      return;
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
