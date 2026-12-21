const api = require('../../utils/api');
const ui = require('../../utils/ui');
const roster = require('../../utils/roster03');
const blank = {
  board: null,
  ready: false,
  outcome: '',
  nextStep: null,
  people: [],
  panel: '',
  notice: '',
  error: '',
  busy: false,
  sharePath: '',
  inviteToken: '',
  rejectReason: '',
  maxUses: '12',
  hours: '168',
  onlyWaiting: false,
  all: false,
  selected: null,
  fields: {},
  choice: [],
  legacy: false,
  done: 0,
  verified: 0,
  total: 0,
  missing: 0,
  unverified: 0,
  waiting: 0,
  pendingCount: 0,
  sheetReady: false,
  lock: false,
  submitted: false,
  deadline: '',
  legacyCount: 0,
  duplicate: false,
};
function headerFields(sheet = {}) {
  const colors = (sheet.jersey_colors || '').split('/');
  return {
    unitName: sheet.unit_name || '',
    leaderName: sheet.leader_name || '',
    leaderPhone: sheet.leader_phone || '',
    coachName: sheet.coach_name || '',
    assistantName: sheet.assistant_name || '',
    liaisonName: sheet.liaison_name || '',
    liaisonPhone: sheet.liaison_phone || '',
    light: (colors[0] || '').trim(),
    dark: (colors[1] || '').trim(),
  };
}
function ready(f, legacy) {
  return Boolean(
    f.unitName &&
    f.leaderName &&
    f.coachName &&
    f.liaisonName &&
    (legacy ||
      (f.leaderPhone && f.liaisonPhone && f.light && f.dark && f.light.trim() !== f.dark.trim())),
  );
}
function toMember(app) {
  return {
    name: app.display_name || '待确认',
    initial: (app.display_name || '待').slice(0, 1),
    id: app.id,
    applicationId: app.id,
    ready: false,
    label: '待本人确认资料和照片',
  };
}
function nextStep(view) {
  if (view.lock || view.submitted) return null;
  if (view.deadlinePassed && (!view.total || view.missing || view.pendingCount))
    return {
      panel: 'audit',
      title: '球员填报已截止',
      hint: '请核对已提交的名单和待处理申请',
      action: '核对名单',
    };
  if (!view.sheetReady)
    return {
      panel: 'fields',
      title: '核对参赛单位',
      hint: '填写领队、教练和球队资料',
      action: '确认球队资料',
    };
  if (view.pendingCount)
    return {
      panel: 'applications',
      title: '有 ' + view.pendingCount + ' 份入队申请',
      hint: '通过后球员可确认本届资料',
      action: '审核入队申请',
    };
  if (!view.total)
    return {
      panel: 'invite',
      title: '邀请球员参加本届比赛',
      hint: '球员本人确认资料和照片后才可报名',
      action: '邀请队员填报',
    };
  const index = view.people.findIndex((p) => p.received && (!p.confirmed || !p.ready));
  if (index >= 0) {
    const p = view.people[index];
    return {
      panel: 'member',
      index,
      title: p.name + (p.ready ? ' · 待核定类别' : ' · 待补齐资料'),
      hint: p.ready
        ? p.jersey + ' 号 · ' + p.position
        : view.deadlinePassed
          ? '报名已截止，请处理未完整的资料。'
          : '退回后由球员本人补齐',
      action: p.ready ? '核定球员类别' : '核对球员资料',
    };
  }
  if (view.missing) {
    const waiting = view.people.findIndex((p) => !p.ready);
    return {
      panel: 'invite',
      index: waiting,
      title: view.people[waiting].name + ' · 待本人确认',
      hint: '还有 ' + view.missing + ' 人未完成填报',
      action: '提醒球员补交资料',
    };
  }
  return {
    panel: 'audit',
    title: view.duplicate ? '有重复的球衣号码' : '本届资料已齐',
    hint: view.duplicate ? '退回相关球员修改后，再核对名单' : '核对后提交给主办方审核',
    action: view.duplicate ? '核对名单' : '核对并提交名单',
  };
}
function boardView(board) {
  const entries = board.entries || [];
  const apps = board.applications || [];
  const previous = board.previousPlayers || [];
  const submitted = entries.filter((e) => ['SUBMITTED', 'LOCKED'].includes(e.status));
  const legacyCount = submitted.filter((e) => !e.has_details).length;
  const legacy = board.legacyAllowed === true && submitted.every((e) => !e.has_details);
  const list = entries.map((a) => {
    const p = roster.entryInfo(a);
    const received = ['SUBMITTED', 'LOCKED'].includes(a.status);
    return {
      ...p,
      masked: a.identity_masked || '',
      age: a.age || '',
      applicationId:
        apps.find((app) => app.id === a.application_id && app.status === 'APPROVED')?.id || '',
      ready: p.ready || (legacy && received),
      received,
      legacy: !a.has_details,
      label: received && !a.has_details ? '普通名册，未补全制表资料' : p.label,
    };
  });
  const pending = apps
    .filter((a) => a.status === 'APPROVED' && !entries.some((e) => e.application_id === a.id))
    .map(toMember);
  for (const p of previous.filter((p) => p.selected)) {
    pending.push({
      ...toMember({ display_name: p.displayName, id: p.entryId }),
      applicationId: '',
      label: '上届队员，待申请本届',
    });
  }
  const people = [...pending, ...list.filter((p) => !p.ready), ...list.filter((p) => p.ready)];
  const total = people.length;
  const done = list.filter((p) => p.ready).length;
  const fields = { ...headerFields(board.sheet || {}), deadline: board.deadline || '' };
  const numbers = list.filter((p) => p.received).map((p) => p.jersey);
  const view = {
    ready: roster.canExportWord(board, people),
    people,
    total,
    done,
    verified: list.filter((p) => p.ready && p.confirmed).length,
    missing: total - done,
    waiting: pending.length,
    unverified: list.filter((p) => p.received && !p.confirmed).length,
    pendingCount: apps.filter((a) => a.status === 'PENDING').length,
    duplicate: new Set(numbers).size !== numbers.length,
    deadline: roster.dateText(board.deadline),
    deadlinePassed: board.deadlinePassed === true,
    legacy,
    legacyCount,
    lock: board.sheet?.status === 'LOCKED',
    submitted: board.sheet?.status === 'SUBMITTED',
    sheetReady: ready(fields, legacy),
    fields,
    choice: previous.filter((p) => p.selected).map((p) => p.entryId),
  };
  return { ...view, nextStep: nextStep(view) };
}

