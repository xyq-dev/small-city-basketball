const api = require('../../utils/api');
const ui = require('../../utils/ui');
const stream = require('../../utils/streaming');
const studio = require('./studio');
const blankScore = {
  ready: false,
  overlay: false,
  label: '比分待同步',
  homeName: '',
  awayName: '',
  homeScore: '',
  awayScore: '',
  periodLabel: '',
  clockLabel: '',
};
const blank = {
  selected: [],
  record: false,
  expanded: '',
  heroTitle: '',
  eventSourceText: '',
  reason: '',
  muted: false,
  flipping: false,
  deviceDenied: false,
  compact: false,
  moreOpen: false,
  elapsed: '',
  networkText: '',
  notice: '',
  sessions: [],
  channels: [],
  session: null,
  capabilities: null,
  matchSummary: null,
  recordConsent: false,
  pushUrl: '',
  capturing: false,
  previewing: false,
  pending: false,
  checkOpen: false,
  cameraAuth: null,
  micAuth: null,
  landscape: false,
  cameraPosition: 'back',
  score: { ...blankScore },
  checks: {
    rows: [],
    readyCount: 0,
    total: 0,
    wechatReady: false,
    douyinReady: false,
    wechatIds: [],
    platformReady: 0,
    platformTotal: 2,
  },
  startReasons: [],
  prepareReadyCount: 0,
};
Page({
  data: {
    ...blank,
    loading: false,
    busy: false,
    error: '',
    minutes: '60',
    budgetYuan: '100.00',
    cameraReady: false,
    phoneState: '尚未采集',
    activeSection: 'setup',
    figmaEnableMediaAction: false,
    workflowSteps: [
      { key: 'setup', label: '本机采集' },
      { key: 'channels', label: '目标频道' },
      { key: 'capture', label: '录像' },
    ],
  },
  onLoad(q = {}) {
    this._alive = true;
    this._visible = true;
    this.clearRecordConsent();
    try {
      this.eventId = q.eventId === undefined ? null : api.uuid(q.eventId);
      this.org = api.uuid(q.orgId);
      this.match = api.uuid(q.matchId);
      this.load();
    } catch (e) {
      this.setData({ error: ui.message(e) });
    }
  },
  onReady() {
    if (typeof wx.createLivePusherContext === 'function') {
      this.setData({ cameraReady: true });
    }
    this.syncOrientation();
    this.refreshStudio();
  },
  onShow() {
    this._visible = true;
    this.clearRecordConsent();
    this.syncOrientation();
    if (this.org && !this.data.loading) this.load();
  },
  onHide() {
    this._visible = false;
    this.clearRecordConsent();
    this.stopScorePoll();
    this.backgroundPause();
  },
  onUnload() {
    this._visible = false;
    this.clearRecordConsent();
    this.stopScorePoll();
    this.backgroundPause();
    this._alive = false;
    ui.close(this);
  },
  onResize(res) {
    const size = (res && res.size) || res || {};
    const width = Number(size.windowWidth);
    const height = Number(size.windowHeight);
    if (width > 0 && height > 0) this.setData({ landscape: width > height });
  },
  syncOrientation() {
    if (typeof wx.getSystemInfoSync !== 'function') return;
    try {
      const info = wx.getSystemInfoSync();
      this.setData({ landscape: Number(info.windowWidth) > Number(info.windowHeight) });
    } catch {
      // Orientation is a layout hint only; capture must not restart on rotation.
    }
  },
  onSessionReset() {
    this.clearRecordConsent();
    this.stopScorePoll();
    this._scoreWorkbench = null;
    this.stopPhone();
    this._lease = null;
    this._pending = null;
    this._pauseAfter = false;
    this._pauseCommand = null;
    this.setData({
      ...blank,
      busy: false,
      loading: false,
      error: '登录身份已变化，请重新进入直播间',
    });
  },
  path() {
    return '/v1/orgs/' + this.org + '/matches/' + this.match + '/streaming';
  },
  scope() {
    return stream.scope(api.getClient(), this.org, this.match);
  },
  stopPreview() {
    this._previewRequest = null;
    if (!this.data.previewing) return;
    const preview = this._preview;
    this._preview = null;
    try {
      preview?.stopPreview?.({});
    } catch {
      // The native preview can already have been detached on page hide.
    }
    this.setData({ previewing: false });
  },
  async togglePreview() {
    if (this.data.previewing) return this.stopPreview();
    if (this._closed) return;
    const session = this.data.session;
    const token = ui.guard(this);
    this._previewRequest = token;
    const valid = () =>
      session &&
      this._previewRequest === token &&
      !this.data.checkOpen &&
      ui.held(this, token) &&
      this._visible &&
      !this.data.busy &&
      !this.data.pending &&
      !this._lease &&
      this.data.cameraReady &&
      this.data.session?.id === session.id &&
      this.data.session.version === session.version &&
      this.data.session.approved &&
      !this.data.session.approvedByMe &&
      ['DRAFT', 'PAUSED'].includes(this.data.session.desired) &&
      this.data.capabilities.canExecute &&
      this.data.capabilities.providerReady;
    if (!valid() || !(await this.authorizeDevice(valid, true)) || this.data.previewing) return;
    this.setData({ previewing: true, error: '' }, () => {
      if (this._previewRequest !== token) return;
      if (!valid() || !this.data.previewing) return this.stopPreview();
      if (typeof wx.pageScrollTo === 'function')
        wx.pageScrollTo({ selector: '#live-preview', duration: 180 });
      const fail = () => {
        if (!this.data.previewing || !valid() || this._preview !== preview) return;
        this.stopPreview();
        this.setData({ error: '本机试镜不可用，请确认设备与摄像头权限。' });
      };
      let preview = null;
      try {
        preview = wx.createLivePusherContext('basketball-source', this);
        this._preview = preview;
        preview.startPreview({ fail });
      } catch {
        fail();
      }
    });
  },
  stopPhone() {
    this.stopPreview();
    clearInterval(this._heartbeat);
    this._heartbeat = null;
    this._lease = null;
    clearInterval(this._clock);
    this._clock = null;
    const pusher = this._pusher;
    this._pusher = null;
    try {
      pusher?.stop({});
    } catch {
      // Continue clearing signed input data and asking the service to pause.
    }
    this.setData({ muted: false, flipping: false, elapsed: '', networkText: '' });
    this.setData({ pushUrl: '', capturing: false, phoneState: '本机采集已停止' });
  },
  apply(v) {
    this.clearRecordConsent();
    const sessions = v.sessions.map(studio.sessionRow);
    const session = sessions.find((s) => s.observed !== 'ENDED') || sessions[0] || null;
    if (
      session &&
      this.data.session?.id === session.id &&
      session.version < this.data.session.version
    )
      return;
    const channels = v.channels.map(studio.channelRow);
    const match = v.match || {};
    // Never silently convert a two-platform application to a one-platform one.
    const invalid = this.data.selected.some(
      (id) => !channels.some((c) => c.id === id && !c.disabled),
    );
    const selected = invalid ? [] : this.data.selected;
    this.setData({
      sessions,
      selected,
      channels: channels.map((channel) => ({
        ...channel,
        selected: selected.includes(channel.id),
      })),
      capabilities: v.capabilities,
      eventSourceText: match.eventName || '',
      heroTitle: [match.homeTeamName, match.awayTeamName].filter(Boolean).join(' vs '),
      matchSummary: {
        id: match.id || this.match,
        eventId: match.eventId || '',
        home: match.homeTeamName || '',
        away: match.awayTeamName || '',
        location: [match.startsAt && ui.localTime(match.startsAt), match.courtName]
          .filter(Boolean)
          .join(' · '),
        status:
          match.status && typeof api.matchStatus === 'function'
            ? api.matchStatus(match.status)
            : match.status || '',
      },
      ...(invalid ? { notice: '平台授权已变化，请重新选择推送平台。' } : {}),
      ...(session?.desired === 'RUNNING' ? { checkOpen: false } : {}),
      ...(session?.id !== this.data.session?.id
        ? { expanded: '', moreOpen: false, compact: false }
        : {}),
      session,
    });
    if (
      !session ||
      session.desired !== 'RUNNING' ||
      !session.leaseOwned ||
      (this._lease &&
        (this._lease.sessionId !== session.id || this._lease.sourceEpoch !== session.sourceEpoch))
    ) {
      this.stopPhone();
    }
    this.refreshStudio();
  },
  refreshStudio() {
    const session = this.data.session;
    const checks = studio.checkRows({
      capabilities: this.data.capabilities,
      channels: this.data.channels,
      cameraReady: this.data.cameraReady,
      cameraAuth: this.data.cameraAuth,
      micAuth: this.data.micAuth,
      score: this.data.score,
    });
    const startReasons = studio.startBlockers({
      session,
      capabilities: this.data.capabilities,
      cameraReady: this.data.cameraReady,
      pending: this.data.pending,
      selected: this.data.selected,
      channels: this.data.channels,
    });
    this.setData({
      checks,
      startReasons,
      prepareReadyCount: [
        this.data.cameraAuth && this.data.micAuth,
        this.data.capabilities && this.data.capabilities.providerReady,
        this.data.score && this.data.score.ready,
      ].filter(Boolean).length,
    });
    return checks;
  },
  stopScorePoll() {
    clearInterval(this._scoreTimer);
    clearInterval(this._scoreTick);
    this._scoreTimer = null;
    this._scoreTick = null;
    this._scoreRequest = null;
  },
  startScorePoll() {
    this.stopScorePoll();
    if (!this._visible || !this.data.session || this.data.session.desired !== 'RUNNING') return;
    this._scoreTimer = setInterval(() => {
      if (this._visible && !this._scoreRequest) void this.loadScore();
    }, 2000);
    this._scoreTick = setInterval(() => {
      const snapshot = this._scoreWorkbench?.snapshot;
      if (
        !this._visible ||
        this.data.session?.desired !== 'RUNNING' ||
        !this.data.score.ready ||
        !snapshot?.clock?.running
      )
        return;
      const clockLabel = api.clockText(snapshot, this._scoreReceivedAt);
      if (clockLabel !== this.data.score.clockLabel)
        this.setData({ 'score.clockLabel': clockLabel });
    }, 1000);
  },
  async loadScore() {
    if (!this._alive || !this._visible || !this.org || !this.match) return;
    const token = ui.guard(this);
    this._scoreRequest = token;
    const current = () =>
      this._scoreRequest === token && this._alive && this._visible && ui.held(this, token);
    try {
      const workbench = (
        await api
          .getClient()
          .request('/v1/orgs/' + this.org + '/matches/' + this.match + '/scoring')
      ).data;
      if (!current()) return;
      const receivedAt = Date.now();
      const { match, snapshot, event } = workbench;
      if (
        (match?.id && match.id !== this.match) ||
        (snapshot?.matchId && snapshot.matchId !== this.match) ||
        (this.eventId &&
          (event?.id !== this.eventId ||
            match?.eventId !== this.eventId ||
            match?.id !== this.match)) ||
        (snapshot?.eventId && event?.id && snapshot.eventId !== event.id) ||
        (match?.eventId && event?.id && match.eventId !== event.id) ||
        match?.adjudication ||
        snapshot?.adjudication
      )
        throw new Error('本场无可同步比分');
      this._scoreWorkbench = workbench;
      this._scoreReceivedAt = receivedAt;
      this.setData({ score: studio.scoreView(workbench, receivedAt) });
    } catch (error) {
      if (!current()) return;
      this.setData({
        score: {
          ...blankScore,
          label: error && error.code === 'MATCH_NOT_PREPARED' ? '比赛尚未准备记分' : '比分待同步',
        },
      });
    } finally {
      if (this._scoreRequest === token) this._scoreRequest = null;
    }
    this.refreshStudio();
  },
  openCheck() {
    if (!this._visible || this.data.busy || this.data.session?.desired === 'RUNNING') return;
    this.stopPreview();
    this.setData({ checkOpen: true, channels: this.data.channels.map(studio.channelRow) });
    this.refreshStudio();
    void this.inspectPermissions();
  },
  closeCheck() {
    this.setData({ checkOpen: false });
  },
  useWechatOnly() {
    const { checkOpen, session, busy, loading, pending, capabilities, selected } = this.data;
    if (
      !this._visible ||
      !checkOpen ||
      busy ||
      loading ||
      pending ||
      !capabilities?.canExecute ||
      !capabilities.providerReady ||
      (session && session.observed !== 'ENDED')
    )
      return;
    const { wechatIds, douyinReady } = this.refreshStudio();
    if (douyinReady) return;
    const retained = wechatIds.filter((id) => selected.includes(id));
    // Never replace an expired selection with a different account.
    const candidates = selected.length ? retained : wechatIds;
    const choice = candidates.length === 1 ? candidates : [];
    this.setSelectedChannels(choice);
    this.setData({
      checkOpen: false,
      notice: choice.length
        ? '已仅保留视频号。返回后仍需提交申请，不会自动开播。'
        : wechatIds.length
          ? '请手动选择一个视频号账号，再提交申请。'
          : '暂无有效的视频号账号，请刷新后重新核对。',
    });
  },
  async recheck() {
    if (!this._visible || !this.data.checkOpen) return;
    // load() already checks device permissions. Only openCheck may enter this view.
    await this.load();
  },
  showAccessHelp() {
    if (typeof wx.showModal !== 'function') return;
    wx.showModal({
      title: '平台接入要求',
      content:
        '云端服务就绪不等于两个平台均已获得授权。服务端外发目前只接受已核验的 RTMPS 443 入口；外部平台若只提供其他协议，须先记录不兼容，不能改写地址或放宽白名单。',
      showCancel: false,
    });
  },
  async inspectPermissions() {
    if (typeof wx.getSetting !== 'function') return;
    const setting = await new Promise((resolve) =>
      wx.getSetting({ success: resolve, fail: () => resolve({ authSetting: {} }) }),
    );
    const auth = (setting && setting.authSetting) || {};
    this.setData({
      cameraAuth: auth['scope.camera'] === true,
      micAuth: auth['scope.record'] === true,
      deviceDenied: auth['scope.camera'] === false || auth['scope.record'] === false,
    });
    this.refreshStudio();
  },
  switchPreviewCamera() {
    if (!this.data.previewing || this.data.busy) return;
    const next = this.data.cameraPosition === 'front' ? 'back' : 'front';
    this.setData({ cameraPosition: next });
    try {
      this._preview?.switchCamera?.({});
    } catch {
      this.setData({ error: '镜头切换失败，试镜未推流。' });
    }
  },
  async load() {
    if (!this._alive || !this.org || this.data.loading || this.data.busy) return;
    const c = api.getClient(),
      token = ui.begin(this);
    this.setData({ loading: true, error: '' });
    try {
      if (!c.hasSession()) throw Error('请先登录后管理直播');
      this._pending = stream.pending(this.scope());
      this.setData({ pending: !!this._pending });
      const v = (await c.request(this.path())).data;
      if (!ui.live(this, token)) return;
      if (!v || !Array.isArray(v.sessions) || !Array.isArray(v.channels) || !v.capabilities)
        throw Error('直播资料无效');
      if (
        (this.eventId && (v.match?.eventId !== this.eventId || v.match?.id !== this.match)) ||
        (v.match?.id && v.match.id !== this.match)
      ) {
        this.stopScorePoll();
        this.setData({ ...blank });
        throw new Error('本场直播与所选赛事不匹配，请重新进入。');
      }
      this.apply(v);
      await this.loadScore();
      if (!ui.live(this, token) || !this._visible) return;
      await this.inspectPermissions();
      if (!ui.live(this, token) || !this._visible) return;
      this.startScorePoll();
    } catch (e) {
      if (ui.live(this, token)) {
        this.stopPhone();
        this.setData({ error: ui.message(e) });
      }
    } finally {
      if (ui.live(this, token)) this.setData({ loading: false });
    }
  },
  input(e) {
    const f = e.currentTarget.dataset.field;
    if (['minutes', 'budgetYuan'].includes(f)) this.clearRecordConsent();
    if (['minutes', 'budgetYuan', 'reason'].includes(f)) this.setData({ [f]: e.detail.value });
  },
  formatAmount() {
    const amount = studio.parseBudget(this.data.budgetYuan);
    if (amount !== null) this.setData({ budgetYuan: (amount / 100).toFixed(2) });
  },
  selectChannels(e) {
    if (this.data.busy || this.data.pending) return;
    this.setSelectedChannels(e.detail.value);
  },
  setSelectedChannels(selected) {
    this.clearRecordConsent();
    this.setData({
      selected,
      channels: this.data.channels.map((channel) => ({
        ...studio.channelRow(channel),
        selected: selected.includes(channel.id),
      })),
    });
    this.refreshStudio();
  },
  toggleTarget(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ expanded: this.data.expanded === id ? '' : id });
  },
  toggleLayout() {
    this.setData({ compact: !this.data.compact });
  },
  toggleMore() {
    this.setData({ moreOpen: !this.data.moreOpen }, () => {
      if (this.data.moreOpen) this.changeSection({ detail: { key: 'capture' } });
    });
  },
  toggleMute() {
    if (!this._visible || !this._lease || !this.data.capturing || this.data.busy) return;
    this.setData({ muted: !this.data.muted });
  },
  switchCamera() {
    const lease = this._lease;
    if (!this._visible || !lease || !this.data.capturing || this.data.flipping || this.data.busy)
      return;
    const fail = () => {
      if (this._lease === lease)
        this.setData({ flipping: false, error: '镜头切换失败，当前推送未停止。' });
    };
    this.setData({ flipping: true });
    try {
      this._pusher.switchCamera({
        success: () => {
          if (this._lease === lease) this.setData({ flipping: false, error: '' });
        },
        fail,
      });
    } catch {
      fail();
    }
  },
  netStatus(e) {
    if (!this._visible || !this._lease) return;
    const info = e.detail?.info || {};
    const rate = Number(info.videoBitrate),
      fps = Number(info.videoFPS);
    const values = [];
    if (Number.isFinite(rate) && rate > 0) values.push((rate / 1000).toFixed(2) + ' Mbps');
    if (Number.isFinite(fps) && fps > 0) values.push(Math.round(fps) + ' fps');
    this.setData({ networkText: values.join(' · ') });
  },
  openPermissions() {
    if (typeof wx.openSetting === 'function')
      wx.openSetting({
        success: (r) => {
          if (this._alive && r.authSetting?.['scope.camera'] && r.authSetting?.['scope.record'])
            this.setData({ deviceDenied: false, error: '' });
        },
      });
  },
  async authorizeDevice(valid, preview = false) {
    // Old base libraries can only prompt when the native component starts.
    if (typeof wx.authorize !== 'function') return valid();
    for (const scope of preview ? ['scope.camera'] : ['scope.camera', 'scope.record']) {
      const ok = await new Promise((resolve) =>
        wx.authorize({ scope, success: () => resolve(true), fail: () => resolve(false) }),
      );
      if (!valid()) return false;
      if (!ok) {
        this.setData({
          deviceDenied: true,
          cameraAuth: scope === 'scope.camera' ? false : this.data.cameraAuth,
          micAuth: scope === 'scope.record' ? false : this.data.micAuth,
          error: preview
            ? '试镜需要摄像头权限，未开始本机采集。'
            : '需允许摄像头与麦克风后才能开播，未开始本机采集。',
        });
        this.refreshStudio();
        return false;
      }
      this.setData(scope === 'scope.camera' ? { cameraAuth: true } : { micAuth: true });
    }
    this.setData({ deviceDenied: false });
    this.refreshStudio();
    return true;
  },
  clearRecordConsent() {
    this._recordConsent = null;
    if (this.data.recordConsent) this.setData({ recordConsent: false });
  },
  recordConsentChange(e) {
    this.clearRecordConsent();
    if (!this._alive || !this._visible || this.data.busy || this.data.pending || !this.data.record)
      return;
    if (!Array.isArray(e.detail.value) || !e.detail.value.includes('record')) return;
    const c = api.getClient();
    this._recordConsent = {
      actor: c.viewerId(),
      revision: c.sessionRevision(),
      org: this.org,
      match: this.match,
    };
    this.setData({ recordConsent: true });
  },
  recordConsentCurrent() {
    const consent = this._recordConsent,
      c = api.getClient();
    return !!(
      this.data.recordConsent &&
      this._alive &&
      this._visible &&
      consent &&
      consent.actor === c.viewerId() &&
      consent.revision === c.sessionRevision() &&
      consent.org === this.org &&
      consent.match === this.match
    );
  },
  changeSection(e) {
    const key = (e.detail && e.detail.key) || (e.currentTarget && e.currentTarget.dataset.key);
    if (this.data.busy || !this.data.workflowSteps.some((item) => item.key === key)) return;
    this.setData({ activeSection: key });
    if (typeof wx.pageScrollTo === 'function')
      wx.pageScrollTo({ selector: '#live-' + key, duration: 200 });
  },
  setRecord(e) {
    this.clearRecordConsent();
    this.setData({ record: e.detail.value === true });
  },
  async create() {
    if (!this.data.capabilities || !this.data.capabilities.providerReady) {
      this.setData({
        error: '正式直播能力尚未就绪，当前不能创建或开始新直播。已有原操作仍可核对。',
      });
      return;
    }
    if (this.data.record && !this.recordConsentCurrent()) {
      this.clearRecordConsent();
      this.setData({ error: '请明确确认本次申请包含录制；该申请仍须由独立有权管理者批准。' });
      return;
    }
    if (this.data.busy || this.data.pending || !this._visible || !this.data.capabilities.canExecute)
      return;
    const { minutes, selected, channels, budgetYuan } = this.data;
    const budgetFen = studio.parseBudget(budgetYuan);
    if (
      !/^[0-9]{1,3}$/.test(minutes) ||
      Number(minutes) < 1 ||
      Number(minutes) > 240 ||
      !budgetFen
    ) {
      this.setData({
        error: '请输入 1 至 240 分钟和 0.01 至 10000.00 元的上限，金额最多两位小数。',
      });
      return;
    }
    if (
      !selected.length ||
      selected.length > 3 ||
      new Set(selected).size !== selected.length ||
      selected.some((id) => !channels.some((c) => c.id === id && !studio.channelRow(c).disabled))
    ) {
      this.setData({ error: '请选择一至三个授权有效的平台。若账号已过期，请刷新后重新选择。' });
      return;
    }
    await this.send({
      type: 'CREATE',
      channelIds: selected,
      maximumSeconds: Number(minutes) * 60,
      budgetFen,
      record: this.data.record,
    });
  },
  async action(e) {
    const type = e.currentTarget.dataset.type,
      s = this.data.session,
      caps = this.data.capabilities;
    if (!s || !caps || !this._visible || this.data.busy || this.data.pending) return;
    if (type === 'START' && this.data.checkOpen) return;
    if (type === 'START' && !caps.providerReady) {
      this.setData({ error: '正式直播能力尚未就绪，当前不能开始采集。请核对频道与授权条件。' });
      return;
    }
    if (
      type === 'START' &&
      (!s.approved ||
        s.approvedByMe ||
        !caps.canExecute ||
        !this.data.cameraReady ||
        !['DRAFT', 'PAUSED'].includes(s.desired) ||
        ['STOPPING', 'UNKNOWN'].includes(s.observed))
    ) {
      this.setData({ error: '请核对独立批准、采集设备和原停流状态，再由另一名有权人员开播。' });
      return;
    }
    if (['REVOKE', 'APPROVE'].includes(type) && !caps.canManage) return;
    if (['PAUSE', 'STOP'].includes(type) && !caps.canManage && !s.leaseOwned) return;
    const reason = this.data.reason.trim();
    if (type === 'APPROVE' && reason.length < 4) {
      this.setData({ error: '请填写至少 4 个字的批准依据。' });
      return;
    }
    const labels = {
      START: [
        '开始本机采集',
        '将使用摄像头和麦克风，向' +
          s.targets.map((t) => t.label).join('、') +
          '推送。费用上限' +
          s.budgetText +
          '。' +
          (s.recordingApproved ? '本场将录制。' : ''),
      ],
      APPROVE: [
        '确认批准本场直播',
        '请确认赛事直播权利、所选平台同播许可和费用上限。' +
          (s.recordEnabled ? '批准后也将允许本场录像。' : ''),
      ],
      PAUSE: ['暂停所有平台采集', '暂停后须手动恢复。请等待云入口与各平台确认停流。'],
      STOP: ['结束整场直播', '将停止全部推送，结束后不能恢复。须另行核对外部直播间是否关闭。'],
      REVOKE: ['撤销本场授权', '停止全部推送并撤销直播与录像授权。'],
    };
    if (!Object.hasOwn(labels, type)) return;
    const op = await ui.confirmOp(this, ...labels[type]);
    const valid = () =>
      op &&
      op.valid() &&
      this._visible &&
      (type !== 'START' || !this.data.checkOpen) &&
      !this.data.pending &&
      !this.data.busy &&
      this.data.session?.id === s.id &&
      this.data.session.version === s.version;
    if (!valid()) return;
    const body = { type, sessionId: s.id, expectedVersion: s.version };
    if (type === 'START') {
      if (!(await this.authorizeDevice(valid))) return;
      try {
        body.deviceId = await ui.uuid();
      } catch (error) {
        if (valid()) this.setData({ error: ui.message(error) });
        return;
      }
      if (!valid()) return;
    } else {
      body.reason = reason || labels[type][0];
      if (type !== 'APPROVE') this.stopPhone();
    }
    await this.send(body);
  },
  async target(e) {
    const { session: s, capabilities: caps } = this.data;
    const { type, id } = e.currentTarget.dataset;
    if (
      !s ||
      !caps ||
      s.desired !== 'RUNNING' ||
      (!s.leaseOwned && !caps.canManage) ||
      this.data.busy ||
      this.data.pending ||
      !this._visible
    )
      return;
    const t = s.targets.find((x) => x.channelId === id);
    if (!t) return;
    const actions = {
      VERIFY_TARGET: [
        caps.providerReady && t.state === 'CONNECTED' && t.publicAccountName && !t.verified,
        '确认开放观赛入口',
        '请先核实平台直播间有画面和声音，并确认拥有公开账号名及发布许可。',
      ],
      HIDE_TARGET: [t.verified, '撤回观赛入口', '仅隐藏此入口，不影响推送。'],
      STOP_TARGET: [
        !['STOPPED', 'STOPPING'].includes(t.state),
        '单独停推',
        '仅停止这个平台，其他推送继续。',
      ],
      RECONNECT_TARGET: [
        t.state === 'STOPPED' && caps.providerReady,
        '重新连接此平台',
        '服务端将重新检查授权和剩余预算。重连后请再次核验观众入口。',
      ],
    };
    if (!Object.hasOwn(actions, type)) return;
    const [allowed, title, note] = actions[type];
    if (!allowed) return;
    const name = t.publicAccountName || t.label;
    const op = await ui.confirmOp(
      this,
      title,
      (t.platformText || t.platform) + ' · ' + name + '。' + note,
    );
    const current = this.data.session?.targets.find((r) => r.channelId === id);
    if (
      !op ||
      !op.valid() ||
      !this._visible ||
      this.data.pending ||
      this.data.busy ||
      this.data.session?.id !== s.id ||
      this.data.session.version !== s.version ||
      !current ||
      (!this.data.session.leaseOwned && !this.data.capabilities.canManage) ||
      current.epoch !== t.epoch ||
      current.state !== t.state ||
      current.publicAccountName !== t.publicAccountName
    )
      return;
    await this.send({ type, sessionId: s.id, expectedVersion: s.version, channelId: id });
  },
  async retry() {
    const pending = this._pending;
    if (!pending || this.data.busy) return;
    if (pending.type === 'START' && this._visible) {
      const op = await ui.confirmOp(
        this,
        '核对原开播请求',
        '如果开播仍然有效，将启用摄像头和麦克风并开始本机采集。',
      );
      const valid = () =>
        op && op.valid() && this._visible && this._pending === pending && !this.data.busy;
      if (!valid() || !(await this.authorizeDevice(valid))) return;
    }
    await this.send(pending, true);
  },
  startPhone(lease) {
    if (this._lease !== lease || !this._visible || !this._alive) return;
    const fail = () => {
      if (this._lease !== lease) return;
      this.backgroundPause();
      this.setData({ error: '本机采集失败，正在申请暂停' });
    };
    try {
      // This runs after setData has mounted the live-pusher and applied its signed URL.
      const pusher = wx.createLivePusherContext('basketball-source', this);
      this._pusher = pusher;
      pusher.start({
        success: () => {
          if (this._lease !== lease || !this._visible || !this._alive) return;
          this.setData({ capturing: true, phoneState: '本机正在采集' });
          this.beat();
          this._heartbeat = setInterval(() => this.beat(), 10000);
          const tick = () => {
            if (this._lease === lease)
              this.setData({ elapsed: studio.elapsed(this.data.session?.startedAt) });
          };
          tick();
          this._clock = setInterval(tick, 1000);
        },
        fail,
      });
    } catch {
      fail();
    }
  },
  async send(input, retry = false) {
    if (this.data.busy || !this._alive) return;
    const c = api.getClient(),
      token = ui.hold(this);
    this.stopPreview();
    this.setData({ busy: true, loading: false, error: '', notice: '' });
    let body,
      key,
      confirmed = false;
    try {
      key = this.scope();
      body = retry ? input : { clientRequestId: await ui.uuid(), ...input };
      if (!ui.held(this, token)) return;
      if (body.type === 'START' && !retry && !this._visible) return;
      stream.save(key, body);
      this._pending = body;
      this.setData({ pending: true });
      const v = (await c.request(this.path() + '/commands', 'POST', body)).data;
      if (!ui.held(this, token)) return;
      const s = studio.sessionRow(v.session);
      if (body.sessionId && s.id !== body.sessionId) throw Error('返回场次不符，请核对原操作。');
      stream.clear(key, body.clientRequestId);
      this._pending = null;
      confirmed = true;
      this.setData({
        session: s,
        pending: false,
        expanded: '',
        reason: '',
        notice: body.type === 'CREATE' ? '已提交申请，需独立批准。' : '',
      });
      if (v.source && body.type === 'START') {
        if (
          !/^rtmps?:\/\/[A-Za-z0-9.-]+(?::443)?\/[^\s@#]+$/.test(v.source.pushUrl) ||
          !v.source.leaseToken ||
          !Number.isInteger(v.source.sourceEpoch) ||
          v.source.sourceEpoch !== s.sourceEpoch ||
          s.desired !== 'RUNNING' ||
          !s.leaseOwned ||
          s.id !== body.sessionId
        ) {
          confirmed = false;
          throw Error('采集入口无效，未开始采集，请核对云端状态。');
        }
        this._lease = { ...v.source, deviceId: body.deviceId, sessionId: s.id };
        if (!this._visible || !this.data.cameraReady) {
          this._pauseAfter = true;
          return;
        }
        const lease = this._lease;
        this.setData({ pushUrl: v.source.pushUrl, phoneState: '等待本机开始采集' }, () =>
          this.startPhone(lease),
        );
      } else if (s.desired !== 'RUNNING') this.stopPhone();
    } catch (e) {
      if (ui.held(this, token)) {
        // Only a definite, server-side rejection of a new command is safe to
        // discard. For lost responses (including a failed retry) keep its ID.
        if (
          !retry &&
          body &&
          this._pending === body &&
          [400, 403, 404, 409, 422].includes(e.status) &&
          e.code &&
          e.code !== 'HTTP_ERROR'
        ) {
          try {
            stream.clear(key, body.clientRequestId);
            this._pending = null;
            this.setData({ pending: false });
          } catch {
            /* leave pending if local storage cannot confirm removal */
          }
        }
        this.setData({
          error: ui.message(e),
          notice: this._pending ? '保留了原操作编号，请核对原操作结果后再继续。' : '',
        });
      }
    } finally {
      if (ui.held(this, token)) {
        this.setData({ busy: false });
        if (this._pauseAfter) {
          this._pauseAfter = false;
          this.backgroundPause();
        } else if (this._pauseCommand) {
          const pause = this._pauseCommand;
          const current = this.data.session;
          this._pauseCommand = null;
          if (
            !this._pending &&
            current?.desired === 'RUNNING' &&
            current.id === pause.sessionId &&
            current.sourceEpoch === pause.sourceEpoch &&
            current.leaseOwned
          )
            void this.send({ ...pause.body, expectedVersion: current.version });
        } else if (confirmed && !this._pending && this._visible) this.load();
      }
    }
  },
  async beat() {
    if (this._beating === this._lease || !this._visible || !this._lease || !this.data.session)
      return;
    const c = api.getClient(),
      token = ui.guard(this),
      lease = this._lease;
    this._beating = lease;
    try {
      const requestId = await ui.uuid();
      if (!ui.held(this, token) || this._lease !== lease || !this._visible) return;
      const v = (
        await c.request(this.path() + '/commands', 'POST', {
          clientRequestId: requestId,
          type: 'HEARTBEAT',
          sessionId: lease.sessionId,
          expectedVersion: this.data.session.version,
          deviceId: lease.deviceId,
          leaseToken: lease.leaseToken,
        })
      ).data;
      if (!ui.held(this, token) || this._lease !== lease) return;
      if (
        !v.source ||
        v.session.sourceEpoch !== lease.sourceEpoch ||
        !v.session.leaseOwned ||
        v.session.desired !== 'RUNNING' ||
        v.session.id !== lease.sessionId
      )
        throw Error('采集租约已失效');
      if (!this.data.busy && v.session.version >= this.data.session.version)
        this.setData({ session: studio.sessionRow(v.session) });
    } catch (e) {
      if (ui.held(this, token) && this._lease === lease) {
        if (e.code === 'VERSION_CONFLICT') {
          this.load();
          return;
        }
        this.backgroundPause();
        this.setData({ error: '采集续租失败，已停止本机；请核对云端停流后显式恢复' });
      }
    } finally {
      if (this._beating === lease) this._beating = null;
    }
  },
  backgroundPause() {
    const s = this.data.session,
      owned = !!this._lease;
    this.stopPhone();
    if (!owned || !s || s.desired !== 'RUNNING') return;
    const body = {
      type: 'PAUSE',
      sessionId: s.id,
      expectedVersion: s.version,
      reason: '采集页进入后台或本机停止',
    };
    if (this.data.busy) {
      this._pauseCommand = { sessionId: s.id, sourceEpoch: s.sourceEpoch, body };
      return;
    }
    if (!this._pending) void this.send(body);
  },
  pusherState(e) {
    if (Number(e.detail.code) < 0) return this.pusherError();
    if (this._visible && this._lease)
      this.setData({ phoneState: '本机采集状态码 ' + e.detail.code + '；外站直播状态须单独核对' });
  },
  pusherError() {
    if (this.data.previewing) {
      this.stopPreview();
      this.setData({ error: '试镜失败，请检查摄像头权限。' });
      return;
    }
    if (!this._lease) return;
    this.backgroundPause();
    this.setData({ error: '本机采集或推流失败，已停止本机，请核对云端暂停状态' });
  },
  media() {
    const s = this.data.session;
    if (s && !this._lease && !this.data.busy)
      wx.navigateTo({ url: '/pages/media-jobs/index?orgId=' + this.org + '&sessionId=' + s.id });
  },
});
