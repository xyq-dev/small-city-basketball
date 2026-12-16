const ui = require('../../utils/ui');
const api = require('../../utils/api');
const booking = require('../../utils/booking');
const market = require('../../utils/market-board');
const steps = {
  PENDING: ['球员申请', '待领队审核。待审不占名额。'],
  APPROVED: ['领队已通过', '请球员本人补齐资料。'],
  REJECTED: ['申请未通过', '可以重新申请。'],
  WITHDRAWN: ['申请已撤回', '需要时重新申请。'],
};
Page({
  data: {
    phase: 'loading',
    message: '',
    title: '',
    summary: '',
    lineupNote: '',
    blockReason: '',
    rows: [],
  },
  onLoad(query = {}) {
    this._deal = market.id(query.deal) ? query.deal : '';
  },
  onShow() {
    this._visible = true;
    return this.load();
  },
  onHide() {
    this._visible = false;
    ui.close(this);
  },
  path() {
    return '/pages/roster-progress/index' + (this._deal ? '?deal=' + this._deal : '');
  },
  async load() {
    if (!this._visible) return;
    this.setData({ phase: 'loading', message: '' });
    try {
      const session = await ui.session(this, this.path());
      if (!session || !this._visible) {
        if (this._visible) this.setData({ phase: 'login' });
        return;
      }
      if (this._deal) return await this.deal(session.user.id);
      const rows = (await api.getClient().request('/v1/me/roster-applications')).data;
      if (!this._visible) return;
      if (!Array.isArray(rows) || !rows.length) {
        this.setData({ phase: 'empty', message: '球员本人申请并补齐资料后，这里显示审核进度。' });
        return;
      }
      this.setData({
        phase: 'ready',
        title: '我的本届申请',
        summary: '本届名册和正式比赛名单分开处理。',
        rows: rows.map((row) => {
          const step = steps[row.status] || ['处理中', row.reviewReason || ''];
          return {
            key: row.id,
            title: row.eventName + ' · ' + row.teamName,
            detail: step[0] + (row.reviewReason ? ' · ' + row.reviewReason : ''),
            next: step[1],
          };
        }),
      });
    } catch (error) {
      if (!this._visible) return;
      const message = ui.message(error);
      this.setData({ phase: /登录/.test(message) ? 'login' : 'error', message });
    }
  },
  async deal(userId) {
    const deals = await market.read(userId, await booking.workspace());
    const deal = deals.find((item) => item.id === this._deal);
    if (!deal || deal.purpose !== 'EVENT' || !deal.eventId) {
      this.setData({ phase: 'empty', message: '这不是一笔可核对的赛事邀请。' });
      return;
    }
    const preview = (
      await api.getClient().request('/v1/player-bookings/market/eligibility-preview', 'POST', {
        orgId: deal.orgId,
        teamId: deal.teamId,
        eventId: deal.eventId,
        matchId: deal.matchId || null,
        profileIds: deal.bids.map((bid) => bid.profileId),
        dealId: deal.id,
      })
    ).data;
    if (!this._visible) return;
    this.setData({
      phase: 'ready',
      title: deal.title,
      summary: preview.canBook ? '名单核对通过，领队可以转预约。' : '当前不能转预约。',
      lineupNote: preview.lineupNote || '',
      blockReason: preview.canBook ? '' : preview.blockReason || '',
      rows: (preview.players || []).map((player) => ({
        key: player.profileId,
        title: player.bookable ? '可以进入正式预约' : '还不能转预约',
        detail: player.message,
        next: player.next,
      })),
    });
  },
  login() {
    ui.login(this.path());
  },
  reload() {
    return this.load();
  },
  back() {
    ui.open('market-board', { tab: 'inbox' });
  },
});
