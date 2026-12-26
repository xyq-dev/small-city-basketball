const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const registration = require('../../utils/registration');
const drafts = require('./drafts');
const { privatePage, organizing } = require('./private-page');

const tabs = [
  {
    key: 'manage',
    title: '我管理的',
    heading: '当前赛事',
    empty: '还没有管理的赛事，先创建一份个人草稿。',
  },
  {
    key: 'joined',
    title: '我参与的',
    heading: '参与赛事',
    empty: '暂无受邀协作或球队报名的赛事。',
  },
  {
    key: 'archive',
    title: '已归档',
    heading: '历史赛事',
    empty: '已完赛、归档或取消的赛事会显示在这里。',
  },
];
const sorts = ['最近更新', '开赛时间', '赛事名称'];
const visiblePage = 12;

function eventCard(item) {
  const archived = item.group === 'finished' || item.group === 'cancelled';
  const date = item.startDate.match(/^\d{4}-(\d\d)-(\d\d)$/);
  const venue = item.venueName === '场地待说明' ? item.orgName : item.venueName;
  const dateLabel = date ? Number(date[1]) + ' 月 ' + Number(date[2]) + ' 日开赛' : '日期待确认';
  const status = { RUNNING: '进行中', DRAFT: '筹备中' };
  return {
    key: item.key,
    orgId: item.orgId,
    orgName: item.orgName,
    id: item.id,
    name: item.name,
    startDate: item.startDate,
    updatedAt: item.updatedAt || item.startDate,
    tab: archived ? 'archive' : item.canManageEvent ? 'manage' : 'joined',
    tone: item.group === 'live' || archived ? 'court' : 'home',
    statusLabel: status[item.status] || item.statusLabel,
    meta: venue + ' · ' + dateLabel,
    summary: Number.isInteger(item.teamCount) ? item.teamCount + ' 支球队' : item.orgName,
    roleLabel: item.roleLabel,
    action: item.canManageEvent && !archived ? '进入管理' : '查看赛事',
  };
}

function draftCard(draft) {
  return {
    key: draft.id,
    draftId: draft.id,
    name: draft.name,
    startDate: '',
    updatedAt: draft.updatedAt,
    tab: 'manage',
    tone: 'home',
    statusLabel: '个人草稿',
    meta: draft.venueName || '场地待说明',
    summary: '仅本机',
    roleLabel: '仅自己可见',
    action: '继续编辑',
  };
}

// A team entry is scoped to its organization and team. It grants access to
// the existing registration page, never the organizer's workspace.
async function readEntries(context, client) {
  const repo = registration.createRepository(context.orgId, client);
  const rows = [];
  let after = null;
  for (let page = 0; page < 10; page++) {
    const { items, nextCursor } = await repo.events(context.teamId, after);
    for (const { event, entry } of items) {
      if (!entry || ['REJECTED', 'WITHDRAWN'].includes(entry.status)) continue;
      const item = events.eventView({ id: context.orgId, name: context.organizationName }, event);
      rows.push({
        ...eventCard(item),
        key: item.key + ':' + context.teamId,
        entryId: entry.id,
        summary: entry.teamName,
        roleLabel: registration.stateLabel(entry.status),
        action: '查看报名',
      });
    }
    if (!nextCursor) return { rows, incomplete: false };
    after = nextCursor;
  }
  return { rows, incomplete: true };
}

