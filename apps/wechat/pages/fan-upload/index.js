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
    retryCount: 0,
    reselectCount: 0,
    onlyLimitBlocked: false,
    receiptTime: '',
    receiptLabel: '',
    receiptStatus: '',
    stage: 'edit',
    message: '',
    busy: false,
    pickerHelp: false,
    blockedPicker: '',
    replaceId: '',
  };
}
function displayFiles(files, direct) {
  if (!direct) return files;
  const next = { image: 1, video: 1 };
  return files.map((file) => ({
    ...file,
    displayLabel: (file.kind === 'video' ? '视频 ' : '照片 ') + next[file.kind]++,
  }));
}
function counts(files, partial) {
  const pending = files.filter((file) => file.state !== 'done');
  const retryable = partial ? pending.filter((file) => !file.needReselect) : [];
  // A mixed batch retries ordinary failures first. A 413 requires its own confirmation.
  const normal = retryable.filter((file) => !file.limitBlocked);
  const onlyLimitBlocked = retryable.length > 0 && !normal.length;
  return {
    completed: files.length - pending.length,
    remaining: pending.length,
    retryCount: onlyLimitBlocked ? retryable.length : normal.length,
    reselectCount: partial ? pending.length - retryable.length : 0,
    onlyLimitBlocked,
  };
}
function receiptStatus(files) {
  const label = files[0]?.statusLabel;
  if (!label || !files.every((file) => file.statusLabel === label)) return '查看我的上传';
  return label === '待审核' ? '等待审核' : label;
}
const LIMIT_HINT = '上传服务限制了分段大小（413）';
function uploadFailure(error, direct) {
  const needReselect = ['RESELECT', 'READ_FAILED'].includes(error?.code);
  if (!direct) return { error: ui.message(error), needReselect };
  const statusCode = Number.isInteger(error?.status) ? error.status : 0;
  const limitBlocked = statusCode === 413;
  const reason = ui.message(error);
  let retryHint;
  if (limitBlocked) retryHint = LIMIT_HINT;
  else if (
    reason.length <= 160 &&
    /[\u4e00-\u9fff]/.test(reason) &&
    !/[<>/\\\r\n]|tmp_|wxfile:|https?:|authorization|bearer|token=|\b[0-9a-f]{24,}/i.test(reason)
  )
    retryHint = reason;
  else retryHint = needReselect ? '原片无法使用，请重新选择' : '上传未成功，请稍后重试';
  return { statusCode, limitBlocked, needReselect, retryHint, error: retryHint };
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
  return /cancel/i.test(error?.errMsg || error?.message || '');
}

function pickerFailure(error, chat) {
  if (error?.timeout) return { message: '选择没有返回，请再试一次。', fallback: !chat };
  const msg = String(error?.errMsg || error?.message || '');
  const errno = Number(error?.errno);
  if (errno === 112 || /not declared in the privacy agreement/i.test(msg))
    return {
      message: chat
        ? '微信未确认本版隐私保护指引中的「选中的文件」声明，请联系管理员。'
        : '微信未确认本版隐私保护指引中的「选中的照片或视频信息」声明。可从微信聊天选取已有素材。',
      blockedPicker: chat ? 'chat' : 'media',
      fallback: false,
    };
  if (errno === 103 || errno === 104 || /privacy permission is not auth/i.test(msg))
    return { message: '需要先同意隐私保护指引，才能选择照片或视频。', fallback: false };
  if (chat)
    return {
      message: '微信聊天文件选择未成功，请检查微信权限或更新微信后重试。',
      fallback: false,
    };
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
            cancelled: isCancel(error),
          });
          finish(false, error || new Error(name + ' fail'));
        },
        complete: () => trace({ step: 'complete', api: name }),
      });
    } catch (error) {
      finish(false, error);
    }
  });
}

