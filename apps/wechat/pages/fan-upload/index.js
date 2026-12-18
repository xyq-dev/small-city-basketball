const api = require('../../utils/api');
const ui = require('../../utils/ui');
const directory = require('../../utils/directory');
const cities = require('../../utils/city-preference');
const draft = require('../../utils/fan-draft');
const { uploadFile } = require('../../utils/fan-transfer');
const PUBLIC = /^[A-Za-z0-9_-]{43}$/;
const noEvent = { publicEventId: '', name: '请选择' };
const noMatch = { publicMatchId: '', label: '请选择' };
const currentMatch = (m) => m.status === 'LIVE' || m.status === 'IN_PROGRESS';
const dataset = (e) => e.currentTarget.dataset;
const eventIndexOf = (e) => Number(e.currentTarget?.dataset?.index ?? e.detail.value);
function matchRow(row) {
  const title = (row.home?.teamName || '主队') + '  vs  ' + (row.away?.teamName || '客队');
  const time = api.publicTime(row.startsAt);
  return {
    publicMatchId: row.publicMatchId,
    title,
    time,
    label: time + '  ' + title,
    status: row.status || '',
  };
}
function fresh() {
  return {
    batch: draft.emptyBatch(),
    consent: draft.emptyGrant(),
    grant: draft.emptyGrant(),
    draft: null,
    draftItem: null,
    activeIndex: 0,
    sheetError: '',
    summary: '',
    consentLabel: '',
    authorized: false,
    files: [],
    completed: 0,
    remaining: 0,
    stage: 'edit',
    message: '',
    busy: false,
    pickerHelp: false,
  };
}
const PICK_WAIT_MS = 180000;
function pickWait() {
  // The isolated page test sets this on its wx double. A real client keeps the three-minute guard.
  const override = Number(wx.__fanPickWaitMs);
  return Number.isFinite(override) && override >= 20 && override <= PICK_WAIT_MS
    ? override
    : PICK_WAIT_MS;
}

function trace(fields) {
  let env = '';
  try {
    env = wx.getAccountInfoSync().miniProgram.envVersion || '';
  } catch {
    env = '';
  }
  if (env !== 'develop' && env !== 'trial') return;
  const safe = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value == null || typeof value === 'number' || typeof value === 'boolean') safe[key] = value;
    else
      safe[key] = String(value)
        .replace(/[A-Za-z]:\\[^\s]+/g, '[path]')
        .replace(/\/(?:[^\s/]+\/)+[^\s/]+/g, '/[path]')
        .slice(0, 160);
  }
  console.info('[fan-upload]', safe);
}

function isCancel(error) {
  return /cancel/i.test(error?.errMsg || '');
}

function pickerFailure(error) {
  if (isCancel(error)) return null;
  if (error?.timeout) return { message: '选择没有返回，请再试一次。', fallback: true };
  const msg = String(error?.errMsg || '');
  const errno = Number(error?.errno);
  if (errno === 112 || /not declared in the privacy agreement/i.test(msg))
    return {
      message:
        '微信还不能读取你选中的照片或视频。请稍后再试；若仍无反应，打开小程序右上角「…」查看隐私保护指引。',
      fallback: false,
    };
  if (errno === 103 || errno === 104 || /privacy permission is not auth/i.test(msg))
    return { message: '需要先同意隐私保护指引，才能选择照片或视频。', fallback: false };
  if (/auth deny|permission denied|system permission|authorize:fail/i.test(msg))
    return {
      message: '没有获得相册或相机权限。请在手机系统设置里允许微信访问后再试。',
      fallback: false,
    };
  return {
    message: '无法打开相册或相机，请再试一次。也可以分开选择照片或视频。',
    fallback: true,
  };
}

