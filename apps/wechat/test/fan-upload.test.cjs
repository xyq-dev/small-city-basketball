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
      if (url.includes('/limits')) return { data: config.limit || limit };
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