function ordered(rows, sort) {
  return rows.slice().sort((a, b) => {
    if (sort === 1) return (a.startDate || '9999').localeCompare(b.startDate || '9999');
    if (sort === 2) return a.name.localeCompare(b.name, 'zh');
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

Page(
  privatePage({
    returnTo: 'account',
    data: {
      tabs,
      tab: 'manage',
      heading: '当前赛事',
      sorts,
      sort: 0,
      rows: [],
      total: 0,
      empty: '',
      warning: '',
      canCreate: false,
    },
    clear() {
      this._rows = [];
    },
    snapshot() {
      return { tab: this.data.tab, sort: this.data.sort };
    },
    async read(session, current, previous) {
      const client = {
        request(path) {
          if (!current()) throw { code: 'SESSION_CHANGED' };
          return api.getClient().request(path);
        },
      };
      const tab = previous?.tab || 'manage';
      const sort = previous?.sort || 0;
      const result = await events.load(client, session, 10);
      if (!current()) return;
      const rows = new Map();
      for (const section of result.sections) {
        for (const item of section.events) {
          const card = eventCard(item);
          if (card.tab === tab) rows.set(card.key, card);
        }
      }
      const warnings = [];
      if (result.failures.length) warnings.push('部分机构读取失败，请下拉刷新');
      if (result.truncated.length || session.organizations.length > result.organizations.length)
        warnings.push('仅展示前 10 个机构各 500 届以内的赛事');
      if (tab === 'manage') {
        try {
          for (const draft of drafts.list(session.user.id)) rows.set(draft.id, draftCard(draft));
        } catch {
          warnings.push('本机个人草稿读取失败，请刷新后重试');
        }
      } else {
        for (const context of session.teamContexts) {
          if (!current()) return;
          try {
            const team = await readEntries(context, client);
            for (const item of team.rows) if (item.tab === tab) rows.set(item.key, item);
            if (team.incomplete) warnings.push('仅展示每队前 1000 条报名记录');
          } catch (error) {
            if (error.status === 401 || error.code === 'SESSION_CHANGED') throw error;
            warnings.push('部分球队报名读取失败，请下拉刷新');
          }
        }
      }
      if (!current()) return;
      const { heading, empty } = tabs.find((t) => t.key === tab);
      // Keep identically named events from distinct organizers recognizable.
      const names = new Set(),
        duplicates = new Set();
      for (const item of rows.values()) {
        if (names.has(item.name)) duplicates.add(item.name);
        names.add(item.name);
      }
      for (const item of rows.values()) {
        if (duplicates.has(item.name) && item.orgName && !item.meta.startsWith(item.orgName))
          item.meta = item.orgName + ' · ' + item.meta;
      }
      this._rows = ordered(Array.from(rows.values()), sort);
      return {
        tab,
        heading,
        empty,
        sort,
        canCreate: result.organizations.some(organizing),
        rows: this._rows.slice(0, visiblePage),
        total: this._rows.length,
        warning: Array.from(new Set(warnings)).join('。'),
      };
    },
    async onPullDownRefresh() {
      try {
        await this.refresh();
      } finally {
        wx.stopPullDownRefresh();
      }
    },
    changeTab(e) {
      const tab = e.currentTarget.dataset.tab;
      if (!this.canAct() || tab === this.data.tab || !tabs.some((t) => t.key === tab)) return;
      this.setData({ tab });
      return this.refresh();
    },
    sortBy(e) {
      const sort = Number(e.detail.value);
      if (!this.canAct() || !Number.isInteger(sort) || !sorts[sort]) return;
      this._rows = ordered(this._rows, sort);
      this.setData({ sort, rows: this._rows.slice(0, visiblePage) });
    },
    more() {
      if (this.canAct())
        this.setData({ rows: this._rows.slice(0, this.data.rows.length + visiblePage) });
    },
    enter(e) {
      if (!this.canAct()) return;
      const row = this.data.rows.find((r) => r.key === e.currentTarget.dataset.key);
      if (!row) return;
      if (row.draftId) return ui.open('my-events-create', { draftId: row.draftId });
      if (row.entryId) return ui.open('entry', { orgId: row.orgId, entryId: row.entryId });
      ui.open('org-event', { orgId: row.orgId, eventId: row.id });
    },
    create() {
      if (this.canAct()) ui.open('my-events-create');
    },
    reuse() {
      if (this.canAct() && this.data.canCreate) ui.open('my-events-create', { mode: 'template' });
    },
  }),
);
