const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');

const { buildPreview } = require('./helpers/native-preview.cjs');
const photo = { fileType: 'image', tempFilePath: '/tmp/private.jpg', size: 512 };
const video = { fileType: 'video', tempFilePath: '/tmp/tmp_clip.mp4', size: 204800 };
const tap = (file) => ({ currentTarget: { dataset: { id: file.clientAssetId } } });
const limit = { status: 413, code: 'UPLOAD_HTTP_ERROR', message: '<html>proxy.example</html>' };

// Run the real page, draft builder and part-transfer helper against in-memory originals and receipts.
async function setup(query = {}) {
  const wx = createWx();
  const attempts = [];
  const state = { session: true, part: () => ({ partNumber: 1 }), stamp: '2026-12-31T16:04:03Z' };
  const client = {
    hasSession: () => state.session,
    onSessionChange(fn) {
      state.logout = () => {
        state.session = false;
        fn();
      };
    },
    async request(url, method, body) {
      if (url.startsWith('/v1/fan-media/limits'))
        return {
          data: {
            imageMaxBytes: 1048576,
            videoMaxBytes: 5242880,
            termsPromo: '条款',
            promoDays: 365,
          },
        };
      if (url === '/v1/fan-media/assets' && method === 'POST') {
        attempts.push(body);
        return {
          data: {
            ...body,
            id: body.clientAssetId,
            status: 'uploading',
            partSize: 5242880,
            partCount: 1,
            receivedParts: [],
          },
        };
      }
      const id = attempts.at(-1).clientAssetId;
      assert.equal(url, '/v1/fan-media/assets/' + id + '/complete');
      await state.beforeReceipt?.();
      return { data: { id, status: state.status || 'pending_review', uploadedAt: state.stamp } };
    },
    uploadOctet() {
      return state.part(attempts.length);
    },
  };
  wx.getFileSystemManager = () => ({
    readFile({ length, success }) {
      success({ data: new ArrayBuffer(length) });
    },
  });
  const { page } = loadPage({
    root: path.resolve(__dirname, '..'),
    route: 'pages/fan-upload/index',
    wx,
    modules: { '../../utils/api': { getClient: () => client } },
  });
  await page.onLoad(query);
  async function choose(...tempFiles) {
    wx.chooseMedia = (o) => o.success({ tempFiles });
    await page.choose();
  }
  return { page, state, attempts, wx, choose };
}

test('FANUI04 camera and chat require a gesture and privacy approval and share the picker lock', async () => {
  const { page, wx, attempts } = await setup();
  const calls = [];
  wx.getPrivacySetting = (o) => o.success({ needAuthorization: true });
  wx.requirePrivacyAuthorize = (o) => o.fail({ errno: 104 });
  wx.chooseMedia = (o) => {
    calls.push([o.sourceType.join(), o.mediaType.join(), o.count]);
    o.success({ tempFiles: [video] });
  };
  wx.chooseMessageFile = (o) => {
    calls.push(o.type);
    o.success({
      tempFiles: [{ path: '/tmp/tmp_77.tmp', name: 'secret.jpg', type: 'file', size: 256 }],
    });
  };
  await page.chooseChatFromHome();
  assert.match(page.data.message, /隐私/);
  wx.requirePrivacyAuthorize = (o) => o.success({});
  await page.chooseChat();
  assert.deepEqual(calls, []);
  await Promise.all([page.chooseCamera(), page.chooseCamera(), page.chooseChatFromHome()]);
  await page.chooseChatFromHome();
  assert.deepEqual(calls, [['camera', 'image,video', 1], 'all']);
  await page.submit();
  assert.equal(page.data.stage, 'done');
  assert.equal(attempts[0].filename, 'tmp_clip.mp4');
  assert.match(attempts[1].filename, /^media-.*\.jpg$/);
  assert.doesNotMatch(JSON.stringify(attempts), /secret|tmp_77/);
});

