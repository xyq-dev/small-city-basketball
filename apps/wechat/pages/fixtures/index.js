const api = require('../../utils/api');
const ui = require('../../utils/ui');
const day = require('../../utils/spectator-day');
const board = require('./board');
const poster = require('./poster');

const titles = {
  day: '全部赛程',
  overview: '整届总览',
  teams: '选择球队',
  profile: '球队主页',
  following: '关注球队赛程',
};
const initial = () => ({
  eventName: '',
  venue: '',
  teamCount: 0,
  groups: [],
  chips: [],
  followingCount: 0,
  sections: [],
  filters: [],
  dates: [],
  gamesCount: 0,
  table: null,
  next: null,
  choices: [],
  team: null,
  record: null,
  pending: [],
  notice: '',
  storageError: '',
  remindNote: '',
});
function sections(games, folded) {
  return board.by(games, 'date').map(({ key, items }) => {
    const courts = board.unique(items.map((r) => r.court)),
      stages = board.unique(items.map((r) => r.stage));
    return {
      ...board.day(key),
      today: key === ui.today(),
      folded: folded.has(key),
      items,
      multiple: courts.length > 1,
      court: courts.length === 1 ? courts[0] : '多个场地',
      stage: stages.length === 1 ? stages[0] : '',
      count: items.length,
    };
  });
}
function record(games, key) {
  const lines = games.filter((m) => m.confirmed && m.score);
  let wins = 0,
    losses = 0,
    draws = 0;
  for (const m of lines) {
    const diff = (m.score.home - m.score.away) * (m.home.key === key ? 1 : -1);
    if (diff > 0) wins++;
    else if (diff < 0) losses++;
    else draws++;
  }
  return { wins, losses, draws, count: lines.length };
}
function followedView(games) {
  const next = games.find((m) => m.live) || games.find((m) => m.future && m.starts > Date.now());
  const rest = games.filter((m) => m !== next);
  return {
    next: next ? { ...next, when: board.day(next.date) } : null,
    sections: [
      { key: 'more', label: '后续赛程', items: rest.filter((m) => !m.done) },
      { key: 'past', label: '赛果与其余场次', items: rest.filter((m) => m.done).reverse() },
    ].filter((s) => s.items.length),
  };
}
const ds = (e) => e.currentTarget.dataset;
const toast = (title) => wx.showToast({ title, icon: 'none' });
Page({
  data: {
    ...initial(),
    busy: true,
    error: '',
    view: 'day',
    title: titles.day,
    keyword: '',
    group: '',
    selected: '',
    tab: '赛程',
    modified: false,
    exporting: false,
    reserving: '',
    teamTabs: ['赛程', '战绩', '球员'],
  },
  onLoad(query) {
    this.epoch = 0;
    this.trail = [];
    this.filter = {};
    this.folded = new Set();
    try {
      this.id = api.publicId(query.event);
      if (query.team !== undefined && !board.teamKey(query.team)) throw Error();
      const view = query.team
        ? 'profile'
        : ['teams', 'following', 'overview'].includes(query.view)
          ? query.view
          : 'day';
      this.setData({ view, title: titles[view], selected: query.team || '', eventId: this.id });
    } catch {
      this.id = '';
      this.setData({ busy: false, error: '观赛链接无效，请重新选择赛事' });
      return;
    }
    return this.load();
  },
  onShow() {
    if (this.hidden) {
      this.hidden = false;
      this.load();
    }
    if (this.id && !this.timer)
      this.timer = setInterval(() => {
        if (!this.loading && !this.data.exporting) this.load();
      }, 30000);
  },
  onHide() {
    this.hidden = true;
    this.epoch++;
    this.loading = false;
    clearInterval(this.timer);
    this.timer = null;
  },
  onUnload() {
    this.closed = true;
    this.onHide();
  },
  async onPullDownRefresh() {
    try {
      await this.load();
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  async load() {
    if (!this.id || this.closed || this.hidden) return;
    const epoch = ++this.epoch;
    this.loading = true;
    try {
      const model = await board.load(api.getClient(), this.id);
      if (this.epoch !== epoch) return;
      this.model = model;
      this.setData({ busy: false, error: '' });
      this.draw();
    } catch (err) {
      if (this.epoch !== epoch) return;
      this.model = null;
      this.visible = [];
      this.calendar = [];
      this.setData({
        ...initial(),
        busy: false,
        error: [403, 404, 410].includes(err.status)
          ? '赛事已下架或未公开'
          : '暂时无法读取本届赛程，请重试',
      });
    } finally {
      if (this.epoch === epoch) this.loading = false;
    }
  },
  draw() {
    const b = this.model;
    if (!b || this.closed) return;
    const { view, keyword, group, selected } = this.data;
    let ids = [],
      storageError = '';
    try {
      ids = board.read(this.id, wx);
    } catch {
      storageError = '本机关注记录读取失败，请检查存储空间';
    }
    const teams = b.teams.map((t) => ({ ...t, followed: ids.includes(t.key) }));
    const chips = teams.filter((t) => t.followed);
    const update = {
      ...initial(),
      eventName: b.event.name,
      venue: b.event.venueName || '',
      groups: b.groups,
      teamCount: teams.length,
      followingCount: chips.length,
      storageError,
      remindNote: this.data.remindNote,
    };
    let rows = [];
    if (view === 'teams') {
      update.choices = board.by(
        teams.filter(
          (t) =>
            (!group || t.group === group) &&
            t.name.toLowerCase().includes(keyword.trim().toLowerCase()),
        ),
        'group',
      );
    } else if (view === 'following') {
      update.chips = chips;
      const visible = chips.filter((t) => !selected || t.key === selected).map((t) => t.key);
      rows = b.games.filter((g) => visible.includes(g.home.key) || visible.includes(g.away.key));
    } else if (view === 'profile') {
      update.team = teams.find((t) => t.key === selected) || null;
      rows = update.team ? board.filter(b.games, { team: selected }) : [];
      update.record = record(rows, selected);
    } else {
      const options = board.options(b);
      update.filters = options.map((o) => {
        const index = o.choices.findIndex((c) => c.value === (this.filter[o.key] || ''));
        return {
          ...o,
          index: index < 0 ? 0 : index,
          active: index !== 0,
          label:
            index < 0
              ? '已失效'
              : index && o.key === 'date'
                ? board.day(this.filter.date).short
                : o.choices[index].label,
        };
      });
      update.modified = Object.values(this.filter).some(Boolean);
      update.dates = options[0].choices.slice(1).map((c) => ({
        ...board.day(c.value),
        active: c.value === this.filter.date,
        today: c.value === ui.today(),
      }));
      update.dateAll = !this.filter.date;
      rows = board.filter(b.games, this.filter);
      if (!update.modified && view === 'overview') update.pending = b.pending;
    }
    this.visible = rows;
    update.gamesCount = rows.length;
    const idsVisible = new Set(rows.map((r) => r.key));
    this.calendar = day.calendarRows(
      this.id,
      b.event.name,
      b.matches.filter((m) => idsVisible.has(m.publicMatchId)),
      b.event.venueName,
    );
    const reminders = new Map(this.calendar.map((c) => [c.publicMatchId, c]));
    if (view === 'overview') update.table = board.overview(rows);
    else if (view !== 'teams') {
      const games = rows.map((m) => {
        const hold = reminders.get(m.key);
        return {
          ...m,
          shortDate: board.day(m.date).short,
          reminder: hold ? (hold.reserved ? '已预约' : hold.rescheduled ? '改期' : '提醒') : '',
        };
      });
      if (view === 'following') Object.assign(update, followedView(games));
      else update.sections = sections(games, this.folded);
    }
    this.setData(update);
  },
  changeView(e) {
    const { view, key = '' } = ds(e);
    if (
      !this.model ||
      !Object.prototype.hasOwnProperty.call(titles, view) ||
      view === this.data.view
    )
      return;
    if (view === 'profile' && !this.model.teams.some((t) => t.key === key)) return;
    const { view: before, selected, keyword, group, tab } = this.data;
    if (view === 'profile' || view === 'teams' || (view === 'following' && before === 'day'))
      this.trail.push({ view: before, selected, keyword, group, tab });
    else this.trail = [];
    this.setData({
      view,
      title: titles[view],
      selected: key,
      keyword: '',
      group: '',
      tab: '赛程',
      remindNote: '',
    });
    this.folded.clear();
    this.draw();
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
  goBack() {
    const previous = this.trail?.pop();
    if (!previous) return wx.navigateBack({ delta: 1, fail: () => ui.open('home') });
    this.setData({ ...previous, title: titles[previous.view], remindNote: '' });
    this.draw();
  },
  choose(e) {
    const filter = this.data.filters.find((f) => f.key === ds(e).key);
    const option = filter?.choices[e.detail.value];
    if (!option) return;
    this.filter[filter.key] = option.value;
    this.folded.clear();
    this.draw();
  },
  selectDate(e) {
    this.filter.date = ds(e).key || '';
    this.folded.clear();
    this.draw();
  },
  reset() {
    this.filter = {};
    this.folded.clear();
    this.draw();
  },
  fold(e) {
    const k = ds(e).key;
    if (this.folded.has(k)) this.folded.delete(k);
    else this.folded.add(k);
    this.draw();
  },
  search(e) {
    this.setData({ keyword: e.detail.value });
    this.draw();
  },
  group(e) {
    this.setData({ group: ds(e).key || '' });
    this.draw();
  },
  pick(e) {
    this.setData({ selected: ds(e).key || '' });
    this.draw();
  },
  teamTab(e) {
    this.setData({ tab: ds(e).tab });
    this.draw();
  },
  follow() {
    const team = this.data.team;
    if (!team || !this.model) return;
    try {
      board.change(this.model, team.key, !team.followed, wx);
    } catch {
      toast('关注未保存，请检查本机存储');
      return;
    }
    this.draw();
    toast(team.followed ? '已取消关注' : '已关注，可在本机查看');
  },
  openMatch(e) {
    const key = ds(e).match;
    if (this.model && this.visible.some((m) => !m.slot && m.key === key))
      ui.open('match', { event: this.id, match: key });
  },
  async reserve(e) {
    await day.reserve(this, e, () => this.calendar || []);
    if (!this.closed) this.draw();
  },
  copyVenue() {
    if (this.data.next?.court && this.data.next.court !== '场地待定')
      wx.setClipboardData({ data: this.data.next.court });
  },
  async save() {
    if (this.data.exporting || !this.model || !this.visible.length) return;
    const epoch = this.epoch;
    this.setData({ exporting: true });
    try {
      const count = await poster.save(
        this,
        this.model.event.name,
        this.visible,
        () => !this.closed && !this.hidden && epoch === this.epoch,
      );
      if (!this.closed) toast('已保存 ' + count + ' 张赛程图');
    } catch {
      if (!this.closed) toast('未完成保存，请检查相册权限');
    } finally {
      if (!this.closed) this.setData({ exporting: false });
    }
  },
  onShareAppMessage() {
    const team = this.data.view === 'profile' && this.data.team;
    return {
      title: team ? team.name + ' · 本届赛程' : this.data.eventName || '小城市篮球',
      path: this.id
        ? '/pages/fixtures/index?event=' + this.id + (team ? '&team=' + team.key : '')
        : '/pages/home/index',
    };
  },
});
