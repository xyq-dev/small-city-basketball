const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const root = path.resolve(__dirname, '..');
const event = 'e'.repeat(43),
  match = 'm'.repeat(43),
  media = 'v'.repeat(43),
  marker = 'a'.repeat(43);
const tap = (dataset) => ({ currentTarget: { dataset } });
const game = {
  publicMatchId: match,
  status: 'LIVE',
  home: { teamName: '合成甲' },
  away: { teamName: '合成乙' },
  startsAt: '2026-12-31T11:30:00Z',
};
const response = (data) => ({
  statusCode: 200,
  data: { data, meta: { nextCursor: null, requestId: 'liveui03-test' } },
});
const video = (id = media) => ({
  kind: 'VIDEO',
  title: '合成比赛',
  publicMediaId: id,
  contentType: 'video/mp4',
  contentPath: '/v1/public/events/' + event + '/matches/' + match + '/media/' + id + '/content',
  markers: [{ publicMarkerId: marker, startMs: 24500, endMs: 28200, label: '合成上篮' }],
});

test('LIVEUI03 home differentiates published video from an actively verified live game and preserves score navigation', async () => {
  let channel = false;
  const wx = createWx({
    request({ url }) {
      if (url.endsWith('/media')) return response({ media: [video()] });
      assert.match(url, /schedule\?limit=50&view=live$/);
      return response([
        {
          ...game,
          liveChannels: channel
            ? [
                {
                  platform: 'WECHAT_CHANNELS',
                  publicAccountName: '合成频道',
                  verifiedAt: '2026-12-31T11:31:00Z',
                },
              ]
            : [],
        },
      ]);
    },
  });
  const { page } = loadPage({ root, route: 'pages/home/index', wx });
  page.onLoad();
  await page.loadSchedule(event);
  assert.equal(page.data.featuredMatch.watchLabel, '看比分');
  assert.equal(page.data.highlights.length, 1);
  channel = true;
  await page.loadSchedule(event);
  assert.equal(page.data.featuredMatch.watchLabel, '看直播');
  assert.ok(!JSON.stringify(page.data).includes('合成频道'));
  page.openFeaturedMatch(tap({}));
  page.openScores();
  assert.deepEqual(
    wx.calls.filter((c) => c.type === 'navigateTo').map((c) => c.url),
    [
      '/pages/watch/index?mode=live&event=' + event + '&match=' + match,
      '/pages/match/index?event=' + event + '&match=' + match,
    ],
  );
});

