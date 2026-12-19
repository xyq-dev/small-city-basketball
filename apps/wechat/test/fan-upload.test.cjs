const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const api = require('../utils/api');
const draft = require('../utils/fan-draft');
const root = path.resolve(__dirname, '..');
const route = 'pages/fan-upload/index';
const event = 'a'.repeat(43),
  match = 'b'.repeat(43);
const photo = { fileType: 'image', tempFilePath: '/tmp/shot.jpg', size: 1024 };
const video = {
  fileType: 'video',
  tempFilePath: '/tmp/play.MOV',
  size: 4096,
  duration: 18,
  thumbTempFilePath: '/tmp/thumb.jpg',
};
const limit = {
  eventName: '合成杯',
  imageMaxBytes: 10485760,
  videoMaxBytes: 524288000,
  maxFilesPerBatch: 20,
  promoDays: 365,
  commercialDays: 90,
  termsPromo: '赛事条款',
  termsCommercial: '广告条款',
};
const row = {
  publicMatchId: match,
  status: 'LIVE',
  startsAt: '2026-10-24T11:30:00Z',
  home: { teamName: '甲队' },
  away: { teamName: '乙队' },
};
const field = (field, value) => ({ currentTarget: { dataset: { field } }, detail: { value } });
const tap = (props) => ({ currentTarget: { dataset: props } });