test('FANUI04 a missing camera or chat declaration never opens a picker automatically', async () => {
  const { page, wx } = await setup();
  let chats = 0;
  wx.chooseMedia = (o) => o.fail({ errno: 112 });
  wx.chooseMessageFile = (o) => {
    chats++;
    o.fail({ errno: 112 });
  };
  await page.chooseCamera();
  assert.equal(page.data.blockedPicker, 'media');
  assert.equal(chats, 0);
  await page.chooseChatFromHome();
  assert.equal(chats, 1);
  assert.equal(page.data.blockedPicker, 'chat');
  assert.equal(page.data.busy, false);
});

test('FANUI04 mixed retries preserve successful originals and renumber after removal and replacement', async () => {
  const { page, state, attempts, wx, choose } = await setup();
  await choose(photo, video, photo, video);
  const labels = () => page.data.files.map((f) => f.displayLabel);
  assert.deepEqual(labels(), ['照片 1', '视频 1', '照片 2', '视频 2']);
  page.remove(tap(page.data.files[0]));
  assert.deepEqual(labels(), ['视频 1', '照片 1', '视频 2']);
  state.part = (n) => {
    if (n <= 2) throw { code: 'NETWORK_ERROR' };
    if (n === 3) throw { status: 422, code: 'VALIDATION_ERROR', message: '原片无效，请重新选择' };
    return { partNumber: 1 };
  };
  await page.submit();
  assert.equal(page.data.stage, 'partial');
  assert.equal(page.data.completed, 1);
  assert.equal(page.data.remaining, 2);
  assert.equal(page.data.retryCount, 1);
  assert.equal(page.data.onlyLimitBlocked, false);
  assert.equal(page.data.files[0].retryHint, '第 1 段未收到回执，请重试续传');
  assert.equal(page.data.files[1].needReselect, true);
  assert.equal(page.data.reselectCount, 1);
  assert.equal(page.data.files[1].retryHint, '原片无效，请重新选择');
  assert.equal(page.data.receiptTime, '');
  page.continueUpload();
  await page.showUploadIssue();
  assert.equal(page.data.stage, 'partial');
  assert.equal(wx.calls.length, 0);
  const previews = [];
  wx.previewMedia = (options) => previews.push(options);
  page.preview(tap(page.data.files[2]));
  assert.equal(previews[0].sources.length, 1);
  assert.equal(previews[0].sources[0].url, video.tempFilePath);
  await page.submit();
  assert.equal(page.data.completed, 2);
  assert.equal(page.data.retryCount, 0);
  assert.equal(page.data.onlyLimitBlocked, false);
  assert.equal(attempts[0].clientAssetId, attempts[4].clientAssetId);
  wx.chooseMedia = (o) => o.success({ tempFiles: [video] });
  await page.reselect(tap(page.data.files[1]));
  assert.deepEqual(labels(), ['视频 1', '视频 2', '视频 3']);
  assert.equal(page.data.retryCount, 1);
  await page.submit();
  assert.equal(page.data.stage, 'done');
  assert.equal(attempts.length, 6);
  assert.deepEqual(attempts[1], attempts[0]);
  assert.notEqual(attempts[2].clientAssetId, attempts[5].clientAssetId);
  assert.notEqual(attempts[2].clientBatchId, attempts[5].clientBatchId);
  for (const body of attempts) {
    assert.equal(body.promoConsent, false);
    assert.equal(body.commercialConsent, false);
    assert.equal(body.promoDays, undefined);
    assert.equal(body.commercialDays, undefined);
  }
  assert.equal(page.data.receiptTime, '2027-01-01 00:04:03');
  assert.equal(page.data.receiptLabel, '1 月 1 日 00:04');
  assert.equal(page.data.receiptStatus, '等待审核');
  page.preview(tap(page.data.files[0]));
  assert.equal(previews.length, 2);
  page.continueUpload();
  previews[1].fail();
  assert.equal(page.data.message, '');
  assert.equal(page.data.stage, 'edit');
  assert.equal(page.data.files.length, 0);
  assert.equal(page.data.receiptLabel, '');
  assert.equal(page.data.receiptStatus, '');
  state.stamp = '';
  await choose(photo);
  await page.submit();
  assert.equal(attempts[6].promoConsent, false);
  assert.notEqual(attempts[0].clientBatchId, attempts[6].clientBatchId);
  assert.equal(page.data.receiptLabel, '');
});