function requestApi(name, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (typeof wx[name] !== 'function') {
      reject(Object.assign(new Error('missing ' + name), { missing: true, fallback: true }));
      return;
    }
    let settled = false;
    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) resolve(value);
      else reject(value);
    };
    const timer = setTimeout(() => {
      trace({ step: 'timeout', api: name });
      finish(false, Object.assign(new Error('选择没有返回，请再试一次。'), { timeout: true }));
    }, timeoutMs);
    try {
      wx[name]({
        ...payload,
        success: (result) => {
          trace({
            step: 'success',
            api: name,
            count: (result?.tempFiles || result?.tempFilePaths || []).length,
          });
          finish(true, result || {});
        },
        fail: (error) => {
          trace({
            step: 'fail',
            api: name,
            errno: error?.errno,
            errMsg: error?.errMsg || error?.message,
          });
          finish(false, error || new Error(name + ' fail'));
        },
        complete: () => trace({ step: 'complete', api: name }),
      });
    } catch {
      finish(
        false,
        Object.assign(new Error('无法打开相册或相机，请再试一次。'), { fallback: true }),
      );
    }
  });
}

function filesFrom(apiName, result) {
  if (apiName === 'chooseImage') {
    const rows = result.tempFiles || [];
    const paths = result.tempFilePaths || [];
    const list = rows.length ? rows : paths.map((tempFilePath) => ({ path: tempFilePath }));
    return list.map((row, index) => ({
      fileType: 'image',
      tempFilePath: row.path || row.tempFilePath || paths[index] || '',
      size: row.size,
    }));
  }
  if (apiName === 'chooseVideo')
    return [
      {
        fileType: 'video',
        tempFilePath: result.tempFilePath,
        size: result.size,
        duration: result.duration,
        thumbTempFilePath: result.thumbTempFilePath,
      },
    ];
  return result.tempFiles || [];
}

async function ensurePrivacy() {
  if (typeof wx.getPrivacySetting !== 'function') return 'ready';
  let setting;
  try {
    setting = await requestApi('getPrivacySetting', {}, 8000);
  } catch (error) {
    trace({ step: 'privacy-query-failed', errMsg: error?.errMsg || error?.message });
    return 'ready';
  }
  trace({ step: 'privacy', needAuthorization: !!setting.needAuthorization });
  if (!setting.needAuthorization) return 'ready';
  if (typeof wx.requirePrivacyAuthorize !== 'function') return 'deny';
  try {
    await requestApi('requirePrivacyAuthorize', {}, PICK_WAIT_MS);
    return 'ready';
  } catch (error) {
    if (error?.timeout) return 'timeout';
    if (isCancel(error)) return 'cancel';
    return 'deny';
  }
}

async function chooseFiles(spec) {
  const mediaType = spec.mediaType;
  const sourceType = spec.sourceType;
  const mixed = mediaType.length > 1 || sourceType.length > 1;
  trace({
    step: 'invoke',
    api: 'chooseMedia',
    mixed,
    mediaType: mediaType.join(','),
    sourceType: sourceType.join(','),
  });
  if (typeof wx.chooseMedia === 'function') {
    try {
      const result = await requestApi(
        'chooseMedia',
        {
          count: spec.count,
          mediaType,
          sourceType,
          sizeType: ['original'],
        },
        pickWait(),
      );
      return filesFrom('chooseMedia', result);
    } catch (error) {
      if (isCancel(error)) return [];
      const failure = pickerFailure(error) || {
        message: '无法打开相册或相机，请再试一次。',
        fallback: true,
      };
      if (mixed || !failure.fallback) {
        const wrapped = new Error(failure.message);
        wrapped.fallback = failure.fallback;
        throw wrapped;
      }
    }
  } else if (mixed) {
    const wrapped = new Error('当前微信不能一次选择照片和视频，请分开选择。');
    wrapped.fallback = true;
    throw wrapped;
  }
  const single = mediaType[0] === 'video' ? 'chooseVideo' : 'chooseImage';
  try {
    const result = await requestApi(
      single,
      single === 'chooseImage'
        ? { count: spec.count, sourceType, sizeType: ['original'] }
        : { sourceType, compressed: false },
      pickWait(),
    );
    return filesFrom(single, result);
  } catch (error) {
    if (isCancel(error)) return [];
    const failure = pickerFailure(error) || {
      message: '无法打开相册或相机，请再试一次。',
      fallback: true,
    };
    const wrapped = new Error(failure.message);
    wrapped.fallback = failure.fallback;
    throw wrapped;
  }
}
function shanghaiStamp(value) {
  const time = Date.parse(value || '');
  if (!Number.isFinite(time)) return '';
  const shifted = new Date(time + 8 * 3600000);
  const pad = (part) => String(part).padStart(2, '0');
  return (
    shifted.getUTCFullYear() +
    '-' +
    pad(shifted.getUTCMonth() + 1) +
    '-' +
    pad(shifted.getUTCDate()) +
    ' ' +
    pad(shifted.getUTCHours()) +
    ':' +
    pad(shifted.getUTCMinutes()) +
    ':' +
    pad(shifted.getUTCSeconds())
  );
}
function changedGrant(consent) {
  return {
    consent,
    authorized: consent.promo || consent.commercial,
    consentLabel: [consent.promo ? '赛事宣传' : '', consent.commercial ? '商业广告' : '']
      .filter(Boolean)
      .join('、'),
  };
}

