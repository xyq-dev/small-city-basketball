const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const publicResults = require('../../utils/public-results');

const TABS = ['manage', 'schedule', 'ranking', 'stats'];
const MAX_MATCH_PAGES = 10;

function shortDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value.slice(5).replace('-', '/')
    : '日期待确认';
}
function sectionError(error) {
  if (error && error.status === 403) return '当前身份无权查看这部分资料。';
  if (error && error.code === 'RESULT_SOURCE_INVALID')
    return '正式赛果来源待核对，暂不展示，避免显示不一致的结果。';
  return (error && error.message) || '这部分资料暂时无法读取。';
}
function standingRows(standings) {
  return ((standings && standings.rows) || []).map((row) => ({
    key: row.entryId || row.teamId || row.teamName,
    rankLabel: row.rank === null || row.rank === undefined ? '暂列' : String(row.rank),
    teamName: row.teamName,
    tied: !!row.tied,
    record: row.wins + '胜' + row.losses + '负',
    points: row.leaguePoints,
    diff: (row.scoreDifference > 0 ? '+' : '') + row.scoreDifference,
  }));
}
function bracketView(bracket, names) {
  if (!bracket) return null;
  const name = (id) => (id && names[id]) || null;
  return {
    progress: publicResults.progress(bracket),
    isComplete: !!bracket.isComplete,
    rounds: (bracket.rounds || []).map((round) => ({
      roundNo: round.roundNo,
      label: round.label,
      published: !!round.published,
      slots: (round.slots || []).map((slot) => ({
        key: slot.fixtureKey,
        positionNo: slot.positionNo,
        bye: slot.status === 'BYE' ? name(slot.byeEntryId) || '轮空球队' : null,
        home:
          name(slot.homeEntryId) || (slot.sourceOutcome === 'LOSER' ? '待半决赛负者' : '待晋级'),
        away:
          name(slot.awayEntryId) || (slot.sourceOutcome === 'LOSER' ? '待半决赛负者' : '待晋级'),
        statusLabel: publicResults.status(slot),
        label: slot.kind === 'THIRD_PLACE' ? '季军赛' : slot.kind === 'CHAMPIONSHIP' ? '决赛' : '',
        winnerLabel:
          slot.kind === 'THIRD_PLACE' ? '季军' : slot.kind === 'CHAMPIONSHIP' ? '冠军' : '晋级',
        winner: name(slot.winnerEntryId),
      })),
    })),
    placements: (bracket.placements || []).map((p) => ({
      key: p.entryId,
      rank: p.rank,
      teamName: p.teamName,
      tied: !!p.tied,
    })),
  };
}
function participantNames(list, names = {}) {
  for (const p of list || []) if (p && p.entryId) names[p.entryId] = p.teamName;
  return names;
}
const qualificationLabels = {
  WAITING: '组内赛果尚未全部确认',
  TIE_BREAK_REQUIRED: '组内同分资格待抽签',
  READY: '资格已具备，等待负责人明确发布',
  PUBLISHED: '当前出线资格已正式发布',
};

