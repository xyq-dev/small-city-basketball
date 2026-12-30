const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const results = require('../../utils/public-results');

const noShare = { writing: false, announcement: '', publicEvent: '', shareError: '' };
const noMatch = { game: null, others: [], focusError: '', ...noShare };
const initial = {
  ...noMatch,
  tournament: null,
  dates: [],
  dayIndex: 0,
  count: 0,
  incomplete: false,
};
function checkScope(row, scope) {
  if (
    !row ||
    (row.orgId !== undefined && row.orgId !== scope.orgId) ||
    (row.organizationId !== undefined && row.organizationId !== scope.orgId) ||
    (row.eventId !== undefined && row.eventId !== scope.eventId)
  )
    throw new Error('赛事与当前机构不符，请重新进入。');
}
function checkEvent(row, scope) {
  checkScope(row, scope);
  if (row.id !== scope.eventId) throw new Error('赛事资料不匹配，请重新进入。');
}
function dateLabel(date) {
  const [year, month, day] = date.split('-').map(Number);
  return (
    month +
    '月' +
    day +
    '日  周' +
    '日一二三四五六'[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
  );
}
function badge(game) {
  if ((game.status !== 'SCHEDULED' && game.status !== 'READY') || game.adjudication)
    return results.status(game);
  const minutes = Math.ceil((Date.parse(game.startsAt) - Date.now()) / 60000);
  return minutes > 0 && minutes < 120 ? '距开赛 ' + minutes + ' 分钟' : results.status(game);
}
function stage(competition, m) {
  if (competition && m.roundNo <= competition.groupRoundCount) {
    const group = competition.groups?.find((g) =>
      [m.home, m.away].every((side) => g.participants?.some((p) => p.entryId === side.entryId)),
    );
    if (group) return (group.label || group.groupKey + '组') + ' · 小组赛';
  }
  return '第' + m.roundNo + '轮';
}
Page({
  data: { ...initial, loading: false, error: '', focusing: false },
  onLoad(query) {
    try {
      this.scope = { orgId: api.uuid(query.orgId), eventId: api.uuid(query.eventId) };
    } catch {
      this.setData({ error: '比赛日入口无效，请从赛事工作台重新进入。' });
    }
  },
  onShow() {
    this.hidden = false;
    return this.load();
  },
  onPullDownRefresh() {
    return this.load().finally(() => wx.stopPullDownRefresh());
  },
  onHide() {
    this.hidden = true;
    ui.close(this);
    this.reset();
  },
  onUnload() {
    this.onHide();
  },
  onSessionReset() {
    this.reset();
    this.setData({ error: '登录身份已变化，请重新进入比赛日。' });
  },
  reset() {
    this.read = null;
    this.groups = null;
    this.games = [];
    this.cancelFocus();
    this.setData({ ...initial, loading: false, focusing: false });
  },
  cancelFocus() {
    clearInterval(this.timer);
    this.timer = null;
    this.cadence = 0;
    this.focusRead = null;
    this.shareRead = null;
  },
  goBack() {
    wx.navigateBack({ delta: 1, fail: () => ui.open('my-events') });
  },
  async load() {
    if (!this.scope || this.hidden) return;
    this.reset();
    const client = api.getClient();
    if (!client.hasSession()) return this.setData({ error: '请先登录主办方账号。' });
    const read = (this.read = {});
    this.setData({ loading: true, error: '' });
    const { orgId, eventId } = this.scope;
    this.org = '/v1/orgs/' + orgId;
    this.base = this.org + '/events/' + eventId;
    try {
      const session = await events.session(client);
      if (this.read !== read) return;
      const org = session.organizations.find(
        (o) => o?.id === orgId && Object.prototype.hasOwnProperty.call(events.roleNames, o.role),
      );
      if (!org) throw { status: 403 };
      this.token = ui.begin(this);
      const event = (await client.request(this.base)).data;
      if (!this.active(read)) return;
      checkEvent(event, this.scope);
      const manager = event.permissions?.canManageEvent === true;
      const tournament = {
        name: event.name,
        venue: event.venueName || '',
        manager,
        staff: manager && ['ORG_OWNER', 'ORG_ADMIN'].includes(org.role),
        stream: manager || event.staffRole === 'STREAMER',
      };
      const games = [],
        seen = new Set();
      let cursor = null;
      for (let page = 0; page < 10; page++) {
        const res = await client.request(
          this.org +
            '/scoring-matches?eventId=' +
            eventId +
            '&limit=100' +
            (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
        );
        if (!this.active(read)) return;
        if (!Array.isArray(res.data)) throw new Error('无法识别赛程，请下拉刷新。');
        for (const g of res.data) {
          checkScope(g, this.scope);
          if (g.eventId !== eventId) throw new Error('场次与赛事不匹配，请重新进入。');
          const id = api.uuid(g.matchId);
          if (!ui.datePart(g.startsAt)) throw new Error('场次日期无效，请核对赛程。');
          if (seen.has(id)) continue;
          seen.add(id);
          games.push({
            id,
            day: ui.datePart(g.startsAt),
            time: ui.timePart(g.startsAt),
            status: g.status,
            label: results.status(g),
            home: g.homeTeamName,
            away: g.awayTeamName,
            score: g.adjudication ? null : g.score,
          });
        }
        cursor = res.meta?.nextCursor;
        if (!cursor) break;
      }
      this.groups = null;
      if (event.format === 'GROUP_KNOCKOUT' && games.length) {
        const groups = await client.request(this.base + '/groups').then(
          (r) => r.data,
          () => null,
        );
        if (!this.active(read)) return;
        if (groups) {
          checkScope(groups, this.scope);
          checkEvent(groups.event, this.scope);
          this.groups = groups.competition;
        }
      }
      const today = ui.today();
      const dates = [...new Set(games.map((g) => g.day))].map((key) => ({
        key,
        label: dateLabel(key),
        today: key === today,
      }));
      this.games = games;
      this.setData({ tournament, dates, incomplete: !!cursor, loading: false });
      if (!games.length) return;
      const selected =
        dates.find((d) => d.key === this.lastDay) ||
        dates.find((d) => d.key === games.find((m) => m.status === 'LIVE')?.day) ||
        dates.find((d) => d.key >= today) ||
        dates[dates.length - 1];
      return this.select(selected.key, this.lastGame);
    } catch (error) {
      if (this.read === read)
        this.setData({
          ...initial,
          loading: false,
          error: [401, 403, 404].includes(error.status)
            ? '当前身份无法访问本届赛事。'
            : ui.message(error),
        });
    }
  },
  active(read) {
    return !!read && !this.hidden && this.read === read && ui.live(this, this.token);
  },
  chooseDate(e) {
    const date = this.data.dates[e.detail.value];
    if (date) return this.select(date.key);
  },
  chooseMatch(e) {
    const item = this.data.others.find((g) => g.id === e.currentTarget.dataset.id);
    if (item) return this.select(item.day, item.id);
  },
  select(day, id) {
    const rows = this.games.filter((g) => g.day === day);
    const choice =
      rows.find((g) => g.id === id) ||
      rows.find((g) => g.status === 'LIVE') ||
      rows.find((g) => ['READY', 'SCHEDULED', 'PENDING_CONFIRMATION'].includes(g.status)) ||
      rows[0];
    if (!choice || !this.active(this.read)) return;
    this.cancelFocus();
    this.lastDay = day;
    this.lastGame = choice.id;
    this.setData({
      ...noMatch,
      count: rows.length,
      dayIndex: this.data.dates.findIndex((d) => d.key === day),
      others: rows.filter((g) => g !== choice),
      focusing: true,
    });
    return this.focus();
  },
  async focus() {
    if (!this.active(this.read) || this.focusRead || !this.lastGame) return;
    const op = (this.focusRead = {});
    const { eventId } = this.scope;
    const id = this.lastGame;
    const current = () => this.focusRead === op && this.active(this.read);
    try {
      const wb = (await api.getClient().request(this.org + '/matches/' + id + '/scoring')).data;
      if (!current()) return;
      checkScope(wb, this.scope);
      checkEvent(wb.event, this.scope);
      if (wb.snapshot) checkScope(wb.snapshot, this.scope);
      const m = wb.match;
      checkScope(m, this.scope);
      if (
        m.id !== id ||
        m.eventId !== eventId ||
        ui.datePart(m.startsAt) !== this.lastDay ||
        (wb.snapshot && (wb.snapshot.matchId !== id || wb.snapshot.eventId !== eventId))
      )
        throw new Error('比赛信息有变，请下拉刷新赛程。');
      const live = m.status === 'LIVE' && !m.adjudication;
      const report =
        m.status === 'FINAL' &&
        !m.adjudication &&
        this.data.tournament.manager &&
        !wb.snapshot?.requiresReconfirmation;
      const canScore =
        !m.adjudication && wb.capabilities.canAcquireControl === true && !!wb.snapshot;
      const score = wb.snapshot?.totals;
      const focused = this.games.find((g) => g.id === id);
      focused.status = m.status;
      focused.label = results.status(m);
      focused.time = ui.timePart(m.startsAt);
      focused.score =
        score && !m.adjudication ? { home: score.home.score, away: score.away.score } : null;
      this.setData({
        focusing: false,
        focusError: '',
        game: {
          id,
          home: m.home.teamName,
          away: m.away.teamName,
          court: m.courtName,
          stage: stage(this.groups, m),
          time: focused.time,
          canView: !!wb.snapshot && !m.adjudication,
          label: badge(m),
          heading: live
            ? '正在比赛'
            : m.adjudication
              ? '比赛裁定'
              : m.status === 'FINAL'
                ? '比赛结束'
                : m.status === 'PENDING_CONFIRMATION'
                  ? '赛果待确认'
                  : '即将开赛',
          center:
            score && !m.adjudication && !['SCHEDULED', 'READY'].includes(m.status)
              ? score.home.score + ' : ' + score.away.score
              : ui.timePart(m.startsAt),
          canScore,
          report,
          canStaff: !!wb.capabilities.canManageStaff,
          canMove:
            this.data.tournament.manager &&
            ['SCHEDULED', 'READY'].includes(m.status) &&
            !m.adjudication,
          pregame: ['SCHEDULED', 'READY'].includes(m.status) && !m.adjudication,
          canPrepare: !!wb.capabilities.canPrepare,
          canConfirm: !!wb.capabilities.canConfirm,
        },
      });
      const ms = live ? 2000 : m.status === 'FINAL' || m.adjudication ? 0 : 12000;
      if (ms !== this.cadence) {
        clearInterval(this.timer);
        this.cadence = ms;
        this.timer = ms ? setInterval(() => this.focus(), ms) : null;
      }
    } catch (error) {
      if (!current()) return;
      if ([401, 403, 404].includes(error.status)) {
        this.reset();
        this.setData({ error: '本场已不可用，请刷新赛程。' });
        return;
      }
      this.setData({
        ...noMatch,
        focusing: false,
        others: this.data.others,
        focusError: ui.message(error),
      });
    } finally {
      if (this.focusRead === op) this.focusRead = null;
    }
  },
  open(e) {
    const { game, tournament: t } = this.data;
    if (!t || !this.active(this.read)) return;
    const key = e.currentTarget.dataset.key;
    if (key === 'all') return ui.open('org-event', { ...this.scope, tab: 'schedule' });
    if (!game) return;
    const params = { ...this.scope, matchId: game.id };
    if (key === 'staff' && t.staff)
      return ui.open('staff-configuration', { ...this.scope, scope: 'event' });
    if ((key === 'staff' && game.canStaff) || key === 'check') return ui.open('org-match', params);
    if (key === 'solo' && t.manager) return ui.open('organizer-solo', params);
    if (key === 'live' && t.stream) return ui.open('live-studio', params);
    if (key === 'move' && game.canMove) return ui.open('reschedule', params);
    if (key === 'primary') {
      if (game.report)
        return wx.navigateTo({
          url:
            '/pages/organizer/report?orgId=' +
            this.scope.orgId +
            '&eventId=' +
            this.scope.eventId +
            '&matchId=' +
            game.id,
        });
      if (game.canConfirm) return ui.open('org-match', params);
      if (game.canScore) return ui.open('scorer', params);
      if (game.canView && !(game.pregame && game.canStaff))
        return ui.open('scorer', { ...params, readOnly: '1' });
      return ui.open('org-match', params);
    }
  },
  async announcement() {
    const { tournament: t, game } = this.data;
    if (!t?.manager || !game || !this.active(this.read) || this.shareRead) return;
    const op = (this.shareRead = {});
    this.setData({ ...noShare, writing: true });
    try {
      const client = api.getClient();
      const [fresh, standings] = await Promise.all([
        client.request(this.base),
        client.request(this.base + '/standings'),
      ]);
      const value = standings.data;
      if (this.shareRead !== op || !this.active(this.read)) return;
      checkEvent(fresh.data, this.scope);
      checkScope(value, this.scope);
      checkEvent(value.event, this.scope);
      const publication = value.publication;
      if (
        fresh.data.permissions?.canManageEvent !== true ||
        publication?.status !== 'ACTIVE' ||
        publication.purpose === 'HISTORY'
      )
        throw new Error('赛事尚未公开，无法分享。');
      const time = this.games.find((g) => g.id === game.id).time;
      this.setData({
        publicEvent: api.publicId(publication.publicEventId),
        announcement: (
          t.name +
          ' · ' +
          this.lastDay +
          ' ' +
          time +
          ' ' +
          game.home +
          ' 对阵 ' +
          game.away +
          '，' +
          game.court
        ).slice(0, 90),
      });
    } catch (error) {
      if (this.shareRead === op) this.setData({ shareError: ui.message(error) });
    } finally {
      if (this.shareRead === op) this.shareRead = null;
    }
  },
  editAnnouncement(e) {
    if (this.data.writing) this.setData({ announcement: e.detail.value.slice(0, 90) });
  },
  cancelAnnouncement() {
    this.shareRead = null;
    this.setData({ ...noShare });
  },
  onShareAppMessage(e) {
    if (
      e?.from === 'button' &&
      this.active(this.read) &&
      this.data.writing &&
      this.data.publicEvent &&
      this.data.announcement.trim()
    )
      return {
        title: this.data.announcement.trim(),
        path: '/pages/event/index?event=' + this.data.publicEvent,
        imageUrl: '/assets/spectator/court.jpg',
      };
    return {
      title: '小城市篮球',
      path: '/pages/home/index',
      imageUrl: '/assets/spectator/court.jpg',
    };
  },
});