Page({
  data: {
    ...fresh(),
    sheet: '',
    loading: false,
    choiceError: '',
    limitError: '',
    loginRequired: false,
    choosing: true,
    direct: false,
    receiptTime: '',
    eventId: '',
    matchId: '',
    events: [],
    matches: [],
    eventIndex: 0,
    matchIndex: 0,
    eventLabel: '请选择',
    matchLabel: '请选择',
    matchTitle: '',
    matchSubtitle: '',
    imageLimit: '',
    videoLimit: '',
    maxFiles: 20,
    termsPromo: '',
    termsCommercial: '',
    promoDays: 0,
    commercialDays: 0,
  },
  onLoad(query = {}) {
    this.epoch = 0;
    this.version = 0;
    this.unsubscribe = api.getClient().onSessionChange?.(() => {
      this.epoch++;
      this.version++;
      this.limit = null;
      this.batchId = null;
      this.previous = null;
      this.opening = false;
      this.leaveWarning(false);
      this.setData({
        ...fresh(),
        matchTitle: '',
        matchSubtitle: '',
        sheet: '',
        loading: false,
        direct: !!this.directMode,
        loginRequired: !api.getClient().hasSession(),
        limitError: '',
        choiceError: '',
      });
      if (!api.getClient().hasSession()) return;
      if (this.directMode) return this.loadDirect();
      if (this.readyTarget()) return this.loadTarget();
    });
    const eventId = PUBLIC.test(query.event || '') ? query.event : '';
    const matchId = PUBLIC.test(query.match || '') ? query.match : '';
    this.directMode = !eventId;
    if (!eventId) {
      this.setData({ direct: true, choosing: false, loading: true, eventId: '', matchId: '' });
      return this.loadDirect();
    }
    if (query.match && !matchId) return this.loadChoices();
    this.setData({ direct: false, eventId, matchId, eventLabel: '本场赛事', choosing: !!matchId });
    return this.loadTarget();
  },
  onShow() {
    if (this.directMode && this.data.stage === 'edit' && !this.data.sheet && !this.limit) {
      if (this.data.loading && this.limitsReady) return this.limitsReady;
      return this.loadDirect();
    }
    if (
      this.data.stage === 'edit' &&
      !this.data.sheet &&
      !this.limit &&
      !this.data.limitError &&
      !this.data.choiceError &&
      this.readyTarget() &&
      api.getClient().hasSession()
    ) {
      if (this.data.loading && this.limitsReady) return this.limitsReady;
      if (!this.data.loading) return this.loadTarget();
    }
  },
  onUnload() {
    this.closed = true;
    this.epoch++;
    this.version++;
    this.unsubscribe?.();
    this.leaveWarning(false);
  },
  leaveWarning(show) {
    if (show)
      wx.enableAlertBeforeUnload?.({ message: '离开可能中断上传，未交好的原片可能需要重选。' });
    else wx.disableAlertBeforeUnload?.();
  },
  readyTarget() {
    if (this.data.direct) return true;
    return !!this.data.eventId && (!this.data.choosing || !!this.data.matchId);
  },
  loadDirect() {
    const run = this.fetchDirect();
    this.limitsReady = run;
    return run;
  },
  async fetchDirect() {
    const version = ++this.version;
    const client = api.getClient();
    this.limit = null;
    if (!client.hasSession()) {
      this.setData({
        loading: false,
        loginRequired: true,
        direct: true,
        limitError: '',
        choiceError: '',
      });
      return;
    }
    this.setData({
      loading: true,
      loginRequired: false,
      direct: true,
      limitError: '',
      choiceError: '',
    });
    try {
      const response = await client.request('/v1/fan-media/limits');
      if (version !== this.version) return;
      const limit = response.data || response;
      const maxFiles = limit.maxFilesPerBatch ?? 20;
      if (
        ![maxFiles, limit.imageMaxBytes, limit.videoMaxBytes].every(
          (n) => Number.isSafeInteger(n) && n > 0,
        )
      )
        throw new Error('未能读取当前上传限制');
      this.limit = limit;
      this.setData({
        loading: false,
        maxFiles,
        imageLimit: draft.mb(limit.imageMaxBytes),
        videoLimit: draft.mb(limit.videoMaxBytes),
        termsPromo: limit.termsPromo || '',
        termsCommercial: limit.termsCommercial || '',
        promoDays: limit.promoDays || 0,
        commercialDays: limit.commercialDays || 0,
      });
    } catch (error) {
      if (version !== this.version) return;
      const expired = error.code === 'UNAUTHENTICATED';
      this.setData({
        loading: false,
        loginRequired: expired,
        limitError: expired ? '' : ui.message(error),
      });
    }
  },
  mine() {
    if (!this.data.busy) ui.open('fan-submissions');
  },
  goHome() {
    if (!this.data.busy) wx.reLaunch({ url: '/pages/home/index' });
  },
  login() {
    if (this.data.direct) return ui.login('/pages/fan-upload/index');
    const { eventId, matchId } = this.data;
    if (!this.readyTarget()) return this.changeMatch();
    ui.login('/pages/fan-upload/index?event=' + eventId + (matchId ? '&match=' + matchId : ''));
  },
  async loadChoices(manual = false) {
    const v = ++this.version;
    this.setData({
      loading: true,
      choiceError: '',
      limitError: '',
      sheet: 'match',
      loginRequired: false,
    });
    try {
      const result = await directory.collect(api.getClient(), cities.query());
      if (v !== this.version) return;
      const events = [noEvent, ...result.items];
      this.setData({
        events,
        loading: false,
        choiceError: result.items.length ? '' : '当前没有可投稿的公开赛事。',
      });
      const active = result.items.filter((e) => e.group === 'live');
      const only =
        active.length === 1 ? active[0] : result.items.length === 1 ? result.items[0] : null;
      if (only && (!manual || result.items.length === 1))
        return this.loadMatches(events.indexOf(only), !manual);
    } catch (error) {
      if (v === this.version)
        this.setData({ choiceError: directory.failure(error), loading: false });
    }
  },
  async loadMatches(eventIndex, auto = false) {
    const v = ++this.version;
    const event = this.data.events[eventIndex];
    if (!event) return;
    const eventId = event.publicEventId;
    this.setData({
      eventIndex,
      eventId,
      eventLabel: event.name,
      matches: [noMatch],
      matchLabel: '请选择',
      matchTitle: '',
      matchSubtitle: '',
      matchIndex: 0,
      matchId: '',
      choosing: true,
      message: '',
      limitError: '',
      choiceError: '',
      loading: !!eventId,
    });
    if (!eventId) return;
    try {
      const rows = await api.allSchedule(api.getClient(), eventId);
      if (v !== this.version) return;
      const matches = [
        noMatch,
        ...rows.filter((row) => PUBLIC.test(row.publicMatchId)).map(matchRow),
      ];
      this.setData({
        matches,
        loading: false,
        choiceError: matches.length === 1 ? '这场赛事还没有已发布的比赛。' : '',
      });
      const live = matches.filter(currentMatch);
      if (auto && live.length === 1) return this.selectMatch(matches.indexOf(live[0]));
    } catch (error) {
      if (v === this.version) this.setData({ loading: false, choiceError: ui.message(error) });
    }
  },
  loadTarget() {
    this.limitsReady = this.readTarget();
    return this.limitsReady;
  },
  async readTarget() {
    const { eventId, matchId } = this.data;
    const v = ++this.version;
    this.limit = null;
    this.setData({ loading: true, choiceError: '', limitError: '', loginRequired: false });
    try {
      if (matchId && !this.data.matchTitle) {
        const rows = await api.allSchedule(api.getClient(), eventId);
        if (v !== this.version) return;
        const row = rows.find((item) => item.publicMatchId === matchId);
        if (!row) throw new Error('这场比赛已不可选，请换一场。');
        const match = matchRow(row);
        this.setData({
          matchTitle: match.title,
          matchSubtitle: match.time,
          matchLabel: match.label,
        });
      }
      const client = api.getClient();
      if (!client.hasSession()) {
        this.setData({ loading: false, loginRequired: true });
        return;
      }
      const path =
        '/v1/fan-media/limits?publicEventId=' +
        eventId +
        (matchId ? '&publicMatchId=' + matchId : '');
      const response = await client.request(path);
      if (v !== this.version) return;
      const limit = response.data || response;
      const maxFiles = limit.maxFilesPerBatch ?? 20;
      if (
        ![maxFiles, limit.imageMaxBytes, limit.videoMaxBytes].every(
          (n) => Number.isSafeInteger(n) && n > 0,
        )
      )
        throw new Error('未能读取当前上传限制');
      this.limit = limit;
      const name = limit.eventName || this.data.eventLabel;
      this.setData({
        loading: false,
        maxFiles,
        eventLabel: name,
        matchTitle: matchId ? this.data.matchTitle : name,
        matchSubtitle: matchId ? name + ' · ' + this.data.matchSubtitle : '本次投稿关联整场赛事',
        imageLimit: draft.mb(limit.imageMaxBytes),
        videoLimit: draft.mb(limit.videoMaxBytes),
        termsPromo: limit.termsPromo || '',
        termsCommercial: limit.termsCommercial || '',
        promoDays: limit.promoDays || 0,
        commercialDays: limit.commercialDays || 0,
      });
    } catch (error) {
      if (v !== this.version) return;
      const expired = error.code === 'UNAUTHENTICATED';
      this.setData({
        loading: false,
        loginRequired: expired,
        limitError: expired ? '' : ui.message(error),
      });
    }
  },
  retryLoad() {
    if (this.data.loading || this.data.busy) return;
    if (this.data.sheet === 'match' && this.data.eventIndex)
      return this.loadMatches(this.data.eventIndex);
    if (this.data.direct) return this.loadDirect();
    if (this.readyTarget()) return this.loadTarget();
    return this.loadChoices(!!this.previous);
  },
  async changeMatch() {
    if (this.data.stage !== 'edit' || this.data.busy || this.data.loading) return;
    const epoch = this.epoch;
    if (
      this.data.files.length &&
      !(await ui.confirm('更换比赛？', '选定另一场后要重新选片，拍摄信息和授权选择也会清空。'))
    )
      return;
    if (this.closed || this.epoch !== epoch || this.data.busy) return;
    if (this.readyTarget()) {
      this.previous = {};
      for (const key of [
        'events',
        'eventIndex',
        'eventId',
        'eventLabel',
        'matches',
        'matchIndex',
        'matchId',
        'matchLabel',
        'matchTitle',
        'matchSubtitle',
        'loginRequired',
        'limitError',
        'choosing',
      ])
        this.previous[key] = this.data[key];
    }
    this.setData({
      eventIndex: 0,
      eventId: '',
      eventLabel: '请选择',
      matchId: '',
      matchTitle: '',
      matchSubtitle: '',
      matches: [],
      events: [],
      choosing: true,
    });
    return this.loadChoices(true);
  },
  pickEvent(e) {
    if (this.data.sheet === 'match') return this.loadMatches(eventIndexOf(e));
  },
  pickMatch(e) {
    if (this.data.sheet === 'match') return this.selectMatch(eventIndexOf(e));
  },
  selectMatch(index) {
    const match = this.data.matches[index];
    if (!match?.publicMatchId) return;
    if (
      this.previous?.eventId === this.data.eventId &&
      this.previous.matchId === match.publicMatchId
    )
      return this.closeSheet();
    this.previous = null;
    this.batchId = null;
    this.setData({
      ...fresh(),
      sheet: '',
      matchIndex: index,
      matchId: match.publicMatchId,
      matchTitle: match.title,
      matchSubtitle: match.time,
      matchLabel: match.label,
      choosing: true,
    });
    return this.loadTarget();
  },
  closeSheet() {
    if (this.data.sheet === 'match') {
      this.version++;
      this.setData({ ...(this.previous || {}), choiceError: '', loading: false });
      this.previous = null;
    }
    this.setData({
      sheet: '',
      sheetError: '',
      draft: null,
      draftItem: null,
      grant: draft.emptyGrant(),
    });
  },
  editable() {
    return (
      !this.closed &&
      !this.data.busy &&
      !this.data.sheet &&
      this.data.stage === 'edit' &&
      this.readyTarget() &&
      !!this.limit
    );
  },
  choose() {
    return this.chooseSpec();
  },
  chooseAlbumImage() {
    return this.chooseSpec({ mediaType: ['image'], sourceType: ['album'] });
  },
  chooseAlbumVideo() {
    return this.chooseSpec({ mediaType: ['video'], sourceType: ['album'] });
  },
  chooseCameraImage() {
    return this.chooseSpec({ mediaType: ['image'], sourceType: ['camera'] });
  },
  chooseCameraVideo() {
    return this.chooseSpec({ mediaType: ['video'], sourceType: ['camera'] });
  },
  showPickerHelp() {
    if (!this.closed && !this.data.busy) this.setData({ pickerHelp: true });
  },
  chooseSpec(spec) {
    const blocked = this.closed
      ? 'closed'
      : this.data.busy
        ? 'busy'
        : this.opening
          ? 'opening'
          : this.data.sheet
            ? 'sheet'
            : this.data.stage !== 'edit'
              ? 'stage'
              : '';
    trace({
      step: 'tap',
      blocked,
      editable: this.editable(),
      hasLimit: !!this.limit,
      session: !!api.getClient().hasSession(),
      loginRequired: !!this.data.loginRequired,
      loading: !!this.data.loading,
      mediaType: spec ? spec.mediaType.join(',') : 'image,video',
      sourceType: spec ? spec.sourceType.join(',') : 'album,camera',
    });
    if (blocked) return;
    this.opening = true;
    return this.openChooser(spec).finally(() => {
      this.opening = false;
    });
  },
  async openChooser(spec) {
    const epoch = this.epoch;
    if (!api.getClient().hasSession() || this.data.loginRequired) {
      this.setData({ message: '请先登录后再选择照片或视频。' });
      return;
    }
    if (!this.limit) {
      if (this.data.loading && this.limitsReady) await this.limitsReady;
      else if (this.data.direct) await this.loadDirect();
      else if (this.readyTarget()) await this.loadTarget();
    }
    if (this.closed || this.epoch !== epoch) return;
    if (!this.limit) {
      this.setData({
        message:
          this.data.limitError || this.data.choiceError || '上传限制还没准备好，请稍后重试。',
      });
      return;
    }
    if (this.data.busy || this.data.sheet || this.data.stage !== 'edit') return;
    return this.addFiles(undefined, spec);
  },
  reselect(e) {
    if (this.closed || this.data.stage !== 'partial' || this.data.busy || this.opening) return;
    const entry = this.data.files.find((f) => f.clientAssetId === dataset(e).id && f.needReselect);
    if (!entry) return;
    this.opening = true;
    return this.addFiles(entry).finally(() => {
      this.opening = false;
    });
  },
  async addFiles(replace, spec) {
    const epoch = this.epoch;
    const capacity = replace ? 1 : this.data.maxFiles - this.data.files.length;
    if (capacity <= 0) {
      this.setData({ message: '本批已选满。' });
      return;
    }
    const privacy = await ensurePrivacy();
    if (this.closed || this.epoch !== epoch) return;
    if (privacy === 'cancel') return;
    if (privacy !== 'ready') {
      this.setData({
        message:
          privacy === 'timeout'
            ? '隐私确认没有返回，请再试一次。'
            : '需要先同意隐私保护指引，才能选择照片或视频。',
      });
      return;
    }
    this.setData({ busy: true, message: '' });
    try {
      const chosen = await chooseFiles({
        count: Math.min(9, capacity),
        mediaType: spec?.mediaType || ['image', 'video'],
        sourceType: spec?.sourceType || ['album', 'camera'],
      });
      if (this.epoch !== epoch || !chosen.length) return;
      const files = this.data.files.slice();
      const errors = [];
      for (const item of chosen) {
        if (this.epoch !== epoch) return;
        const name = (item.tempFilePath || '').split('/').pop() || '素材';
        if (!replace && files.length >= this.data.maxFiles) {
          errors.push(name + '：本批已选满');
          continue;
        }
        const id = await ui.uuid();
        if (this.epoch !== epoch) return;
        try {
          const entry = draft.selectedFile(item, this.limit, id);
          if (replace) {
            // A different original cannot reuse an old upload, caption, or consent.
            entry.newBatch = true;
            files[files.indexOf(replace)] = entry;
            break;
          }
          files.push(entry);
        } catch (error) {
          errors.push(name + '：' + ui.message(error));
        }
      }
      const message = errors.length
        ? '未添加 ' + errors.join('；')
        : replace
          ? '新原片将单独投稿，不沿用原来的说明和授权。'
          : '';
      this.setData({ files, message, summary: draft.summary(this.data.batch, files) });
    } catch (error) {
      if (epoch === this.epoch)
        this.setData({
          message: ui.message(error),
          pickerHelp: !!(error.fallback || this.data.pickerHelp),
        });
    } finally {
      if (epoch === this.epoch) this.setData({ busy: false });
    }
  },
  remove(e) {
    if (!this.editable()) return;
    const files = this.data.files.filter((f) => f.clientAssetId !== dataset(e).id);
    this.setData(
      files.length
        ? { files, message: '', summary: draft.summary(this.data.batch, files) }
        : fresh(),
    );
  },
  preview(e) {
    if (!this.editable()) return;
    const files = this.data.files;
    const current = files.findIndex((f) => f.clientAssetId === dataset(e).id);
    if (current < 0) return;
    const epoch = this.epoch;
    const fail = () => {
      if (epoch === this.epoch) this.setData({ message: '无法预览，请移除后重新选择原片。' });
    };
    if (wx.previewMedia)
      wx.previewMedia({
        current,
        sources: files.map((f) => ({
          url: f.path,
          type: f.kind,
          ...(f.kind === 'video' && f.thumb ? { poster: f.thumb } : {}),
        })),
        fail,
      });
    else if (files[current].kind === 'image' && wx.previewImage)
      wx.previewImage({
        current: files[current].path,
        urls: files.filter((f) => f.kind === 'image').map((f) => f.path),
        fail,
      });
    else fail();
  },
  openInfo() {
    if (!this.editable() || !this.data.files.length) return;
    const items = this.data.files.map((f) => ({ ...f.details }));
    this.setData({
      sheet: 'info',
      sheetError: '',
      activeIndex: 0,
      draft: { ...this.data.batch, items },
      draftItem: items[0],
    });
  },
  selectFile(e) {
    const i = Number(dataset(e).index);
    if (this.data.draft?.items[i])
      this.setData({ activeIndex: i, draftItem: this.data.draft.items[i], sheetError: '' });
  },
  editInfo(e) {
    if (this.data.sheet !== 'info') return;
    const key = dataset(e).field;
    const value = e.detail.value;
    if (['date', 'time', 'place', 'author'].includes(key))
      this.setData({ ['draft.' + key]: value, sheetError: '' });
    if (['who', 'what', 'seconds'].includes(key))
      this.setData({
        ['draft.items[' + this.data.activeIndex + '].' + key]: value,
        ['draftItem.' + key]: value,
        sheetError: '',
      });
  },
  clearTime() {
    if (this.data.sheet === 'info')
      this.setData({ 'draft.date': '', 'draft.time': '', sheetError: '' });
  },
  saveInfo() {
    if (this.data.sheet !== 'info') return;
    const { items, ...batch } = this.data.draft;
    const files = this.data.files.map((f, i) => ({ ...f, details: items[i] }));
    try {
      draft.validateInfo(batch, files);
      this.setData({ batch, files, summary: draft.summary(batch, files) });
      this.closeSheet();
    } catch (error) {
      if (Number.isInteger(error.index))
        this.setData({ activeIndex: error.index, draftItem: items[error.index] });
      this.setData({ sheetError: ui.message(error) });
    }
  },
  openConsent() {
    if (this.editable())
      this.setData({ grant: { ...this.data.consent }, sheet: 'consent', sheetError: '' });
  },
  toggleConsent(e) {
    if (this.data.sheet !== 'consent') return;
    const key = dataset(e).field;
    if (key !== 'promo' && key !== 'commercial') return;
    const grant = { ...this.data.grant, [key]: !this.data.grant[key] };
    if (!grant.commercial) {
      grant.brand = '';
      grant.channels = '';
    }
    this.setData({ grant, sheetError: '' });
  },
  editConsent(e) {
    const key = dataset(e).field;
    if (
      this.data.sheet === 'consent' &&
      this.data.grant.commercial &&
      ['brand', 'channels'].includes(key)
    )
      this.setData({ ['grant.' + key]: e.detail.value, sheetError: '' });
  },
  saveConsent() {
    if (this.data.sheet !== 'consent') return;
    const { grant, termsPromo, termsCommercial, promoDays, commercialDays } = this.data;
    if (
      (grant.promo && (!termsPromo || !promoDays)) ||
      (grant.commercial && (!termsCommercial || !commercialDays))
    ) {
      this.setData({ sheetError: '当前授权条款不完整，可取消授权后继续投稿。' });
      return;
    }
    try {
      draft.channels(grant);
      this.setData(changedGrant({ ...grant }));
      this.closeSheet();
    } catch (error) {
      this.setData({ sheetError: ui.message(error) });
    }
  },
  async submit() {
    const { eventId, matchId, choosing, stage, busy, files } = this.data;
    if (this.closed || busy || !['edit', 'partial'].includes(stage)) return;
    if (!this.data.direct && !eventId) return this.setData({ message: '请先选择赛事。' });
    if (!this.data.direct && choosing && !matchId)
      return this.setData({ message: '请先选择比赛。' });
    if (this.data.sheet || !files.length) return;
    const client = api.getClient();
    if (!client.hasSession()) return this.login();
    const epoch = this.epoch;
    if (this.data.loading) await this.limitsReady;
    if (
      epoch !== this.epoch ||
      eventId !== this.data.eventId ||
      matchId !== this.data.matchId ||
      this.data.stage !== stage ||
      files !== this.data.files
    )
      return;
    if (!this.limit || this.data.busy || this.closed || this.data.sheet) return;
    const current = () => !this.closed && this.epoch === epoch && client.hasSession();
    const completed = () => files.filter((f) => f.state === 'done').length;
    const counts = () => ({ completed: completed(), remaining: files.length - completed() });
    if (!files.some((f) => f.state !== 'done' && !f.needReselect))
      return this.setData({ message: '请先重新选择无法使用的原片。' });
    this.setData({ stage: 'uploading', busy: true, message: '', ...counts() });
    this.leaveWarning(true);
    try {
      if (!this.batchId) {
        const id = await ui.uuid();
        if (!current()) return;
        this.batchId = id;
      }
      for (const [index, file] of files.entries()) {
        if (!current()) return;
        if (file.state === 'done' || file.needReselect) continue;
        const patch = (changes) => {
          Object.assign(file, changes);
          this.setData({ ['files[' + index + ']']: { ...file }, ...counts() });
        };
        patch({ state: 'sending', error: '', progress: 0 });
        try {
          if (file.newBatch && !file.batchId) file.batchId = await ui.uuid();
          if (!current()) return;
          const data = file.newBatch
            ? { ...this.data, batch: draft.emptyBatch(), consent: draft.emptyGrant() }
            : this.data;
          const payload = draft.payload(data, file, file.batchId || this.batchId);
          const result = await uploadFile(client, file, payload, current, (progress) =>
            patch({ progress }),
          );
          if (!current()) return;
          patch({
            state: 'done',
            progress: 100,
            uploadedAt: result.uploadedAt || '',
            statusLabel: { accepted: '已入库', adopted: '已采用' }[result.status] || '待审核',
          });
        } catch (error) {
          if (!current()) return;
          patch({
            state: 'failed',
            error: ui.message(error),
            needReselect: ['RESELECT', 'READ_FAILED'].includes(error.code),
          });
          if (error.code === 'SESSION_CHANGED' || error.code === 'UNAUTHENTICATED') break;
        }
      }
    } catch (error) {
      if (current()) this.setData({ message: ui.message(error) });
    } finally {
      if (current()) {
        const done = completed() === files.length;
        this.leaveWarning(!done);
        const stamped = files
          .map((file) => file.uploadedAt)
          .filter(Boolean)
          .sort()
          .pop();
        this.setData({
          stage: done ? 'done' : 'partial',
          busy: false,
          receiptTime: done ? shanghaiStamp(stamped) : '',
          ...counts(),
        });
      }
    }
  },
});
