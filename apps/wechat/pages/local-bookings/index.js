const ui = require('../../utils/ui');
const ls = require('../../utils/local-services');
const invalidateConfirmation = (page) => {
  page._confirmOp = (page._confirmOp || 0) + 1;
};
const bookingView = (selected, viewer) => ({
  ...selected,
  canCancel: !!selected.actions?.some((action) => action.type === 'CANCEL'),
  canRespondChange:
    !!selected.change && selected.change.proposedBy !== viewer && selected.canActAs !== 'ADMIN',
});
Page({
  data: {
    orderFilter: 'ALL',
    serviceTab: 'overview',
    termsOpen: false,
    filteredCount: 0,
    items: [],
    selected: null,
    changeSlots: [],
    newSlotId: '',
    reason: '',
    cancelOpen: false,
    cancelReason: '',
    cancelAcknowledged: false,
    cancelReady: false,
    checkinDisplay: null,
    checkinInput: '',
    loading: false,
    busy: false,
    error: '',
    message: '',
    pending: null,
    pendingError: '',
    loginRequired: false,
  },
  onLoad(query = {}) {
    this._alive = true;
    try {
      if (query.sourceId) this._targetBookingId = ls.id(query.sourceId);
    } catch (error) {
      this._routeError = true;
      this.setData({ error: ui.message(error) });
    }
  },
  onShow() {
    this._visible = true;
    if (!this.data.busy) this.load();
  },
  onHide() {
    this._visible = false;
    this._checkinGeneration = (this._checkinGeneration || 0) + 1;
    this.setData({
      checkinDisplay: null,
      checkinInput: '',
      busy: false,
      cancelOpen: false,
      cancelReason: '',
      cancelAcknowledged: false,
      cancelReady: false,
    });
    ui.close(this);
  },
  onUnload() {
    this._alive = false;
    this._visible = false;
    this._checkinGeneration = (this._checkinGeneration || 0) + 1;
    this.setData({ checkinDisplay: null, checkinInput: '' });
    ui.close(this);
  },
  onSessionReset() {
    this._viewer = '';
    this._cancelBooking = null;
    this.setData({
      items: [],
      orderFilter: 'ALL',
      serviceTab: 'overview',
      termsOpen: false,
      filteredCount: 0,
      selected: null,
      changeSlots: [],
      newSlotId: '',
      reason: '',
      cancelOpen: false,
      cancelReason: '',
      cancelAcknowledged: false,
      cancelReady: false,
      checkinDisplay: null,
      checkinInput: '',
      pending: null,
      pendingError: '',
      loading: false,
      busy: false,
      loginRequired: true,
      message: '',
      error: '登录身份已变化，请重新读取。',
    });
  },
  login() {
    ui.login('/pages/local-bookings/index');
  },
  async load(selectedId, confirmedMessage = '') {
    if (this._routeError || this.data.busy) return;
    const targetId =
      typeof selectedId === 'string' ? selectedId : this.data.selected?.id || this._targetBookingId;
    this._cancelBooking = null;
    invalidateConfirmation(this);
    ui.begin(this);
    this.setData({
      loading: true,
      error: '',
      message: confirmedMessage,
      cancelOpen: false,
      cancelReason: '',
      cancelAcknowledged: false,
      cancelReady: false,
      items: [],
      selected: null,
      changeSlots: [],
      newSlotId: '',
      checkinDisplay: null,
      checkinInput: '',
    });
    const session = await ui.session(this, '/pages/local-bookings/index');
    if (!this._alive || !session) return;
    if (this._viewer && this._viewer !== session.user.id) this.onSessionReset();
    this._viewer = session.user.id;
    ls.loadPending(this);
    const token = ui.begin(this);
    try {
      const items = await ls.repository().bookings();
      if (ui.live(this, token)) {
        const target = targetId ? items.find((item) => item.id === targetId) : null;
        this.setData({
          items,
          selected: target ? bookingView(target, this._viewer) : null,
          serviceTab: 'overview',
          termsOpen: false,
          loading: false,
          loginRequired: false,
          error: targetId && !target ? '当前账号无法查看对应订单，请从订单列表重新核对。' : '',
          filteredCount: items.filter(
            (x) => this.data.orderFilter === 'ALL' || x.canActAs === this.data.orderFilter,
          ).length,
        });
      }
    } catch (e) {
      if (ui.live(this, token)) this.setData({ loading: false, error: ui.message(e) });
    }
  },
  filterOrders(e) {
    if (this.data.busy || this.data.loading) return;
    const key = e.currentTarget.dataset.key;
    if (!['ALL', 'BUYER', 'PROVIDER'].includes(key)) return;
    invalidateConfirmation(this);
    this._checkinGeneration = (this._checkinGeneration || 0) + 1;
    this.setData({
      orderFilter: key,
      filteredCount: this.data.items.filter((x) => key === 'ALL' || x.canActAs === key).length,
      selected: null,
      checkinDisplay: null,
      checkinInput: '',
    });
  },
  serviceTab(e) {
    if (this.data.busy || !this.data.selected) return;
    const key = e.currentTarget.dataset.key;
    if (['overview', 'actions'].includes(key)) this.setData({ serviceTab: key });
  },
  toggleTerms() {
    if (!this.data.busy && this.data.selected) this.setData({ termsOpen: !this.data.termsOpen });
  },
  backToBooking() {
    if (this.data.busy || this.data.pending || this.data.pendingError) return;
    if (this.data.cancelOpen) this.dismissCancel();
    else this.setData({ serviceTab: 'overview' });
  },
  closeBooking() {
    if (this.data.busy) return;
    invalidateConfirmation(this);
    ui.begin(this);
    this._checkinGeneration = (this._checkinGeneration || 0) + 1;
    this.setData({
      selected: null,
      changeSlots: [],
      newSlotId: '',
      reason: '',
      cancelOpen: false,
      cancelReason: '',
      cancelAcknowledged: false,
      cancelReady: false,
      checkinDisplay: null,
      checkinInput: '',
      serviceTab: 'overview',
      termsOpen: false,
    });
  },
  trade() {
    const row = this.data.selected;
    if (row && !this.data.busy)
      wx.navigateTo({
        url: '/pages/trade-order/index?kind=LOCAL_BOOKING&sourceId=' + encodeURIComponent(row.id),
      });
  },
  select(e) {
    if (this.data.busy) return;
    invalidateConfirmation(this);
    ui.begin(this);
    const selected = this.data.items.find((r) => r.id === e.currentTarget.dataset.id);
    if (selected)
      this.setData({
        serviceTab: 'overview',
        termsOpen: false,
        selected: bookingView(selected, this._viewer),
        changeSlots: [],
        newSlotId: '',
        reason: '',
        cancelOpen: false,
        cancelReason: '',
        cancelAcknowledged: false,
        cancelReady: false,
        checkinDisplay: null,
        checkinInput: '',
      });
  },
  input(e) {
    if (!this.data.busy) {
      const f = e.currentTarget.dataset.field === 'checkinInput' ? 'checkinInput' : 'reason';
      this.setData({ [f]: e.detail.value });
    }
  },
  startCancel() {
    const row = this.data.selected;
    if (!row?.canCancel || this.data.busy || this.data.pending || this.data.pendingError) return;
    invalidateConfirmation(this);
    ui.begin(this);
    this._cancelBooking = { id: row.id, version: row.version };
    this.setData({
      cancelOpen: true,
      cancelReason: '',
      cancelAcknowledged: false,
      cancelReady: false,
      error: '',
      message: '',
    });
  },
  cancelInput(e) {
    if (this.data.busy || this.data.pending || this.data.pendingError || !this.data.cancelOpen)
      return;
    invalidateConfirmation(this);
    const cancelReason = String(e.detail.value || '');
    const length = cancelReason.trim().length;
    this.setData({
      cancelReason,
      cancelReady: length >= 4 && length <= 500 && this.data.cancelAcknowledged,
    });
  },
  cancelConsent(e) {
    if (this.data.busy || this.data.pending || this.data.pendingError || !this.data.cancelOpen)
      return;
    invalidateConfirmation(this);
    const cancelAcknowledged = Array.isArray(e.detail.value) && e.detail.value.includes('cancel');
    const length = this.data.cancelReason.trim().length;
    this.setData({
      cancelAcknowledged,
      cancelReady: cancelAcknowledged && length >= 4 && length <= 500,
    });
  },
  dismissCancel() {
    if (this.data.busy || this.data.pending) return;
    invalidateConfirmation(this);
    ui.begin(this);
    this._cancelBooking = null;
    this.setData({
      cancelOpen: false,
      cancelReason: '',
      cancelAcknowledged: false,
      cancelReady: false,
      error: '',
    });
  },
  async choices() {
    const row = this.data.selected;
    if (!row || !row.canChange || this.data.busy) return;
    const token = ui.begin(this);
    try {
      const detail = await ls.repository().detail(row.listingId);
      if (ui.live(this, token) && this.data.selected && this.data.selected.id === row.id)
        this.setData({
          changeSlots: detail.slots.filter((s) => s.available && s.id !== row.slotId),
          newSlotId: '',
        });
    } catch (e) {
      if (ui.live(this, token)) this.setData({ error: ui.message(e) });
    }
  },
  chooseSlot(e) {
    if (!this.data.busy) this.setData({ newSlotId: e.currentTarget.dataset.id });
  },
  async command(e) {
    const row = this.data.selected;
    if (!row || this.data.busy || this.data.pending || this.data.pendingError) return;
    try {
      const type = e.currentTarget.dataset.type;
      if (type === 'CANCEL') {
        if (!this.data.cancelOpen) return this.startCancel();
        if (
          !row.canCancel ||
          this._cancelBooking?.id !== row.id ||
          this._cancelBooking?.version !== row.version
        )
          throw new Error('预约状态已变化，请重新读取后核对是否可取消。');
        if (!this.data.cancelAcknowledged)
          throw new Error('请先确认取消对场地占用与关联球队约赛的影响。');
      }
      const body = {
        expectedVersion: row.version,
        type,
        reason: ls.text(
          type === 'CANCEL' ? this.data.cancelReason : this.data.reason,
          type === 'CANCEL' ? '取消原因' : '履约或改期说明',
          4,
          500,
        ),
      };
      if (type === 'REDEEM_CHECKIN') body.checkinCode = ls.checkinCode(this.data.checkinInput);
      if (type === 'PROPOSE_CHANGE') {
        if (!this.data.changeSlots.some((s) => s.id === this.data.newSlotId))
          throw new Error('请先选择一个新的有效档期。');
        body.newSlotId = this.data.newSlotId;
      }
      const names = {
        CONFIRM: '确认球场预约',
        ACCEPT: '接单',
        DECLINE: '拒绝订单',
        CANCEL: '取消预约',
        ARRIVE: '本人登记到场',
        REDEEM_CHECKIN: '核销球场到场',
        DELIVER: '登记交付',
        COMPLETE: '确认服务完成',
        DISPUTE: '提出履约争议',
        PROPOSE_CHANGE: '提出改期',
        ACCEPT_CHANGE: '确认对方改期',
        REJECT_CHANGE: '拒绝对方改期',
      };
      const result = await ls.write(this, {
        path: '/v1/local-bookings/' + row.id + '/commands',
        body,
        label: names[type],
        content:
          row.title +
          '，' +
          row.timeText +
          '，' +
          row.address +
          '。' +
          (type === 'ACCEPT_CHANGE'
            ? '确认后将同一事务释放旧档期并占用新档期，冲突时保持原档期。'
            : type === 'PROPOSE_CHANGE'
              ? '改期需要另一方重新确认，在此之前保留原档期。'
              : type === 'CANCEL'
                ? '取消会释放未履约占用，并取消关联球队约赛。'
                : '请按真实履约事实操作。'),
      });
      if (result) await this.load(row.id, this.data.message);
    } catch (e) {
      this.setData({ error: ui.message(e) });
    }
  },
  async issueCheckin() {
    const row = this.data.selected,
      generation = this._checkinGeneration || 0,
      actor = this._viewer;
    if (!row || !row.canIssueCheckin) return;
    try {
      const value = await ls.write(this, {
        path: '/v1/local-bookings/' + row.id + '/checkin',
        body: { expectedVersion: row.version },
        label: '生成或换发现场核销码',
        content:
          row.title +
          '，' +
          row.timeText +
          '。仅在现场临近服务时段生成；换发会立即作废旧码。请当面向实际经营方出示，码只在本页显示一次，离开即清除。',
      });
      if (!value) return;
      await this.load();
      if (
        !this._alive ||
        !this._visible ||
        generation !== (this._checkinGeneration || 0) ||
        actor !== this._viewer
      )
        return;
      this.select({ currentTarget: { dataset: { id: row.id } } });
      this.setData({
        serviceTab: 'actions',
        checkinDisplay: value.checkin
          ? { ...value.checkin, expiresText: ui.localTime(value.checkin.expiresAt, true) }
          : null,
        message: value.checkin
          ? '现场核销码已生成，请当面出示给实际经营方。'
          : '原签发已确认。出于安全原码不再显示；如确需使用，可明确换发新码使旧码失效。',
      });
    } catch (e) {
      if (this._alive) this.setData({ error: ui.message(e) });
    }
  },
  copyCheckin() {
    const c = this.data.checkinDisplay;
    if (c && typeof wx.setClipboardData === 'function') wx.setClipboardData({ data: c.code });
  },
  governance(e) {
    const row = this.data.selected,
      review = e.currentTarget.dataset.kind === 'review';
    if (
      this.data.busy ||
      !row ||
      row.canActAs === 'ADMIN' ||
      !this.data.items.some((v) => v.id === row.id) ||
      (review && row.status !== 'COMPLETED')
    )
      return;
    ui.open(review ? 'governance-reviews' : 'governance', {
      sourceKind: 'LOCAL_BOOKING',
      sourceId: ls.id(row.id),
    });
  },
  navigate() {
    const r = this.data.selected;
    if (r) ls.navigate(r.location, r.address, r.title);
  },
  openCurrent() {
    if (this.data.selected || this.data.busy) return;
    const row = (this.data.items || []).find(
      (item) => this.data.orderFilter === 'ALL' || item.canActAs === this.data.orderFilter,
    );
    if (!row) return;
    this.select({ currentTarget: { dataset: { id: row.id } } });
  },
  find() {
    ls.open('local');
  },
  matchups() {
    ls.open('local-matchups');
  },
  async recover() {
    const value = await ls.recover(this);
    if (value)
      await this.load(
        value.resourceType === 'BOOKING' ? value.resourceId : undefined,
        this.data.message,
      );
    return value;
  },
  async retry() {
    const pending = this.data.pending,
      generation = this._checkinGeneration || 0,
      actor = this._viewer;
    const value = await ls.retry(this);
    if (value && pending && /\/checkin$/.test(pending.path)) {
      await this.load();
      if (
        this._alive &&
        this._visible &&
        generation === (this._checkinGeneration || 0) &&
        actor === this._viewer
      ) {
        this.select({ currentTarget: { dataset: { id: value.resourceId } } });
        this.setData({
          serviceTab: 'actions',
          checkinDisplay: value.checkin
            ? { ...value.checkin, expiresText: ui.localTime(value.checkin.expiresAt, true) }
            : null,
          message: value.checkin
            ? '原签发请求现已确认，请当面出示本次核销码。'
            : '原签发已确认，原码出于安全不能重显；如确需使用请明确换发。',
        });
      }
    } else if (value) {
      this.setData({ checkinInput: '' });
      await this.load(
        value.resourceType === 'BOOKING' ? value.resourceId : undefined,
        this.data.message,
      );
    }
    return value;
  },
});
