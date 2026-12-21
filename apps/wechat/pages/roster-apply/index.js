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

function statusLabel(status) {
  if (status === 'APPROVED') return '已通过，可以填写本人资料';
  if (status === 'REJECTED') return '未通过';
  if (status === 'PENDING') return '待领队审核，通过后才能填写资料';
  if (status === 'WITHDRAWN') return '已撤回';
  return '状态待核对';
}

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
    tokenInput: '',
    summary: null,
    displayName: '',
    error: '',
    busy: false,
    done: false,
    clientRequestId: '',
    applicationId: '',
    applicationStatus: '',
    statusLabel: '',
    reviewReason: '',
    mine: [],
    mineLoaded: false,
    needsLogin: false,
  },
  onLoad(query) {
    this.setData({ token: query.token || '', clientRequestId: requestId() });
  },
  onShow() {
    if (this.data.token) return this.resolve();
    return this.loadMine();
  },
  manageProfile() {
    ui.open('roster-profile');
  },
  async loadMine() {
    try {
      const rows = payload(await api.getClient().request('/v1/me/roster-applications', 'GET'));
      this.setData({
        mine: (Array.isArray(rows) ? rows : []).map((row) => ({
          ...row,
          viewOnly: row.deadlinePassed || ['SUBMITTED', 'LOCKED'].includes(row.entryStatus),
          statusLabel: ['SUBMITTED', 'LOCKED'].includes(row.entryStatus)
            ? '本届资料已提交'
            : row.deadlinePassed
              ? '本届已截止'
              : row.entryStatus === 'RETURNED'
                ? '请修改后重新提交'
                : statusLabel(row.status),
        })),
        mineLoaded: true,
        error: '',
      });
    } catch (error) {
      if (error && error.code === 'UNAUTHENTICATED') {
        this.setData({ mine: [], mineLoaded: true, error: '' });
        return;
      }
      this.setData({ mineLoaded: true, error: ui.message(error) });
    }
  },
  continueOwn(e) {
    const id = e.currentTarget.dataset.id;
    if (e.currentTarget.dataset.status !== 'APPROVED' || !id) return;
    ui.open('roster-profile', { applicationId: id });
  },
  input(e) {
    this.setData({ displayName: e.detail.value });
  },
  inputToken(e) {
    this.setData({ tokenInput: e.detail.value });
  },
  useToken() {
    const token = String(this.data.tokenInput || '').trim();
    if (!token) {
      this.setData({ error: '请贴上领队发来的申请入口。' });
      return;
    }
    const query = /[?&]token=([^&]+)/.exec(token);
    let value = token;
    if (query) {
      try {
        value = decodeURIComponent(query[1]);
      } catch {
        this.setData({ error: '申请入口无效，请重新复制。' });
        return;
      }
    }
    this.setData({ token: value, error: '' });
    return this.resolve();
  },
  async resolve() {
    if (!this.data.token) {
      this.setData({ summary: null });
      return;
    }
    try {
      const summary = payload(
        await api
          .getClient()
          .request('/v1/roster-invites/resolve', 'POST', { token: this.data.token }),
      );
      const application =
        summary && summary.application && typeof summary.application === 'object'
          ? summary.application
          : null;
      this.setData({
        summary,
        error: '',
        applicationId: application && application.id ? application.id : '',
        applicationStatus: application && application.status ? application.status : '',
        statusLabel: application ? statusLabel(application.status) : '',
        reviewReason:
          application && application.status === 'REJECTED' && application.reviewReason
            ? application.reviewReason
            : '',
        needsLogin: false,
      });
    } catch (error) {
      if (error && error.code === 'UNAUTHENTICATED') {
        this.setData({
          needsLogin: true,
          error: '',
          summary: null,
          applicationId: '',
          applicationStatus: '',
          statusLabel: '',
          reviewReason: '',
        });
        return;
      }
      this.setData({ error: ui.message(error), summary: null, needsLogin: false });
    }
  },
  wechatLogin() {
    if (!this.data.token) return;
    ui.login('/pages/roster-apply/index?token=' + encodeURIComponent(this.data.token));
  },
  async apply() {
    if (this.data.summary?.deadlinePassed) return;
    this.setData({ busy: true, error: '' });
    try {
      const created = payload(
        await api.getClient().request('/v1/roster-applications', 'POST', {
          token: this.data.token,
          displayName: this.data.displayName,
          clientRequestId: this.data.clientRequestId,
        }),
      );
      const application = created.application || {};
      this.setData({
        busy: false,
        done: true,
        applicationId: application.id || '',
        applicationStatus: application.status || '',
        statusLabel: statusLabel(application.status),
      });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async refresh() {
    if (!this.data.applicationId) return;
    if (this.data.token && typeof this.data.summary?.deadlinePassed === 'boolean')
      return this.resolve();
    this.setData({ busy: true, error: '' });
    try {
      const row = payload(
        await api
          .getClient()
          .request('/v1/me/roster-applications/' + this.data.applicationId, 'GET'),
      );
      this.setData({
        busy: false,
        applicationStatus: row.status || '',
        statusLabel: statusLabel(row.status),
        reviewReason: row.status === 'REJECTED' && row.reviewReason ? row.reviewReason : '',
      });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  openProfile() {
    if (this.data.applicationStatus !== 'APPROVED' || !this.data.applicationId) return;
    ui.open('roster-profile', { applicationId: this.data.applicationId });
  },
});