test('FANUI04 mixed network and 413 errors never retry a blocked part without confirmation', async () => {
  const { page, state, attempts, wx, choose } = await setup();
  await choose(video, photo);
  state.part = (n) => {
    if (n === 1) throw limit;
    if (n === 2 || n === 3) throw { code: 'NETWORK_ERROR' };
    return { partNumber: 1 };
  };
  await page.submit();
  assert.equal(page.data.remaining, 2);
  assert.equal(page.data.retryCount, 1);
  assert.equal(page.data.onlyLimitBlocked, false);
  await page.showUploadIssue();
  assert.equal(wx.calls.length, 0);
  await page.submit();
  assert.equal(attempts.length, 4);
  assert.equal(attempts[3].clientAssetId, attempts[1].clientAssetId);
  assert.equal(page.data.remaining, 1);
  assert.equal(page.data.retryCount, 1);
  assert.equal(page.data.onlyLimitBlocked, true);
  await page.submit();
  assert.equal(wx.calls.at(-1).type, 'showModal');
  assert.equal(attempts.length, 4);
  state.status = 'accepted';
  wx.showModal = (o) => o.success({ confirm: true });
  await page.showUploadIssue();
  assert.equal(attempts.length, 5);
  assert.equal(attempts[4].clientAssetId, attempts[0].clientAssetId);
  assert.equal(page.data.stage, 'done');
  assert.equal(page.data.receiptStatus, '查看我的上传');
  page.mine();
  assert.equal(wx.calls.at(-1).url, '/pages/fan-submissions/index');
});

test('FANUI04 approved receipts retain their real status, unknown states never count as done', async () => {
  const { page, state, choose } = await setup();
  for (const [status, label] of [
    ['accepted', '已入库'],
    ['adopted', '已采用'],
  ]) {
    state.status = status;
    await choose(photo, photo);
    await page.submit();
    assert.equal(page.data.receiptStatus, label);
    page.continueUpload();
  }
  state.status = 'unknown';
  await choose(photo);
  await page.submit();
  assert.equal(page.data.stage, 'partial');
  assert.equal(page.data.completed, 0);
  assert.equal(page.data.receiptStatus, '');
});

test('FANUI04 a 413 needs an explicit retry confirmation and never exposes a proxy response', async () => {
  const { page, state, attempts, wx, choose } = await setup();
  await choose(video);
  state.part = () => {
    throw limit;
  };
  await page.submit();
  assert.equal(page.data.onlyLimitBlocked, true);
  assert.equal(page.data.files[0].statusCode, 413);
  assert.equal(page.data.files[0].limitBlocked, true);
  assert.match(page.data.files[0].retryHint, /413/);
  assert.doesNotMatch(JSON.stringify(page.data), /proxy.example/);
  let modal;
  wx.showModal = (options) => {
    modal = options;
  };
  const pending = page.showUploadIssue();
  await page.submit();
  await page.showUploadIssue();
  assert.equal(attempts.length, 1);
  assert.match(modal.content, /413/);
  modal.success({ confirm: false });
  await pending;
  assert.equal(attempts.length, 1);
  state.part = () => ({ partNumber: 1 });
  const retry = page.showUploadIssue();
  modal.success({ confirm: true });
  await retry;
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].clientAssetId, attempts[1].clientAssetId);
  assert.equal(page.data.files[0].statusCode, 0);
  assert.equal(page.data.files[0].limitBlocked, false);
  assert.equal(page.data.files[0].retryHint, '');
  assert.equal(page.data.stage, 'done');
});

