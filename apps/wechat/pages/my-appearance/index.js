const ui = require('../../utils/ui');
const booking = require('../../utils/booking');
const orders = require('../../utils/booking-orders');
const names = {
  REQUESTED: '待接单',
  ACCEPTED: '已接单，等待报到',
  ARRIVED: '已声明到场',
  COMPLETED: '领队已确认完成',
  DISPUTED: '争议处理中',
  CANCELLED: '已取消',
  DECLINED: '已拒绝',
  EXPIRED: '已超时',
};
Page({
  data: {
    phase: 'loading',
    message: '',
    title: '',
    when: '',
    venue: '',
    name: '',
    state: '',
    hint: '',
    canArrive: false,
    confirmed: false,
    busy: false,
  },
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
    return '/pages/my-appearance/index' + (this._order ? '?order=' + this._order : '');
  },
  async load() {
    if (!this._visible) return;
    if (!this._order) {
      this.setData({ phase: 'empty', message: '从正式预约进入后，只能由出场球员本人声明到场。' });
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
      const mine = order.appearances.find((item) => item.playerUserId === session.user.id);
      if (!mine) {
        this.setData({
          phase: 'empty',
          message: '这张预约里没有你本人的出场。不能代替其他球员到场。',
        });
        return;
      }
      this._item = mine;
      this.setData({
        phase: 'ready',
        title: order.eventName,
        when: mine.startAt ? ui.localTime(mine.startAt, true) : '',
        venue: mine.venue,
        name: mine.playerName,
        state: names[mine.status] || mine.status,
        hint: mine.canArrive
          ? '报到前 30 分钟至结束后 24 小时内可以声明到场。'
          : '当前还不能声明到场。',
        canArrive: mine.canArrive === true,
        confirmed: false,
        busy: false,
      });
    } catch (error) {
      if (!this._visible) return;
      const message = ui.message(error);
      this.setData({ phase: /登录/.test(message) ? 'login' : 'error', message, busy: false });
    }
  },
  confirm() {
    if (!this.data.busy) this.setData({ confirmed: !this.data.confirmed });
  },
  async arrive() {
    if (this.data.busy || !this.data.canArrive || !this.data.confirmed || !this._item) return;
    this.setData({ busy: true, message: '' });
    try {
      const payload = orders.command('ARRIVE', this._item, {}, await ui.uuid(), true);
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
    ui.open('bookings');
  },
});
