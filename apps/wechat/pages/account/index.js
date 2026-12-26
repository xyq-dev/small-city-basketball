const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const figmaPreview = require('../../utils/figma-preview');
const mobile = require('../../utils/mobile-auth');
const display = require('../../utils/display-profile');
const directory = require('../../utils/directory');
const cities = require('../../utils/city-preference');
const club = require('../../utils/club');
const { clubEntry } = require('../../utils/club-entry');
const emptyExtras = { profileNickname: '', profileAvatar: '', firstClub: null, clubCount: 0 };
const emptySelection = {
  loginAvatar: '',
  loginNickname: '',
  avatarBusy: false,
  selectionNotice: '',
};

// Display hints only: every management page re-reads its own capabilities from the API.
function roleView(session) {
  const organizations = events.organizations(session);
  const roles = organizations.map((o) => ({
    key: o.id,
    text: o.name + ' · ' + o.roleLabel,
  }));
  return {
    roles,
    managedOrgs: organizations.filter((o) => ['ORG_OWNER', 'ORG_ADMIN'].includes(o.role)),
    roleSummary:
      roles
        .map((r) => r.text)
        .slice(0, 2)
        .join('；') + (roles.length > 2 ? ' 等' : ''),
    teamCount: Array.isArray(session.teamContexts) ? session.teamContexts.length : 0,
  };
}
Page({
  dockScroll: require('../../utils/dock-scroll').dockScroll,
  data: {
    uiPreview: false,
    figmaState: '',
    contentHeight: 672,
    loading: false,
    busy: false,
    user: null,
    profileInitial: '',
    ...emptyExtras,
    ...emptySelection,
    sessionRetry: false,
    mobileStatus: null,
    capabilityState: 'loading',
    wechatAvailable: false,
    phoneAvailable: false,
    canRegister: false,
    policy: null,
    acceptedDigest: '',
    termsRead: false,
    agreement: '',
    loginOpen: false,
    personalLinks: [
      { key: 'club-list', label: '我的球队' },
      { key: 'roster-progress', label: '我的报名' },
      { key: 'bookings', label: '我的预约' },
      { key: 'fan-submissions', label: '我的投稿' },
    ],
    guestLinks: [
      { key: 'watch', label: '公开赛事', icon: 'cup' },
      { key: 'public-archive', label: '球队广场', icon: 'team' },
      { key: 'live', label: '观看直播', icon: 'live' },
    ],
    schedulePending: false,
    phoneOpen: false,
    phoneNumber: '',
    phoneReady: false,
    smsCode: '',
    codeReady: false,
    smsRemaining: 0,
    smsExpiresIn: 0,
    smsReady: false,
    loginPhase: '',
    loginNotice: '',
    message: '',
    messageTone: 'info',
    hasReturn: false,
    securityOpen: false,
    securityAction: '',
    securityPhase: '',
    securityMethod: '',
    securityConsent: false,
    bindSmsSent: false,
    workspaceTab: 'personal',
    navigationMoreOpen: false,
    serviceGroup: '',
    workspaceOpen: false,
    roles: [],
    managedOrgs: [],
    roleSummary: '',
    teamCount: 0,
  },
  onLoad(query = {}) {
    let target = query.returnTo;
    if (typeof target === 'string' && /^%2fpages%2f/i.test(target)) {
      try {
        target = decodeURIComponent(target);
      } catch {
        target = '';
      }
    }
    this.returnTo = ui.safeReturn(target || '');
    this.setData({ joiningClub: this.returnTo === '/pages/club/join' });
    this.uiPreview = figmaPreview.enabled(query, wx);
    this.setData({
      hasReturn: !!this.returnTo,
      loginOpen: !!this.returnTo,
      uiPreview: this.uiPreview,
    });
    this.syncChrome();
  },
  onShow() {
    this.closed = false;
    this.visible = true;
    this.syncChrome();
    this.clearCredentials();
    if (this.uiPreview) {
      this.setData({ user: null, busy: false, loading: false, capabilityState: 'closed' });
      return;
    }
    if (!this.unsubscribe)
      this.unsubscribe = api.getClient().onSessionChange(() => {
        if (!this.closed) {
          this.clearCredentials();
          this.setData({
            user: null,
            sessionRetry: false,
            profileInitial: '',
            ...emptyExtras,
            mobileStatus: null,
            securityOpen: false,
            workspaceTab: 'personal',
            navigationMoreOpen: false,
            serviceGroup: '',
            workspaceOpen: false,
            phoneOpen: false,
            roles: [],
            managedOrgs: [],
            roleSummary: '',
            teamCount: 0,
          });
        }
      });
    this.setData({ busy: this.commandBusy === true });
    this.load();
  },
  onResize() {
    this._headerHeight = 0;
    this.syncChrome();
  },
  syncChrome() {
    let contentHeight = this.data.contentHeight;
    try {
      const info =
        typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const statusBarHeight = Number.isFinite(info.statusBarHeight) ? info.statusBarHeight : 44;
      const screenHeight = Number.isFinite(info.screenHeight)
        ? info.screenHeight
        : info.windowHeight;
      const safeBottom =
        info.safeArea && Number.isFinite(info.safeArea.bottom)
          ? Math.max(0, screenHeight - info.safeArea.bottom)
          : 0;
      const headerHeight =
        Number.isFinite(this._headerHeight) && this._headerHeight > 0
          ? this._headerHeight
          : statusBarHeight + 50;
      if (Number.isFinite(info.windowHeight))
        contentHeight = Math.max(
          320,
          info.windowHeight - headerHeight - 64 - Math.max(12, safeBottom),
        );
    } catch {}
    if (contentHeight !== this.data.contentHeight) this.setData({ contentHeight });
  },
  headerLayout(e) {
    const height = Number(e && e.detail && e.detail.height);
    if (!Number.isFinite(height) || height <= 0 || height === this._headerHeight) return;
    this._headerHeight = height;
    this.syncChrome();
  },
  onUnload() {
    this.onHide();
    if (this.unsubscribe) this.unsubscribe();
  },
  onHide() {
    this.closed = true;
    this.visible = false;
    this.cancelUpcoming();
    this.setData({ ...emptyExtras });
    if (this.data.navigationMoreOpen) this.setData({ navigationMoreOpen: false, serviceGroup: '' });
    this.seq = (this.seq || 0) + 1;
    this.authEpoch = (this.authEpoch || 0) + 1;
    this.clearCredentials();
  },
  clearSms() {
    if (this.smsTimer) clearTimeout(this.smsTimer);
    this.smsTimer = null;
    this.smsAttempt = null;
    this.setData({
      smsCode: '',
      codeReady: false,
      smsReady: false,
      smsExpiresIn: 0,
      smsRemaining: 0,
    });
  },
  clearCredentials() {
    this.clearSms();
    this.reauthToken = null;
    this.selectionId = (this.selectionId || 0) + 1;
    this.setData({
      ...emptySelection,
      termsRead: false,
      acceptedDigest: '',
      agreement: '',
      phoneNumber: '',
      phoneReady: false,
      securityAction: '',
      securityMethod: '',
      securityPhase: '',
      securityConsent: false,
      bindSmsSent: false,
    });
  },
  input(e) {
    if (this.uiPreview || this.data.busy || this.commandBusy) return;
    const field = e.currentTarget.dataset.field;
    if (field === 'phoneNumber') {
      if (this.data.bindSmsSent) {
        this.cancelSecurityAction(true);
        this.setData({ message: '手机号已变更，请重新核验原账号后再绑定。', messageTone: 'info' });
        return;
      }
      // Changing the number invalidates the original attempt, including its code.
      this.clearSms();
      const phoneNumber = e.detail.value;
      this.setData({ phoneNumber, phoneReady: mobile.validPhone(phoneNumber) });
    } else if (field === 'smsCode') {
      const smsCode = e.detail.value;
      this.setData({ smsCode, codeReady: mobile.validSms(smsCode) });
    }
  },
  markTerms(e) {
    if (this.uiPreview || this.data.busy || this.commandBusy) return;
    const checked = e.detail.value.includes('yes') && !!this.data.policy;
    this.clearSms();
    if (!checked) this.selectionId = (this.selectionId || 0) + 1;
    this.setData({
      ...(!checked ? emptySelection : {}),
      termsRead: checked,
      acceptedDigest: checked ? this.data.policy.digest : '',
    });
  },
  markSecurityConsent(e) {
    if (this.uiPreview || this.data.busy || this.commandBusy) return;
    if (this.data.bindSmsSent) {
      this.cancelSecurityAction(true);
      this.setData({ message: '身份核验已取消，请重新发起绑定。', messageTone: 'info' });
      return;
    }
    this.clearSms();
    this.setData({ securityConsent: e.detail.value.includes('yes') });
  },
  openAgreement(e) {
    if (this.data.busy || this.commandBusy) return;
    this.cancelUpcoming();
    const doc = e.currentTarget.dataset.doc;
    if (this.data.policy && (doc === 'terms' || doc === 'privacy'))
      this.setData({ agreement: doc });
  },
  closeAgreement() {
    this.setData({ agreement: '' });
  },
  openLogin(e) {
    if (
      this.uiPreview ||
      this.closed ||
      this.commandBusy ||
      this.data.busy ||
      this.data.user ||
      this.data.loading ||
      this.data.loginOpen ||
      this.data.agreement
    )
      return;
    this.cancelUpcoming();
    const key = e?.currentTarget?.dataset?.target;
    if (this.data.personalLinks.some((item) => item.key === key)) {
      this.returnTo = ui.safeReturn(ui.routes[key] + (key === 'bookings' ? '?view=sent' : ''));
    }
    this.setData({ loginOpen: true, hasReturn: !!this.returnTo, message: '', loginNotice: '' });
  },
  closeLogin() {
    if (
      this.uiPreview ||
      this.commandBusy ||
      this.data.busy ||
      this.data.user ||
      !this.data.loginOpen
    )
      return;
    // A deliberate dismissal must not resume a stale invitation on a later login.
    this.clearCredentials();
    this.returnTo = '';
    this.setData({
      loginOpen: false,
      phoneOpen: false,
      hasReturn: false,
      joiningClub: false,
      message: '',
      loginNotice: '',
    });
  },
  loginBack() {
    if (this.uiPreview || this.commandBusy || this.data.busy) return;
    if (this.data.agreement) return this.closeAgreement();
    if (this.data.phoneOpen) return this.closePhone();
    this.closeLogin();
  },
  cancelUpcoming() {
    if (this.data.schedulePending) {
      this.scheduleRequest = null;
      this.setData({ schedulePending: false });
    }
  },
  async openUpcoming() {
    if (
      this.uiPreview ||
      this.closed ||
      this.data.schedulePending ||
      this.data.busy ||
      this.data.user ||
      this.data.loginOpen ||
      this.data.agreement ||
      this.data.loading
    )
      return;
    const request = {};
    this.scheduleRequest = request;
    this.setData({ schedulePending: true });
    // Resolve the same public event as Home, only when the visitor requests the schedule.
    let event;
    try {
      const region = cities.query(cities.snapshot());
      for (const group of ['LIVE', 'UPCOMING']) {
        const result = await directory.fetchPage(api.getClient(), { group, ...region });
        if (this.scheduleRequest !== request) return;
        if (result.items.length) {
          event = api.publicId(result.items[0].publicEventId);
          break;
        }
      }
    } catch {
      // The public directory offers retry and region switching.
    }
    if (this.scheduleRequest !== request) return;
    this.cancelUpcoming();
    if (event) ui.open('event', { event, tab: 'schedule' });
    else wx.redirectTo({ url: '/pages/watch/index' });
  },
  async load() {
    if (this.uiPreview) return;
    this.cancelUpcoming();
    const seq = (this.seq || 0) + 1;
    this.seq = seq;
    this.authEpoch = (this.authEpoch || 0) + 1;
    this.clearCredentials();
    this.setData({
      loading: true,
      sessionRetry: false,
      navigationMoreOpen: false,
      profileInitial: '',
      ...emptyExtras,
      capabilityState: 'loading',
      loginPhase: '',
      loginNotice: '',
      user: null,
      mobileStatus: null,
      policy: null,
      wechatAvailable: false,
      phoneAvailable: false,
      canRegister: false,
      roles: [],
      managedOrgs: [],
      teamCount: 0,
    });
    try {
      const client = api.getClient();
      let capability = null;
      let state = 'unknown';
      try {
        capability = (await client.request(mobile.root + '/capabilities')).data;
        if (
          capability &&
          typeof capability.wechatLogin === 'boolean' &&
          typeof capability.phoneLogin === 'boolean'
        )
          state = capability.wechatLogin || capability.phoneLogin ? 'open' : 'closed';
      } catch {}
      if (this.closed || seq !== this.seq) return;
      const policy = state !== 'unknown' ? mobile.verifiedPolicy(capability) : null;
      this.setData({
        capabilityState: state,
        policy,
        wechatAvailable: !!(policy && capability.wechatLogin),
        phoneAvailable: !!(policy && capability.phoneLogin),
        phoneOpen: !!(this.data.phoneOpen && policy && capability.phoneLogin),
        canRegister: !!(policy && capability.canRegister),
      });
      if (!client.hasSession()) return;
      const current = (await client.request('/v1/auth/session')).data;
      if (
        !current ||
        !current.user ||
        typeof current.user.displayName !== 'string' ||
        !(
          typeof current.user.email === 'string' ||
          current.user.email === null ||
          current.user.email === undefined
        )
      )
        throw new Error('登录资料无效，请重新登录');
      api.uuid(current.user.id);
      const displayName = current.user.displayName.trim();
      if (this.closed || seq !== this.seq || client.viewerId() !== current.user.id) return;
      let mobileStatus = null;
      try {
        mobileStatus = mobile.status((await client.request(mobile.root + '/status')).data);
      } catch (error) {
        if (error.status === 401 || error.code === 'SESSION_CHANGED') throw error;
      }
      if (!this.closed && seq === this.seq && client.viewerId() === current.user.id) {
        this.setData({
          user: { ...current.user, displayName },
          loginOpen: false,
          profileInitial: Array.from(displayName)[0] || '我',
          mobileStatus,
          platformOperator: current.platformOperator === true,
          ...roleView(current),
          workspaceTab:
            roleView(current).roles.length && this.data.workspaceTab === 'work'
              ? 'work'
              : 'personal',
          phoneOpen: false,
          message: '',
        });
        if (this.visible && !this.returnTo) this.loadExtras(seq, current.user.id, client);
      }
    } catch (error) {
      if (!this.closed && seq === this.seq)
        this.setData({
          user: null,
          sessionRetry: api.getClient().hasSession(),
          mobileStatus: null,
          message: ui.message(error),
          messageTone: 'error',
        });
    } finally {
      if (!this.closed && seq === this.seq) this.setData({ loading: false });
    }
  },
  clubEntry,
  loadExtras(seq, viewer, client) {
    const revision = client.sessionRevision();
    const valid = () =>
      !this.closed &&
      this.seq === seq &&
      this.data.user?.id === viewer &&
      client.viewerId() === viewer &&
      client.sessionRevision() === revision;
    // A profile or club-list outage must not delay login or the invitation return.
    display
      .profile()
      .then(({ nickname, avatar }) => {
        if (!valid()) return;
        const name = nickname || this.data.user.displayName;
        this.setData({
          profileNickname: nickname || '',
          profileAvatar: avatar || '',
          profileInitial: Array.from(name)[0] || '我',
        });
      })
      .catch(() => {});
    club
      .list()
      .then(({ clubs }) => {
        if (!valid()) return;
        const firstClub =
          clubs.find((c) => c.role === 'CAPTAIN' && c.pendingCount > 0) || clubs[0] || null;
        this.setData({
          clubCount: clubs.length,
          firstClub: firstClub && { ...firstClub, shortName: club.initials(firstClub.name) },
        });
      })
      .catch(() => {});
  },
  retryMobile() {
    if (this.data.busy || this.data.loading || this.commandBusy || this.uiPreview) return;
    this.load();
  },
  async task(action) {
    if (this.uiPreview || this.commandBusy || this.data.busy || this.closed) return;
    this.commandBusy = true;
    const epoch = this.authEpoch;
    this.setData({ busy: true, message: '', messageTone: 'info', loginNotice: '' });
    try {
      await action();
    } catch (error) {
      if (!this.closed && epoch === this.authEpoch) {
        if (this.data.securityPhase === 'bind' && !this.reauthToken && !this.smsAttempt)
          this.cancelSecurityAction(true);
        this.setData({
          message: ui.message(error),
          messageTone: 'error',
          loginNotice: this.data.user ? '' : 'failed',
        });
      }
    } finally {
      this.commandBusy = false;
      if (!this.closed) this.setData({ busy: false, loginPhase: '' });
    }
  },
  loginAgreement() {
    if (
      this.data.user ||
      this.data.loading ||
      this.data.sessionRetry ||
      this.data.capabilityState !== 'open'
    )
      return null;
    return mobile.accepted(this.data.policy, this.data.termsRead, this.data.acceptedDigest);
  },
  openPhone() {
    if (this.data.busy || this.commandBusy || !this.data.phoneAvailable || !this.loginAgreement())
      return;
    this.selectionId = (this.selectionId || 0) + 1;
    this.setData({ ...emptySelection, phoneOpen: true, loginNotice: '', message: '' });
  },
  closePhone() {
    if (this.data.busy || this.commandBusy) return;
    this.clearSms();
    this.setData({
      phoneOpen: false,
      phoneNumber: '',
      phoneReady: false,
      message: '',
      loginNotice: '',
    });
  },
  securityInput() {
    if (
      !this.data.user ||
      !this.data.mobileStatus ||
      !this.data.securityConsent ||
      this.data.securityPhase === '' ||
      this.data.loading
    )
      return null;
    const purpose = this.data.securityPhase === 'reauth' ? 'REAUTH' : 'BIND';
    if (purpose === 'BIND' && !this.reauthToken) return null;
    return {
      method: this.data.securityMethod,
      purpose,
      ...(purpose === 'REAUTH'
        ? { action: this.data.securityAction.startsWith('UNBIND') ? 'UNBIND' : 'BIND' }
        : { reauthToken: this.reauthToken }),
    };
  },
  authInput(method) {
    if (this.data.user) {
      const input = this.securityInput();
      return input && input.method === method ? input : null;
    }
    const agreement = this.loginAgreement();
    if (
      !agreement ||
      (method === 'WECHAT' ? !this.data.wechatAvailable : !this.data.phoneAvailable)
    )
      return null;
    return { method, purpose: 'LOGIN', agreement };
  },
  canChooseProfile() {
    return (
      !this.uiPreview &&
      !this.closed &&
      !this.commandBusy &&
      !this.data.busy &&
      !this.data.phoneOpen &&
      this.data.wechatAvailable &&
      !!this.loginAgreement()
    );
  },
  async chooseLoginAvatar(event) {
    const file = event.detail?.avatarUrl;
    if (!file || !this.canChooseProfile() || this.data.avatarBusy) return;
    const selectionId = this.selectionId;
    this.setData({ avatarBusy: true, selectionNotice: '' });
    try {
      const loginAvatar = await display.avatarData(file);
      if (this.selectionId === selectionId) this.setData({ loginAvatar });
    } catch {
      if (this.selectionId === selectionId)
        this.setData({ loginAvatar: '', selectionNotice: '头像读取失败，可重新选择或直接登录。' });
    } finally {
      if (this.selectionId === selectionId) this.setData({ avatarBusy: false });
    }
  },
  loginNicknameChanged(event) {
    if (!this.canChooseProfile()) return;
    const value = event.detail?.value;
    if (
      event.detail?.pass === false ||
      (typeof value === 'string' && Array.from(value.trim()).length > 16)
    ) {
      this.setData({
        loginNickname: '',
        selectionNotice: '请换一个昵称，最多 16 个字，也可以留空。',
      });
    } else if (typeof value === 'string')
      this.setData({ loginNickname: value, selectionNotice: '' });
  },
  wechatLogin() {
    const input = this.authInput('WECHAT');
    if (!input || this.data.busy || this.commandBusy || this.data.avatarBusy) return;
    const nickname = this.data.loginNickname.trim();
    const avatar = this.data.loginAvatar;
    const selection =
      input.purpose === 'LOGIN' && !this.data.phoneOpen && (nickname || avatar)
        ? { nickname: nickname || null, ...(avatar ? { avatar } : {}) }
        : null;
    return this.task(async () => {
      const client = api.getClient();
      const before = mobile.snapshot(client);
      const epoch = this.authEpoch;
      if (input.purpose === 'LOGIN' && client.hasSession()) return;
      this.setData({ loginPhase: input.purpose === 'LOGIN' ? 'wechat' : '' });
      if (input.purpose === 'BIND') this.reauthToken = null;
      const attempt = await mobile.challenge(client, input);
      if (this.closed || epoch !== this.authEpoch || !mobile.same(client, before)) return;
      const code = await mobile.wxCode();
      if (this.closed || epoch !== this.authEpoch || !mobile.same(client, before)) return;
      const result = await mobile.verify(client, attempt, code, undefined, input.purpose);
      await this.verified(result, input, before, epoch, selection);
    });
  },
  smsTick() {
    if (!this.smsAttempt || this.closed) return;
    const now = Date.now();
    const remaining = Math.max(0, Math.ceil((this.smsAttempt.resendAt - now) / 1000));
    const expires = Math.max(
      0,
      Math.ceil((Date.parse(this.smsAttempt.attempt.expiresAt) - now) / 1000),
    );
    if (!expires) {
      this.clearSms();
      if (this.data.bindSmsSent) {
        this.cancelSecurityAction(true);
        this.setData({ message: '验证码已过期，请重新核验原账号后再绑定。', messageTone: 'info' });
      }
      return;
    }
    this.setData({ smsRemaining: remaining, smsExpiresIn: expires, smsReady: true });
    this.smsTimer = setTimeout(() => this.smsTick(), 1000);
    if (typeof this.smsTimer?.unref === 'function') this.smsTimer.unref();
  },
  sendSms() {
    const input = this.authInput('PHONE');
    if (
      !input ||
      this.data.busy ||
      this.commandBusy ||
      !this.data.phoneReady ||
      !mobile.validPhone(this.data.phoneNumber) ||
      this.data.smsRemaining > 0
    )
      return;
    const phoneNumber = this.data.phoneNumber;
    return this.task(async () => {
      const client = api.getClient();
      const before = mobile.snapshot(client);
      const epoch = this.authEpoch;
      if (input.purpose === 'LOGIN' && client.hasSession()) return;
      this.clearSms();
      if (input.purpose === 'BIND') this.reauthToken = null;
      try {
        const attempt = await mobile.challenge(client, { ...input, phoneNumber });
        if (this.closed || epoch !== this.authEpoch || !mobile.same(client, before)) return;
        this.smsAttempt = {
          attempt,
          input,
          phoneNumber,
          before,
          epoch,
          resendAt: Date.now() + 60000,
        };
        if (input.purpose === 'BIND') this.setData({ bindSmsSent: true });
        this.smsTick();
        this.setData({ message: '验证码已发送，请在有效期内填写。', messageTone: 'info' });
      } catch (error) {
        if (input.purpose === 'BIND' && !this.closed) this.cancelSecurityAction(true);
        throw error;
      }
    });
  },
  verifySms() {
    const pending = this.smsAttempt;
    if (
      !pending ||
      this.data.busy ||
      this.commandBusy ||
      !this.data.smsReady ||
      !mobile.validSms(this.data.smsCode) ||
      pending.phoneNumber !== this.data.phoneNumber
    )
      return;
    const code = this.data.smsCode;
    const input = pending.input;
    // A BIND challenge consumed the proof when sent; validate the explicit current consent and phase.
    if (input.purpose === 'BIND') {
      if (
        !this.data.securityConsent ||
        this.data.securityPhase !== 'bind' ||
        this.data.securityMethod !== 'PHONE'
      )
        return;
    } else if (!this.authInput('PHONE')) return;
    return this.task(async () => {
      const client = api.getClient();
      if (!mobile.same(client, pending.before) || this.closed || pending.epoch !== this.authEpoch)
        return;
      try {
        const result = await mobile.verify(
          client,
          pending.attempt,
          code,
          pending.phoneNumber,
          input.purpose,
        );
        if (this.closed || pending.epoch !== this.authEpoch) return;
        this.clearSms();
        this.setData({ phoneNumber: '', phoneReady: false });
        await this.verified(result, input, pending.before, pending.epoch);
      } catch (error) {
        if (this.closed || pending.epoch !== this.authEpoch) return;
        if (
          this.smsAttempt === pending &&
          mobile.same(client, pending.before) &&
          mobile.retryableSmsCode(error, pending.attempt)
        ) {
          this.setData({ smsCode: '', codeReady: false });
          throw error;
        }
        // Expired/consumed challenges, identity changes and uncertain outcomes require a new
        // challenge. In particular do not reuse a binding proof after a non-OTP error.
        this.clearSms();
        // Do not assume a network error means the operation never occurred. Re-read before retrying binding.
        if (input.purpose === 'BIND' && !this.closed) {
          this.cancelSecurityAction(true);
          await this.load();
          if (!this.closed) this.setData({ message: ui.message(error), messageTone: 'error' });
        }
        throw error;
      }
    });
  },
  async verified(result, input, before, epoch, selection = null) {
    const client = api.getClient();
    if (this.closed || epoch !== this.authEpoch) return;
    if (input.purpose === 'LOGIN') {
      if (
        !result ||
        !result.session ||
        !result.session.user ||
        !client.hasSession() ||
        client.viewerId() !== result.session.user.id
      )
        throw new Error('登录结果未建立真实账号会话，请重新发起');
      let notice = '';
      if (selection) {
        const signedIn = mobile.snapshot(client);
        try {
          const profile = await display.profile();
          if (this.closed || epoch !== this.authEpoch || !mobile.same(client, signedIn)) return;
          // Version zero only inserts. Never overwrite a returning user's saved profile.
          if (profile.version === 0 && !profile.nickname && !profile.avatar)
            await display.profile({ ...selection, version: 0 });
          else notice = '已沿用原账号资料，可在「我的」修改。';
        } catch (error) {
          notice =
            error.status === 409
              ? '已沿用原账号资料，可在「我的」修改。'
              : '已登录，头像昵称未能确认保存，可在「我的」查看。';
        }
        if (this.closed || epoch !== this.authEpoch || !mobile.same(client, signedIn)) return;
      }
      await this.load();
      if (this.closed || this.data.user?.id !== result.session.user.id) return;
      if (notice) this.setData({ message: notice, messageTone: 'info' });
      if (this.returnTo) {
        if (notice) wx.showToast({ title: notice, icon: 'none' });
        wx.redirectTo({ url: this.returnTo });
      }
      return;
    }
    if (!mobile.same(client, before)) return;
    if (input.purpose === 'REAUTH') {
      if (!result || typeof result.reauthToken !== 'string' || !result.reauthToken)
        throw new Error('身份核验未完成，请重新发起');
      const action = this.data.securityAction;
      if (action.startsWith('UNBIND')) {
        const confirmed = await ui.confirm(
          '确认解除绑定',
          '解除绑定后将退出全部设备，请使用保留的登录方式重新登录。',
        );
        if (!confirmed || this.closed || epoch !== this.authEpoch || !mobile.same(client, before)) {
          if (!this.closed) this.cancelSecurityAction(true);
          return;
        }
        await client.request(mobile.root + '/unbind', 'POST', {
          method: action === 'UNBIND_WECHAT' ? 'WECHAT' : 'PHONE',
          reauthToken: result.reauthToken,
          consent: true,
        });
        client.clearSession();
        if (!this.closed) {
          this.clearCredentials();
          this.setData({
            user: null,
            profileInitial: '',
            ...emptyExtras,
            mobileStatus: null,
            securityOpen: false,
            message: '已解除绑定并退出登录。',
            messageTone: 'success',
          });
        }
      } else {
        this.reauthToken = result.reauthToken;
        this.clearSms();
        this.setData({
          securityPhase: 'bind',
          securityMethod: action === 'BIND_WECHAT' ? 'WECHAT' : 'PHONE',
          securityConsent: false,
          phoneNumber: '',
          phoneReady: false,
          message: '身份已核验，请继续绑定另一种登录方式。',
          messageTone: 'info',
        });
      }
    } else if (input.purpose === 'BIND') {
      mobile.status(result && result.status);
      await this.load();
      if (!this.closed && this.data.mobileStatus) {
        const bound =
          input.method === 'WECHAT'
            ? this.data.mobileStatus.wechatBound
            : this.data.mobileStatus.phoneBound;
        if (bound) this.setData({ message: '新登录方式已绑定当前账号。', messageTone: 'success' });
      }
    }
  },
  startSecurityAction(e) {
    if (!this.data.user || this.data.busy || this.commandBusy || this.uiPreview) return;
    const action = e.currentTarget.dataset.action;
    const status = this.data.mobileStatus;
    if (!status) return;
    const available = this.data.wechatAvailable && this.data.phoneAvailable;
    if (!available) {
      this.setData({
        message: '两种登录方式开放后才可变更绑定；请先保留当前身份。',
        messageTone: 'info',
      });
      return;
    }
    let method = '';
    if (action === 'BIND_WECHAT' && status.phoneBound && !status.wechatBound) method = 'PHONE';
    if (action === 'BIND_PHONE' && status.wechatBound && !status.phoneBound) method = 'WECHAT';
    if (action === 'UNBIND_WECHAT' && status.canUnbindWechat) method = 'PHONE';
    if (action === 'UNBIND_PHONE' && status.canUnbindPhone) method = 'WECHAT';
    if (!method) return;
    this.cancelSecurityAction(true);
    this.setData({
      securityAction: action,
      securityPhase: 'reauth',
      securityMethod: method,
      message: '',
    });
  },
  cancelSecurityAction(force) {
    if (force !== true && (this.data.busy || this.commandBusy)) return;
    this.clearSms();
    this.reauthToken = null;
    this.setData({
      securityAction: '',
      securityPhase: '',
      securityMethod: '',
      securityConsent: false,
      bindSmsSent: false,
      phoneNumber: '',
      phoneReady: false,
    });
  },
  logout() {
    return this.task(async () => {
      const client = api.getClient();
      const localOnly = this.data.sessionRetry && !client.viewerId();
      if (localOnly) client.clearSession();
      else {
        try {
          await client.request('/v1/auth/logout', 'POST');
        } catch (error) {
          if (client.hasSession() || error.code === 'SESSION_CHANGED') throw error;
          if (!this.closed)
            this.setData({
              message: '已退出本机，未能确认服务器是否收到退出请求。',
              messageTone: 'info',
            });
          return;
        }
      }
      if (!this.closed) {
        this.clearCredentials();
        this.setData({
          user: null,
          profileInitial: '',
          ...emptyExtras,
          mobileStatus: null,
          securityOpen: false,
          message: localOnly ? '已退出本机。' : '已退出登录。',
          messageTone: 'success',
        });
      }
    });
  },
  switchAccount() {
    return this.logout();
  },
  continue() {
    if (this.uiPreview) return;
    if (this.data.user && this.returnTo) wx.redirectTo({ url: this.returnTo });
  },
  showSecurity() {
    if (!this.data.user || this.data.busy || this.commandBusy) return;
    this.setData({ securityOpen: true, navigationMoreOpen: false });
  },
  closeSecurity() {
    if (this.data.busy || this.commandBusy) return;
    this.cancelSecurityAction(true);
    this.setData({ securityOpen: false });
  },
  workspace(e) {
    if (this.data.busy || this.commandBusy) return;
    const key = e.currentTarget.dataset.key;
    if (key === 'personal' || (key === 'work' && this.data.roles.length))
      this.setData({ workspaceTab: key });
  },
  toggleMore() {
    if (
      this.uiPreview ||
      this.closed ||
      !this.data.user ||
      this.data.securityOpen ||
      this.data.agreement ||
      this.data.loading ||
      this.data.busy ||
      this.commandBusy
    )
      return;
    this.setData({ navigationMoreOpen: !this.data.navigationMoreOpen, serviceGroup: '' });
  },
  toggleServiceGroup(e) {
    if (
      this.uiPreview ||
      this.closed ||
      !this.data.navigationMoreOpen ||
      !this.data.user ||
      this.data.busy ||
      this.commandBusy
    )
      return;
    const group = e.currentTarget.dataset.group;
    if (group !== 'permissions' && group !== 'history') return;
    this.setData({ serviceGroup: this.data.serviceGroup === group ? '' : group });
  },
  toggleWorkspace() {
    if (this.data.user && this.data.roles.length && !this.data.busy && !this.commandBusy)
      this.setData({ workspaceOpen: !this.data.workspaceOpen });
  },
  copyMemberId() {
    if (this.uiPreview) return;
    if (
      !this.closed &&
      !this.data.busy &&
      this.data.user?.id &&
      api.getClient().viewerId() === this.data.user.id &&
      typeof wx.setClipboardData === 'function'
    )
      wx.setClipboardData({ data: this.data.user.id });
  },
  go(e) {
    if (this.uiPreview) return;
    const key = e.currentTarget.dataset.page;
    if (this.data.busy) return;
    this.cancelUpcoming();
    if (key === 'watch' || key === 'live') {
      wx.redirectTo({
        url: key === 'live' ? '/pages/watch/index?mode=live' : '/pages/watch/index',
      });
      return;
    }
    if (key === 'public-archive') {
      ui.open(key, { kind: 'TEAM' });
      return;
    }
    const kind = e.currentTarget.dataset.kind;
    const query =
      [
        'seasons',
        'team-requests',
        'staff-configuration',
        'local-manage',
        'sponsorships',
        'public-ledgers',
        'trade-manage',
        'training-manage',
        'sponsor-commerce',
        'event-service',
      ].includes(key) &&
      ((key !== 'sponsor-commerce' && key !== 'event-service') || e.currentTarget.dataset.org)
        ? { orgId: api.uuid(e.currentTarget.dataset.org) }
        : key === 'bookings'
          ? { view: 'sent' }
          : key === 'planned' && ['funds', 'messages', 'profile'].includes(kind)
            ? { kind }
            : {};
    ui.open(key, query);
  },
});
