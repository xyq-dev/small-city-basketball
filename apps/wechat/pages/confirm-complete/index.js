const ui = require('../../utils/ui');
const booking = require('../../utils/booking');
const orders = require('../../utils/booking-orders');
const names = {
  REQUESTED: '待接单',
  ACCEPTED: '已接单',
  ARRIVED: '已到场',
  COMPLETED: '已确认完成',
  DISPUTED: '争议中',
  CANCELLED: '已取消',
};
Page({
  data: { phase: 'loading', message: '', title: '', rows: [], busy: false },
  onLoad(query = {}) {
    this._order = /^[0-9a-f-]{36}$/i.test(query.order || '') ? query.order : '';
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
    return '/pages/confirm-complete/index' + (this._order ? '?order=' + this._order : '');
  },
  async load() {
    if (!this._visible) return;
    if (!this._order) {
      this.setData({ phase: 'empty', message: '请从正式预约进入。结束时间之前不能确认完成。' });
      return;
    }
    this.setData({ phase: 'loading', message: '' });
    try {
      const session = await ui.session(this, this.path());
      if (!session || !this._visible) {
        if (this._visible) this.setData({ phase: 'login' });
        return;
      }
      const order = await booking.get(this._order);
      if (order.buyerUserId !== session.user.id) {
        this.setData({ phase: 'empty', message: '只有下单领队可以逐人确认完成。' });
        return;
      }
      this._items = order.appearances;
      this.setData({
        phase: 'ready',
        title: order.eventName,
        busy: false,
        rows: order.appearances.map((item) => ({
          id: item.id,
          name: item.playerName,
          state: names[item.status] || item.status,
          canComplete: item.canComplete === true,
          hint: item.canComplete
            ? '时段已结束，且已有本人到场记录。'
            : '需本人先到场，并等到结束时间。',
        })),
      });
    } catch (error) {
      if (!this._visible) return;
      const message = ui.message(error);
      this.setData({ phase: /登录/.test(message) ? 'login' : 'error', message, busy: false });
    }
  },
  async complete(event) {
    const item = (this._items || []).find((row) => row.id === event.currentTarget.dataset.id);
    if (!item || this.data.busy || item.canComplete !== true) return;
    this.setData({ busy: true });
    try {
      const payload = orders.command('COMPLETE', item, {}, await ui.uuid(), true);
      await booking.command(this._order, payload);
      await this.load();
    } catch (error) {
      this.setData({ phase: 'error', message: ui.message(error), busy: false });
    }
  },
  login() {
    ui.login(this.path());
  },
  reload() {
    return this.load();
  },
  bookings() {
    ui.open('bookings', { view: 'sent' });
  },
});
