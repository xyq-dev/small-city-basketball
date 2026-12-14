const api = require('../../utils/api');
const ui = require('../../utils/ui');

function requestId() {
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.map((value) => value.toString(16).padStart(2, '0')).join('');
  return (
    hex.slice(0, 8) +
    '-' +
    hex.slice(8, 12) +
    '-' +
    hex.slice(12, 16) +
    '-' +
    hex.slice(16, 20) +
    '-' +
    hex.slice(20)
  );
}

Page({
  data: {
    token: '',
    summary: null,
    displayName: '',
    error: '',
    busy: false,
    done: false,
    clientRequestId: '',
  },
  onLoad(query) {
    this.setData({ token: query.token || '', clientRequestId: requestId() });
  },
  onShow() {
    this.resolve();
  },
  input(e) {
    this.setData({ displayName: e.detail.value });
  },
  async resolve() {
    if (!this.data.token) {
      this.setData({ error: '请从领队分享的本届邀请进入。' });
      return;
    }
    try {
      const summary = await api
        .getClient()
        .request('/v1/roster-invites/resolve', 'POST', { token: this.data.token });
      this.setData({ summary, error: '' });
    } catch (error) {
      this.setData({ error: ui.message(error), summary: null });
    }
  },
  async apply() {
    this.setData({ busy: true, error: '' });
    try {
      await api.getClient().request('/v1/roster-applications', 'POST', {
        token: this.data.token,
        displayName: this.data.displayName,
        clientRequestId: this.data.clientRequestId,
      });
      this.setData({ busy: false, done: true });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
});
