const api = require('../../utils/api');
const ui = require('../../utils/ui');
const registration = require('../../utils/registration');
// Loaded on first use: only managers reach the C19 player-account section.
let tmModule = null;
const tm = () => tmModule || (tmModule = require('../../utils/team-membership'));
const codeView = (c) => ({
  ...c,
  stateText: tm().codeState(c.status),
  expires: ui.localTime(c.expiresAt, true),
});
const rosterView = (r) => ({
  ...r,
  bindings: r.bindings.map((b) => ({
    ...b,
    stateText: b.status === 'ACTIVE' ? '已绑定' : tm().endedReason(b.endedReason) || '已结束',
  })),
  claims: r.claims.map((c) => ({ ...c, stateText: tm().claimState(c.status) })),
});
const rows = (members) => members.map((m) => ({ id: m.id, key: m.id, name: m.name }));
Page({
  data: {
    team: null,
    name: '',
    members: [],
    canRegister: false,
    nameDirty: false,
    membersDirty: false,
    busy: false,
    loading: false,
    uncertain: false,
    error: '',
    message: '',
    loginRequired: false,
    unavailable: false,
    editMode: false,
    playersOpen: false,
    // C19 player accounts: join codes, bindings and directed claims (managers only).
    codes: [],
    roster: null,
    issuedCode: '',
    removeReason: '',
    claimMember: '',
    claimTarget: '',
    playersError: '',
  },
  onLoad(query) {
    this._alive = true;
    this._nextDraft = 0;
    try {
      this._org = registration.id(query.orgId);
      this._id = registration.id(query.teamId);
    } catch (error) {
      this._routeError = ui.message(error);
      this.setData({ error: this._routeError });
    }
  },
  onShow() {
    if (this._revision !== undefined && api.getClient().sessionRevision() !== this._revision)
      this.setData({
        team: null,
        name: '',
        members: [],
        nameDirty: false,
        membersDirty: false,
        uncertain: false,
        busy: false,
        editMode: false,
        playersOpen: false,
        codes: [],
        roster: null,
        issuedCode: '',
        claimTarget: '',
      });
    if (!this.data.nameDirty && !this.data.membersDirty) this.load();
  },
  onHide() {
    // A freshly issued join code is shown once and not kept after leaving the page.
    if (!this.data.busy) this.setData({ issuedCode: '' });
  },
  onUnload() {
    this._alive = false;
    this._team = null;
    ui.close(this);
  },
  path() {
    return '/pages/team/index?orgId=' + this._org + '&teamId=' + this._id;
  },
  login() {
    ui.login(this.path());
  },
  apply(team) {
    this._team = team;
    this.setData({
      team,
      ...(this.data.nameDirty ? {} : { name: team.name }),
      ...(this.data.membersDirty ? {} : { members: rows(team.members) }),
    });
  },
  async load() {
    if (this._routeError || this.data.busy) return;
    this.setData({
      team: null,
      name: '',
      members: [],
      loading: true,
      error: '',
      unavailable: false,
      loginRequired: false,
    });
    ui.begin(this);
    const session = await ui.session(this, this.path());
    if (!this._alive) return;
    if (!session) {
      this.setData({ loading: false });
      return;
    }
    this._viewer = session.user.id;
    this._revision = api.getClient().sessionRevision();
    this.setData({
      canRegister: (session.teamContexts || []).some(
        (c) => c.orgId === this._org && c.teamId === this._id,
      ),
    });
    const token = ui.begin(this);
    try {
      const team = await registration.createRepository(this._org).team(this._id);
      if (ui.live(this, token)) {
        this.setData({ nameDirty: false, membersDirty: false, uncertain: false, loading: false });
        this.apply(team);
        if (team.capabilities.canManage) this.loadPlayers(token);
      }
    } catch (error) {
      if (ui.live(this, token))
        this.setData({
          team: null,
          loading: false,
          unavailable: [403, 404].includes(error.status),
          error: ui.message(error),
        });
    }
  },
  openPublicArchive() {
    if (!this.data.busy) ui.open('public-archive', { kind: 'TEAM' });
  },
  async refresh() {
    if (this.data.busy) return;
    if (
      (this.data.nameDirty || this.data.membersDirty || this.data.uncertain) &&
      !(await ui.confirm(
        '重新读取球队',
        '当前未保存修改将被放弃；未知结果请以重新读取的记录核对。',
      ))
    )
      return;
    this.setData({ nameDirty: false, membersDirty: false });
    this.load();
  },
  inputName(e) {
    if (!this.data.busy) this.setData({ name: e.detail.value, nameDirty: true });
  },
  memberName(e) {
    if (this.data.busy) return;
    const index = Number(e.currentTarget.dataset.index),
      members = this.data.members.map((m) => ({ ...m }));
    if (members[index]) {
      members[index].name = e.detail.value;
      this.setData({ members, membersDirty: true });
    }
  },
  togglePlayers() {
    if (this.data.busy || this.data.uncertain || !this.data.team?.capabilities.canManage) return;
    this.setData({ playersOpen: !this.data.playersOpen });
  },
  toggleEdit() {
    if (this.data.busy || this.data.uncertain || !this.data.team?.capabilities.canManage) return;
    this.setData({ editMode: !this.data.editMode });
  },
  addMember() {
    if (this.data.busy || !this.data.team?.capabilities.canManage || this.data.members.length >= 60)
      return;
    this.setData({
      members: this.data.members.concat({ key: 'draft-' + ++this._nextDraft, name: '' }),
      membersDirty: true,
    });
  },
  startAddMember() {
    if (this.data.busy || this.data.uncertain || !this.data.team?.capabilities.canManage) return;
    if (!this.data.editMode) this.setData({ editMode: true });
    this.addMember();
    const scroll = () => {
      if (typeof wx.pageScrollTo === 'function')
        wx.pageScrollTo({ selector: '.member-edit', duration: 200 });
    };
    if (typeof wx.nextTick === 'function') wx.nextTick(scroll);
    else scroll();
  },
  scrollClaims() {
    if (typeof wx.pageScrollTo === 'function')
      wx.pageScrollTo({ selector: '.claim-grid', duration: 200 });
  },
  removeMember(e) {
    if (this.data.busy || !this.data.team?.capabilities.canManage) return;
    const index = Number(e.currentTarget.dataset.index);
    this.setData({ members: this.data.members.filter((_, i) => i !== index), membersDirty: true });
  },
  async save(e) {
    const mode = e.currentTarget.dataset.mode;
    if (
      !['name', 'members'].includes(mode) ||
      this.data.busy ||
      this.data.uncertain ||
      !this._team?.capabilities.canManage
    )
      return;
    const expected = this._team.version;
    let draft;
    try {
      draft =
        mode === 'name'
          ? registration.text(this.data.name, '球队名称')
          : registration.normalizeMembers(this.data.members);
    } catch (error) {
      this.setData({ error: ui.message(error) });
      return;
    }
    const token = ui.begin(this),
      org = this._org,
      teamId = this._id,
      viewer = this._viewer,
      path = this.path();
    this._saveToken = token;
    this.setData({ busy: true, error: '', message: '' });
    let sent = false;
    try {
      if (
        mode === 'members' &&
        !(await ui.confirm(
          '保存长期成员',
          '本次长期名单将按当前编辑保存，移出的成员不再出现在新报名选择中；历史及冻结名单保持原记录。',
        ))
      )
        return;
      if (!ui.live(this, token)) return;
      const session = await ui.session(this, path);
      if (!ui.live(this, token) || !this._alive || !session) return;
      if (session.user.id !== viewer) {
        this._team = null;
        this.setData({
          team: null,
          name: '',
          members: [],
          nameDirty: false,
          membersDirty: false,
          loginRequired: true,
          error: '登录身份已变化，请重新读取当前资料。',
        });
        return;
      }
      const repo = registration.createRepository(org),
        fresh = await repo.team(teamId);
      if (!ui.live(this, token)) return;
      registration.versionMatch(fresh, expected);
      if (!fresh.capabilities.canManage) throw new Error('当前球队管理权限已变化，请刷新');
      sent = true;
      const team =
        mode === 'name'
          ? await repo.updateTeam(teamId, expected, draft)
          : await repo.members(teamId, expected, draft);
      if (ui.live(this, token)) {
        this.setData({
          [mode === 'name' ? 'nameDirty' : 'membersDirty']: false,
          message:
            mode === 'name' ? '球队名称已保存。' : '长期成员已保存；本届报名名单需单独核对。',
        });
        this.apply(team);
      }
    } catch (error) {
      if (ui.live(this, token))
        this.setData({
          error: ui.message(error),
          uncertain: sent && (!error.status || error.status >= 500),
          message:
            sent && (!error.status || error.status >= 500)
              ? '保存结果待核对。请刷新当前球队后再进行新修改。'
              : '',
        });
    } finally {
      if (this._saveToken === token) {
        this._saveToken = null;
        if (this._alive && ui.live(this, token)) this.setData({ busy: false });
      }
    }
  },
  async events() {
    if (this.data.busy) return;
    if (
      (this.data.nameDirty || this.data.membersDirty) &&
      !(await ui.confirm(
        '前往本届报名',
        '还有未保存的长期资料。继续将保留当前页面草稿，报名仍使用服务器已保存的成员。',
      ))
    )
      return;
    ui.open('registration-events', { orgId: this._org, teamId: this._id });
  },
  // ---------- C19 player accounts ----------
  async loadPlayers(token) {
    try {
      const repo = tm().createRepository();
      const [codes, roster] = await Promise.all([
        repo.joinCodes(this._org, this._id),
        repo.bindings(this._org, this._id),
      ]);
      if (ui.live(this, token))
        this.setData({ codes: codes.map(codeView), roster: rosterView(roster), playersError: '' });
    } catch (error) {
      if (ui.live(this, token))
        this.setData({ codes: [], roster: null, playersError: ui.message(error) });
    }
  },
  playerField(e) {
    if (this.data.busy) return;
    const field = e.currentTarget.dataset.field;
    if (['removeReason', 'claimTarget'].includes(field)) this.setData({ [field]: e.detail.value });
  },
  pickClaimMember(e) {
    if (!this.data.busy) this.setData({ claimMember: e.currentTarget.dataset.id || '' });
  },
  async playerWrite(options, reload) {
    const team = this._team;
    if (!team || !team.capabilities.canManage) return false;
    const expected = team.version;
    const org = this._org;
    const id = this._id;
    const ok = await tm().confirmedWrite(this, ui, {
      path: this.path(),
      ...options,
      still: () =>
        this._org === org &&
        this._id === id &&
        this._team?.version === expected &&
        this._team.capabilities.canManage &&
        (!options.still || options.still()),
    });
    if (ok && this._alive && reload) {
      // Roster changes bump the team version: re-read unless local edits are pending.
      if (this.data.nameDirty || this.data.membersDirty)
        this.setData({ message: '球员账号已变化，请保存或放弃当前编辑后刷新球队。' });
      else this.load();
    } else if (ok && this._alive) this.loadPlayers(ui.begin(this));
    return ok;
  },
  async issueJoinCode() {
    if (!this._team || !this._team.capabilities.canManage) return;
    const org = this._org,
      teamId = this._id;
    await this.playerWrite({
      title: '签发加入码',
      content:
        '加入码7天内有效、最多30人使用，只显示这一次。持码的已登录用户会作为新成员加入长期名单；可随时撤销。',
      send: () => tm().createRepository().createJoinCode(org, teamId),
      done: async (result) =>
        this.setData({
          issuedCode: tm().formatJoinCode(result.code),
          message: '加入码已签发，只显示这一次，请当面或私下发给球员。',
        }),
    });
  },
  async revokeJoinCode(e) {
    const item = this.data.codes.find((c) => c.id === e.currentTarget.dataset.id);
    if (!item || item.status === 'REVOKED') return;
    const org = this._org,
      teamId = this._id;
    await this.playerWrite({
      title: '撤销加入码',
      content: '撤销后该码不能再用于加入；已加入的球员不受影响。',
      still: () => this.data.codes.some((c) => c.id === item.id && c.status === item.status),
      send: () => tm().createRepository().revokeJoinCode(org, teamId, item.id),
      done: async () => this.setData({ issuedCode: '', message: '加入码已撤销。' }),
    });
  },
  async removeBinding(e) {
    const item =
      this.data.roster &&
      this.data.roster.bindings.find((b) => b.bindingId === e.currentTarget.dataset.id);
    if (!item || item.status !== 'ACTIVE') return;
    let why;
    try {
      why = tm().reason(this.data.removeReason, '移除原因');
    } catch (error) {
      this.setData({ error: ui.message(error) });
      return;
    }
    const org = this._org,
      teamId = this._id;
    await this.playerWrite(
      {
        title: '移除球员',
        content:
          '“' +
          item.memberName +
          '”将移出长期名单并解除账号绑定；历史与已冻结报名不变。其之前拿到的加入码不能再用于重新加入。',
        still: () =>
          this.data.roster?.bindings.some(
            (b) =>
              b.bindingId === item.bindingId &&
              b.status === 'ACTIVE' &&
              b.memberName === item.memberName,
          ),
        send: () => tm().createRepository().removeBinding(org, teamId, item.bindingId, why),
        done: async () => this.setData({ removeReason: '', message: '已移除。' }),
      },
      true,
    );
  },
  async createClaim() {
    const member =
      this.data.roster &&
      this.data.roster.claimableMembers.find((m) => m.memberId === this.data.claimMember);
    if (!member) {
      this.setData({ error: '请选择要认领的历史成员' });
      return;
    }
    let target;
    try {
      target = tm().id(String(this.data.claimTarget || '').trim());
    } catch {
      this.setData({ error: '请填写对方提供的账号编号' });
      return;
    }
    const org = this._org,
      teamId = this._id;
    await this.playerWrite({
      title: '发起历史成员认领',
      content:
        '把“' +
        member.name +
        '”定向发给账号 ' +
        target +
        '。对方本人核对接受后才会绑定；不会覆盖其他账号的绑定。',
      still: () =>
        this.data.roster?.claimableMembers.some(
          (m) => m.memberId === member.memberId && m.name === member.name,
        ),
      send: () => tm().createRepository().createClaim(org, teamId, member.memberId, target),
      done: async () =>
        this.setData({ claimMember: '', claimTarget: '', message: '认领已发出，等待对方接受。' }),
    });
  },
  async revokeClaim(e) {
    const item =
      this.data.roster &&
      this.data.roster.claims.find((c) => c.claimId === e.currentTarget.dataset.id);
    if (!item || item.status !== 'PENDING') return;
    const org = this._org,
      teamId = this._id;
    await this.playerWrite({
      title: '撤销认领',
      content: '撤销后对方不能再接受该认领。',
      still: () =>
        this.data.roster?.claims.some((c) => c.claimId === item.claimId && c.status === 'PENDING'),
      send: () => tm().createRepository().revokeClaim(org, teamId, item.claimId),
      done: async () => this.setData({ message: '认领已撤销。' }),
    });
  },
});
