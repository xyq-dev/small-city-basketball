const api = require('../../utils/api');
const ui = require('../../utils/ui');
const roster = require('../../utils/roster03');

const blank = {
  summary: null,
  limit: '',
  reason: '',
  error: '',
  notice: '',
  busy: false,
};
Page({
  data: { ...blank, orgId: '', teamId: '', eventId: '' },
  onLoad(query) {
    this._closed = false;
    roster.bindSession(this, api.getClient(), () => {
      this.setData({ ...blank, error: '登录身份已变化，请重新进入本届审核。' });
    });
    this.setData({
      orgId: query.orgId || '',
      teamId: query.teamId || '',
      eventId: query.eventId || '',
    });
  },
  onUnload() {
    this._closed = true;
    roster.release(this);
  },
  input(e) {
    const key = e.currentTarget.dataset.key;
    if (!this.data.busy && ['reason', 'limit'].includes(key))
      this.setData({ [key]: e.detail.value });
  },
  path(action) {
    const { orgId, teamId, eventId } = this.data;
    return '/v1/orgs/' + orgId + '/teams/' + teamId + '/events/' + eventId + action;
  },
  async onShow() {
    if (this._closed || this.data.busy) return;
    const { orgId, teamId, eventId } = this.data;
    if (!orgId || !teamId || !eventId) {
      this.setData({ ...blank, error: '请从本届球队报名工作台进入审核。' });
      return;
    }
    roster.dispose(this);
    const rev = this._rosterRevision;
    this.setData({ ...blank, busy: true });
    try {
      const board = roster.payload(await api.getClient().request(this.path('/roster')));
      if (rev !== this._rosterRevision) return;
      if (board.role !== 'ORGANIZER' || board.capabilities?.reviewEvent !== true) {
        throw new Error('仅本届主办方可审核名单。');
      }
      const submitted = (board.entries || []).filter((e) =>
        ['SUBMITTED', 'LOCKED'].includes(e.status),
      );
      const summary = {
        deadlinePassed: board.deadlinePassed === true,
        team: board.teamName,
        event: board.eventName,
        unit: board.sheet?.unit_name || '',
        status: board.sheet?.status || 'DRAFT',
        total: submitted.length,
        verified: submitted.filter((e) => e.kind_confirmed).length,
        complete: submitted.filter((e) => roster.entryInfo(e).ready).length,
        foreign: board.foreignPlayers || 0,
      };
      this.setData({ summary, limit: String(board.maxForeignPlayers ?? ''), busy: false });
    } catch (error) {
      if (rev === this._rosterRevision) this.setData({ ...blank, error: ui.message(error) });
    }
  },
  preview() {
    if (this._closed || this.data.busy || !this.data.summary) return;
    const { orgId, teamId, eventId } = this.data;
    ui.open('roster-album', { orgId, teamId, eventId });
  },
  async decide(action) {
    const { summary, orgId, eventId, reason, limit } = this.data;
    if (this._closed || this.data.busy || !summary) return;
    const eventRule = action === 'limit';
    if (!eventRule && summary.status !== 'SUBMITTED') return;
    let request;
    if (eventRule) {
      if (!/^(0|[1-9][0-9]?)$/.test(limit) || Number(limit) > 60) {
        this.setData({ error: '请填写 0 至 60 之间的整数。' });
        return;
      }
      request = {
        path: '/v1/orgs/' + orgId + '/events/' + eventId + '/roster-rule',
        body: { maxForeignPlayers: Number(limit) },
        title: '保存本届外援上限',
        message: summary.event + '的所有球队都将按每队最多 ' + limit + ' 名外援执行。',
        notice: '本届外援上限已保存。',
      };
    } else if (action === 'return') {
      if (reason.trim().length < 2) {
        this.setData({ error: '请填写至少两个字的退回原因。' });
        return;
      }
      request = {
        path: this.path('/roster-sheet/return'),
        body: { reason: reason.trim() },
        title: '退回本届名单',
        message: summary.event + ' · ' + summary.team + '\n' + reason.trim(),
        notice: summary.deadlinePassed
          ? '名单已退回。报名已截止，保留球员已交资料，领队可修改球队资料后再提交。'
          : '名单已退回，球员可修改后重新提交。',
        status: 'RETURNED',
      };
    } else if (action === 'lock' && summary.total && summary.verified === summary.total) {
      request = {
        path: this.path('/roster-sheet/lock'),
        body: {},
        title: '审核并锁定名单',
        message:
          summary.event +
          ' · ' +
          summary.team +
          '，共 ' +
          summary.total +
          ' 人。锁定后不能替换本届资料和照片。',
        notice: '本届名单已锁定。',
        status: 'LOCKED',
      };
    } else return;
    const rev = this._rosterRevision;
    this.setData({ busy: true, error: '', notice: '' });
    try {
      if (!(await ui.confirm(request.title, request.message)) || rev !== this._rosterRevision)
        return;
      const result = roster.payload(
        await api.getClient().request(request.path, 'POST', request.body),
      );
      if (rev !== this._rosterRevision) return;
      if (
        eventRule
          ? result.eventId !== eventId || result.maxForeignPlayers !== Number(limit)
          : result.status !== request.status
      )
        throw new Error('请重新读取本届审核结果。');
      this.setData({
        summary: request.status ? { ...summary, status: request.status } : summary,
        reason: '',
        notice: request.notice,
      });
    } catch (error) {
      if (rev === this._rosterRevision) this.setData({ error: ui.message(error) });
    } finally {
      if (rev === this._rosterRevision) this.setData({ busy: false });
    }
  },
  saveLimit() {
    return this.decide('limit');
  },
  sendBack() {
    return this.decide('return');
  },
  lock() {
    return this.decide('lock');
  },
});
