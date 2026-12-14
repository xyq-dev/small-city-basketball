const api = require('../../utils/api');
const ui = require('../../utils/ui');

function payload(response) {
  if (
    !response ||
    typeof response !== 'object' ||
    !Object.prototype.hasOwnProperty.call(response, 'data')
  ) {
    const error = new Error('服务返回格式无效');
    error.code = 'INVALID_RESPONSE';
    throw error;
  }
  return response.data;
}

Page({
  data: {
    orgId: '',
    teamId: '',
    events: [],
    eventIndex: 0,
    board: null,
    error: '',
    notice: '',
    busy: false,
    maxUses: '12',
    hours: '168',
    inviteToken: '',
    sharePath: '',
    rejectReason: '',
    unitName: '',
    leaderName: '',
    coachName: '',
    liaisonName: '',
  },
  onLoad(query) {
    this.setData({ orgId: query.orgId || '', teamId: query.teamId || '' });
  },
  async onShow() {
    if (!this.data.orgId || !this.data.teamId) {
      this.setData({ error: '请从我的球队进入本届工作台。' });
      return;
    }
    try {
      const events = payload(
        await api
          .getClient()
          .request(
            '/v1/orgs/' + this.data.orgId + '/teams/' + this.data.teamId + '/registration-events',
          ),
      );
      const rows = Array.isArray(events) ? events : [];
      const items = rows.map((item) => ({
        id: item && item.event && item.event.id ? item.event.id : '',
        name: (item && item.event && item.event.name) || '赛事',
      }));
      this.setData({ events: items.length ? items : [{ id: '', name: '暂无可读取赛事' }] });
    } catch (error) {
      this.setData({ error: ui.message(error) });
    }
  },
  inviteTicket() {
    this._inviteSeq = (this._inviteSeq || 0) + 1;
    return { seq: this._inviteSeq, eventId: this.eventId() };
  },
  inviteCurrent(ticket) {
    return Boolean(ticket && ticket.seq === this._inviteSeq && ticket.eventId === this.eventId());
  },
  pickEvent(e) {
    this._inviteSeq = (this._inviteSeq || 0) + 1;
    this.setData({
      eventIndex: Number(e.detail.value) || 0,
      board: null,
      sharePath: '',
      inviteToken: '',
      rejectReason: '',
      busy: false,
    });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value });
  },
  eventId() {
    return this.data.events[this.data.eventIndex] && this.data.events[this.data.eventIndex].id;
  },
  async load() {
    const eventId = this.eventId();
    const seq = this._inviteSeq || 0;
    if (!eventId) {
      this.setData({ error: '请先选择本届赛事。' });
      return;
    }
    this.setData({ busy: true, error: '' });
    try {
      const board = payload(
        await api
          .getClient()
          .request(
            '/v1/orgs/' +
              this.data.orgId +
              '/teams/' +
              this.data.teamId +
              '/events/' +
              eventId +
              '/roster',
          ),
      );
      if ((this._inviteSeq || 0) !== seq || this.eventId() !== eventId) return;
      this.setData({ board, busy: false });
    } catch (error) {
      if ((this._inviteSeq || 0) !== seq || this.eventId() !== eventId) return;
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async issue() {
    const ticket = this.inviteTicket();
    this.setData({ busy: true, error: '', inviteToken: '', sharePath: '' });
    try {
      const issued = payload(
        await api
          .getClient()
          .request(
            '/v1/orgs/' +
              this.data.orgId +
              '/teams/' +
              this.data.teamId +
              '/events/' +
              ticket.eventId +
              '/roster-invites',
            'POST',
            { maxUses: Number(this.data.maxUses), expiresInHours: Number(this.data.hours) },
          ),
      );
      if (!this.inviteCurrent(ticket)) return;
      const token = issued && issued.token ? String(issued.token) : '';
      this.setData({
        busy: false,
        inviteToken: token,
        sharePath: token ? '/pages/roster-apply/index?token=' + encodeURIComponent(token) : '',
        notice: '邀请入口已生成。发给本队球员后，停用会使旧入口失效。',
      });
    } catch (error) {
      if (this.inviteCurrent(ticket)) this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async review(e) {
    const eventId = this.eventId();
    const decision = String((e.currentTarget.dataset && e.currentTarget.dataset.decision) || '');
    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      this.setData({ error: '请选择通过或拒绝。' });
      return;
    }
    const reason =
      decision === 'REJECTED' ? String(this.data.rejectReason || '').trim() : '领队确认是本队球员';
    if (decision === 'REJECTED' && reason.length < 2) {
      this.setData({ error: '拒绝时请填写原因。' });
      return;
    }
    const { id, version } = e.currentTarget.dataset;
    this.setData({ busy: true, error: '' });
    try {
      await api
        .getClient()
        .request(
          '/v1/orgs/' +
            this.data.orgId +
            '/teams/' +
            this.data.teamId +
            '/events/' +
            eventId +
            '/roster-applications/' +
            id +
            '/review',
          'POST',
          { decision, reason, expectedVersion: Number(version) },
        );
      this.setData({
        busy: false,
        rejectReason: decision === 'REJECTED' ? '' : this.data.rejectReason,
        notice: decision === 'APPROVED' ? '已通过，球员可以填写本人资料。' : '已拒绝，并记下原因。',
      });
      this.load();
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async revoke(e) {
    const ticket = this.inviteTicket();
    this.setData({ busy: true, error: '', sharePath: '', inviteToken: '' });
    try {
      await api
        .getClient()
        .request(
          '/v1/orgs/' +
            this.data.orgId +
            '/teams/' +
            this.data.teamId +
            '/events/' +
            ticket.eventId +
            '/roster-invites/' +
            e.currentTarget.dataset.id +
            '/revoke',
          'POST',
          {},
        );
      if (!this.inviteCurrent(ticket)) return;
      this.setData({ busy: false, notice: '邀请已停用，旧入口不能再申请。' });
      this.load();
    } catch (error) {
      if (this.inviteCurrent(ticket)) this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async replaceInvite(e) {
    const ticket = this.inviteTicket();
    this.setData({ busy: true, error: '', sharePath: '', inviteToken: '' });
    try {
      const issued = payload(
        await api
          .getClient()
          .request(
            '/v1/orgs/' +
              this.data.orgId +
              '/teams/' +
              this.data.teamId +
              '/events/' +
              ticket.eventId +
              '/roster-invites',
            'POST',
            {
              maxUses: Number(this.data.maxUses),
              expiresInHours: Number(this.data.hours),
              revokeInviteId: e.currentTarget.dataset.id,
            },
          ),
      );
      if (!this.inviteCurrent(ticket)) return;
      const token = issued && issued.token ? String(issued.token) : '';
      this.setData({
        busy: false,
        inviteToken: token,
        sharePath: token ? '/pages/roster-apply/index?token=' + encodeURIComponent(token) : '',
        notice: '已停用旧邀请并生成新入口。旧入口立即失效。',
      });
      this.load();
    } catch (error) {
      if (this.inviteCurrent(ticket)) this.setData({ busy: false, error: ui.message(error) });
    }
  },
  openOwnProfile(e) {
    ui.open('roster-profile', { applicationId: e.currentTarget.dataset.id });
  },
  async confirm(e) {
    const eventId = this.eventId();
    const kind = String(
      (e.currentTarget.dataset && e.currentTarget.dataset.kind) || '',
    ).toUpperCase();
    if (kind !== 'REGULAR' && kind !== 'FOREIGN') {
      this.setData({ error: '请选择核定为本队球员或外援。' });
      return;
    }
    this.setData({ busy: true, error: '' });
    try {
      await api
        .getClient()
        .request(
          '/v1/orgs/' +
            this.data.orgId +
            '/teams/' +
            this.data.teamId +
            '/events/' +
            eventId +
            '/roster-entries/' +
            e.currentTarget.dataset.id +
            '/kind',
          'POST',
          {
            kind,
            reason: kind === 'FOREIGN' ? '领队核定为本届外援' : '领队核定为本队球员',
          },
        );
      this.setData({
        busy: false,
        notice: kind === 'FOREIGN' ? '已核定外援，红星只表示本届外援。' : '已核定为本队球员。',
      });
      this.load();
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async submitSheet() {
    const eventId = this.eventId();
    this.setData({ busy: true, error: '' });
    try {
      await api
        .getClient()
        .request(
          '/v1/orgs/' +
            this.data.orgId +
            '/teams/' +
            this.data.teamId +
            '/events/' +
            eventId +
            '/roster-sheet',
          'POST',
          {
            unitName: this.data.unitName,
            leaderName: this.data.leaderName,
            coachName: this.data.coachName,
            liaisonName: this.data.liaisonName,
          },
        );
      await api
        .getClient()
        .request(
          '/v1/orgs/' +
            this.data.orgId +
            '/teams/' +
            this.data.teamId +
            '/events/' +
            eventId +
            '/roster-sheet/submit',
          'POST',
          {},
        );
      this.setData({ busy: false, notice: '已提交。提交人不能自己锁定名单。' });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  copyInvite() {
    if (!this.data.sharePath || typeof wx.setClipboardData !== 'function') return;
    wx.setClipboardData({ data: this.data.sharePath });
  },
  onShareAppMessage() {
    return this.data.sharePath
      ? { title: '本届入队申请', path: this.data.sharePath }
      : { title: '小城市篮球', path: '/pages/home/index' };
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
