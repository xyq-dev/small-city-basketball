const api = require('../../utils/api');
const ui = require('../../utils/ui');
const roster = require('../../utils/roster03');
const blank = {
  board: null,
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
  return {
    people,
    total,
    done,
    missing: total - done,
    waiting: pending.length,
    unverified: list.filter((p) => p.received && !p.confirmed).length,
    pendingCount: apps.filter((a) => a.status === 'PENDING').length,
    duplicate: new Set(numbers).size !== numbers.length,
    deadline: roster.dateText(board.deadline),
    legacy,
    legacyCount,
    lock: board.sheet?.status === 'LOCKED',
    submitted: board.sheet?.status === 'SUBMITTED',
    sheetReady: ready(fields, legacy),
    fields,
    choice: previous.filter((p) => p.selected).map((p) => p.entryId),
  };
}

Page({
  data: { ...blank, orgId: '', teamId: '', events: [], eventIndex: 0 },
  onLoad(q) {
    this._closed = false;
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
    const revision = this._rosterRevision;
    const old = this.eventId();
    this.setData({ busy: true, error: '' });
    try {
      const list = roster.payload(
        await api
          .getClient()
          .request(
            '/v1/orgs/' + this.data.orgId + '/teams/' + this.data.teamId + '/registration-events',
          ),
      );
      if (revision !== this._rosterRevision) return;
      const events = list
        .filter((a) => a.event?.id)
        .map((a) => ({ id: a.event.id, name: a.event.name || '赛事' }));
      const eventIndex = Math.max(
        0,
        events.findIndex((e) => e.id === old),
      );
      this.setData({ ...blank, events, eventIndex });
      if (events.length) await this.load();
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
    roster.dispose(this);
    this.setData({ ...blank, eventIndex: Number(e.detail.value) || 0 });
  },
  changeEvent(e) {
    this.pickEvent(e);
    return this.load();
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
    if (this.data.busy || this._closed || !this.eventId()) return;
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
    if (this.data.busy) return;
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
    if (!this.data.busy)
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
        '确认移出' + member.name + '？再次参赛需要重新申请，不影响其他赛事和个人档案。',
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
    if (
      (await ui.confirm(
        '退回给本人修改',
        '确认退回' + member.name + '的本届资料？对方需要重新提交后才可制表。',
      )) &&
      revision === this._rosterRevision &&
      this.data.selected === member
    ) {
      return this.run(
        '/roster-entries/' + member.id + '/return',
        {},
        '资料已退回，请提醒球员重新填写。',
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
      '候选名单已保存。请分享本届邀请，让队员本人申请。',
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
  openAlbum() {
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
