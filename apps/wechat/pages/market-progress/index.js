const ui = require('../../utils/ui');
const booking = require('../../utils/booking');
const market = require('../../utils/market-board');
const labels = { INVITED: '待接单', OFFERED: '待领队回复', ACCEPTED: '已接单', DECLINED: '已退出' };
Page({
  data: {
    phase: 'loading',
    message: '',
    title: '',
    when: '',
    venue: '',
    purpose: '',
    rows: [],
    orderId: '',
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
    return '/pages/market-progress/index' + (this._deal ? '?deal=' + this._deal : '');
  },
  async load() {
    if (!this._visible) return;
    if (!this._deal) {
      this.setData({
        phase: 'empty',
        message: '从市场订单进入后，这里显示每人的接单、到场和完成进度。',
      });
      return;
    }
    this.setData({ phase: 'loading', message: '' });
    try {
      const session = await ui.session(this, this.path());
      if (!session || !this._visible) {
        if (this._visible) this.setData({ phase: 'login' });
        return;
      }
      const deals = await market.read(session.user.id, await booking.workspace());
      if (!this._visible) return;
      const deal = deals.find((item) => item.id === this._deal);
      if (!deal) {
        this.setData({ phase: 'denied', message: '没有找到这笔市场订单，或当前账号无权查看。' });
        return;
      }
      this.setData({
        phase: 'ready',
        title: deal.title,
        when: deal.when,
        venue: deal.venue,
        purpose: deal.purposeText,
        orderId: deal.orderId || '',
        rows: deal.bids.map((bid) => ({
          profileId: bid.profileId,
          name: bid.name,
          role: bid.role,
          state: labels[bid.status] || bid.state,
          price: bid.price,
        })),
      });
    } catch (error) {
      if (!this._visible) return;
      const message = ui.message(error);
      this.setData({ phase: /登录/.test(message) ? 'login' : 'error', message });
    }
  },
  login() {
    ui.login(this.path());
  },
  reload() {
    return this.load();
  },
  order() {
    if (this.data.orderId) ui.open('booking-detail', { id: this.data.orderId, view: 'sent' });
  },
  market() {
    ui.open('market');
  },
});