function filesFrom(apiName, result) {
  if (apiName === 'chooseMessageFile') return (result.tempFiles || []).map(draft.chatFile);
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
    trace({ step: 'privacy-query-failed', errno: error?.errno });
    if (isCancel(error)) return 'cancel';
    return error?.timeout ? 'timeout' : 'failed';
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

async function chooseFiles({ count, mediaType, sourceType, chat }) {
  // A separate choice is an explicit user gesture. Never chain pickers after a denial.
  const single = mediaType.length === 1 && sourceType.length === 1;
  const legacy = mediaType[0] === 'video' ? 'chooseVideo' : 'chooseImage';
  let name = 'chooseMedia';
  let options = { count, mediaType, sourceType, sizeType: ['original'] };
  if (chat) {
    name = 'chooseMessageFile';
    options = { count, type: 'all' };
  } else if (single && typeof wx[legacy] === 'function') {
    name = legacy;
    options =
      name === 'chooseVideo'
        ? { sourceType, compressed: false }
        : { count, sourceType, sizeType: ['original'] };
  }
  trace({ step: 'invoke', api: name, count });
  if (typeof wx[name] !== 'function') {
    const message = chat
      ? '当前微信不支持从聊天选择文件，请更新微信。'
      : '当前微信不支持这种选择方式，请分开选择或更新微信。';
    throw Object.assign(new Error(message), { fallback: !chat });
  }
  try {
    const result = await requestApi(name, options, pickWait());
    return filesFrom(name, result);
  } catch (error) {
    if (isCancel(error)) return [];
    const failure = pickerFailure(error, chat);
    throw Object.assign(new Error(failure.message), failure);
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
    return this.chooseSpec({ mediaType: ['image', 'video'], sourceType: ['album'] });
  },
  chooseCamera() {
    if (!this.data.direct) return;
    return this.chooseSpec({ mediaType: ['image', 'video'], sourceType: ['camera'] });
  },
  chooseChatFromHome() {
    if (!this.data.direct) return;
    return this.chooseSpec({ chat: true });
  },
  chooseChat(e) {
    if (this.data.blockedPicker !== 'media') return;
    if (this.data.stage === 'partial') {
      if (dataset(e).id !== this.data.replaceId) return;
      return this.replaceFile(this.data.replaceId, { chat: true });
    }
    return this.chooseSpec({ chat: true });
  },
  async showPrivacy() {
    if (this.closed || this.data.busy || this.opening || !this.data.blockedPicker) return;
    const epoch = this.epoch;
    this.setData({ busy: true });
    try {
      await requestApi('openPrivacyContract', {}, 8000);
    } catch (error) {
      if (epoch === this.epoch && !isCancel(error))
        this.setData({ message: '请从小程序右上角「…」查看隐私保护指引。' });
    } finally {
      if (epoch === this.epoch) this.setData({ busy: false });
    }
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
      mediaType: spec.chat ? 'chat' : spec.mediaType.join(','),
      sourceType: spec.chat ? 'chat' : spec.sourceType.join(','),
    });
    if (blocked) return;
    this.opening = true;
    const epoch = this.epoch;
    return this.openChooser(spec).finally(() => {
      if (this.epoch === epoch) this.opening = false;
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
    return this.replaceFile(dataset(e).id);
  },
  replaceFile(id, spec) {
    if (this.closed || this.data.stage !== 'partial' || this.data.busy || this.opening) return;
    const entry = this.data.files.find((f) => f.clientAssetId === id && f.needReselect);
    if (!entry || !api.getClient().hasSession()) return;
    this.opening = true;
    const epoch = this.epoch;
    return this.addFiles(entry, spec).finally(() => {
      if (this.epoch === epoch) this.opening = false;
    });
  },
  async addFiles(replace, spec) {
    const epoch = this.epoch;
    const capacity = replace ? 1 : this.data.maxFiles - this.data.files.length;
    if (capacity <= 0) {
      this.setData({ message: '本批已选满。' });
      return;
    }
    this.setData({ busy: true });
    if (replace && replace.clientAssetId !== this.data.replaceId)
      this.setData({ blockedPicker: '', replaceId: '', message: '' });
    try {
      const privacy = await ensurePrivacy();
      if (this.closed || this.epoch !== epoch || privacy === 'cancel') return;
      if (privacy !== 'ready') {
        const failures = {
          timeout: '隐私确认没有返回，请再试一次。',
          failed: '暂时无法读取微信隐私设置，请重新选择。',
          deny: '需要先同意隐私保护指引，才能选择照片或视频。',
        };
        this.setData({ message: failures[privacy] });
        return;
      }
      const chosen = await chooseFiles({
        count: spec?.sourceType?.[0] === 'camera' ? 1 : Math.min(9, capacity),
        chat: !!spec?.chat,
        mediaType: spec?.mediaType || ['image', 'video'],
        sourceType: spec?.sourceType || ['album'],
      });
      if (this.epoch !== epoch || !chosen.length) return;
      const files = this.data.files.slice();
      const errors = [];
      for (const [index, item] of chosen.entries()) {
        if (this.epoch !== epoch) return;
        const name = spec?.chat
          ? '聊天文件'
          : this.data.direct
            ? '素材 ' + (index + 1)
            : (item.tempFilePath || '').split('/').pop() || '素材';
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
      this.setData({
        files: displayFiles(files, this.data.direct),
        ...(replace ? counts(files, true) : {}),
        message,
        summary: draft.summary(this.data.batch, files),
        blockedPicker: spec?.chat && errors.length ? this.data.blockedPicker : '',
        pickerHelp: false,
        replaceId: replace && errors.length ? replace.clientAssetId : '',
      });
    } catch (error) {
      if (epoch === this.epoch)
        this.setData({
          message: ui.message(error),
          blockedPicker: error.blockedPicker || (spec?.chat ? this.data.blockedPicker : ''),
          replaceId: replace?.clientAssetId || '',
          pickerHelp: !!error.fallback,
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
        ? {
            files: displayFiles(files, this.data.direct),
            message: '',
            summary: draft.summary(this.data.batch, files),
          }
        : fresh(),
    );
  },
  preview(e) {
    const { direct, stage, busy, sheet, loginRequired } = this.data;
    if (this.closed || busy || sheet || loginRequired || !api.getClient().hasSession()) return;
    const single = direct && (stage === 'partial' || stage === 'done');
    if (!single && !this.editable()) return;
    const id = dataset(e).id;
    const files = single ? this.data.files.filter((f) => f.clientAssetId === id) : this.data.files;
    const current = files.findIndex((f) => f.clientAssetId === id);
    if (current < 0) return;
    const epoch = this.epoch;
    const fail = () => {
      if (
        epoch === this.epoch &&
        stage === this.data.stage &&
        this.data.files.some((f) => f.clientAssetId === id)
      )
        this.setData({
          message: single ? '暂时无法预览本地原片。' : '无法预览，请移除后重新选择原片。',
        });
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
  continueUpload() {
    const { direct, stage, busy, sheet, loginRequired } = this.data;
    if (!direct || stage !== 'done' || busy || sheet || this.closed || this.opening) return;
    if (loginRequired || !api.getClient().hasSession()) return this.login();
    this.epoch++;
    this.batchId = null;
    this.setData(fresh());
  },
  async showUploadIssue() {
    const { direct, stage, busy, sheet, onlyLimitBlocked, loginRequired } = this.data;
    if (
      !direct ||
      stage !== 'partial' ||
      !onlyLimitBlocked ||
      busy ||
      sheet ||
      this.closed ||
      this.opening
    )
      return;
    if (loginRequired || !api.getClient().hasSession()) return this.login();
    const epoch = this.epoch;
    this.setData({ busy: true });
    let answer;
    try {
      answer = await requestApi(
        'showModal',
        {
          title: '上传故障信息',
          content: LIMIT_HINT + '。请联系工作人员处理，无需重选原片。确认已处理后再重试。',
          confirmText: '确认重试',
          cancelText: '返回',
        },
        PICK_WAIT_MS,
      );
    } catch {
      if (epoch === this.epoch) this.setData({ message: LIMIT_HINT + '，请联系工作人员处理。' });
    } finally {
      if (epoch === this.epoch) this.setData({ busy: false });
    }
    if (answer?.confirm === true && epoch === this.epoch && this.data.onlyLimitBlocked)
      return this.submit(true);
  },
  async submit(limitConfirmed) {
    const { eventId, matchId, choosing, stage, busy, files } = this.data;
    if (this.closed || busy || !['edit', 'partial'].includes(stage)) return;
    if (!this.data.direct && !eventId) return this.setData({ message: '请先选择赛事。' });
    if (!this.data.direct && choosing && !matchId)
      return this.setData({ message: '请先选择比赛。' });
    if (this.data.sheet || !files.length) return;
    const client = api.getClient();
    if (!client.hasSession()) return this.login();
    if (
      this.data.direct &&
      stage === 'partial' &&
      this.data.onlyLimitBlocked &&
      limitConfirmed !== true
    )
      return this.showUploadIssue();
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
    const allowLimited = this.data.onlyLimitBlocked && limitConfirmed === true;
    const sendable = (f) =>
      f.state !== 'done' && !f.needReselect && (!f.limitBlocked || allowLimited);
    if (!files.some(sendable)) return this.setData({ message: '请先重新选择无法使用的原片。' });
    this.setData({
      stage: 'uploading',
      busy: true,
      message: '',
      blockedPicker: '',
      replaceId: '',
      pickerHelp: false,
      ...counts(files, false),
    });
    this.leaveWarning(true);
    try {
      if (!this.batchId) {
        const id = await ui.uuid();
        if (!current()) return;
        this.batchId = id;
      }
      for (const [index, file] of files.entries()) {
        if (!current()) return;
        if (!sendable(file)) continue;
        const patch = (changes) => {
          Object.assign(file, changes);
          this.setData({ ['files[' + index + ']']: { ...file }, ...counts(files, false) });
        };
        patch({
          state: 'sending',
          error: '',
          progress: 0,
          statusCode: 0,
          limitBlocked: false,
          retryHint: '',
        });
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
            statusLabel:
              { pending_review: '待审核', accepted: '已入库', adopted: '已采用' }[result.status] ||
              '',
          });
        } catch (error) {
          if (!current()) return;
          trace({
            stage: error?.stage || 'upload',
            part: error?.part,
            total: error?.total,
            status: Number.isInteger(error?.status) ? error.status : 0,
            code: /^(?:UPLOAD_(?:DOMAIN|TLS|TIMEOUT|OFFLINE|CANCELLED)|NETWORK_ERROR)$/.test(
              error?.code,
            )
              ? error.code
              : '',
            requestId: /^[\da-f-]{36}$/i.test(error?.requestId) ? error.requestId : '',
          });
          patch({ state: 'failed', ...uploadFailure(error, this.data.direct) });
          if (error?.code === 'SESSION_CHANGED' || error?.code === 'UNAUTHENTICATED') break;
        }
      }
    } catch (error) {
      if (current()) this.setData({ message: ui.message(error) });
    } finally {
      if (current()) {
        const summary = counts(files, true);
        const done = summary.remaining === 0;
        this.leaveWarning(!done);
        const receiptTime = done
          ? files
              .map((file) => shanghaiStamp(file.uploadedAt))
              .sort()
              .pop() || ''
          : '';
        this.setData({
          stage: done ? 'done' : 'partial',
          busy: false,
          receiptTime,
          receiptStatus: done && this.data.direct ? receiptStatus(files) : '',
          receiptLabel: receiptTime
            ? Number(receiptTime.slice(5, 7)) +
              ' 月 ' +
              Number(receiptTime.slice(8, 10)) +
              ' 日 ' +
              receiptTime.slice(11, 16)
            : '',
          ...summary,
        });
      }
    }
  },
});
