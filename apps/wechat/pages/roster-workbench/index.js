const api = require('../../utils/api');
const ui = require('../../utils/ui');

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
      const events = await api
        .getClient()
        .request(
          '/v1/orgs/' + this.data.orgId + '/teams/' + this.data.teamId + '/registration-events',
        );
      const items = (events.items || events || []).map((item) => ({
        id: item.eventId || item.id,
        name: item.eventName || item.name || '赛事',
      }));
      this.setData({ events: items.length ? items : [{ id: '', name: '暂无可读取赛事' }] });
    } catch (error) {
      this.setData({ error: ui.message(error) });
    }
  },
  pickEvent(e) {
    this.setData({ eventIndex: Number(e.detail.value) || 0, board: null });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value });
  },
  eventId() {
    return this.data.events[this.data.eventIndex] && this.data.events[this.data.eventIndex].id;
  },
  async load() {
    const eventId = this.eventId();
    if (!eventId) {
      this.setData({ error: '请先选择本届赛事。' });
      return;
    }
    this.setData({ busy: true, error: '' });
    try {
      const board = await api
        .getClient()
        .request(
          '/v1/orgs/' +
            this.data.orgId +
            '/teams/' +
            this.data.teamId +
            '/events/' +
            eventId +
            '/roster',
        );
      this.setData({ board, busy: false });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async issue() {
    const eventId = this.eventId();
    this.setData({ busy: true, error: '', inviteToken: '' });
    try {
      const issued = await api
        .getClient()
        .request(
          '/v1/orgs/' +
            this.data.orgId +
            '/teams/' +
            this.data.teamId +
            '/events/' +
            eventId +
            '/roster-invites',
          'POST',
          { maxUses: Number(this.data.maxUses), expiresInHours: Number(this.data.hours) },
        );
      this.setData({
        busy: false,
        inviteToken: issued.token,
        notice: '邀请已生成，停用后旧入口失效。',
      });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async review(e) {
    const eventId = this.eventId();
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
          { decision: 'APPROVED', reason: '领队确认是本队球员', expectedVersion: Number(version) },
        );
      this.setData({ busy: false, notice: '已通过，球员可以填写本人资料。' });
      this.load();
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async confirm(e) {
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
            '/roster-entries/' +
            e.currentTarget.dataset.id +
            '/kind',
          'POST',
          { kind: 'FOREIGN', reason: '领队核定为本届外援' },
        );
      this.setData({ busy: false, notice: '已核定外援，红星只表示本届外援。' });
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
  openProfile() {
    const application = (this.data.board.applications || []).find(
      (item) => item.status === 'APPROVED',
    );
    ui.open('roster-profile', { applicationId: application ? application.id : '' });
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
