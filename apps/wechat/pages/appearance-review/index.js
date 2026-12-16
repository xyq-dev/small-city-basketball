const ui = require('../../utils/ui');
const api = require('../../utils/api');
const booking = require('../../utils/booking');
Page({
  data: {
    phase: 'loading',
    message: '',
    title: '',
    name: '',
    stars: [1, 2, 3, 4, 5],
    score: 5,
    body: '',
    consent: false,
    busy: false,
  },
  onLoad(query = {}) {
    this._order = /^[0-9a-f-]{36}$/i.test(query.order || '') ? query.order : '';
    this._appearance = /^[0-9a-f-]{36}$/i.test(query.appearance || '') ? query.appearance : '';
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
    return (
      '/pages/appearance-review/index?order=' +
      (this._order || '') +
      '&appearance=' +
      (this._appearance || '')
    );
  },
  async load() {
    if (!this._visible) return;
    if (!this._order || !this._appearance) {
      this.setData({ phase: 'empty', message: '请从已确认完成的出场进入。未完成的预约不能评价。' });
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
      const item = order.appearances.find((row) => row.id === this._appearance);
      const party = item && [order.buyerUserId, item.playerUserId].includes(session.user.id);
      if (!item || !party || item.status !== 'COMPLETED') {
        this.setData({
          phase: 'empty',
          message: '只有这场的领队或出场球员，可以在确认完成后评价。',
        });
        return;
      }
      this.setData({ phase: 'ready', title: order.eventName, name: item.playerName, busy: false });
    } catch (error) {
      if (!this._visible) return;
      const message = ui.message(error);
      this.setData({ phase: /登录/.test(message) ? 'login' : 'error', message, busy: false });
    }
  },
  star(event) {
    const score = Number(event.currentTarget.dataset.score);
    if (!this.data.busy && score >= 1 && score <= 5) this.setData({ score });
  },
  body(event) {
    if (!this.data.busy) this.setData({ body: String(event.detail.value || '') });
  },
  consent() {
    if (!this.data.busy) this.setData({ consent: !this.data.consent });
  },
  async submit() {
    const body = this.data.body.trim();
    if (this.data.busy || !this.data.consent || !body) return;
    this.setData({ busy: true, message: '' });
    try {
      await api.getClient().request('/v1/me/governance/reviews', 'POST', {
        commandId: await ui.uuid(),
        sourceKind: 'PLAYER_BOOKING',
        sourceId: this._appearance,
        score: this.data.score,
        body,
        publicConsent: true,
      });
      this.setData({ phase: 'success', busy: false, body: '', consent: false });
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