function scoped(data, orgId, eventId) {
  return (
    data &&
    (data.orgId === undefined || data.orgId === orgId) &&
    (data.organizationId === undefined || data.organizationId === orgId) &&
    (data.eventId === undefined || data.eventId === eventId) &&
    (!data.event ||
      (data.event.id === eventId &&
        (data.event.orgId === undefined || data.event.orgId === orgId) &&
        (data.event.organizationId === undefined || data.event.organizationId === orgId)))
  );
}
function publicKey(publication) {
  return publication &&
    publication.status === 'ACTIVE' &&
    typeof publication.publicEventId === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(publication.publicEventId)
    ? publication.publicEventId
    : '';
}
// The event response, not the role in a different event or the referring page, grants access.
function eventDesk(org, raw, manage, frozen) {
  const admin = ['ORG_OWNER', 'ORG_ADMIN'].includes(org.role);
  const manager = raw.permissions?.canManageEvent === true;
  const reviewer = !!manage?.review && (manager || raw.staffRole === 'REVIEWER');
  const role = admin ? org.role : raw.staffRole;
  const running = raw.status === 'RUNNING';
  const finished = ['COMPLETED', 'ARCHIVED'].includes(raw.status);
  const teamCount =
    Number.isSafeInteger(raw.teamCount) && raw.teamCount >= 0 ? raw.teamCount : null;
  const status =
    raw.status === 'DRAFT' ? '筹备中' : running ? '进行中' : api.eventStatus(raw.status);
  const phase = {
    DRAFT: 1,
    REGISTRATION_OPEN: 2,
    REGISTRATION_CLOSED: frozen ? 3 : 2,
    SCHEDULED: 3,
    RUNNING: 4,
    COMPLETED: 5,
    ARCHIVED: 5,
  }[raw.status];
  const steps = phase
    ? ['创建', '报名', '排赛', '比赛', '完赛'].map((label, i) => ({
        label,
        no: i + 1,
        done: i + 1 < phase || finished,
        current: i + 1 === phase && !finished,
      }))
    : [];
  let task = {
    title: '本届赛程',
    badge: status,
    description: '查看本届比赛的场地、时间与对阵。进入单场后可查看已授权的比赛记录。',
    label: '查看赛程',
    action: 'schedule',
  };
  if (running)
    task = {
      title: '比赛日工作',
      badge: status,
      description:
        teamCount === null
          ? '按本届已排场次查看记分安排、比分确认和直播状态。'
          : teamCount + ' 支球队已通过报名。按场次查看记分安排、比分确认和直播状态。',
      label: '进入比赛日',
      action: 'schedule',
    };
  else if (finished)
    task = {
      title: '本届赛果',
      badge: status,
      description: '查看本届正式积分、晋级情况和球员数据。未确认的比赛不计入正式赛果。',
      label: '查看积分与数据',
      action: 'ranking',
    };
  else if (manager && phase === 3) {
    const published = raw.status === 'SCHEDULED';
    task = {
      title: published ? '赛前核对' : '排赛与发布',
      badge: published ? status : '名单已冻结',
      description: published
        ? '本届赛程已发布。逐场核对对阵、时间与场地，确认比赛日的人员安排。'
        : '本届名单已冻结。核对分组、场地和比赛时间，检查冲突后再发布。',
      label: published ? '核对赛程' : '进入排赛',
      action: published ? 'schedule' : 'arrange',
    };
  } else if (manager && phase === 1)
    task = {
      title: '筹备赛事',
      badge: status,
      description: '核对赛事资料、报名和记分规则，准备好后在赛事设置中开放报名。',
      label: '进入赛事设置',
      action: 'setup',
    };
  else if (reviewer && phase === 2)
    task = {
      title: '球队报名',
      badge: status,
      description: manage.reviewLabel + '。请核对本届球队与参赛名单。',
      label: '查看本届报名',
      action: 'review',
    };
  return {
    running,
    steps,
    status,
    task,
    manager,
    reviewer,
    staff: admin && manager,
    role: Object.prototype.hasOwnProperty.call(events.roleNames, role)
      ? events.roleNames[role]
      : '赛事工作人员',
    teamCount,
  };
}

const privateDefaults = {
  event: null,
  unavailable: false,
  matches: [],
  matchesTruncated: false,
  scheduleError: '',
  ranking: null,
  rankingError: '',
  stats: null,
  statsError: '',
  publicEventId: '',
  manage: null,
  lifecycleAction: '',
  lifecycleReason: '',
  notice: '',
  managementToolsOpen: false,
  desk: null,
  plan: null,
  matchGuide: '',
};
const lifecycleCommands = {
  COMPLETE: { label: '确认本届完赛', note: '完赛后不再接受记分，当前公开观赛链接失效。' },
  ARCHIVE: { label: '归档为历史赛事', note: '归档不删除记录，赛果与数据保留。' },
  REOPEN: {
    label: '重新开放本届',
    note: '重新开放后公开/历史观赛链接失效；已确认的单场赛果不变。',
  },
};

