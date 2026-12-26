const api = require('../../utils/api');
const ui = require('../../utils/ui');
const orgRoles = ['ORG_ADMIN', 'EVENT_MANAGER', 'REVIEWER', 'SCORER', 'STREAMER'];
const eventRoles = ['EVENT_MANAGER', 'REVIEWER', 'SCORER', 'STREAMER'];
Page({
  data: {
    organizations: [],
    selectedOrg: 0,
    eventId: '',
    scoped: false,
    eventLabel: '',
    userId: '',
    type: 'MEMBER',
    roles: orgRoles,
    roleIndex: 0,
    disabled: false,
    workspace: null,
    members: [],
    staff: [],
    loginRequired: false,
    busy: false,
    pending: false,
    message: '',
    error: '',
  },
  onLoad(q = {}) {
    if (q.scope !== undefined) {
      try {
        if (q.scope !== 'event') throw new Error('赛事入口无效');
        this._scoped = { org: api.uuid(q.orgId), id: api.uuid(q.eventId) };
      } catch {
        this._invalid = true;
      }
      this.setData({ scoped: true, type: 'STAFF', roles: eventRoles });
    }
    this._org = q.orgId || null;
    this.setData({ eventId: q.eventId || '' });
  },
  onShow() {
    this._closed = false;
    this.load();
  },
  onHide() {
    ui.close(this);
    this.clear();
  },
  onUnload() {
    this.onHide();
  },
  onSessionReset() {
    this.clear();
  },
  clear() {
    this._viewer = null;
    this._pending = null;
    this.setData({
      organizations: [],
      eventLabel: '',
      message: '',
      workspace: null,
      members: [],
      staff: [],
      userId: '',
      busy: false,
      pending: false,
    });
  },
  key() {
    return (
      'scb-staff-command-v1:' +
      this._viewer +
      ':' +
      this._org +
      (this._scoped ? ':' + this._scoped.id : '')
    );
  },
  inScope(command) {
    return (
      !this._invalid &&
      (!this._scoped
        ? command?.type === 'MEMBER' ||
          (command?.type === 'STAFF' && !!command.eventId && command.eventId === this.data.eventId)
        : this._org === this._scoped.org &&
          this.data.eventId === this._scoped.id &&
          command?.type === 'STAFF' &&
          command.eventId === this._scoped.id)
    );
  },
  path() {
    return '/v1/orgs/' + api.uuid(this._org) + '/staff-configuration';
  },
  async load() {
    if (this.data.busy) return;
    ui.begin(this);
    this.clear();
    if (this._invalid) return this.setData({ error: '赛事入口无效，请返回工作台' });
    const s = await ui.session(this, '/pages/staff-configuration/index');
    if (!s || this._closed) return;
    const t = ui.begin(this);
    const orgs = s.organizations.filter((o) => ['ORG_OWNER', 'ORG_ADMIN'].includes(o.role));
    this._viewer = s.user.id;
    if (!orgs.some((o) => o.id === this._org)) {
      if (this._scoped) return this.setData({ error: '当前账号没有本赛事管理权限' });
      this._org = orgs[0]?.id;
    }
    this.setData({
      organizations: orgs,
      selectedOrg: orgs.findIndex((o) => o.id === this._org),
      error: '',
    });
    if (!this._org) {
      this.setData({ error: '当前没有可管理的机构权限' });
      return;
    }
    try {
      const pending = wx.getStorageSync(this.key()) || null;
      if (
        pending &&
        (!this.inScope(pending.command) ||
          pending.actor !== this._viewer ||
          pending.org !== this._org)
      )
        throw new Error('待处理的授权与当前赛事不符');
      const q = this.data.eventId ? '?eventId=' + api.uuid(this.data.eventId) : '';
      const w = (await api.getClient().request(this.path() + q)).data;
      if (!ui.live(this, t)) return;
      if (w.orgId !== this._org || w.eventId !== (this.data.eventId || null))
        throw new Error('赛事授权范围不匹配');
      let eventLabel = '';
      if (this._scoped) {
        const current = (
          await api
            .getClient()
            .request('/v1/orgs/' + this._scoped.org + '/events/' + this._scoped.id)
        ).data;
        if (!ui.live(this, t)) return;
        if (current.id !== this._scoped.id || !current.name) throw new Error('无法核对当前赛事');
        eventLabel = current.name;
      }
      this._pending = pending;
      this.setData({
        eventLabel,
        workspace: this._scoped
          ? { orgId: w.orgId, eventId: w.eventId, capabilities: w.capabilities, staff: w.staff }
          : w,
        members: this._scoped ? [] : w.members,
        staff: w.staff,
        pending: !!this._pending,
      });
    } catch (e) {
      if (ui.live(this, t)) this.setData({ error: ui.message(e) });
    }
  },
  input(e) {
    if (this.data.busy || this.data.pending) return;
    const field = e.currentTarget.dataset.field;
    if (field === 'userId') this.setData({ userId: e.detail.value });
    if (field === 'eventId' && !this.data.scoped && this.data.eventId !== e.detail.value) {
      ui.begin(this);
      this.setData({
        eventId: e.detail.value,
        workspace: null,
        staff: [],
        members: [],
        userId: '',
        message: '',
      });
    }
  },
  organization(e) {
    if (this.data.scoped) return;
    if (this.data.busy || this.data.pending) return;
    this._org = this.data.organizations[Number(e.detail.value)]?.id;
    this.setData({ workspace: null, userId: '' });
    this.load();
  },
  type(e) {
    if (this.data.scoped) return;
    if (this.data.busy || this.data.pending) return;
    const type = e.currentTarget.dataset.type;
    if (!['MEMBER', 'STAFF'].includes(type)) return;
    this.setData({ type, roles: type === 'STAFF' ? eventRoles : orgRoles, roleIndex: 0 });
  },
  role(e) {
    if (!this.data.busy && !this.data.pending) this.setData({ roleIndex: Number(e.detail.value) });
  },
  status(e) {
    if (!this.data.busy && !this.data.pending) this.setData({ disabled: e.detail.value === true });
  },
  select(e) {
    if (this.data.busy || this.data.pending) return;
    this.setData({ userId: e.currentTarget.dataset.id });
  },
  async save() {
    const w = this.data.workspace;
    if (this.data.busy || this.data.pending || !w) return;
    const staff = this.data.type === 'STAFF';
    if (staff && (w.orgId !== this._org || !w.eventId || w.eventId !== this.data.eventId))
      return this.setData({ error: '请先读取并核对当前赛事配置' });
    if (!(staff ? w.capabilities.canManageStaff : w.capabilities.canManageMembers)) return;
    this.setData({ busy: true });
    const before = ui.guard(this);
    const confirmed = await ui.confirmOp(
      this,
      '确认权限变更',
      '请核对目标用户和角色。停用后该用户将失去对应权限；机构负责人不能在本页修改。',
    );
    if (!confirmed || !confirmed.valid()) {
      if (ui.held(this, before)) this.setData({ busy: false });
      return;
    }
    const t = ui.hold(this);
    this.setData({ busy: true, error: '' });
    try {
      const id = await ui.uuid();
      if (!confirmed.valid() || !ui.held(this, t)) return;
      const userId = api.uuid(this.data.userId),
        row = (staff ? w.staff : w.members).find((r) => r.id === userId);
      const command = {
        clientRequestId: id,
        type: this.data.type,
        userId,
        eventId: staff ? api.uuid(this.data.eventId) : null,
        role: this.data.roles[this.data.roleIndex],
        status: this.data.disabled ? 'DISABLED' : 'ACTIVE',
        expectedVersion: row ? row.version : null,
      };
      if (!this.inScope(command)) throw new Error('授权范围已变化，请重新进入');
      this._pending = { actor: this._viewer, org: this._org, command };
      wx.setStorageSync(this.key(), this._pending);
      this.setData({ pending: true });
      await this.send(t);
    } catch (e) {
      if (ui.held(this, t)) this.setData({ error: ui.message(e) });
    } finally {
      if (ui.held(this, t)) this.setData({ busy: false });
    }
  },
  async send(t) {
    const p = this._pending;
    if (!p || p.actor !== this._viewer || p.org !== this._org || !ui.held(this, t)) return;
    if (!this.inScope(p.command)) return;
    const key = this.key();
    const clear = () => {
      const current = wx.getStorageSync(key);
      if (current?.command?.clientRequestId === p.command.clientRequestId)
        wx.removeStorageSync(key);
    };
    try {
      await api.getClient().request(this.path() + '/commands', 'POST', p.command);
      clear();
      if (this._pending?.command?.clientRequestId === p.command.clientRequestId)
        this._pending = null;
      if (ui.held(this, t))
        this.setData({ pending: false, message: '权限变更已确认，请刷新查看当前状态。' });
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status)) {
        clear();
        if (this._pending?.command?.clientRequestId === p.command.clientRequestId)
          this._pending = null;
      }
      if (ui.held(this, t)) this.setData({ pending: !!this._pending, error: ui.message(e) });
    }
  },
  async retry() {
    if (this.data.busy || !this._pending) return;
    const t = ui.hold(this);
    this.setData({ busy: true });
    try {
      await this.send(t);
    } finally {
      if (ui.held(this, t)) this.setData({ busy: false });
    }
  },
  login() {
    ui.login(
      '/pages/staff-configuration/index' +
        (this._scoped
          ? '?scope=event&orgId=' + this._scoped.org + '&eventId=' + this._scoped.id
          : ''),
    );
  },
});