Page({
  data: { ...blank, orgId: '', teamId: '', events: [], eventIndex: 0 },
  onLoad(q) {
    this._closed = false;
    // An omitted event may default once. An explicit, removed or empty choice never may.
    this._chosen = Object.prototype.hasOwnProperty.call(q, 'eventId') ? q.eventId || '' : null;
    roster.bindSession(this, api.getClient(), () => {
      this.setData({ ...blank, events: [], error: '登录身份已变化，请重新进入球队。' });
    });
    this.setData({ orgId: q.orgId || '', teamId: q.teamId || '' });
  },
  onUnload() {
    this._closed = true;
    roster.release(this);
  },
  async onShow() {
    if (this.data.busy || this._closed) return;
    if (!this.data.orgId || !this.data.teamId) {
      this.setData({ error: '请从我的球队进入本届工作台。' });
      return;
    }
    if (this.data.panel) return;
    roster.dispose(this);
    const revision = this._rosterRevision;
    this.setData({ ...blank, busy: true, events: [], eventIndex: 0 });
    try {
      const path =
        '/v1/orgs/' + this.data.orgId + '/teams/' + this.data.teamId + '/registration-events';
      const events = new Map();
      const visited = new Set();
      let cursor = '';
      do {
        const response = await api
          .getClient()
          .request(path + (cursor ? '?limit=100&cursor=' + encodeURIComponent(cursor) : ''));
        if (revision !== this._rosterRevision) return;
        for (const item of roster.payload(response)) {
          const event = item.event;
          if (!event?.id || event.status === 'CANCELLED' || item.entry?.status === 'WITHDRAWN')
            continue;
          events.set(event.id, { id: event.id, name: event.name || '赛事' });
        }
        if (this._chosen === null ? events.size > 0 : events.has(this._chosen)) break;
        cursor = response.meta?.nextCursor;
        if (cursor) {
          if (
            typeof cursor !== 'string' ||
            !/^[A-Za-z0-9_-]{1,2048}$/.test(cursor) ||
            visited.has(cursor)
          )
            throw new Error('赛事列表分页异常，请重新读取。');
          visited.add(cursor);
        }
      } while (cursor);
      const options = Array.from(events.values());
      const eventIndex =
        this._chosen === null ? 0 : options.findIndex((e) => e.id === this._chosen);
      if (eventIndex < 0) throw new Error('本届赛事已不可用或无权访问，请返回球队重新选择赛事。');
      if (options.length) this._chosen = options[eventIndex].id;
      this.setData({ ...blank, events: options, eventIndex });
      if (options.length) await this.load();
    } catch (e) {
      if (revision === this._rosterRevision)
        this.setData({ ...blank, events: [], error: ui.message(e) });
    }
  },
  eventId() {
    return this.data.events[this.data.eventIndex]?.id || '';
  },
  path() {
    return (
      '/v1/orgs/' + this.data.orgId + '/teams/' + this.data.teamId + '/events/' + this.eventId()
    );
  },
  pickEvent(e) {
    const value = e.detail.value;
    if (this._closed || !/^\d+$/.test(String(value))) return false;
    const eventIndex = Number(value);
    const selection = this.data.events[eventIndex];
    if (!selection) return false;
    this._chosen = selection.id;
    roster.dispose(this);
    this.setData({ ...blank, eventIndex });
    return true;
  },
  changeEvent(e) {
    if (this.pickEvent(e)) return this.load();
  },
  input(e) {
    const key = e.currentTarget.dataset.key;
    if (!this.data.busy) this.setData({ [key]: e.detail.value });
  },
  async load() {
    if (this._closed) return;
    if (!this.eventId()) {
      this.setData({ error: '请先选择本届赛事。' });
      return;
    }
    roster.dispose(this);
    const revision = this._rosterRevision;
    this.setData({ busy: true, error: '' });
    try {
      const response = roster.payload(await api.getClient().request(this.path() + '/roster'));
      if (revision !== this._rosterRevision) return;
      const entries = response.entries || [];
      const board = { ...response, entries: entries.map(({ thumbnail, ...item }) => item) };
      const view = boardView(board);
      this.setData({ board, ...view, busy: false, selected: null, onlyWaiting: false });
      await roster.loadPhotos(this, entries, view.people, 'people');
    } catch (e) {
      if (revision === this._rosterRevision) this.setData({ ...blank, error: ui.message(e) });
    }
  },
  async run(path, body, notice, invitation = false) {
    if (
      this.data.busy ||
      this._closed ||
      !this.eventId() ||
      !this.data.board ||
      this.data.board.role === 'PLAYER' ||
      this.data.lock ||
      this.data.submitted
    )
      return;
    const revision = this._rosterRevision;
    this.setData({ busy: true, error: '', notice: '' });
    try {
      const result = roster.payload(
        await api.getClient().request(this.path() + path, 'POST', body),
      );
      if (revision !== this._rosterRevision) return;
      if (invitation) {
        const token = result.token;
        if (!token) throw new Error('邀请入口无效，请重试。');
        this.setData({
          inviteToken: token,
          sharePath: '/pages/roster-apply/index?token=' + encodeURIComponent(token),
        });
      }
      this.setData({
        panel: path.startsWith('/roster-invites') ? 'invite' : '',
        notice,
        busy: false,
        rejectReason: '',
        all: false,
      });
      await this.load();
    } catch (e) {
      if (revision === this._rosterRevision) this.setData({ busy: false, error: ui.message(e) });
    }
  },
  show(e) {
    if (this.data.busy || !this.data.board || this._closed) return;
    const panel = e.currentTarget.dataset.panel;
    const selected = this.data.people[e.currentTarget.dataset.index] || null;
    const board = this.data.board;
    const patch = panel === 'fields' || panel === 'candidates' ? boardView(board) : null;
    this.setData({
      panel,
      error: '',
      notice: '',
      selected,
      fields: patch?.fields || this.data.fields,
      choice: patch?.choice || this.data.choice,
    });
  },
  closePanel() {
    if (this.data.busy || !this.data.board || this._closed) return;
    if (this.data.panel === 'bundle') {
      roster.forgetWord(this);
      this.setData({ notice: '', outcome: '' });
    }
    this.setData({
      panel: '',
      selected: null,
      error: '',
      fields: boardView(this.data.board).fields,
    });
  },
  issue() {
    this.setData({ sharePath: '', inviteToken: '' });
    return this.run(
      '/roster-invites',
      { maxUses: Number(this.data.maxUses), expiresInHours: Number(this.data.hours) },
      '已生成本届邀请。请发给本队球员。',
      true,
    );
  },
  revoke(e) {
    this.setData({ sharePath: '', inviteToken: '' });
    return this.run(
      '/roster-invites/' + e.currentTarget.dataset.id + '/revoke',
      {},
      '邀请已停用。',
    );
  },
  replaceInvite(e) {
    this.setData({ sharePath: '', inviteToken: '' });
    return this.run(
      '/roster-invites',
      {
        maxUses: Number(this.data.maxUses),
        expiresInHours: Number(this.data.hours),
        revokeInviteId: e.currentTarget.dataset.id,
      },
      '旧邀请已停用，请分享新入口。',
      true,
    );
  },
  copyInvite() {
    if (this.data.sharePath && typeof wx.setClipboardData === 'function')
      wx.setClipboardData({ data: this.data.sharePath });
  },
  onShareAppMessage() {
    return this.data.sharePath
      ? {
          title: '本届入队申请',
          path: this.data.sharePath,
          imageUrl: '/assets/approved-ui/icon-basketball-orange.png',
        }
      : {
          title: '小城市篮球',
          path: '/pages/home/index',
          imageUrl: '/assets/approved-ui/icon-basketball-orange.png',
        };
  },
  review(e) {
    const { id, decision, version } = e.currentTarget.dataset;
    if (!['APPROVED', 'REJECTED'].includes(decision))
      return this.setData({ error: '请选择通过或拒绝。' });
    const reason = decision === 'APPROVED' ? '领队确认是本队球员' : this.data.rejectReason.trim();
    if (reason.length < 2) return this.setData({ error: '拒绝时请填写原因。' });
    return this.run(
      '/roster-applications/' + id + '/review',
      { decision, reason, expectedVersion: Number(version) },
      decision === 'APPROVED' ? '已通过，球员可以填写本人资料。' : '已拒绝，并记下原因。',
    );
  },
  confirm(e) {
    const { kind, id } = e.currentTarget.dataset;
    if (!['REGULAR', 'FOREIGN'].includes(kind)) return;
    return this.run(
      '/roster-entries/' + id + '/kind',
      { kind, reason: kind === 'FOREIGN' ? '领队核定为本届外援' : '领队核定为本队球员' },
      kind === 'FOREIGN' ? '已核定外聘球员。' : '已核定本土球员。',
    );
  },
  async withdraw() {
    const member = this.data.selected;
    const revision = this._rosterRevision;
    if (
      !member?.applicationId ||
      member.received ||
      this.data.panel !== 'invite' ||
      this.data.lock ||
      this.data.submitted
    )
      return;
    if (
      (await ui.confirm(
        '移出本届',
        '确认移出' +
          member.name +
          (this.data.board?.deadlinePassed
            ? '？填报已截止，本届无法再申请。'
            : '？再次参赛需要重新申请，不影响其他赛事和个人档案。'),
      )) &&
      revision === this._rosterRevision &&
      this.data.selected === member
    ) {
      return this.run(
        '/roster-applications/' + member.applicationId + '/withdraw',
        {},
        '已将球员移出本届。',
      );
    }
  },
  async returnMember() {
    const member = this.data.selected;
    const revision = this._rosterRevision;
    if (!member?.received || this.data.lock || this.data.submitted) return;
    const closed = this.data.board?.deadlinePassed;
    if (closed && !member.legacy) return;
    if (
      (await ui.confirm(
        closed ? '退回未完整的旧名册资料' : '退回给本人修改',
        closed
          ? '报名已截止，' +
              member.name +
              '退回后不能重交。确认后还需将其移出本届，才能提交完整名单。'
          : '确认退回' + member.name + '的本届资料？对方需要重新提交后才可制表。',
      )) &&
      revision === this._rosterRevision &&
      this.data.selected === member
    ) {
      return this.run(
        '/roster-entries/' + member.id + '/return',
        {},
        closed
          ? '已退回旧名册资料，请在「处理未报」中确认移出本届。'
          : '资料已退回，请提醒球员重新填写。',
      );
    }
  },
  changeCandidates(e) {
    this.setData({ choice: e.detail.value });
  },
  saveCandidates() {
    return this.run(
      '/roster-candidates',
      { entryIds: this.data.choice },
      this.data.board?.deadlinePassed
        ? '候选名单已更新。'
        : '候选名单已保存。请分享本届邀请，让队员本人申请。',
    );
  },
  filter() {
    this.setData({ onlyWaiting: !this.data.onlyWaiting, all: false });
  },
  expand() {
    this.setData({ all: !this.data.all, onlyWaiting: false });
  },
  saveSheet() {
    const legacy = this.data.legacy;
    const f = this.data.fields;
    const limit = this.data.board?.deadlineLimit;
    if (!legacy && limit && f.deadline && f.deadline > limit)
      return this.setData({ error: '报名截止日不能晚于 ' + limit });
    if (!ready(f, legacy)) return this.setData({ error: '请补齐球队资料，核对两套球衣颜色。' });
    const body = {
      unitName: f.unitName,
      leaderName: f.leaderName,
      coachName: f.coachName,
      assistantName: f.assistantName,
      liaisonName: f.liaisonName,
      liaisonPhone: f.liaisonPhone,
    };
    if (!legacy)
      Object.assign(body, {
        leaderPhone: f.leaderPhone,
        jerseyColors: f.light.trim() + ' / ' + f.dark.trim(),
        deadline: f.deadline || null,
      });
    return this.run('/roster-sheet', body, '球队资料已保存。');
  },
  async submitSheet() {
    const d = this.data;
    if (
      d.busy ||
      d.lock ||
      d.submitted ||
      !d.sheetReady ||
      !d.done ||
      d.missing ||
      d.unverified ||
      d.duplicate ||
      d.pendingCount
    )
      return;
    const revision = this._rosterRevision;
    if (
      (await ui.confirm(
        '提交本届名单',
        '确认提交 ' + d.done + ' 人的名单？提交后需由另一名主办方审核锁定。',
      )) &&
      revision === this._rosterRevision &&
      this.data.panel === 'audit'
    ) {
      return this.run('/roster-sheet/submit', {}, '名单已提交，请等待另一名主办方审核。');
    }
  },
  openOwnProfile(e) {
    ui.open('roster-profile', { applicationId: e.currentTarget.dataset.id });
  },
  bundle() {
    if (this._closed || this.data.busy || !this.data.ready || !this.eventId()) return;
    this.setData({ panel: 'bundle', selected: null });
    return roster.generateWord(this, api.getClient(), this.path(), 'bundle');
  },
  shareBundle() {
    if (this.data.panel === 'bundle' && this.data.outcome === 'bundle') roster.useWord(this);
  },
  openRegistration() {
    const { orgId, teamId, board, busy, submitted, lock } = this.data;
    if (
      this._closed ||
      busy ||
      !(submitted || lock) ||
      !board?.capabilities?.exportWords ||
      !this.eventId()
    )
      return;
    ui.open('registration-events', { orgId, teamId, eventId: this.eventId() });
  },
  openAlbum() {
    if (this._closed || this.data.busy || !this.eventId() || !this.data.board) return;
    if (this.data.panel) this.closePanel();
    ui.open('roster-album', {
      orgId: this.data.orgId,
      teamId: this.data.teamId,
      eventId: this.eventId(),
    });
  },
  openReview() {
    ui.open('roster-review', {
      orgId: this.data.orgId,
      teamId: this.data.teamId,
      eventId: this.eventId(),
    });
  },
});