Page({
  data: { tab: 'manage', loading: false, error: '', ...privateDefaults },
  onLoad(query) {
    this._alive = true;
    this._load = (this._load || 0) + 1;
    this.orgId = this.eventId = '';
    this.setData({ ...privateDefaults, tab: 'manage', loading: false, error: '' });
    try {
      this.orgId = api.uuid(query.orgId);
      this.eventId = api.uuid(query.eventId);
    } catch {
      this.setData({ error: '赛事入口无效，请从赛事列表重新进入。', unavailable: true });
      return;
    }
    if (TABS.includes(query.tab)) this.setData({ tab: query.tab });
    this.load();
  },
  onShow() {
    // onLoad already started the first read; returning to the page re-verifies identity.
    if (this._shown) this.load();
    this._shown = true;
  },
  onHide() {
    this.clearView();
  },
  clearView() {
    this._load = (this._load || 0) + 1;
    this._eventVersion = null;
    ui.close(this);
    this.setData({ ...privateDefaults, loading: false, error: '' });
  },
  onUnload() {
    this._alive = false;
    this._load = (this._load || 0) + 1;
    ui.close(this);
  },
  // Called through ui.begin's session subscription on 401, logout or account switch.
  onSessionReset() {
    this._load = (this._load || 0) + 1;
    this.setData({
      ...privateDefaults,
      loading: false,
      error: '登录身份已变化，已清除上一身份的赛事资料，请重新读取。',
    });
  },
  base() {
    return '/v1/orgs/' + this.orgId + '/events/' + this.eventId;
  },
  async load() {
    if (!this.orgId || !this.eventId || this.data.loading || !this._alive) return;
    const client = api.getClient();
    const load = (this._load = (this._load || 0) + 1);
    const current = () => this._alive && load === this._load;
    if (!client.hasSession()) {
      this.setData({
        ...privateDefaults,
        loading: false,
        unavailable: true,
        error: '请先登录后查看机构赛事。',
      });
      return;
    }
    this._eventVersion = null;
    this.setData({ ...privateDefaults, loading: true, error: '' });
    let session;
    try {
      session = await events.session(client);
    } catch (error) {
      if (current())
        this.setData({
          ...privateDefaults,
          loading: false,
          unavailable: error.status === 401,
          error: error.status === 401 ? '请先登录后查看机构赛事。' : ui.message(error),
        });
      return;
    }
    if (!current()) return;
    const org = session.organizations.find(
      (item) =>
        item &&
        item.id === this.orgId &&
        Object.prototype.hasOwnProperty.call(events.roleNames, item.role),
    );
    const token = ui.begin(this);
    const live = () => ui.live(this, token) && current();
    let raw;
    try {
      if (!org) throw { status: 403 };
      raw = (await client.request(this.base())).data;
      if (
        !scoped(raw, this.orgId, this.eventId) ||
        raw.id !== this.eventId ||
        typeof raw.name !== 'string' ||
        !events.statusGroups.some((group) => group.statuses.includes(raw.status))
      ) {
        throw { message: '赛事资料不匹配，请重新读取。' };
      }
    } catch (error) {
      if (!live()) return;
      const hidden = error.status === 401 || error.status === 403 || error.status === 404;
      this.setData({
        ...(hidden ? privateDefaults : {}),
        loading: false,
        unavailable: hidden,
        error:
          error.status === 401
            ? '请先登录后查看机构赛事。'
            : error.status === 403 || error.status === 404
              ? '该赛事不存在或当前身份无权查看。'
              : sectionError(error),
      });
      return;
    }
    if (!live()) return;
    const event = {
      id: raw.id,
      name: raw.name,
      format: raw.format,
      status: raw.status,
      statusLabel: api.eventStatus(raw.status),
      formatLabel: api.eventFormat(raw.format),
      dateLabel: shortDate(raw.startDate) + '–' + shortDate(raw.endDate),
      venueName: raw.venueName || '场地待说明',
    };
    this._eventVersion = raw.version;
    const details = {};
    const [schedule, ranking, stats, manage, plan] = await Promise.all([
      this.readSchedule(client, live),
      this.readRanking(client, event.format),
      this.readStats(client),
      this.readManage(client, details),
      raw.permissions?.canManageEvent === true ? this.readPlan(client, raw) : null,
    ]);
    if (!live()) return;
    this.setData({
      loading: false,
      unavailable: false,
      event,
      desk: eventDesk(org, raw, manage, details.frozen),
      plan,
      matches: schedule.matches,
      matchesTruncated: schedule.truncated,
      scheduleError: schedule.error,
      ranking: ranking.value,
      rankingError: ranking.error,
      publicEventId: ranking.publicEventId,
      stats: stats.value,
      statsError: stats.error,
      manage,
    });
  },
  // Management entries appear only where the server grants the matching read; every
  // command is re-authorized server-side, so a hidden 403 here never widens anything.
  async readPlan(client, raw) {
    try {
      const { data } = await client.request(this.base() + '/organizer');
      if (
        !scoped(data, this.orgId, this.eventId) ||
        data.event?.id !== raw.id ||
        data.event.version !== raw.version ||
        !Array.isArray(data.checks) ||
        !Array.isArray(data.teams)
      )
        return null;
      const passed = (key) => data.checks.some((c) => c.key === key && c.passed);
      const count = data.teams.length;
      const announced = !!data.scheduleNotice && !data.published;
      const early = !data.revisionId && !data.published && !!(announced || data.canPublishNotice);
      const done = [
        passed('info'),
        passed('teams') || data.canImportSchedule || early,
        passed('schedule') || (early && announced),
        data.published,
      ];
      const current = done.findIndex((v) => !v);
      const steps = [
        '赛事资料',
        '录入球队',
        early ? '公开赛程' : '编排赛程',
        early ? '补齐名单' : '发布赛事',
      ].map((label, i) => ({
        label,
        done: done[i],
        current: i === current,
      }));
      const task = data.published
        ? 'day'
        : data.revisionId
          ? 'check'
          : data.canImportSchedule || early
            ? 'import'
            : raw.status === 'REGISTRATION_OPEN' && data.canImportTeams === true
              ? 'teams'
              : 'setup';
      return {
        steps,
        task,
        count,
        groupCount: data.groupCount,
        matchCount:
          early && announced
            ? data.scheduleNotice.rows.length + data.scheduleNotice.slots.length
            : data.matchCount,
        announced,
        steward:
          raw.format === 'GROUP_KNOCKOUT' &&
          !data.revisionId &&
          !data.published &&
          !!(announced || data.canImportTeams || data.canPublishNotice),
        early,
        region: data.organizer?.region || raw.venueName || '场馆待定',
        liveCover: data.organizer?.cover === 'live',
        published: data.published,
        label: {
          day: '比赛日工作台',
          check: '发布前检查',
          import: announced
            ? data.canImportSchedule
              ? '沿用公开赛程'
              : '管理公开赛程'
            : '导入赛程表',
          teams: '批量导入球队',
          setup: '设置报名规则',
        }[task],
        description: {
          day: '查看今日比赛、现场记分和赛后战报',
          check: '核对赛事资料与赛程，选择公开范围',
          import: early
            ? announced
              ? data.canImportSchedule
                ? '名单已冻结，复查后发布正式赛程'
                : '已公开赛程，资格审核完成前不能记分'
              : '可先公开赛程，稍后补齐球员名单'
            : '上传 Excel 赛程表，智能识别并检查冲突',
          teams: '从微信选择球队名单，创建报名草稿',
          setup: '开放报名、审核球队，冻结名单后编排赛程',
        }[task],
      };
    } catch {
      // An older API still serves the original, permission-scoped workspace.
      return null;
    }
  },
  organizer(e) {
    if (!this.canManage() || !this.data.plan) return;
    const page = e.currentTarget.dataset.page || this.data.plan.task;
    if (page === 'day' && this.data.plan.early) return;
    if (page === 'solo' && !this.data.plan.published && !this.data.plan.announced) return;
    if (page === 'steward' && this.data.plan.steward)
      return ui.open('organizer-import', {
        orgId: this.orgId,
        eventId: this.eventId,
        steward: '1',
      });
    if (page === 'setup') return this.openSetup();
    if (page === 'audience' && this.data.publicEventId) return this.openPublic();
    if (['teams', 'import', 'check', 'day', 'audience', 'solo'].includes(page)) {
      const context = { orgId: this.orgId, eventId: this.eventId };
      if (page === 'audience') ui.open('organizer-check', { ...context, preview: '1' });
      else ui.open('organizer-' + page, context);
    }
  },
  async readManage(client, details = {}) {
    const quiet = (p) =>
      p.then((r) => (scoped(r.data, this.orgId, this.eventId) ? r.data : null)).catch(() => null);
    const [lifecycle, registration, seasonGrants] = await Promise.all([
      quiet(client.request(this.base() + '/lifecycle')),
      quiet(client.request(this.base() + '/registration')),
      quiet(client.request(this.base() + '/season-data-grants')),
    ]);
    if (!lifecycle && !registration && !seasonGrants) return null;
    details.frozen = !!registration?.freeze;
    const c = (lifecycle && lifecycle.capabilities) || {};
    const completion = lifecycle && lifecycle.completion;
    return {
      review: !!registration?.counts,
      seasonGrants: !!seasonGrants,
      reviewLabel: registration?.counts
        ? '已提交 ' +
          registration.counts.SUBMITTED +
          ' · 已通过 ' +
          registration.counts.APPROVED +
          (registration.freeze ? ' · 名单已冻结' : '')
        : '',
      progress: completion ? publicResults.progress(completion) : '',
      ready: !!(completion && completion.ready),
      blockers: Array.isArray(completion?.blockers) ? completion.blockers.slice(0, 5) : [],
      actions: ['COMPLETE', 'ARCHIVE', 'REOPEN']
        .filter((t) => c['can' + t.charAt(0) + t.slice(1).toLowerCase()])
        .map((t) => ({ type: t, label: lifecycleCommands[t].label })),
    };
  },
  back() {
    if (this.data.loading) return;
    if (this.data.desk && (this.data.tab !== 'manage' || this.data.managementToolsOpen)) {
      this.backToDesk();
      return;
    }
    wx.navigateBack({ delta: 1, fail: () => wx.redirectTo({ url: '/pages/my-events/index' }) });
  },
  switchEvents() {
    if (this.data.loading) return;
    this.clearView();
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    const failure = () => this.load();
    if (pages[pages.length - 2]?.route === 'pages/my-events/index')
      wx.navigateBack({ delta: 1, fail: failure });
    else wx.redirectTo({ url: '/pages/my-events/index', fail: failure });
  },
  primaryAction() {
    if (!this.data.desk || this.data.loading) return;
    const action = this.data.desk.task.action;
    if (action === 'setup') this.openSetup();
    else if (action === 'review') this.openReview();
    else if (action === 'arrange') this.openSchedule();
    else this.showTab(action);
  },
  backToDesk() {
    if (!this.data.loading)
      this.setData({ tab: 'manage', managementToolsOpen: false, matchGuide: '' });
  },
  canManage() {
    return !this.data.loading && (this.data.desk ? this.data.desk.manager : !!this.data.manage);
  },
  openMatch(e) {
    const id = e.currentTarget.dataset.id;
    if (!this.data.loading && id && this.data.matches.some((m) => m.id === id))
      ui.open('org-match', { orgId: this.orgId, matchId: id });
  },
  openReview() {
    if (
      !this.data.loading &&
      this.data.manage?.review &&
      (!this.data.desk || this.data.desk.reviewer)
    )
      ui.open('entry-review', { orgId: this.orgId, eventId: this.eventId });
  },
  openFeature(e) {
    const key = e.currentTarget.dataset.page;
    if (this.data.loading) return;
    if (
      (this.canManage() || (key === 'youth-review' && this.data.desk?.reviewer)) &&
      [
        'recruitment',
        'poster',
        'staff-configuration',
        'match-exceptions',
        'youth-review',
        'trade-manage',
      ].includes(key)
    ) {
      const context = { orgId: this.orgId, eventId: this.eventId };
      // Trade uses eventId as a preset, but the workspace reads the entire organization.
      if (['staff-configuration', 'trade-manage'].includes(key) && !this.data.desk?.staff) return;
      if (key === 'staff-configuration') context.scope = 'event';
      ui.open(key, context);
    }
  },
  openSetup() {
    if (this.canManage()) ui.open('event-setup', { orgId: this.orgId, eventId: this.eventId });
  },
  openSchedule() {
    if (this.canManage()) ui.open('schedule', { orgId: this.orgId, eventId: this.eventId });
  },
  toggleManagementTools() {
    if (!this.data.loading && (this.data.manage || this.data.desk))
      this.setData({ managementToolsOpen: !this.data.managementToolsOpen });
  },
  openBracket() {
    if (this.canManage()) ui.open('bracket', { orgId: this.orgId, eventId: this.eventId });
  },
  openTasks() {
    if (!this.data.loading && this.data.event)
      ui.open('scoring-tasks', { orgId: this.orgId, eventId: this.eventId });
  },
  openSeasonGrants() {
    if (!this.data.loading && this.data.manage && this.data.manage.seasonGrants)
      ui.open('season-grants', { orgId: this.orgId, eventId: this.eventId });
  },
  chooseLifecycle(e) {
    const type = e.currentTarget.dataset.type;
    if (lifecycleCommands[type])
      this.setData({
        lifecycleAction: this.data.lifecycleAction === type ? '' : type,
        lifecycleReason: '',
      });
  },
  lifecycleInput(e) {
    this.setData({ lifecycleReason: String(e.detail.value || '').slice(0, 500) });
  },
  async runLifecycle() {
    const type = this.data.lifecycleAction;
    const command = lifecycleCommands[type];
    const reason = this.data.lifecycleReason.trim();
    if (!command || this.data.loading) return;
    if (reason.length < 4) {
      this.setData({ error: '请填写至少4个字的原因。' });
      return;
    }
    const version = this._eventVersion;
    const op = await ui.confirmOp(this, command.label, command.note);
    if (
      !op ||
      this.data.loading ||
      this._eventVersion !== version ||
      this.data.lifecycleAction !== type ||
      !this.data.manage ||
      !this.data.manage.actions.some((a) => a.type === type)
    )
      return;
    const token = ui.hold(this);
    if (!op.valid() || !ui.held(this, token)) return;
    this.setData({ loading: true, error: '', notice: '' });
    try {
      await api.getClient().request(this.base() + '/lifecycle-commands', 'POST', {
        type,
        expectedEventVersion: version,
        reason,
      });
      if (!ui.held(this, token)) return;
      this.setData({ loading: false, lifecycleAction: '', notice: command.label + '已完成。' });
    } catch (error) {
      if (!ui.held(this, token)) return;
      this.setData({
        loading: false,
        error:
          error && error.code === 'VERSION_CONFLICT'
            ? '赛事已被更新，已重新读取，请核对后再操作。'
            : ui.message(error),
      });
    }
    const { notice, error } = this.data;
    const reload = this.load();
    const read = this._load;
    await reload;
    if (this._alive && this._load === read && this.data.event)
      this.setData({ notice, error, managementToolsOpen: true });
  },
  async readSchedule(client, live = () => true) {
    try {
      let cursor = null,
        rows = [];
      for (let page = 0; page < MAX_MATCH_PAGES; page++) {
        const response = await client.request(
          this.base() +
            '/matches?limit=100' +
            (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
        );
        if (
          !live() ||
          !Array.isArray(response.data) ||
          response.data.some((m) => !scoped(m, this.orgId, this.eventId))
        )
          throw { message: '赛程资料格式无效' };
        rows = rows.concat(response.data);
        cursor = response.meta.nextCursor;
        if (!cursor) break;
      }
      return {
        truncated: !!cursor,
        error: '',
        matches: rows.map((m) => ({
          id: m.id,
          roundLabel: '第' + m.roundNo + '轮',
          timeLabel: ui.localTime(m.startsAt),
          courtName: m.courtName || '场地待定',
          home: (m.home && m.home.teamName) || '待定',
          away: (m.away && m.away.teamName) || '待定',
          status: m.status,
          statusLabel: publicResults.status(m),
        })),
      };
    } catch (error) {
      return { matches: [], truncated: false, error: sectionError(error) };
    }
  },
  async readRanking(client, format) {
    try {
      const read = async (path) => {
        const data = (await client.request(this.base() + path)).data;
        if (!scoped(data, this.orgId, this.eventId)) throw { message: '积分资料与本届赛事不匹配' };
        return data;
      };
      if (format === 'SINGLE_ELIMINATION' || format === 'GROUP_KNOCKOUT') {
        const [data, standings] = await Promise.all([
          read(format === 'SINGLE_ELIMINATION' ? '/knockout' : '/groups'),
          read('/standings').catch(() => null),
        ]);
        const publicEventId = publicKey(standings?.publication);
        if (format === 'SINGLE_ELIMINATION')
          return {
            publicEventId,
            error: '',
            value: {
              kind: 'bracket',
              bracket: bracketView(data.bracket, participantNames(data.participants)),
            },
          };
        const competition = data.competition;
        const groups = (competition && competition.groups) || [];
        const names = {};
        for (const g of groups) participantNames(g.participants, names);
        return {
          publicEventId,
          error: '',
          value: {
            kind: 'groups',
            qualificationLabel:
              (competition && qualificationLabels[competition.qualification.status]) || '',
            groups: groups.map((g) => ({
              key: g.groupKey,
              label: g.label,
              progress: publicResults.progress(g.standings),
              tieBreakRequired: (g.unresolvedTieEntryIds || []).length > 0,
              rows: standingRows(g.standings),
            })),
            bracket: bracketView(competition && competition.bracket, names),
          },
        };
      }
      const data = await read('/standings');
      const standings = data.standings;
      const publication = data.publication;
      return {
        error: '',
        publicEventId: publicKey(publication),
        value: {
          kind: 'standings',
          modeLabel: !standings
            ? ''
            : standings.mode === 'PUBLISHED'
              ? '正式积分 · 依据有效记分确认和独立行政裁定'
              : '积分规则尚未锁定 · 草稿预览',
          progress: standings ? publicResults.progress(standings) : '',
          rows: standingRows(standings),
        },
      };
    } catch (error) {
      return { value: null, publicEventId: '', error: sectionError(error) };
    }
  },
  async readStats(client) {
    try {
      const data = (await client.request(this.base() + '/player-statistics')).data;
      if (!scoped(data, this.orgId, this.eventId)) throw { message: '球员数据与本届赛事不匹配' };
      const summary = data.summary;
      if (!summary) return { error: '', value: { empty: true, rows: [], teams: [] } };
      return {
        error: '',
        value: {
          empty: false,
          progress:
            '已纳入 ' +
            summary.includedMatchCount +
            ' / ' +
            (summary.recordableMatchCount ?? summary.totalMatchCount) +
            ' 场',
          coverageLabel: summary.coverageComplete
            ? '全部可记分比赛均已逐人采集并确认'
            : '部分比赛仅记录球队比分或尚待确认，个人数据不完整',
          administrativeLabel:
            summary.excludedAdministrativeMatchCount > 0
              ? '行政裁定排除 ' +
                summary.excludedAdministrativeMatchCount +
                ' 场，不计个人出场或技术数据'
              : '',
          attributionLabel: summary.attributionComplete ? '' : '存在未归属到个人的得分或犯规',
          pendingLabel:
            summary.pendingMatchCount > 0 ? summary.pendingMatchCount + ' 场待确认，未纳入' : '',
          rows: summary.rows.slice(0, 50).map((row) => ({
            key: row.entryId + ':' + row.memberId,
            rankLabel: (row.tied ? '并列' : '') + row.rank,
            name: row.name,
            jerseyNo: row.jerseyNo,
            teamName: row.teamName,
            score: row.score,
            fouls: row.fouls,
            samples: row.rosterSampleMatchCount,
          })),
          truncated: summary.rows.length > 50,
          teams: summary.teams.map((t) => ({
            key: t.entryId,
            teamName: t.teamName,
            unassignedScore: t.unassignedScore,
            unassignedFouls: t.unassignedFouls,
          })),
        },
      };
    } catch (error) {
      return { value: null, error: sectionError(error) };
    }
  },
  tab(e) {
    this.showTab(e.currentTarget.dataset.tab, e.currentTarget.dataset.guide);
  },
  showTab(tab, guide) {
    if (TABS.includes(tab) && !this.data.loading && this.data.event) {
      const matchGuide =
        guide === 'live'
          ? '选择比赛后，按单场授权进入直播工作台。'
          : guide === 'media'
            ? '选择比赛后，按单场授权查看比赛媒体。'
            : '';
      this.setData({ tab, matchGuide });
    }
  },
  openPublic() {
    if (
      !this.data.loading &&
      this.data.event &&
      /^[A-Za-z0-9_-]{43}$/.test(this.data.publicEventId)
    )
      ui.open('event', { event: this.data.publicEventId });
  },
  events() {
    this.switchEvents();
  },
  login() {
    ui.login('/pages/watch/index');
  },
});