function setup(config = {}) {
  const calls = [];
  let session = true,
    change;
  const wx = createWx({ modalAnswers: [true, true] });
  const list = config.list || [row];
  const client = {
    hasSession: () => session,
    onSessionChange(fn) {
      change = fn;
      return () => {
        change = null;
      };
    },
    requestPublic(url) {
      return {
        data: url.includes('status=LIVE')
          ? [
              {
                publicEventId: event,
                name: '合成杯',
                status: 'RUNNING',
                purpose: 'LIVE',
                startDate: '2026-10-24',
                endDate: '2026-10-25',
                venueName: '球馆',
                displayCity: '合成市',
              },
            ]
          : [],
        meta: {},
      };
    },
    async request(url, method = 'GET', body) {
      assert.ok(api.pathAllowed(url, method), url);
      if (url.includes('/schedule')) return { data: list, meta: {} };
      if (url.includes('/limits')) {
        if (typeof config.limits === 'function') return config.limits();
        return { data: config.limit || limit };
      }
      throw Error('unexpected ' + url);
    },
  };
  const harness = loadPage({
    root,
    route,
    wx,
    modules: {
      '../../utils/api': { ...api, getClient: () => client },
      '../../utils/fan-transfer': {
        async uploadFile(client, file, body, current, progress) {
          calls.push(body);
          progress(55);
          if (config.send) await config.send(file, body, calls.length);
          return { status: 'pending_review' };
        },
      },
    },
  });
  return {
    ...harness,
    calls,
    client,
    session(value) {
      session = value;
      change?.();
    },
    async choose(files) {
      wx.chooseMedia = (opts) => opts.success({ tempFiles: files });
      await harness.page.choose();
    },
  };
}
test('home upload skips the event picker and posts photos and videos directly', async () => {
  const h = setup();
  const p = h.page;
  await p.onLoad();
  assert.equal(p.data.direct, true);
  assert.equal(p.data.sheet, '');
  assert.equal(p.data.eventId, '');
  await h.choose([photo, video]);
  assert.equal(p.data.files[1].durationLabel, '00:18');
  await Promise.all([p.submit(), p.submit()]);
  assert.equal(h.calls.length, 2);
  assert.equal(p.data.stage, 'done');
  for (const body of h.calls) {
    assert.equal(body.publicEventId, null);
    assert.equal(body.publicMatchId, null);
    assert.equal(body.displayName, '现场球迷');
    assert.equal(body.commercialConsent, false);
    assert.equal(body.capturedAt, null);
  }
  assert.equal(h.calls[0].clientBatchId, h.calls[1].clientBatchId);
});
test('one live match is shown by name and a mixed upload needs no input or grants', async () => {
  const h = setup();
  const p = h.page;
  await p.onLoad({ event, match });
  assert.equal(p.data.direct, false);
  assert.equal(p.data.matchId, match);
  assert.match(p.data.matchTitle, /甲队.*乙队/);
  await h.choose([photo, video]);
  assert.equal(p.data.files[1].durationLabel, '00:18');
  assert.equal(p.data.files[1].thumb, video.thumbTempFilePath);
  await Promise.all([p.submit(), p.submit()]);
  assert.equal(h.calls.length, 2);
  assert.equal(p.data.stage, 'done');
  for (const body of h.calls) {
    assert.equal(body.displayName, '现场球迷');
    assert.equal(body.clientBatchId, h.calls[0].clientBatchId);
    assert.equal(body.publicMatchId, match);
    assert.equal(body.commercialConsent, false);
    assert.equal(body.promoConsent, false);
    assert.equal(body.capturedAt, null);
    assert.equal(body.caption, '');
    assert.equal('identifiablePeople' in body, false);
  }
  assert.notEqual(h.calls[0].clientAssetId, h.calls[1].clientAssetId);
  await p.submit();
  assert.equal(h.calls.length, 2);
});
test('two live matches require an explicit choice; a mismatched link cannot select a file', async () => {
  const h = setup({ list: [row, { ...row, publicMatchId: 'c'.repeat(43) }] });
  await h.page.onLoad({ event });
  await h.page.changeMatch();
  assert.equal(h.page.data.sheet, 'match');
  assert.equal(h.page.data.matchId, '');
  await h.page.pickMatch(tap({ index: 2 }));
  assert.equal(h.page.data.matchId, 'c'.repeat(43));
  const other = setup({ list: [] });
  await other.page.onLoad({ event, match });
  await other.choose([photo]);
  assert.ok(other.page.data.limitError);
  assert.equal(other.page.data.files.length, 0);
});
test('event-only links remain event-level; guests return by public IDs alone', async () => {
  const h = setup();
  await h.page.onLoad({ event });
  await h.choose([photo]);
  await h.page.submit();
  assert.equal(h.calls[0].publicMatchId, null);
  const x = setup();
  x.session(false);
  await x.page.onLoad({ event, match });
  await x.choose([photo]);
  assert.equal(x.page.data.loginRequired, true);
  assert.equal(x.page.data.files.length, 0);
  x.page.login();
  assert.equal(
    decodeURIComponent(x.wx.calls.at(-1).url),
    '/pages/account/index?returnTo=/pages/fan-upload/index?event=' + event + '&match=' + match,
  );
});
test('invalid files, cancelled picker and per-batch limit preserve valid originals', async () => {
  const h = setup({ limit: { ...limit, maxFilesPerBatch: 2 } });
  await h.page.onLoad({ event });
  await h.choose([
    photo,
    { ...photo, tempFilePath: 'bad.gif' },
    { ...video, size: limit.videoMaxBytes + 1 },
  ]);
  assert.equal(h.page.data.files.length, 1);
  assert.match(h.page.data.message, /bad.gif/);
  assert.match(h.page.data.message, /play.MOV/);
  h.wx.chooseMedia = (opts) => {
    assert.equal(opts.count, 1);
    opts.fail({ errMsg: 'chooseMedia:fail cancel' });
  };
  await h.page.choose();
  assert.equal(h.page.data.files.length, 1);
  await h.choose([video, photo]);
  assert.equal(h.page.data.files.length, 2);
  assert.match(h.page.data.message, /选满/);
});
test('capture info is optional, isolated by file, and stays editable after removing a file', async () => {
  const h = setup();
  const p = h.page;
  await p.onLoad({ event, match });
  await h.choose([photo, video]);
  p.openInfo();
  p.editInfo(field('date', '2026-10-24'));
  p.saveInfo();
  assert.ok(p.data.sheetError);
  for (const [k, v] of Object.entries({
    time: '19:42',
    author: '阿杰',
    place: '示例馆',
    what: '合照',
  }))
    p.editInfo(field(k, v));
  p.selectFile(tap({ index: 1 }));
  p.editInfo(field('who', '7 号'));
  p.editInfo(field('what', '快攻'));
  p.editInfo(field('seconds', '19'));
  p.saveInfo();
  assert.equal(p.data.sheet, 'info');
  assert.ok(p.data.sheetError);
  p.editInfo(field('seconds', '0.5，6'));
  p.saveInfo();
  assert.equal(p.data.sheet, '');
  p.openInfo();
  p.editInfo(field('author', '取消'));
  p.closeSheet();
  p.remove(tap({ id: p.data.files[0].clientAssetId }));
  await p.submit();
  const b = h.calls[0];
  assert.equal(b.capturedAt, '2026-10-24T11:42:00.000Z');
  assert.equal(b.displayName, '阿杰');
  assert.equal(b.note, '示例馆');
  assert.equal(b.caption, '7 号 · 快攻');
  assert.deepEqual(Array.from(b.highlights), [500, 6000]);
});
test('authorization is independent, requires brand and channels and can be cleared', async () => {
  const h = setup();
  const p = h.page;
  await p.onLoad({ event });
  await h.choose([photo]);
  p.openConsent();
  p.toggleConsent(field('commercial'));
  p.saveConsent();
  assert.match(p.data.sheetError, /品牌/);
  p.editConsent(field('brand', '合成品牌'));
  p.saveConsent();
  assert.match(p.data.sheetError, /渠道/);
  p.editConsent(field('channels', '视频号，电视'));
  p.saveConsent();
  assert.equal(p.data.consentLabel, '商业广告');
  assert.equal(p.data.consent.promo, false);
  p.openConsent();
  p.toggleConsent(field('commercial'));
  assert.equal(p.data.grant.brand, '');
  p.closeSheet();
  assert.equal(p.data.consent.brand, '合成品牌');
  await p.submit();
  assert.equal(h.calls[0].commercialDays, 90);
  assert.equal(h.calls[0].promoConsent, false);
  assert.deepEqual(Array.from(h.calls[0].channels), ['视频号', '电视']);
});
test('partial retry skips completed files, reuses client IDs, and never counts a failed completion', async () => {
  const h = setup({
    send(file, b, i) {
      if (i === 1) throw Error('网络中断');
    },
  });
  const p = h.page;
  await p.onLoad({ event });
  await h.choose([photo, video]);
  await p.submit();
  assert.equal(p.data.stage, 'partial');
  assert.equal(p.data.completed, 1);
  assert.equal(p.data.remaining, 1);
  await p.submit();
  assert.equal(p.data.stage, 'done');
  assert.equal(h.calls.length, 3);
  assert.equal(h.calls[0].clientAssetId, h.calls[2].clientAssetId);
});
test('expired local path uses a new identity without inheriting grants or captions', async () => {
  const h = setup({
    send(file, b, i) {
      if (i === 1) throw { code: 'READ_FAILED', message: '失效' };
    },
  });
  const p = h.page;
  await p.onLoad({ event });
  await h.choose([photo]);
  p.openConsent();
  p.toggleConsent(field('promo'));
  p.saveConsent();
  await p.submit();
  assert.equal(p.data.files[0].needReselect, true);
  h.wx.chooseMedia = (opts) => opts.success({ tempFiles: [video] });
  await p.reselect(tap({ id: p.data.files[0].clientAssetId }));
  await p.submit();
  assert.notEqual(h.calls[1].clientAssetId, h.calls[0].clientAssetId);
  assert.equal(h.calls[1].promoConsent, false);
  assert.equal(h.calls[0].promoDays, 365);
});
test('session switch clears private data and rejects a stale upload callback', async () => {
  let release;
  const h = setup({
    send: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const p = h.page;
  await p.onLoad({ event, match });
  await h.choose([photo, video]);
  const pending = p.submit();
  await h.flush();
  h.session(false);
  release();
  await pending;
  assert.equal(h.calls.length, 1);
  assert.equal(p.data.files.length, 0);
  assert.equal(p.data.loginRequired, true);
  h.session(true);
  await p.onShow();
  assert.equal(p.data.matchSubtitle.split('合成杯').length, 2);
});
test('empty details, invalid dates and too many timestamps never silently truncate data', () => {
  assert.throws(() =>
    draft.validateInfo({ ...draft.emptyBatch(), date: '2026-02-31', time: '10:30' }, []),
  );
  assert.throws(() =>
    draft.validateInfo(draft.emptyBatch(), [
      { kind: 'video', details: { ...draft.emptyDetails(), seconds: Array(21).fill(0).join(',') } },
    ]),
  );
});
test('current template keeps all upload actions and both independent terms accessible', async () => {
  const h = setup();
  await h.page.onLoad({ event, match });
  await h.choose([{ ...video, thumbTempFilePath: '' }]);
  const markup = () =>
    buildPreview({ root, route, data: h.page.data, width: 390, height: 844 }).phone;
  assert.match(markup(), /拍摄信息/);
  assert.doesNotMatch(markup(), /能认出人脸|未成年人/);
  h.page.openConsent();
  assert.match(markup(), /赛事宣传使用授权/);
  assert.match(markup(), /商业广告使用授权/);
});

test('a direct pick shows the privacy failure on the empty page and stays retryable', async () => {
  const h = setup();
  const p = h.page;
  await p.onLoad();
  h.wx.chooseMedia = (opts) =>
    opts.fail({
      errMsg: 'chooseMedia:fail api scope is not declared in the privacy agreement',
      errno: 112,
    });
  await p.choose();
  assert.equal(p.data.files.length, 0);
  assert.equal(p.data.busy, false);
  assert.equal(p.data.pickerHelp, false);
  assert.match(p.data.message, /隐私保护指引/);
  const view = buildPreview({ root, route, data: p.data, width: 390, height: 844 }).phone;
  assert.match(view, /隐私保护指引/);
  assert.match(view, /从相册选择/);
  h.wx.chooseMedia = (opts) => opts.success({ tempFiles: [photo] });
  await p.choose();
  assert.equal(p.data.files.length, 1);
  assert.equal(p.data.busy, false);
});

test('cancelling the picker does not reopen it or show an error', async () => {
  const h = setup();
  let calls = 0;
  await h.page.onLoad();
  h.wx.chooseMedia = (opts) => {
    calls += 1;
    opts.fail({ errMsg: 'chooseMedia:fail cancel' });
  };
  await h.page.choose();
  assert.equal(calls, 1);
  assert.equal(h.page.data.files.length, 0);
  assert.equal(h.page.data.message, '');
  assert.equal(h.page.data.busy, false);
});

test('a session change restores upload limits before the next pick', async () => {
  const h = setup();
  const p = h.page;
  await p.onLoad();
  h.session(true);
  await p.onShow();
  assert.equal(p.data.loginRequired, false);
  assert.equal(p.limit.imageMaxBytes, limit.imageMaxBytes);
  await h.choose([photo, video]);
  assert.equal(p.data.files.length, 2);
  assert.equal(p.data.files[0].kind, 'image');
  assert.equal(p.data.files[1].kind, 'video');
});

test('choosing waits for upload limits and reports a failed limit request', async () => {
  let release;
  const waiting = setup({
    limits: () =>
      new Promise((resolve) => {
        release = () => resolve({ data: limit });
      }),
  });
  const started = waiting.page.onLoad();
  let picks = 0;
  waiting.wx.chooseMedia = (opts) => {
    picks += 1;
    opts.success({ tempFiles: [photo] });
  };
  const choosing = waiting.page.choose();
  await Promise.resolve();
  assert.equal(picks, 0);
  release();
  await started;
  await choosing;
  assert.equal(picks, 1);
  assert.equal(waiting.page.data.files.length, 1);
  const failed = setup({
    limits: async () => {
      throw new Error('读取上传限制失败');
    },
  });
  await failed.page.onLoad();
  failed.wx.chooseMedia = () => {
    throw new Error('should not open');
  };
  await failed.page.choose();
  assert.match(failed.page.data.limitError, /读取上传限制失败/);
  assert.match(failed.page.data.message, /读取上传限制失败/);
  assert.equal(failed.page.data.files.length, 0);
  assert.equal(failed.page.data.busy, false);
});

test('privacy refusal, album denial and a broken picker stay unlocked', async () => {
  const privacy = setup();
  await privacy.page.onLoad();
  privacy.wx.getPrivacySetting = (opts) => opts.success({ needAuthorization: true });
  privacy.wx.requirePrivacyAuthorize = (opts) =>
    opts.fail({ errMsg: 'requirePrivacyAuthorize:fail privacy permission is not authorized' });
  let opened = false;
  privacy.wx.chooseMedia = () => {
    opened = true;
  };
  await privacy.page.choose();
  assert.equal(opened, false);
  assert.match(privacy.page.data.message, /隐私保护指引/);
  assert.equal(privacy.page.data.busy, false);

  const denied = setup();
  await denied.page.onLoad();
  denied.wx.chooseMedia = (opts) => opts.fail({ errMsg: 'chooseMedia:fail auth deny' });
  await denied.page.choose();
  assert.match(denied.page.data.message, /相册或相机权限/);
  assert.equal(denied.page.data.files.length, 0);
  assert.equal(denied.page.data.busy, false);

  const broken = setup();
  await broken.page.onLoad();
  broken.wx.chooseMedia = () => {
    throw new Error('native picker crashed');
  };
  await broken.page.choose();
  assert.match(broken.page.data.message, /无法打开相册或相机/);
  assert.equal(broken.page.data.pickerHelp, true);
  assert.equal(broken.page.data.busy, false);
  const view = buildPreview({ root, route, data: broken.page.data, width: 390, height: 844 }).phone;
  assert.match(view, /从相册选择照片/);
  assert.match(view, /拍摄视频/);
});

test('repeated taps open the picker once, and separate entries keep photo and video apart', async () => {
  const h = setup();
  await h.page.onLoad();
  let calls = 0;
  let pending;
  h.wx.chooseMedia = (opts) => {
    calls += 1;
    pending = opts;
  };
  const first = h.page.choose();
  await Promise.resolve();
  await h.page.choose();
  assert.equal(calls, 1);
  assert.equal(h.page.data.busy, true);
  pending.success({ tempFiles: [photo] });
  await first;
  assert.equal(h.page.data.files.length, 1);
  assert.equal(h.page.data.busy, false);

  h.page.showPickerHelp();
  let videoOpts;
  h.wx.chooseMedia = (opts) => {
    videoOpts = { mediaType: opts.mediaType, sourceType: opts.sourceType };
    opts.success({ tempFiles: [video] });
  };
  await h.page.chooseCameraVideo();
  assert.equal(videoOpts.mediaType.join(','), 'video');
  assert.equal(videoOpts.sourceType.join(','), 'camera');
  assert.equal(h.page.data.files[1].kind, 'video');
  let imageOpts;
  h.wx.chooseMedia = (opts) => {
    imageOpts = { mediaType: opts.mediaType, sourceType: opts.sourceType };
    opts.success({ tempFiles: [{ ...photo, tempFilePath: '/tmp/second.jpg' }] });
  };
  await h.page.chooseAlbumImage();
  assert.equal(imageOpts.mediaType.join(','), 'image');
  assert.equal(imageOpts.sourceType.join(','), 'album');
  assert.equal(h.page.data.files.length, 3);
});

test('a picker that never calls back unlocks the button', async () => {
  const h = setup();
  await h.page.onLoad();
  h.wx.__fanPickWaitMs = 20;
  h.wx.chooseMedia = () => {};
  const pending = h.page.choose();
  await Promise.resolve();
  assert.equal(h.page.data.busy, true);
  await pending;
  assert.equal(h.page.data.busy, false);
  assert.match(h.page.data.message, /没有返回/);
  assert.equal(h.page.data.pickerHelp, true);
});

test('the main action requests the album only and split choices use dedicated pickers', async () => {
  const { page, wx } = setup();
  const seen = [];
  await page.onLoad();
  wx.chooseMedia = (o) => {
    seen.push([o.mediaType.join(), o.sourceType.join()]);
    o.fail({ errno: 112 });
  };
  wx.chooseImage = (o) => {
    seen.push(['photo', o.sourceType.join()]);
    o.success({ tempFiles: [{ path: photo.tempFilePath, size: photo.size }] });
  };
  wx.chooseVideo = (o) => {
    seen.push(['video', o.sourceType.join()]);
    o.success(video);
  };
  await page.choose();
  assert.equal(seen.length, 1);
  const preview = () =>
    buildPreview({ root, route, data: page.data, width: 320, height: 720 }).phone;
  assert.match(preview(), /拍摄或分开选择/);
  page.showPickerHelp();
  assert.match(preview(), /从相册选择照片/);
  await page.chooseAlbumImage();
  assert.equal(page.data.blockedPicker, '');
  await page.chooseCameraVideo();
  assert.deepEqual(seen, [
    ['image,video', 'album'],
    ['photo', 'album'],
    ['video', 'camera'],
  ]);
  assert.equal(page.data.files.length, 2);
  assert.equal(page.data.files[1].durationMs, 18000);
});

test('112 offers the running contract and an explicit, consent-gated chat picker', async () => {
  const h = setup({ limit: { ...limit, maxFilesPerBatch: 2 } });
  const { page, wx } = h;
  await page.onLoad();
  const calls = [];
  wx.chooseMedia = (o) =>
    o.fail({ errMsg: 'chooseMedia:fail api scope is not declared in the privacy agreement' });
  wx.openPrivacyContract = (o) => {
    calls.push('contract');
    o.success({});
  };
  wx.chooseMessageFile = (o) => {
    calls.push([o.type, o.count]);
    o.success({
      tempFiles: [
        { path: 'wxfile://tmp_1', size: 1024, name: 'private.jpg', type: 'image' },
        { path: 'wxfile://tmp_2.tmp', size: 2048, name: 'private.MP4', type: 'file' },
      ],
    });
  };
  await page.choose();
  assert.deepEqual(calls, []);
  const view = buildPreview({ root, route, data: page.data, width: 390, height: 844 }).phone;
  assert.match(view, /从微信聊天选/);
  assert.match(view, /查看隐私指引/);
  await page.showPrivacy();
  assert.deepEqual(calls, ['contract']);
  wx.getPrivacySetting = (o) => o.success({ needAuthorization: true });
  wx.requirePrivacyAuthorize = (o) => o.fail({ errno: 104 });
  await page.chooseChat();
  assert.deepEqual(calls, ['contract']);
  wx.requirePrivacyAuthorize = (o) => o.success({});
  await Promise.all([page.chooseChat(), page.chooseChat()]);
  assert.deepEqual(calls, ['contract', ['all', 2]]);
  assert.equal(page.data.files[0].path, 'wxfile://tmp_1');
  assert.equal(page.data.files[1].kind, 'video');
  assert.equal(page.data.blockedPicker, '');
  assert.equal(h.calls.length, 0);
  await page.submit();
  assert.equal(page.data.stage, 'done');
  assert.equal(h.calls.length, 2);
  assert.match(h.calls[0].filename, /\.jpg$/);
  assert.match(h.calls[1].filename, /\.mp4$/);
  assert.doesNotMatch(JSON.stringify(h.calls), /private|wxfile/);
  assert.equal(h.calls[1].publicEventId, null);
  assert.equal(h.calls[1].promoConsent, false);
});

test('chat selection rejects unrelated files, contradictory types and oversized content', () => {
  const file = { type: 'file', path: '/tmp/blob.tmp', name: 'ok.mp4', size: 2048 };
  const select = (changes) =>
    draft.selectedFile(draft.chatFile({ ...file, ...changes }), limit, 'a');
  assert.throws(() => select({ path: '' }), /请选择/);
  assert.throws(() => select({ name: 'other.pdf' }), /请选择/);
  assert.throws(() => select({ name: 'clip.mp4.exe' }), /请选择/);
  assert.throws(() => select({ path: '/tmp/file.png' }), /请选择/);
  assert.throws(() => select({ type: 'image' }), /请选择/);
  assert.throws(() => select({ size: limit.videoMaxBytes + 1 }), /超过/);
  assert.throws(() => select({ size: 0 }), /无效/);
  assert.equal(select({ path: '/tmp/shot.jpg', name: 'shot.jpeg' }).kind, 'image');
});

test('query failure blocks picking and a pending privacy prompt locks the draft', async () => {
  const { page, wx, calls } = setup();
  await page.onLoad();

  wx.chooseMedia = (o) => o.success({ tempFiles: [photo] });
  await page.choose();
  wx.getPrivacySetting = (o) => o.fail({ errMsg: 'getPrivacySetting:fail' });
  await page.choose();
  assert.match(page.data.message, /读取微信隐私设置/);
  assert.equal(page.data.files.length, 1);
  let pending;
  wx.getPrivacySetting = (o) => {
    pending = o;
  };
  const choosing = page.choose();
  assert.equal(page.data.busy, true);
  await page.submit();
  page.remove(tap({ id: page.data.files[0].clientAssetId }));
  assert.equal(calls.length, 0);
  assert.equal(page.data.files.length, 1);
  pending.success({ needAuthorization: false });
  await choosing;
  assert.equal(page.data.files.length, 2);
  assert.equal(page.data.busy, false);
});

test('chat cancellation, a second missing declaration and stale callbacks do not add files', async () => {
  const h = setup();
  const { wx, page } = h;
  await page.onLoad();
  wx.chooseMedia = (o) => o.fail({ errno: '112' });
  await page.choose();
  wx.chooseMessageFile = (o) => o.fail({ errMsg: 'chooseMessageFile:fail cancel' });
  await page.chooseChat();
  assert.equal(page.data.busy, false);
  assert.equal(page.data.blockedPicker, 'media');
  wx.chooseMessageFile = (o) => o.fail({ errno: 112 });
  await page.chooseChat();
  assert.match(page.data.message, /选中的文件/);
  assert.equal(page.data.blockedPicker, 'chat');
  const view = buildPreview({ root, route, data: page.data, width: 430, height: 920 }).phone;
  assert.doesNotMatch(view, /从微信聊天选/);
  await page.showPrivacy();
  assert.match(page.data.message, /右上角/);
  await page.choose();
  let pending;
  wx.chooseMessageFile = (o) => {
    pending = o;
  };
  const choosing = page.chooseChat();
  await Promise.resolve();
  h.session(false);
  pending.success({ tempFiles: [{ type: 'image', path: '/tmp/photo.jpg', size: 1024 }] });
  await choosing;
  assert.equal(page.data.files.length, 0);
  assert.equal(page.data.blockedPicker, '');
  assert.equal(page.data.busy, false);
});

test('a chat replacement targets just the failed item and carries no prior grant', async () => {
  const h = setup({
    send(file, body, index) {
      if (index <= 2) throw { code: 'READ_FAILED', message: '失效' };
    },
  });
  const { page, wx } = h;
  await page.onLoad({ event });
  await h.choose([photo, video]);
  page.openConsent();
  page.toggleConsent(field('promo'));
  page.saveConsent();
  wx.chooseMedia = (o) => o.fail({ errno: 112 });
  await page.choose();
  await page.submit();
  assert.equal(page.data.stage, 'partial');
  assert.equal(page.data.blockedPicker, '');
  const first = tap({ id: page.data.files[0].clientAssetId });
  const second = tap({ id: page.data.files[1].clientAssetId });
  await page.reselect(first);
  wx.chooseMedia = (o) => o.fail({ errMsg: 'chooseMedia:fail cancel' });
  await page.reselect(second);
  assert.equal(page.data.replaceId, '');
  wx.chooseMedia = (o) => o.fail({ errno: 112 });
  await page.reselect(second);
  let count = 0;
  wx.chooseMessageFile = (o) => {
    count += o.count;
    o.success({ tempFiles: [{ path: '/tmp/new.mp4', size: 2048, type: 'video' }] });
  };
  await page.chooseChat(first);
  assert.equal(count, 0);
  await page.chooseChat(second);
  assert.equal(count, 1);
  assert.equal(page.data.files[0].clientAssetId, h.calls[0].clientAssetId);
  assert.notEqual(page.data.files[1].clientAssetId, h.calls[1].clientAssetId);
  assert.equal(page.data.files[1].newBatch, true);
  assert.equal(page.data.replaceId, '');
  wx.chooseMedia = (o) => o.success({ tempFiles: [photo] });
  await page.reselect(first);
  await page.submit();
  assert.equal(h.calls[3].promoConsent, false);
  assert.equal(page.data.stage, 'done');
});

test('direct upload shows a useful retry state without an event prompt or temporary filename', async () => {
  const h = setup({
    send(file, body, attempt) {
      if (attempt === 1)
        throw { status: 413, message: '上传分段超过服务限制，请联系管理员（413）' };
    },
  });
  const p = h.page;
  await p.onLoad();
  await h.choose([
    {
      ...video,
      tempFilePath: '/tmp/tmp_secretclip.mp4',
      thumbTempFilePath: '',
      size: 204800,
      duration: 0,
    },
    { ...photo, tempFilePath: '/assets/fan-upload/scene.jpg' },
  ]);
  await p.submit();
  assert.equal(p.data.stage, 'partial');
  assert.equal(p.data.completed, 1);
  for (const width of [320, 390, 430]) {
    const view = buildPreview({ root, route, data: p.data, width, height: 844 }).phone;
    assert.match(view, /视频 1/);
    assert.match(view, /照片 1/);
    assert.match(view, /上传服务限制了分段大小（413）/);
    assert.match(view, /查看故障信息/);
    assert.doesNotMatch(view, /请选择|tmp_secretclip/);
  }
  await p.submit();
  assert.equal(p.data.stage, 'done');
  assert.equal(h.calls.length, 3);
  assert.equal(h.calls[0].clientAssetId, h.calls[2].clientAssetId);
  assert.equal(h.calls[0].filename, h.calls[2].filename);
  assert.doesNotMatch(
    buildPreview({ root, route, data: p.data, width: 390, height: 844 }).phone,
    /请选择/,
  );
});
