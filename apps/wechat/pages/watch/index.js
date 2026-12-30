const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const recent = require('../../utils/recent');
const directory = require('../../utils/directory');
const media = require('./live-media');
const reservations = require('./reservations');
const cities = require('../../utils/city-preference');
const live = require('./live-board');
const ceremonies = require('./ceremonies');

async function readSchedule(eventId) {
  const matches = await api.allSchedule(api.getClient(), eventId, 'live');
  if (matches.some((row) => row?.publicEventId != null && row.publicEventId !== eventId)) {
    throw Object.assign(new Error('直播与当前赛事不匹配'), { status: 404 });
  }
  return matches;
}

const closedChannels = { channelMatch: '', channelRows: [], checkingMatch: '', channelNote: '' };
const emptyLiveBoard = { loaded: false, current: [], preview: [], replays: [], groups: [] };

// Native selector values can be decimal strings or numbers. Never coerce a
// cancelled/blank selection to the first event or the "all groups" option.
function pickerIndex(value) {
  if (typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 ? value : -1;
}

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
  ...media.methods,
  ...require('./host-profile').methods,
  ...ceremonies.methods,
  ...reservations.methods,
  onPageScroll: require('../../utils/dock-scroll').dockScroll,
  data: {
    figmaState: '',
    liveOnly: false,
    uiPreview: false,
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
    reserving: '',
    filtersOpen: false,
    draftDate: 0,
    draftTeam: 0,
    mediaTab: 'replay',
    liveBoard: emptyLiveBoard,
    ...ceremonies.initial,
    liveError: '',
    ...closedChannels,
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
    if (query.mode === 'live') {
      this.setData({ liveOnly: true, 'dir.group': 'LIVE' });
      if (query.event && query.match) {
        try {
          this._liveEntry = { event: api.publicId(query.event), match: api.publicId(query.match) };
        } catch {
          this._liveEntry = null;
        }
      }
    }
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
    else if (!this._liveTimer) {
      this.refreshCeremonies();
      // Live scores update on the same cadence as match detail. Leave the
      // schedule-only view on its existing 20 s budget.
      let tick = 0;
      this._liveTimer = setInterval(() => {
        ceremonies.tick(this);
        tick = (tick + 1) % 10;
        if (!this.data.liveBoard.current.length && tick) return;
        if (
          this.data.liveBoard.loaded &&
          this._liveEvent &&
          !this._liveBusy &&
          !this.data.filtersOpen
        )
          this.refreshLiveBoard(this.data.channelMatch);
      }, 2000);
    }
    // Re-entering always starts the directory from its first page.
    this.loadDirectory();
  },
  onHide() {
    this._dirHidden = true;
    const current = this.data.liveBoard.current;
    const active = current.find((row) => row.publicMatchId === this._hostFocus) || current[0];
    if (active?.channelProfile)
      this._liveEntry = { event: active.eventId, match: active.publicMatchId };
    this.resetLiveBoard();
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
    if (this.data.liveOnly) {
      this.clearSelection();
    }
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
        ? {
            liveBoard: emptyLiveBoard,
            liveError: '',
            filtersOpen: false,
            mediaTab: 'replay',
            remindNote: '',
            ...closedChannels,
          }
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
      // A pre-season event and an archived event have distinct public permissions.
      // Only the Live tab reads across all stages regardless of the Events tabs.
      const page = await this.directoryPage(this.data.liveOnly ? 'ALL' : group, this._dirSelection);
      if (gen !== this._dirGen || this._alive === false) return;
      this._dirCursor = page.nextCursor;
      const items = directory.merge([], page.items);
      this.setData({
        'dir.items': items,
        'dir.moreError': page.moreError || '',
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
        if (items.length) await this.loadLiveBoard(items, gen);
        else this.setData({ liveBoard: { ...emptyLiveBoard, loaded: true } });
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
      const page = await this.directoryPage(
        this.data.liveOnly ? 'ALL' : d.group,
        this._dirSelection,
        cursor,
      );
      if (gen !== this._dirGen || this._alive === false) return;
      this._dirCursor = page.nextCursor;
      this.setData({
        'dir.items': directory.merge(this.data.dir.items, page.items),
        'dir.moreError': page.moreError || '',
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
    const groups = directory.GROUPS.filter(
      (item) => !cursor || Object.prototype.hasOwnProperty.call(cursor, item.value),
    );
    const pages = await Promise.all(
      groups.map(async ({ value: stage, label }) => {
        try {
          const page = await directory.fetchPage(api.getClient(), {
            group: stage,
            ...selection,
            cursor: cursor && cursor[stage],
          });
          return { stage, page };
        } catch (error) {
          // A failed history read must not hide an otherwise playable broadcast.
          if (!this.data.liveOnly) throw error;
          return { stage, label, error };
        }
      }),
    );
    const next = {},
      items = [],
      missing = [];
    for (const result of pages) {
      if (!result.page) {
        next[result.stage] = cursor?.[result.stage] || null;
        missing.push(result);
      } else {
        items.push(...result.page.items);
        if (result.page.nextCursor) next[result.stage] = result.page.nextCursor;
      }
    }
    if (missing.length && !items.length && !cursor) throw missing[0].error;
    return {
      items: directory.merge([], items),
      nextCursor: Object.keys(next).length ? next : null,
      moreError: missing.length
        ? missing.map((m) => m.label).join('、') + '赛事暂时无法读取。'
        : '',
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
  clearSelection() {
    clearInterval(this._clockTimer);
    this._clockTimer = null;
    this._media = null;
    this._focus = '';
    this._boardReceivedAt = null;
    this._hostFocus = '';
    this._previews = null;
    this._previewLimit = 2;
    this._liveEvent = null;
    this._liveBusy = false;
    this._liveGen = (this._liveGen || 0) + 1;
  },
  resetLiveBoard() {
    clearInterval(this._liveTimer);
    ceremonies.reset(this);
    this._liveTimer = null;
    this.clearSelection();
    if (this._alive && this.data.liveOnly)
      this.setData({ ...closedChannels, filtersOpen: false, liveBoard: emptyLiveBoard });
  },
  async loadLiveBoard(items, gen) {
    const version = (this._liveGen = (this._liveGen || 0) + 1);
    const current = () =>
      version === this._liveGen &&
      gen === this._dirGen &&
      !this._dirHidden &&
      this._alive !== false;
    const entry = this._liveEntry;
    this._liveEntry = null;
    const selected = entry && items.find((event) => event.publicEventId === entry.event);
    const choice = await live.chooseEvent(selected ? [selected] : items, current, (id) =>
      readSchedule(id),
    );
    if (!current()) return;
    if (!choice) {
      this.setData({
        liveError: '赛程暂时无法读取，请重试。',
        liveBoard: { ...emptyLiveBoard, loaded: true },
      });
      return;
    }
    this._liveEvent = choice.event;
    this._focus = selected ? entry.match : '';
    // Landing on a shared card or returning from Channels should focus that
    // match without presenting a second platform sheet or launching WeChat.
    const host = choice.matches.some((m) => m?.publicMatchId === this._focus && live.profileFor(m));
    const published = this.publishLiveBoard(
      choice.matches,
      '',
      host ? '' : this._focus,
      {},
      choice.receivedAt,
    );
    if (entry && !selected)
      this.setData({ channelNote: '原赛事已不在当前地区的公开列表中，以下为其他赛事。' });
    return published;
  },
  updateClock(clocks, receivedAt) {
    clearInterval(this._clockTimer);
    this._clockTimer = null;
    if (!clocks.size) return;
    this._clockTimer = setInterval(() => {
      const changes = {};
      this.data.liveBoard.current.forEach((row, i) => {
        const snapshot = clocks.get(row.publicMatchId);
        if (!snapshot) return;
        const label = live.clockLabel(snapshot, receivedAt);
        if (label !== row.clockLabel) changes['liveBoard.current[' + i + '].clockLabel'] = label;
        if (label === '00:00') clocks.delete(row.publicMatchId);
      });
      if (Object.keys(changes).length) this.setData(changes);
      if (!clocks.size) clearInterval(this._clockTimer);
    }, 1000);
  },
  publishLiveBoard(matches, group, opened, filters, receivedAt = Date.now()) {
    const event = this._liveEvent;
    const { view, finished, clocks } = live.board(
      event,
      matches,
      group,
      api.publicTime,
      { ...filters, focus: this._focus },
      receivedAt,
    );
    this._boardReceivedAt = receivedAt;
    const selected = opened && view.current.find((row) => row.publicMatchId === opened);
    const channelRows = selected
      ? live
          .channels(matches.find((match) => match && match.publicMatchId === opened))
          .map((channel) => ({ ...channel, timeLabel: api.publicTime(channel.verifiedAt) }))
      : [];
    const index = media.indexFor(this._media, view, finished);
    this._media = index;
    Object.assign(view, media.state(index, this.data.mediaTab));
    const preview = view.preview;
    this._previews = preview;
    view.preview = preview.slice(0, this._previewLimit || 2);
    view.morePreviews = preview.length > view.preview.length;
    reservations.decorate(view);
    view.eventCaption = live.eventCaption(view.eventName, this.data.dir.items);
    view.eventIndex = Math.max(
      0,
      this.data.dir.items.findIndex((item) => item.publicEventId === view.eventId),
    );
    this.setData({
      liveBoard: view,
      liveError: '',
      ...closedChannels,
      channelMatch: channelRows.length ? opened : '',
      channelRows,
      channelNote: opened && !channelRows.length ? '本场暂无已核验的观赛平台。' : '',
    });
    this.updateClock(clocks, receivedAt);
    if (!index.started) return media.load(this, index);
  },
  morePreviews() {
    if (
      !this._previews ||
      !this.data.liveBoard.morePreviews ||
      this.data.liveError ||
      this.data.uiPreview
    )
      return;
    this._previewLimit = this.data.liveBoard.preview.length + 6;
    const { preview } = reservations.decorate({
      preview: this._previews.slice(0, this._previewLimit),
    });
    this.setData({
      'liveBoard.preview': preview,
      'liveBoard.morePreviews': this._previews.length > preview.length,
    });
  },
  switchLiveEvent(e) {
    if (!this.data.liveOnly || this.data.uiPreview) return;
    const event = this.data.dir.items[pickerIndex(e.detail?.value)];
    if (!event || event.publicEventId === this.data.liveBoard.eventId) return;
    this.clearSelection();
    this.setData({
      ...closedChannels,
      filtersOpen: false,
      mediaTab: 'replay',
      liveError: '',
      remindNote: '',
      liveBoard: emptyLiveBoard,
    });
    return this.loadLiveBoard([event], this._dirGen);
  },
  selectLiveGroup(e) {
    // The first picker entry represents all groups, including ungrouped matches.
    const index = pickerIndex(e.detail?.value);
    const group =
      index < 0 ? e.currentTarget?.dataset?.group : ['', ...this.data.liveBoard.groups][index];
    if (
      !this.data.liveOnly ||
      this.data.uiPreview ||
      typeof group !== 'string' ||
      (group && !this.data.liveBoard.groups.includes(group))
    )
      return;
    if (group === this.data.liveBoard.activeGroup) return;
    return this.refreshLiveBoard('', group);
  },
  openFilters() {
    const view = this.data.liveBoard;
    if (
      !this.data.liveOnly ||
      !view.eventId ||
      this.data.uiPreview ||
      this.data.channelMatch ||
      this.data.checkingMatch
    )
      return;
    this.setData({ filtersOpen: true, draftDate: view.dateIndex, draftTeam: view.teamIndex });
  },
  closeFilters() {
    this.setData({ filtersOpen: false });
  },
  pickDate(e) {
    const index = pickerIndex(e.detail?.value);
    if (this.data.filtersOpen && this.data.liveBoard.dateOptions[index])
      this.setData({ draftDate: index });
  },
  pickTeam(e) {
    const index = pickerIndex(e.detail?.value);
    if (this.data.filtersOpen && this.data.liveBoard.teamOptions[index])
      this.setData({ draftTeam: index });
  },
  resetFilters() {
    if (this.data.filtersOpen) this.setData({ draftDate: 0, draftTeam: 0 });
  },
  applyFilters() {
    if (!this.data.filtersOpen) return;
    const { draftDate, draftTeam, liveBoard: view } = this.data;
    this.closeFilters();
    if (view.dateIndex === draftDate && view.teamIndex === draftTeam) return;
    return this.refreshLiveBoard('', view.activeGroup, {
      date: draftDate && view.dateOptions[draftDate],
      team: view.teamKeys[draftTeam],
    });
  },
  watchLive(e) {
    const match = e.currentTarget.dataset.match;
    if (
      !this.data.liveOnly ||
      this.data.uiPreview ||
      this.data.checkingMatch ||
      !this.data.liveBoard.current.some((row) => row.publicMatchId === match && row.platformLabel)
    )
      return;
    if (match === this.data.channelMatch) return this.closePlatforms();
    return this.refreshLiveBoard(match);
  },
  closePlatforms() {
    if (!this.data.channelMatch) return;
    // A poll started with this sheet open must not reopen it after dismissal.
    this._liveGen++;
    this._liveBusy = false;
    this.setData(closedChannels);
  },
  async copyChannel(e) {
    const { key } = e.currentTarget.dataset;
    const match = this.data.channelMatch;
    const find = () =>
      this.data.channelMatch === match && this.data.channelRows.find((row) => row.key === key);
    if (!match || !find() || this.data.uiPreview || this._liveBusy) return;
    const version = this._liveGen + 1;
    await this.refreshLiveBoard(match);
    const row = find();
    if (version !== this._liveGen || !row || this._dirHidden || this._alive === false) return;
    const fail = () => wx.showToast({ title: '复制失败，请长按账号复制', icon: 'none' });
    if (typeof wx.setClipboardData !== 'function') return fail();
    wx.setClipboardData({ data: row.account, fail });
  },
  blockBackdropScroll() {},
  async refreshLiveBoard(opened, group = this.data.liveBoard.activeGroup, filters) {
    const event = this._liveEvent;
    if (!event || this._alive === false || this._dirHidden) return;
    const version = ++this._liveGen;
    this._liveBusy = true;
    const board = this.data.liveBoard;
    const next = filters || {
      date: board.dateOptions?.[board.dateIndex],
      team: board.teamKeys?.[board.teamIndex],
    };
    if (group !== board.activeGroup || filters) {
      this._previewLimit = 2;
      clearInterval(this._clockTimer);
      this._media = null;
      this.setData({
        ...closedChannels,
        remindNote: '',
        liveBoard: { ...emptyLiveBoard, activeGroup: group },
      });
    } else if (opened && opened !== this.data.channelMatch) {
      this.setData({ ...closedChannels, checkingMatch: opened });
    }
    try {
      const matches = await readSchedule(event.publicEventId);
      if (version !== this._liveGen || this.data.filtersOpen) return;
      await this.publishLiveBoard(matches, group, opened, next);
    } catch (error) {
      if (version !== this._liveGen) return;
      clearInterval(this._clockTimer);
      this._media = null;
      // No public channel is usable without a successful fresh read.
      const revoked = error && (error.status === 403 || error.status === 404);
      const previous = board;
      const current = previous.current.map((row) => ({
        ...row,
        channelProfile: null,
        hostScore: null,
        platformLabel: '',
        clockLabel: '',
      }));
      this.setData({
        ...closedChannels,
        filtersOpen: false,
        liveBoard: revoked
          ? { ...emptyLiveBoard, loaded: true }
          : {
              ...previous,
              loaded: true,
              current,
              hasHost: false,
              replays: [],
              hasMedia: false,
              loadingReplays: false,
              moreMedia: false,
              mediaError: '',
            },
        liveError: revoked ? '赛事已停止公开。' : '赛程更新失败，画面中的比分可能已过期。',
      });
      if (revoked) this._liveEvent = null;
    } finally {
      if (version === this._liveGen) this._liveBusy = false;
    }
  },
  reloadLiveBoard() {
    if (!this._liveEvent) return this.loadDirectory();
    this._media = null;
    return this.refreshLiveBoard('');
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
    const { event, match, media, marker } = e.currentTarget.dataset;
    try {
      const query = { event: api.publicId(event), match: api.publicId(match) };
      if (media || marker) {
        const row = this.data.liveBoard.replays.find(
          (r) =>
            r.eventId === event &&
            r.publicMatchId === match &&
            r.publicMediaId === media &&
            (r.publicMarkerId || '') === (marker || ''),
        );
        if (!row) return;
        query.media = api.publicId(media);
        if (marker) query.marker = api.publicId(marker);
      }
      ui.open('match', query);
    } catch {
      this.setData({ channelNote: '场次资料已变化，请重新读取。' });
    }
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
    this.resetLiveBoard();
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
