const sdk = require('../../utils/booking');
const ui = require('../../utils/ui');
const api = require('../../utils/api');
const model = require('../../utils/player-center');

const desk = require('./desk');
const market = require('../../utils/market-board');
function top() {
  if (typeof wx !== 'undefined' && typeof wx.pageScrollTo === 'function')
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
}
function emptyDesk() {
  return {
    summary: null,
    monthLoading: false,
    marketLoading: false,
    marketError: false,
    feedLimited: false,
    invited: [],
    requests: [],
    negotiating: [],
    counterId: '',
    counterAmount: '',
    counterError: '',
  };
}

const returnPath = '/pages/player-center/index';
const fields = ['displayName', 'heightCm', 'city', 'bio', 'price', 'travel', 'accommodation'];
Page({
  data: {
    ...emptyDesk(),
    tab: 'pending',
    dates: [],
    quickAllowed: false,
    estimate: null,
    authorized: false,
    loginRequired: false,
    loading: false,
    busy: false,
    pending: false,
    pendingInFlight: false,
    error: '',
    message: '',
    profile: null,
    editing: false,
    editorSection: 'PROFILE',
    dirty: false,
    form: model.formFromProfile(null),
    positions: ['控球后卫 PG', '得分后卫 SG', '小前锋 SF', '大前锋 PF', '中锋 C'],
    positionIndex: 0,
    quote: null,
    feeText: '',
  },
  onShow() {
    this._hidden = false;
    this.load();
  },
  onHide() {
    this._hidden = true;
    this._life = (this._life || 0) + 1;
    ui.begin(this);
    this.setData({ loading: false, busy: false });
  },
  onUnload() {
    this._closed = true;
    this._life = (this._life || 0) + 1;
    ui.close(this);
  },
  clearPrivate() {
    this._actor = null;
    this._profile = null;
    this._pending = null;
    this._revision = undefined;
    this._ordersHasMore = false;
    this._settings = null;
    this._feeBps = undefined;
    this._retry = null;
    this.setData({
      ...emptyDesk(),
      tab: 'pending',
      editing: false,
      editorSection: 'PROFILE',
      profile: null,
      form: model.formFromProfile(null),
      authorized: false,
      dirty: false,
      busy: false,
      pending: false,
      pendingInFlight: false,
      error: '',
      message: '',
      dates: [],
      quickAllowed: false,
      estimate: null,
      quote: null,
      feeText: '',
      positionIndex: 0,
    });
  },
  onSessionReset() {
    this._life = (this._life || 0) + 1;
    this.clearPrivate();
    this.setData({ loading: false, loginRequired: true });
  },
  active(token) {
    if (this._hidden || this._closed) return false;
    if (this._revision !== undefined && this._revision !== api.getClient().sessionRevision()) {
      this.onSessionReset();
      return false;
    }
    return ui.live(this, token);
  },
  async load(force) {
    const life = (this._life = (this._life || 0) + 1);
    this.setData({ authorized: false, loading: true, error: '' });
    const session = await ui.session(this, returnPath);
    if (this._closed || this._hidden || life !== this._life) return;
    if (!session) {
      const error = this.data.error;
      this.clearPrivate();
      this.setData({ loading: false, error });
      return;
    }
    const actor = session.user.id;
    const revision = api.getClient().sessionRevision();
    const changed =
      actor !== this._actor || (this._revision !== undefined && this._revision !== revision);
    if (changed) {
      this.clearPrivate();
      this._actor = actor;
      this._revision = revision;
    } else if (force !== true && (this.data.dirty || this._pending)) {
      this.setData({
        authorized: true,
        loginRequired: false,
        loading: false,
        pending: !!this._pending,
        pendingInFlight: !!(this._pending && this._pending.inFlight),
        busy: false,
      });
      // Hidden requests use a previous lifecycle. Resume reads without replacing the draft
      // or submitting a pending command on the player's behalf.
      if (this._profile && (this.data.monthLoading || this.data.marketLoading))
        await this.reloadDesk();
      return;
    }
    const token = ui.begin(this);
    try {
      const workspace = await sdk.workspace();
      if (!this.active(token)) return;
      if (workspace.viewerUserId !== actor) throw new Error('当前账号已变化，请重新读取本人资料');
      if (workspace.ownProfile && workspace.ownProfile.userId !== actor)
        throw new Error('当前资料不属于本人');
      this._settings = workspace.settings;
      this._ordersHasMore = workspace.ordersHasMore;
      this._feeBps = workspace.settings.feeBps;
      this._profile = workspace.ownProfile;
      const profile = this.decorateProfile(workspace.ownProfile);
      const form = model.formFromProfile(workspace.ownProfile);
      this.setData({
        authorized: true,
        loginRequired: false,
        loading: false,
        profile,
        form,
        positionIndex: model.positions.indexOf(form.position),
        ...emptyDesk(),
        editorSection: 'PROFILE',
        editing: !profile,
        dirty: false,
        pending: false,
        busy: false,
        feeText: String(workspace.settings.feeBps / 100) + '%',
      });
      this.updateQuote(form);
      if (profile) await this.readDesk(workspace);
    } catch (error) {
      if (this.active(token)) {
        this._profile = null;
        this.setData({
          authorized: false,
          loading: false,
          profile: null,
          quote: null,
          error: ui.message(error),
          busy: false,
        });
      }
    }
  },
  reloadDesk() {
    this.setData({ ...emptyDesk(), requests: this.data.requests });
    return this.readDesk({
      viewerUserId: this._actor,
      ownProfile: this._profile,
      settings: this._settings,
      ordersHasMore: this._ordersHasMore,
    });
  },
  async readDesk(workspace) {
    const actor = this._actor;
    this.setData({
      requests: workspace.orders ? desk.requests(workspace.orders, actor) : this.data.requests,
      feedLimited: !!workspace.ordersHasMore,
      monthLoading: true,
      marketLoading: true,
    });
    // A failed edit must not strand an earlier monthly request in its loading state.
    const life = this._life,
      profile = this._profile;
    const current = () =>
      !this._hidden &&
      !this._closed &&
      this._life === life &&
      profile === this._profile &&
      actor === this._actor &&
      this._revision === api.getClient().sessionRevision();
    await Promise.all([
      desk
        .monthly(actor)
        .then((summary) => {
          if (current()) this.setData({ summary, monthLoading: false });
        })
        .catch(() => {
          if (current()) this.setData({ summary: null, monthLoading: false });
        }),
      market
        .read(actor, workspace)
        .then((deals) => {
          if (current())
            this.setData({
              ...desk.invitations(deals, this._profile),
              marketLoading: false,
              feedLimited: !!workspace.ordersHasMore || deals.length >= 200,
            });
        })
        .catch(() => {
          if (current()) this.setData({ marketLoading: false, marketError: true });
        }),
    ]);
  },
  changeTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!this.data.busy && ['pending', 'talk', 'accepted'].includes(tab))
      this.setData({ tab, counterId: '', counterError: '' });
  },
  details(e) {
    if (this.data.busy || !this.data.authorized) return;
    const { order, deal } = e.currentTarget.dataset;
    if (order) ui.open('booking-detail', { id: order, view: 'received' });
    else ui.open('market-board', deal ? { tab: 'inbox', deal } : { tab: 'inbox' });
  },
  counter(e) {
    if (this.data.busy || !this.data.authorized) return;
    const row = this.data.invited.find((v) => v.id === e.currentTarget.dataset.id);
    if (row && row.canBid)
      this.setData({
        counterId: this.data.counterId === row.id ? '' : row.id,
        counterAmount: row.amount,
        counterError: '',
      });
  },
  counterInput(e) {
    if (!this.data.busy) this.setData({ counterAmount: e.detail.value, counterError: '' });
  },
  async respond(e) {
    if (
      !this.data.authorized ||
      this.data.editing ||
      this.data.busy ||
      !this._profile ||
      this._profile.status !== 'APPROVED'
    )
      return;
    const { id, action } = e.currentTarget.dataset;
    const row = this.data.invited.find((v) => v.id === id);
    if (
      !row ||
      !(action === 'BID'
        ? row.canBid && this.data.counterId === id
        : action === 'ACCEPT' && row.canAgree)
    )
      return;
    const actor = this._actor;
    const bid = action === 'BID',
      amount = market.yuan(this.data.counterAmount);
    if (bid && !amount)
      return this.setData({ counterError: '请输入 0.01 到 100000 元，最多两位小数' });
    const input = {
      action,
      dealId: id,
      expectedVersion: row.version,
      ...(bid
        ? { serviceFen: amount, profileVersion: this._profile.version }
        : { profileId: this._profile.id }),
    };
    const key = JSON.stringify(input);
    const extras = bid
      ? ui.money(this._profile.travelFen + this._profile.accommodationFen)
      : row.extras;
    // A reply must not cancel a slower, independent monthly read on a dismissed modal.
    const life = this._life,
      current = () =>
        !this._closed &&
        !this._hidden &&
        this._life === life &&
        this._actor === actor &&
        this._revision === api.getClient().sessionRevision();
    this.setData({ busy: true, error: '', message: '' });
    try {
      const op = await ui.confirmOp(
        this,
        bid ? '提交还价' : '同意报价',
        row.teamName +
          ' · ' +
          row.when +
          '\n服务费 ' +
          (bid ? ui.money(amount) : row.price) +
          '，交通食宿 ' +
          extras +
          '。意向不占档、不扣款，转预约后仍需逐场接单。',
      );
      if (!op || !current()) return;
      const commandId =
        this._retry && this._retry.key === key ? this._retry.commandId : await ui.uuid();
      if (!op.valid() || !current()) return;
      this._retry = { key, commandId };
      await market.command({ ...input, commandId });
      if (!current()) return;
      this._retry = null;
      this.setData({
        tab: 'talk',
        message: bid ? '还价已提交，等待领队回复。' : '已同意报价，转预约后还需确认接单。',
        busy: false,
      });
      top();
      await this.load(true);
    } catch (error) {
      if (current()) {
        this.setData({ error: ui.message(error) });
        top();
      }
    } finally {
      if (current()) this.setData({ busy: false });
    }
  },
  decorateProfile(profile) {
    if (!profile) return null;
    return {
      ...profile,
      statusText: model.statusLabels[profile.status],
      nextSlot:
        profile.availability
          .filter((w) => Date.parse(w.endAt) > Date.now())
          .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
          .map((w) => desk.range(w.startAt, w.endAt))[0] || '',
      positionText: ui.position(profile.position),
      priceText: ui.money(profile.priceFen),
      travelText: ui.money(profile.travelFen) + ' + ' + ui.money(profile.accommodationFen),
      windowCount: profile.availability.length,
    };
  },
  login() {
    ui.login(returnPath);
  },
  async refresh() {
    const life = this._life;
    if (this.data.busy || this._pending) return;
    if (
      this.data.dirty &&
      !(await ui.confirm(
        '放弃未保存的资料？',
        '刷新会重新读取本人资料，当前尚未提交的编辑会被放弃。',
      ))
    )
      return;
    if (life !== this._life || this._hidden || this._closed) return;
    this.setData({ dirty: false, editing: false, message: '' });
    this.load(true);
  },
  edit(e) {
    if (!this.data.authorized || this.data.busy || this._pending) return;
    if (this._profile && this._profile.status === 'DISABLED') return;
    const section = e && e.currentTarget.dataset.section;
    const form = model.formFromProfile(this._profile);
    this.setData({
      editing: true,
      editorSection: ['AVAILABILITY', 'FEES'].includes(section) ? section : 'PROFILE',
      dirty: false,
      form,
      positionIndex: model.positions.indexOf(form.position),
      error: '',
      message: '',
    });
    this.updateQuote(form);
    top();
  },
  editSection(e) {
    if (!this.data.authorized || !this.data.editing || this.data.busy || this._pending) return;
    const section = e.currentTarget.dataset.section;
    if (['PROFILE', 'FEES', 'AVAILABILITY'].includes(section)) {
      this.setData({
        editorSection: section,
        ...desk.schedule(this.data.form.availability, ui.today()),
      });
      top();
    }
  },
  async cancelEdit() {
    const life = this._life;
    if (this.data.busy || this._pending) return;
    if (
      this.data.dirty &&
      !(await ui.confirm('放弃当前编辑？', '已提交的服务资料与已有预约不会因此改变。'))
    )
      return;
    if (life !== this._life || this._hidden || this._closed) return;
    this.setData({
      dirty: false,
      editing: !this._profile,
      editorSection: 'PROFILE',
      form: model.formFromProfile(this._profile),
      error: '',
    });
    top();
  },
  input(e) {
    if (this.data.busy || this._pending || !this.data.authorized) return;
    const field = e.currentTarget.dataset.field;
    if (!fields.includes(field)) return;
    const form = { ...this.data.form, [field]: String(e.detail.value), adultConfirmed: false };
    this.setData({ form, dirty: true, error: '' });
    this.updateQuote(form);
  },
  position(e) {
    if (this.data.busy || this._pending) return;
    const index = Number(e.detail.value);
    if (!Number.isInteger(index) || !model.positions[index]) return;
    const form = { ...this.data.form, position: model.positions[index], adultConfirmed: false };
    this.setData({ form, positionIndex: index, dirty: true });
  },
  consent(e) {
    if (this.data.busy || this._pending) return;
    const form = {
      ...this.data.form,
      adultConfirmed: Array.isArray(e.detail.value) && e.detail.value.includes('yes'),
    };
    this.setData({ form, dirty: true });
  },
  selectDate(e) {
    const date = e.currentTarget.dataset.date;
    if (
      !this.data.authorized ||
      !this.data.editing ||
      this.data.busy ||
      this._pending ||
      !this.data.quickAllowed ||
      !this.data.dates.some((d) => d.date === date)
    )
      return;
    const slot = this.data.form.availability[0] || {
      key: 'quick',
      startTime: '18:00',
      endTime: '22:00',
    };
    this.setWindows([{ ...slot, startDate: date, endDate: date }]);
  },
  setWindows(availability) {
    this.setData({
      form: { ...this.data.form, availability, adultConfirmed: false },
      dirty: true,
      error: '',
      ...desk.schedule(availability, ui.today()),
    });
  },
  addWindow() {
    if (this.data.busy || this._pending || this.data.form.availability.length >= 60) return;
    const date = ui.today();
    const key = 'draft-' + (this._windowKey = (this._windowKey || 0) + 1);
    const availability = this.data.form.availability.concat({
      key,
      startDate: date,
      startTime: '18:00',
      endDate: date,
      endTime: '22:00',
    });
    this.setWindows(availability);
  },
  removeWindow(e) {
    if (this.data.busy || this._pending) return;
    const index = Number(e.currentTarget.dataset.index);
    const availability = this.data.form.availability.filter((_, i) => i !== index);
    this.setWindows(availability);
  },
  windowInput(e) {
    if (this.data.busy || this._pending) return;
    const { field, index: rawIndex } = e.currentTarget.dataset;
    const index = Number(rawIndex);
    if (
      !['startDate', 'startTime', 'endDate', 'endTime'].includes(field) ||
      !this.data.form.availability[index]
    )
      return;
    const availability = this.data.form.availability.map((w, i) =>
      i === index ? { ...w, [field]: e.detail.value } : w,
    );
    this.setWindows(availability);
  },
  updateQuote(form) {
    const q = model.quote(form, this._feeBps || 0);
    this.setData({
      ...desk.schedule(form.availability, ui.today()),
      estimate: q
        ? market.priceSummary(
            [{ serviceFen: q.service, travelFen: q.travel, accommodationFen: q.accommodation }],
            this._feeBps,
          )
        : null,
      quote: q
        ? {
            service: ui.money(q.service),
            travel: ui.money(q.travel),
            accommodation: ui.money(q.accommodation),
            platform: ui.money(q.platform),
            total: ui.money(q.total),
          }
        : null,
    });
  },
  async save() {
    if (
      (this._profile && this._profile.status === 'DISABLED') ||
      this.data.busy ||
      !this.data.authorized ||
      (this._pending && this._pending.inFlight)
    )
      return;
    const actor = this._actor,
      token = ui.begin(this);
    let pending = this._pending;
    this.setData({ busy: true, error: '', message: '' });
    try {
      if (!pending) {
        model.profileInput(this.data.form, this._profile ? this._profile.version : 0, 'validation');
        const id = await ui.uuid();
        if (!this.active(token) || this._actor !== actor) return;
        pending = {
          actor,
          payload: model.profileInput(
            this.data.form,
            this._profile ? this._profile.version : 0,
            id,
          ),
          inFlight: false,
        };
        this._pending = pending;
      }
      if (pending.actor !== actor) throw new Error('不能重放其他账号的资料提交');
      pending.inFlight = true;
      this.setData({ pending: true, pendingInFlight: true });
      const saved = await sdk.saveProfile(pending.payload);
      if (!this.active(token) || this._actor !== actor) return;
      if (saved.userId !== actor) throw new Error('返回的本人资料不一致，请重新登录');
      this._profile = saved;
      this._retry = null;
      this._pending = null;
      const form = model.formFromProfile(saved);
      this.setData({
        profile: this.decorateProfile(saved),
        form,
        positionIndex: model.positions.indexOf(form.position),
        editing: false,
        dirty: false,
        pending: false,
        pendingInFlight: false,
        message: '本人资料已保存。公开状态以当前审核结果为准。',
      });
      this.updateQuote(form);
      this.setData({ busy: false });
      top();
      await this.reloadDesk();
    } catch (error) {
      if (this.active(token) && this._actor === actor) {
        top();
        if (Number(error.status) >= 400 && Number(error.status) < 500) this._pending = null;
        this.setData({
          error: ui.message(error),
          pending: !!this._pending,
          pendingInFlight: false,
          message: this._pending
            ? '原提交结果待核对；请用原操作继续核对，不会另换编号重复提交。'
            : '',
        });
      }
    } finally {
      if (pending) pending.inFlight = false;
      if (
        pending &&
        this._pending === pending &&
        !this._hidden &&
        !this._closed &&
        this._actor === actor &&
        this._revision === api.getClient().sessionRevision()
      )
        this.setData({ busy: false, pendingInFlight: false });
      if (this.active(token) && this._actor === actor)
        this.setData({ busy: false, pendingInFlight: false });
    }
  },
  account() {
    ui.open('account');
  },
  received() {
    ui.open('bookings', { view: 'received' });
  },
  performance() {
    ui.open('performance', { own: '1' });
  },
});