function watch(modalAnswers) {
  const wx = createWx({ modalAnswers });
  const h = loadPage({ root, route: 'pages/watch/index', wx });
  h.page.onLoad({ mode: 'live' });
  const starts = Date.now() + 3600000;
  const row = {
    eventId: event,
    publicMatchId: match,
    eventName: '合成赛事',
    venue: '合成场馆',
    label: '合成甲 VS 合成乙',
    startLabel: '今晚',
    starts,
    ends: starts + 3600000,
  };
  h.page.setData({ 'liveBoard.preview': [row] });
  return { ...h, row, book: () => h.page.reserve(tap({ event, match })) };
}
test('LIVEUI03 writes one calendar event only after consent, tracks a local receipt and flags a changed tipoff', async () => {
  const { page, wx, book, row, requireLocal } = watch([false, true, true]);
  const saved = [];
  wx.addPhoneCalendar = (options) => {
    saved.push(options);
    options.success();
  };
  await book();
  assert.equal(saved.length, 0);
  await Promise.all([book(), book()]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].startTime, Math.floor(row.starts / 1000));
  assert.equal(saved[0].endTime, Math.floor(row.ends / 1000));
  assert.equal(saved[0].alarmOffset, 600);
  assert.equal(page.data.liveBoard.preview[0].reserved, true);
  assert.ok(!JSON.stringify([...wx.storage]).includes('合成'));
  const { decorate } = requireLocal('pages/watch/reservations.js');
  const changed = decorate({ preview: [{ ...row, starts: row.starts + 60000 }] }).preview[0];
  assert.equal(changed.reserved, false);
  assert.equal(changed.rescheduled, true);
  await book();
  assert.equal(saved.length, 1);
  assert.equal(page.data.liveBoard.preview[0].reserved, false);
});
test('LIVEUI03 unsupported calendars, permission refusal, application privacy restrictions and stale schedules cannot leave a booking', async () => {
  const { wx, page, book } = watch([true, true, true]);
  await book();
  assert.match(page.data.remindNote, /不支持/);
  wx.addPhoneCalendar = (o) => o.fail({ errMsg: 'permission denied' });
  await book();
  assert.match(page.data.remindNote, /允许/);
  wx.addPhoneCalendar = (o) => o.fail({ errno: 112 });
  await book();
  assert.match(page.data.remindNote, /未开放/);
  page.setData({ liveError: '失效' });
  await book();
  assert.equal(wx.calls.filter((c) => c.type === 'showModal').length, 2);
  assert.ok(!page.data.liveBoard.preview[0].reserved);
  assert.ok(!wx.storage.has('scb.watch.calendar.v1'));
});
function detail(items, query = { event, match, media, marker }) {
  const wx = createWx({
    request({ url }) {
      return response(
        url.endsWith('/media')
          ? { publicEventId: event, publicMatchId: match, media: items }
          : { ...game, status: 'FINAL' },
      );
    },
  });
  const actions = [];
  wx.createVideoContext = (id) => ({
    play: () => actions.push('play ' + id),
    pause: () => actions.push('pause ' + id),
  });
  const h = loadPage({ root, route: 'pages/match/index', wx });
  h.page.onLoad(query);
  h.page.onShow();
  return { ...h, actions };
}
test('LIVEUI03 playback rechecks the correct video and marker, starts once, stops at the published end, and handles removal', async () => {
  const items = [video('d'.repeat(43)), video()];
  const { page, actions, flush } = detail(items);
  await flush();
  assert.equal(page.data.tab, 'media');
  assert.equal(page.data.media[0].publicMediaId, media);
  assert.equal(page.data.media[0].initialTime, 24.5);
  await page.load();
  for (const currentTime of [25, 28.2, 29])
    page.clipProgress({ ...tap({ id: media }), detail: { currentTime } });
  assert.deepEqual(actions, ['play media-' + media, 'pause media-' + media]);
  items.pop();
  await page.load();
  assert.match(page.data.mediaNotice, /不可用/);
  assert.equal(page.data.media.length, 1);
  items.push(video());
  await page.load();
  assert.equal(actions.length, 2);
  page.onUnload();
});
test('LIVEUI03 no playback of wrong media, forged marker or expired targets and no polling for invalid parameters', async () => {
  for (const row of [
    { ...video(), markers: [] },
    { ...video(), contentPath: video().contentPath.replace(event, 'q'.repeat(43)) },
    { ...video(), markers: [{ ...video().markers[0], startMs: -4 }] },
  ]) {
    const h = detail([row]);
    await h.flush();
    assert.match(h.page.data.mediaNotice, /不可用/);
    assert.deepEqual(h.actions, []);
    h.page.onUnload();
  }
  const invalid = detail([], { event, match, marker });
  assert.equal(invalid.page.data.unavailable, true);
  assert.equal(invalid.wx.calls.length, 0);
  const hidden = detail([video()], { event, match, media });
  hidden.page.onHide();
  await hidden.flush();
  assert.deepEqual(hidden.actions, []);
});
test('LIVEUI03 expands future fixtures beyond the first two and retains expansion across score refreshes', () => {
  const { page } = watch([]);
  const games = Array.from({ length: 9 }, (_, i) => ({
    ...game,
    status: 'READY',
    publicMatchId: String(i).repeat(43),
    startsAt: new Date(Date.now() + (i + 1) * 3600000).toISOString(),
  }));
  page._liveEvent = { publicEventId: event, name: '合成赛' };
  const render = () => page.publishLiveBoard(games, '', '', {});
  render();
  assert.equal(page.data.liveBoard.preview.length, 2);
  page.morePreviews();
  render();
  assert.equal(page.data.liveBoard.preview.length, 8);
  page.morePreviews();
  assert.equal(page.data.liveBoard.preview.length, 9);
  assert.equal(page.data.liveBoard.morePreviews, false);
});
