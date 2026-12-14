const api = require('../../utils/api');
const ui = require('../../utils/ui');

Page({
  data: {
    orgId: '',
    teamId: '',
    eventId: '',
    limit: '0',
    reason: '',
    error: '',
    notice: '',
    busy: false,
  },
  onLoad(query) {
    this.setData({
      orgId: query.orgId || '',
      teamId: query.teamId || '',
      eventId: query.eventId || '',
    });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value });
  },
  path(action) {
    return (
      '/v1/orgs/' +
      this.data.orgId +
      '/teams/' +
      this.data.teamId +
      '/events/' +
      this.data.eventId +
      action
    );
  },
  async saveLimit() {
    this.setData({ busy: true, error: '' });
    try {
      await api
        .getClient()
        .request(
          '/v1/orgs/' + this.data.orgId + '/events/' + this.data.eventId + '/roster-rule',
          'POST',
          {
            maxForeignPlayers: Number(this.data.limit),
          },
        );
      this.setData({ busy: false, notice: '外援上限已保存。未设置时不能把球员按外援提交。' });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async sendBack() {
    this.setData({ busy: true, error: '' });
    try {
      await api
        .getClient()
        .request(this.path('/roster-sheet/return'), 'POST', { reason: this.data.reason });
      this.setData({ busy: false, notice: '已退回，球员可以修改后再次提交。' });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async lock() {
    this.setData({ busy: true, error: '' });
    try {
      await api.getClient().request(this.path('/roster-sheet/lock'), 'POST', {});
      this.setData({ busy: false, notice: '名单已锁定。之后的长期成员变更不会改写这一版。' });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
});