test('FANUI04 changing sessions prevents an old retry dialog from sending or previewing originals', async () => {
  const { page, state, attempts, wx, choose } = await setup();
  await choose(photo);
  state.part = () => {
    throw limit;
  };
  await page.submit();
  const old = tap(page.data.files[0]);
  let modal;
  wx.showModal = (o) => {
    modal = o;
  };
  wx.previewMedia = () => assert.fail('private preview');
  const pending = page.showUploadIssue();
  page.preview(old);
  state.logout();
  modal.success({ confirm: true });
  await pending;
  page.preview(old);
  assert.equal(attempts.length, 1);
  assert.equal(page.data.files.length, 0);
  assert.equal(page.data.receiptTime, '');
  assert.equal(page.data.onlyLimitBlocked, false);
});

test('FANUI04 home controls do not change an event submission', async () => {
  const { page, wx, choose } = await setup({ event: 'a'.repeat(43) });
  wx.chooseMedia = wx.chooseMessageFile = () => assert.fail('unexpected picker');
  await page.chooseChatFromHome();
  await page.chooseCamera();
  assert.equal(page.data.message, '');
  await choose(photo);
  await page.submit();
  wx.previewMedia = () => assert.fail('unexpected preview');
  page.preview(tap(page.data.files[0]));
  page.continueUpload();
  assert.equal(page.data.stage, 'done');
});

test('FANUI04 native template binds each action, waits for final receipt and discards stale preview errors', async () => {
  const { page, state, wx, choose } = await setup();
  const render = (width) =>
    buildPreview({
      root: path.resolve(__dirname, '..'),
      route: 'pages/fan-upload/index',
      data: page.data,
      width,
      height: 844,
    })
      .phone.split('<body>')
      .pop();
  for (const width of [320, 390, 430]) {
    const html = render(width);
    for (const action of ['choose', 'chooseCamera', 'chooseChatFromHome', 'mine']) {
      assert.ok(html.includes('data-mini-bindtap="' + action + '"'), action);
    }
    assert.match(html, /上传时间自动记录，无需选赛事/);
    assert.doesNotMatch(html, /请选择|选择比赛|查看故障信息/);
  }
  await choose({ ...video, duration: 8 }, { ...photo, tempFilePath: '/assets/home/hero.jpg' });
  const selected = render(320);
  assert.match(selected, /移除视频 1/);
  assert.match(selected, /预览照片 1/);
  for (const width of [320, 390, 430]) {
    const form = render(width);
    assert.doesNotMatch(form, /使用授权|openConsent|商业广告|赛事宣传/);
    assert.match(form, /主办方可下载原片用于内部剪辑，不会自动公开/);
    assert.match(form, /data-mini-bindtap="submit"/);
  }
  assert.doesNotMatch(selected, /tmp_clip/);
  let resume;
  state.beforeReceipt = () =>
    new Promise((resolve) => {
      resume = resolve;
    });
  const uploading = page.submit();
  await new Promise((resolve) => setImmediate(resolve));
  const inFlight = render(390);
  assert.match(inFlight, /正在上传，请保持页面打开/);
  assert.doesNotMatch(inFlight, /继续上传|上传成功|data-mini-bindtap="submit"/);
  assert.match(inFlight, /确认中/);
  assert.equal(page.data.completed, 0);
  state.beforeReceipt = undefined;
  resume();
  await uploading;
  const success = render(430);
  assert.match(success, /工作人员已收到 2 份素材/);
  assert.match(success, /1 月 1 日 00:04/);
  assert.match(success, /等待审核/);
  assert.match(success, /data-mini-bindtap="continueUpload"/);
  wx.previewMedia = (o) => o.fail({});
  page.preview(tap(page.data.files[0]));
  assert.match(render(390), /暂时无法预览本地原片/);
  page.continueUpload();
  assert.doesNotMatch(render(390), /1 月 1 日|上传成功|暂时无法预览/);
});

test('FANUI04 hides internal filenames in failed upload messages', async () => {
  const { page, choose, state } = await setup();
  await choose(video);
  state.part = () => {
    throw { status: 500, message: '上传 tmp_clip.mp4 失败，token=abc' };
  };
  await page.submit();
  assert.equal(page.data.stage, 'partial');
  assert.equal(page.data.files[0].retryHint, '上传未成功，请稍后重试');
  assert.equal(page.data.retryCount, 1);
});
