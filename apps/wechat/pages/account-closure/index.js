const api = require('../../utils/api');
const ui = require('../../utils/ui');
const mobile = require('../../utils/mobile-auth');
const root = '/v1/account-closure';
const statuses = {
  PENDING: '等待注销检查',
  BLOCKED: '有事项需要先处理',
  CANCELLED: '已取消申请',
  EXPIRED_AUTH: '账号安全信息已变化，请重新申请',
  CLOSED: '账号已注销',
};
const reasons = {
  TRAINING_SERVICE_UNRESOLVED: '培训报名、剩余课次或教练授课尚未结束，请先处理',
  TRAINING_MONEY_UNRESOLVED: '培训扣课异议或退款结果尚未核实',
  MATCHING_INTENT_UNRESOLVED: '还有未结束的撮合意向，请先撤回或处理',
  MATCHING_SOURCE_UNRESOLVED: '撮合生成的原预约尚未结束',
  DISPATCH_INTENT_UNRESOLVED: '跨城派单的邀约、差旅审核或人员锁位尚未结束',
  DISPATCH_SOURCE_UNRESOLVED: '跨城派单生成的原服务尚未结束',
  SPONSOR_SERVICE_UNRESOLVED: '广告商业合同或履约尚未结束',
  SPONSOR_MONEY_UNRESOLVED: '广告分账、退款回退或追回尚未核实',
  OWNER_TRANSFER_REQUIRED: '请先移交仍在运营的机构负责人权限',
  SOFTWARE_MONEY_UNRESOLVED: '平台套餐付款或退款尚未处理完成',
  PLAYER_SERVICE_UNRESOLVED: '球员预约或履约尚未结束',
  LOCAL_SERVICE_UNRESOLVED: '球场或人员服务尚未结束',
  TEAM_MATCHUP_UNRESOLVED: '球队约赛尚未结束',
  DISPUTE_UNRESOLVED: '争议或申诉尚未处理完成',
};
const pendingKey = (actor) => 'scb-account-closure-v1:' + actor;
function clearPending(actor, commandId) {
  const key = pendingKey(actor);
  const old = wx.getStorageSync(key);
  if (old && old.clientRequestId === commandId) wx.removeStorageSync(key);
}
Page({
  data: {
    loading: false,
    busy: false,
    loginRequired: false,
    enabled: false,
    reauthMethod: '',
    wechatAvailable: false,
    phoneAvailable: false,
    reauthConsent: false,
    phoneNumber: '',
    phoneReady: false,
    smsCode: '',
    smsReady: false,
    codeReady: false,
    smsRemaining: 0,
    confirmed: false,
    coolingOffDays: 0,
    dayOptions: ['立即检查', '1天', '2天', '3天', '4天', '5天', '6天', '7天'],
    request: null,
    pending: false,
    error: '',
    message: '',
    activeView: 'check',
    figmaClosurePreview: false,
    figmaOrderStatus: '',
    closureTabs: [
      { key: 'check', label: '检查结果' },
      { key: 'request', label: '注销申请' },
    ],
  },
  onShow() {
    this._closed = false;
    this.clearProof();
    this.setData({ busy: false, confirmed: false });
    this.load();
  },
  onHide() {
    ui.close(this);
    this.clearProof();
    this.setData({ confirmed: false });
  },
  onUnload() {
    this.onHide();
  },
  onSessionReset() {
    this._actor = null;
    this.clearProof();
    this.setData({
      reauthMethod: '',
      wechatAvailable: false,
      phoneAvailable: false,
      confirmed: false,
      request: null,
      pending: false,
      enabled: false,
      busy: false,
      loginRequired: true,
      message: '当前会话已失效。如曾提交注销，请先核对结果，不要重复操作。',
    });
  },
  clearProof() {
    if (this.smsTimer) clearTimeout(this.smsTimer);
    this.smsTimer = null;
    this.attempt = null;
    this.setData({
      reauthConsent: false,
      phoneNumber: '',
      phoneReady: false,
      smsCode: '',
      smsReady: false,
      codeReady: false,
      smsRemaining: 0,
    });
  },
  input(e) {
    if (this.data.busy) return;
    const field = e.currentTarget.dataset.field;
    if (field === 'phoneNumber') {
      if (this.smsTimer) clearTimeout(this.smsTimer);
      this.attempt = null;
      this.setData({
        phoneNumber: e.detail.value,
        phoneReady: mobile.validPhone(e.detail.value),
        smsCode: '',
        smsReady: false,
        codeReady: false,
        smsRemaining: 0,
      });
    } else if (field === 'smsCode')
      this.setData({ smsCode: e.detail.value, codeReady: mobile.validSms(e.detail.value) });
  },
  chooseProof(e) {
    if (this.data.busy) return;
    const method = e.currentTarget.dataset.method;
    if (
      (method === 'WECHAT' && this.data.wechatAvailable) ||
      (method === 'PHONE' && this.data.phoneAvailable)
    ) {
      this.clearProof();
      this.setData({ reauthMethod: method });
    }
  },
  consentProof(e) {
    if (this.data.busy) return;
    const reauthConsent = e.detail.value.includes('yes');
    this.clearProof();
    this.setData({ reauthConsent });
  },
  currentOperation() {
    const pending = this._actor && wx.getStorageSync(pendingKey(this._actor));
    return pending
      ? pending.operation
      : this.data.request && this.data.request.canCancel
        ? 'CANCEL'
        : 'REQUEST';
  },
  smsTick() {
    if (this.smsTimer) clearTimeout(this.smsTimer);
    this.smsTimer = null;
    if (!this.attempt || this._closed) return;
    const now = Date.now();
    if (Date.parse(this.attempt.value.expiresAt) <= now) {
      this.attempt = null;
      this.setData({ smsReady: false, smsCode: '', codeReady: false, smsRemaining: 0 });
      return;
    }
    this.setData({
      smsRemaining: Math.max(0, Math.ceil((this.attempt.resendAt - now) / 1000)),
      smsReady: true,
    });
    this.smsTimer = setTimeout(() => this.smsTick(), 1000);
    if (typeof this.smsTimer?.unref === 'function') this.smsTimer.unref();
  },
  async sendSms() {
    if (
      this.data.busy ||
      this.data.loading ||
      !this._actor ||
      this._closed ||
      !this.data.reauthConsent ||
      this.data.reauthMethod !== 'PHONE' ||
      !this.data.phoneAvailable ||
      !mobile.validPhone(this.data.phoneNumber) ||
      this.data.smsRemaining > 0
    )
      return;
    const client = api.getClient();
    const actor = this._actor;
    const before = mobile.snapshot(client);
    const t = ui.hold(this);
    const operation = this.currentOperation();
    const phoneNumber = this.data.phoneNumber;
    this.setData({ busy: true, error: '', message: '' });
    try {
      const value = await mobile.challenge(client, {
        method: 'PHONE',
        purpose: 'REAUTH',
        action: operation === 'REQUEST' ? 'CLOSE_REQUEST' : 'CLOSE_CANCEL',
        phoneNumber,
      });
      if (!ui.held(this, t) || actor !== this._actor || !mobile.same(client, before)) return;
      this.attempt = { value, before, operation, phoneNumber, resendAt: Date.now() + 60000 };
      this.smsTick();
      this.setData({ message: '验证码已发送，请在有效期内填写。' });
    } catch (e) {
      if (ui.held(this, t) && actor === this._actor) this.setData({ error: ui.message(e) });
    } finally {
      if (ui.held(this, t) && actor === this._actor) this.setData({ busy: false });
    }
  },
  chooseDays(e) {
    if (!this.data.busy && !this.data.pending) {
      const days = Number(e.detail.value);
      if (Number.isInteger(days) && days >= 0 && days <= 7) this.setData({ coolingOffDays: days });
    }
  },
  confirmTerms(e) {
    if (!this.data.busy) this.setData({ confirmed: e.detail.value.includes('close') });
  },
  changeView(e) {
    const key = e.detail?.key || e.currentTarget?.dataset?.key;
    if (!this.data.busy && ['check', 'request'].includes(key)) this.setData({ activeView: key });
  },
  async load() {
    if (this.data.busy) return;
    const t = ui.begin(this);
    this.setData({ loading: true, error: '' });
    try {
      const session = await ui.session(this, '/pages/account-closure/index');
      if (!session || !ui.live(this, t)) return;
      this._actor = session.user.id;
      const result = (await api.getClient().request(root + '/me')).data;
      if (!ui.live(this, t)) return;
      this.apply(result);
      let wechatAvailable = false,
        phoneAvailable = false;
      try {
        const client = api.getClient();
        const [cap, bound] = await Promise.all([
          client.request(mobile.root + '/capabilities'),
          client.request(mobile.root + '/status'),
        ]);
        if (!ui.live(this, t)) return;
        const state = mobile.status(bound.data);
        wechatAvailable = cap.data.wechatLogin === true && state.wechatBound;
        phoneAvailable = cap.data.phoneLogin === true && state.phoneBound;
      } catch (e) {
        if (!ui.live(this, t)) return;
        if (e.status === 401 || e.code === 'SESSION_CHANGED') throw e;
      }
      this.setData({
        wechatAvailable,
        phoneAvailable,
        reauthMethod: wechatAvailable ? 'WECHAT' : phoneAvailable ? 'PHONE' : '',
      });
      this.setData({ pending: !!wx.getStorageSync(pendingKey(this._actor)) });
    } catch (e) {
      if (ui.live(this, t)) this.setData({ error: ui.message(e) });
    } finally {
      if (ui.live(this, t)) this.setData({ loading: false });
    }
  },
  apply(result) {
    const r = result.request;
    this.setData({
      enabled: result.enabled === true,
      request: r
        ? {
            ...r,
            label: statuses[r.status] || '请重新读取状态',
            canCancel: ['PENDING', 'BLOCKED'].includes(r.status),
            executeText: ui.localTime(r.executeAfter, true),
            blockers: (r.blockers || []).map(
              (v) => reasons[v] || '相关事项尚未处理完成（' + v + '）',
            ),
          }
        : null,
    });
  },
  requestClosure() {
    return this.write('REQUEST');
  },
  cancelClosure() {
    return this.write('CANCEL');
  },
  retry() {
    if (!this._actor) return;
    const p = wx.getStorageSync(pendingKey(this._actor));
    if (p) return this.write(p.operation, p);
  },
  async write(operation, original) {
    if (this.data.busy || this.data.loading || !this._actor || this._closed) return;
    if (!original && this.data.pending) return;
    if (operation === 'REQUEST' && (!this.data.enabled || !this.data.confirmed)) {
      this.setData({ error: '请确认注销影响及当前检查能力。' });
      return;
    }
    if (!this.data.reauthConsent || !['WECHAT', 'PHONE'].includes(this.data.reauthMethod)) {
      this.setData({ error: '请先选择已绑定的登录方式并明确同意本次身份核验。' });
      return;
    }
    const method = this.data.reauthMethod;
    if (!(method === 'WECHAT' ? this.data.wechatAvailable : this.data.phoneAvailable)) return;
    const client = api.getClient();
    const before = mobile.snapshot(client);
    const pending = this.attempt;
    if (
      method === 'PHONE' &&
      (!pending ||
        pending.operation !== operation ||
        !mobile.same(client, pending.before) ||
        pending.phoneNumber !== this.data.phoneNumber ||
        !mobile.validSms(this.data.smsCode))
    ) {
      this.setData({ error: '请为当前操作重新获取验证码并填写6位短信验证码。' });
      return;
    }
    const t = ui.hold(this);
    const actor = this._actor;
    this.setData({ busy: true, error: '', message: '' });
    let command;
    let writeStarted = false;
    try {
      const confirmed = await ui.confirm(
        '确认账号操作',
        operation === 'REQUEST'
          ? '检查通过后账号将不可恢复。比赛及必要财务历史会按保留规则保存。'
          : '取消后不会再执行本次注销。',
      );
      if (!confirmed || !ui.held(this, t) || actor !== this._actor) return;
      const id = original ? original.clientRequestId : await ui.uuid();
      if (!ui.held(this, t) || actor !== this._actor) return;
      command = original || {
        operation,
        clientRequestId: id,
        ...(operation === 'REQUEST'
          ? { coolingOffDays: this.data.coolingOffDays }
          : { requestId: this.data.request.id, expectedVersion: this.data.request.version }),
      };
      const action = operation === 'REQUEST' ? 'CLOSE_REQUEST' : 'CLOSE_CANCEL';
      if (!mobile.same(client, before)) return;
      let proof;
      if (method === 'WECHAT') {
        const attempt = await mobile.challenge(client, { method, purpose: 'REAUTH', action });
        if (!ui.held(this, t) || actor !== this._actor || !mobile.same(client, before)) return;
        const code = await mobile.wxCode();
        if (!ui.held(this, t) || actor !== this._actor || !mobile.same(client, before)) return;
        proof = await mobile.verify(client, attempt, code, undefined, 'REAUTH');
      } else
        proof = await mobile.verify(
          client,
          pending.value,
          this.data.smsCode,
          pending.phoneNumber,
          'REAUTH',
        );
      if (!ui.held(this, t) || actor !== this._actor || !mobile.same(client, before)) return;
      if (!proof || typeof proof.reauthToken !== 'string' || !proof.reauthToken)
        throw new Error('身份核验未完成');
      this.clearProof();
      // Persist only durable operation metadata; proof tokens and SMS codes stay in memory.
      wx.setStorageSync(pendingKey(actor), command);
      this.setData({ pending: true });
      const { operation: _, ...payload } = command;
      writeStarted = true;
      const result = (
        await api
          .getClient()
          .request(root + (operation === 'REQUEST' ? '/requests' : '/cancel'), 'POST', {
            ...payload,
            reauthToken: proof.reauthToken,
          })
      ).data;
      clearPending(actor, id);
      if (!ui.held(this, t) || actor !== this._actor) return;
      this.apply({ enabled: this.data.enabled, request: result });
      this.setData({
        pending: false,
        confirmed: false,
        message:
          operation === 'REQUEST'
            ? '申请已受理，尚不代表账号已注销。请刷新查看检查结果。'
            : '原申请已取消或已结束。',
      });
    } catch (e) {
      if (
        writeStarted &&
        !original &&
        command &&
        e.status >= 400 &&
        e.status < 500 &&
        ![408, 429].includes(e.status)
      )
        clearPending(actor, command.clientRequestId);
      if (ui.held(this, t) && actor === this._actor) {
        if (
          !writeStarted &&
          method === 'PHONE' &&
          this.attempt === pending &&
          mobile.same(client, pending.before) &&
          mobile.retryableSmsCode(e, pending.value)
        ) {
          this.setData({ smsCode: '', codeReady: false });
        } else this.clearProof();
        this.setData({
          pending: !!wx.getStorageSync(pendingKey(actor)),
          error: ui.message(e),
        });
      }
    } finally {
      if (ui.held(this, t) && actor === this._actor) this.setData({ busy: false });
    }
  },
  login() {
    ui.login('/pages/account-closure/index');
  },
});
