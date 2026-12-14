const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../utils/api');
const { createWx, loadPage } = require('./helpers/native-page.cjs');

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('season roster routes are explicit and do not accept a token in the query', () => {
  const org = '/v1/orgs/' + id(1);
  const event = org + '/teams/' + id(2) + '/events/' + id(3);
  const allowed = [
    [org + '/events/' + id(3) + '/roster-rule', 'POST'],
    [event + '/roster', 'GET'],
    [event + '/roster-invites', 'POST'],
    [event + '/roster-invites/' + id(4) + '/revoke', 'POST'],
    [event + '/roster-sheet', 'POST'],
    [event + '/roster-sheet/lock', 'POST'],
    [event + '/roster-album', 'POST'],
    ['/v1/roster-invites/resolve', 'POST'],
    ['/v1/roster-applications', 'POST'],
    ['/v1/me/roster-profile', 'POST'],
    ['/v1/me/roster-applications', 'GET'],
    ['/v1/me/roster-applications/' + id(5), 'GET'],
    ['/v1/me/roster-entries/' + id(5) + '/avatar', 'POST'],
    ['/v1/roster-exports/download', 'POST'],
  ];
  for (const [route, method] of allowed) {
    assert.equal(api.pathAllowed(route, method), true, route);
    assert.equal(api.pathAllowed(route + '?token=secret', method), false, route);
  }
  assert.equal(api.pathAllowed('/v1/team-joins', 'POST'), true);
});

test('the four main pages keep a score action without a fake live control', () => {
  const home = fs.readFileSync(path.join(__dirname, '../pages/home/index.wxml'), 'utf8');
  const watch = fs.readFileSync(path.join(__dirname, '../pages/watch/index.wxml'), 'utf8');
  assert.match(home, /看比分/);
  assert.match(home, /让热爱，有主场/);
  assert.match(home, /搜索赛事、球队、球场/);
  assert.match(watch, /查看赛程与现场比分/);
  assert.match(watch, /看比分/);
  assert.doesNotMatch(home, /看直播/);
  assert.match(home, /highlightsLoaded && !highlights\.length/);
  assert.doesNotMatch(watch, /dir\.items\[0\]/);
  assert.match(watch, /data-section="schedule"/);
  assert.match(watch, /data-section="ranking"/);
  assert.match(watch, /data-section="stats"/);
  assert.match(watch, /data-section="teams"/);
  const account = fs.readFileSync(path.join(__dirname, '../pages/account/index.wxml'), 'utf8');
  assert.equal((account.match(/我的报名/g) || []).length, 1);
  assert.equal((account.match(/我的预约/g) || []).length, 1);
  assert.equal((account.match(/我的订单/g) || []).length, 1);
  assert.match(account, /我的入队申请/);
  assert.match(
    fs.readFileSync(path.join(__dirname, '../utils/api.js'), 'utf8'),
    /base === '\/v1\/me\/roster-applications'/,
  );
});

test('roster pages exist for the workbench, application, profile, album and review', () => {
  for (const page of ['workbench', 'apply', 'profile', 'album', 'review']) {
    for (const ext of ['js', 'json', 'wxml', 'wxss']) {
      assert.equal(
        fs.existsSync(path.join(__dirname, '../pages/roster-' + page, 'index.' + ext)),
        true,
        page + ' ' + ext,
      );
    }
  }
  const teams = fs.readFileSync(path.join(__dirname, '../pages/teams/index.wxml'), 'utf8');
  assert.match(teams, /本届工作台/);
});

function page(route, request, extraModules = {}) {
  const client = { request };
  return loadPage({
    root: path.resolve(__dirname, '..'),
    route,
    wx: createWx(),
    modules: { '../../utils/api': { getClient: () => client }, ...extraModules },
  });
}

test('the workbench reads the envelope and can confirm a regular player', async () => {
  const orgId = id(1);
  const teamId = id(2);
  const eventId = id(3);
  const entryId = id(4);
  const calls = [];
  const harness = page('pages/roster-workbench/index', async (url, method = 'GET', body) => {
    calls.push({ url, method, body });
    if (url.endsWith('/registration-events')) {
      return {
        data: [{ event: { id: eventId, name: '合成本届' } }],
        meta: { requestId: 'events', nextCursor: null },
      };
    }
    if (url.endsWith('/roster') && method === 'GET') {
      return {
        data: {
          role: 'CAPTAIN',
          foreignPlayers: 0,
          maxForeignPlayers: 1,
          applications: [],
          entries: [{ id: entryId, player_name: '甲', jersey_number: '7' }],
        },
        meta: { requestId: 'board' },
      };
    }
    if (url.endsWith('/roster-invites')) {
      return { data: { token: 'invite-token', inviteId: id(6) }, meta: { requestId: 'invite' } };
    }
    if (url.endsWith('/kind')) {
      return { data: { id: entryId, kindConfirmed: body.kind }, meta: { requestId: 'kind' } };
    }
    return { data: {}, meta: { requestId: 'other' } };
  });
  harness.page.onLoad({ orgId, teamId });
  await harness.page.onShow();
  assert.equal(harness.page.data.events[0].id, eventId);
  assert.equal(harness.page.data.events[0].name, '合成本届');
  await harness.page.load();
  assert.equal(harness.page.data.board.role, 'CAPTAIN');
  await harness.page.issue();
  const sharePath = '/pages/roster-apply/index?token=' + encodeURIComponent('invite-token');
  assert.equal(harness.page.data.sharePath, sharePath);
  assert.equal(harness.page.onShareAppMessage().path, sharePath);
  assert.equal(sharePath.includes('/v1/'), false);
  await harness.page.confirm({ currentTarget: { dataset: { id: entryId, kind: 'REGULAR' } } });
  const kind = calls.find((item) => item.url.endsWith('/kind'));
  assert.equal(kind.body.kind, 'REGULAR');
  assert.match(kind.body.reason, /本队球员/);
  harness.page.pickEvent({ detail: { value: 0 } });
  assert.equal(harness.page.data.sharePath, '');
  assert.equal(harness.page.data.inviteToken, '');
  harness.page.setData({
    board: {
      role: 'CAPTAIN',
      applications: [{ id: id(9), display_name: '合成申请', status: 'PENDING', version: 1 }],
      entries: [],
      invites: [{ id: id(6), use_count: 0, max_uses: 12, revoked_at: null }],
    },
  });
  await harness.page.review({
    currentTarget: { dataset: { id: id(9), version: 1, decision: 'REJECTED' } },
  });
  assert.equal(harness.page.data.error, '拒绝时请填写原因。');
  harness.page.setData({ rejectReason: '不是本队球员' });
  await harness.page.review({
    currentTarget: { dataset: { id: id(9), version: 1, decision: 'REJECTED' } },
  });
  const review = calls.find((item) => item.url.endsWith('/review'));
  assert.equal(review.body.decision, 'REJECTED');
  assert.equal(review.body.reason, '不是本队球员');
  await harness.page.replaceInvite({ currentTarget: { dataset: { id: id(6) } } });
  const replaced = calls.find((item) => item.body && item.body.revokeInviteId);
  assert.equal(replaced.body.revokeInviteId, id(6));
});

test('a late invite response cannot attach its link to the event selected afterwards', async () => {
  const eventA = id(3);
  const eventB = id(4);
  let release = () => {};
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const harness = page('pages/roster-workbench/index', async (url) => {
    if (url.endsWith('/registration-events')) {
      return {
        data: [
          { event: { id: eventA, name: '合成甲' } },
          { event: { id: eventB, name: '合成乙' } },
        ],
        meta: { requestId: 'events' },
      };
    }
    if (url.endsWith('/roster-invites')) {
      await gate;
      return { data: { token: 'late-token', inviteId: id(6) }, meta: { requestId: 'invite' } };
    }
    return {
      data: { role: 'CAPTAIN', applications: [], entries: [], invites: [] },
      meta: { requestId: 'board' },
    };
  });
  harness.page.onLoad({ orgId: id(1), teamId: id(2) });
  await harness.page.onShow();
  const pending = harness.page.issue();
  harness.page.pickEvent({ detail: { value: '1' } });
  release();
  await pending;
  assert.equal(harness.page.data.sharePath, '');
  assert.equal(harness.page.data.inviteToken, '');
  assert.equal(harness.page.eventId(), eventB);
});

test('home and account upload can choose an event and match before submitting', async () => {
  const eventId = 'evt' + 'a'.repeat(40);
  const matchId = 'mat' + 'b'.repeat(40);
  const calls = [];
  const client = {
    hasSession: () => true,
    request(url, method = 'GET', body) {
      calls.push({ url, method, body });
      if (url === '/v1/fan-media/assets' && method === 'POST') {
        return Promise.resolve({
          data: { id: 'asset', partCount: 0, receivedParts: [] },
          meta: { requestId: 'asset' },
        });
      }
      return Promise.resolve({
        data: { maxFileBytes: 1024, imageTypes: ['image/jpeg'] },
        meta: { requestId: 'limits' },
      });
    },
    sendFile: () => Promise.resolve(),
  };
  const harness = page(
    'pages/fan-upload/index',
    async () => ({ data: {}, meta: { requestId: 'unused' } }),
    {
      '../../utils/api': {
        getClient: () => client,
        allSchedule: async () => [
          {
            publicMatchId: matchId,
            startsAt: '2026-12-14T12:00:00.000Z',
            home: { teamName: '合成主队' },
            away: { teamName: '合成客队' },
          },
        ],
        publicTime: () => '12/14 20:00',
        publicId: (value) => value,
      },
      '../../utils/directory': {
        fetchPage: async () => ({ items: [{ publicEventId: eventId, name: '合成本届' }] }),
        failure: () => '目录失败',
      },
    },
  );
  harness.page.onLoad({});
  await harness.page.loadChoices();
  await harness.page.submit();
  assert.equal(harness.page.data.message, '请先选择赛事。');
  await harness.page.pickEvent({ detail: { value: '0' } });
  await harness.page.submit();
  assert.equal(harness.page.data.message, '请先选择比赛。');
  harness.page.pickMatch({ detail: { value: '0' } });
  harness.page.setData({
    displayName: '合成投稿',
    files: [{ path: '/tmp/synthetic.jpg', name: 'synthetic.jpg' }],
  });
  await harness.page.submit();
  const posted = calls.find(
    (item) => item.url === '/v1/fan-media/assets' && item.method === 'POST',
  );
  assert.equal(posted.body.publicEventId, eventId);
  assert.equal(posted.body.publicMatchId, matchId);
});

test('published highlights drop untitled rows and live board separates preview, live and replay', async () => {
  const eventId = 'e'.repeat(43);
  const liveId = 'l'.repeat(43);
  const soonId = 's'.repeat(43);
  const doneId = 'd'.repeat(43);
  const media = {
    data: {
      media: [
        {
          publicMediaId: 'media1',
          title: '合成回放',
          kind: 'VIDEO',
          contentPath: '/published/synthetic',
        },
        { publicMediaId: 'blank', title: '', kind: 'IMAGE', contentPath: '/skip' },
      ],
    },
  };
  const request = async (url) => {
    assert.match(url, /\/media$/);
    return media;
  };
  const highlights = require('../utils/public-highlights');
  const rows = await highlights.published({ request }, eventId, [
    {
      publicMatchId: doneId,
      home: { teamName: '合成丙' },
      away: { teamName: '合成丁' },
    },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '合成回放');
  const harness = page('pages/watch/index', request, {
    '../../utils/api': {
      getClient: () => ({ request }),
      allSchedule: async () => [
        {
          publicMatchId: liveId,
          status: 'LIVE',
          startsAt: '2020-01-01T00:00:00.000Z',
          home: { teamName: '合成主' },
          away: { teamName: '合成客' },
        },
        {
          publicMatchId: soonId,
          status: 'SCHEDULED',
          startsAt: '2099-01-01T00:00:00.000Z',
          home: { teamName: '合成甲' },
          away: { teamName: '合成乙' },
        },
        {
          publicMatchId: doneId,
          status: 'FINISHED',
          startsAt: '2020-01-02T00:00:00.000Z',
          home: { teamName: '合成丙' },
          away: { teamName: '合成丁' },
        },
      ],
      publicTime: () => '时间',
      publicId: (value) => value,
    },
  });
  await harness.page.loadLiveBoard([{ publicEventId: eventId }]);
  assert.equal(harness.page.data.liveBoard.current[0].publicMatchId, liveId);
  assert.equal(harness.page.data.liveBoard.preview[0].publicMatchId, soonId);
  assert.equal(harness.page.data.liveBoard.replays[0].title, '合成回放');
  assert.equal(harness.page.data.liveBoard.replays[0].publicMatchId, doneId);
});

test('each event shortcut opens that event section', () => {
  const first = 'a'.repeat(43);
  const second = 'b'.repeat(43);
  const harness = page(
    'pages/watch/index',
    async () => {
      throw new Error('unused');
    },
    {
      '../../utils/api': {
        getClient: () => ({
          request: async () => {
            throw new Error('unused');
          },
        }),
        publicId(value) {
          if (!/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error('bad id');
          return value;
        },
      },
    },
  );
  harness.page.openSection({ currentTarget: { dataset: { id: second, section: 'ranking' } } });
  harness.page.openSection({ currentTarget: { dataset: { id: first, section: 'teams' } } });
  harness.page.openSection({ currentTarget: { dataset: { id: second, section: 'stats' } } });
  harness.page.openSection({ currentTarget: { dataset: { id: first, section: 'schedule' } } });
  const urls = harness.wx.calls
    .filter((item) => item.type === 'navigateTo')
    .map((item) => item.url);
  assert.equal(urls.length, 4);
  assert.match(urls[0], /tab=ranking/);
  assert.match(urls[0], /view=points/);
  assert.match(decodeURIComponent(urls[0]), new RegExp(second));
  assert.doesNotMatch(decodeURIComponent(urls[0]), new RegExp(first));
  assert.match(urls[1], /panel=teams/);
  assert.match(decodeURIComponent(urls[1]), new RegExp(first));
  assert.match(urls[2], /tab=stats/);
  assert.match(decodeURIComponent(urls[2]), new RegExp(second));
  assert.match(urls[3], /tab=schedule/);
});

test('an applicant keeps the application and opens their own profile after approval', async () => {
  const applicationId = id(7);
  let status = 'PENDING';
  const calls = [];
  const harness = page('pages/roster-apply/index', async (url, method = 'GET', body) => {
    calls.push({ url, method, body });
    if (url === '/v1/roster-invites/resolve') {
      return {
        data: { teamName: '合成队', eventName: '合成本届', open: true },
        meta: { requestId: 'resolve' },
      };
    }
    if (url === '/v1/roster-applications') {
      return {
        data: { created: true, application: { id: applicationId, status: 'PENDING', version: 1 } },
        meta: { requestId: 'apply' },
      };
    }
    if (url === '/v1/me/roster-applications' && method === 'GET') {
      return {
        data: [
          {
            id: applicationId,
            status: 'REJECTED',
            reviewReason: '不是本队球员',
            displayName: '合成球员',
            teamName: '合成队',
            eventName: '合成本届',
            entryId: null,
          },
        ],
        meta: { requestId: 'mine' },
      };
    }
    if (url === '/v1/me/roster-applications/' + applicationId) {
      return { data: { id: applicationId, status, entryId: null }, meta: { requestId: 'status' } };
    }
    throw new Error('unexpected ' + method + ' ' + url);
  });
  harness.page.onLoad({});
  await harness.page.onShow();
  assert.equal(harness.page.data.summary, null);
  assert.equal(harness.page.data.mine[0].reviewReason, '不是本队球员');
  assert.equal(harness.page.data.mine[0].status, 'REJECTED');
  harness.page.setData({ tokenInput: '/pages/roster-apply/index?token=pasted-token' });
  await harness.page.useToken();
  const resolved = calls.find((item) => item.url === '/v1/roster-invites/resolve');
  assert.equal(resolved.body.token, 'pasted-token');
  assert.equal(resolved.url.includes('?'), false);
  assert.equal(harness.page.data.summary.open, true);
  harness.page.setData({ displayName: '合成球员' });
  await harness.page.apply();
  assert.equal(harness.page.data.applicationId, applicationId);
  assert.equal(harness.page.data.applicationStatus, 'PENDING');
  status = 'APPROVED';
  await harness.page.refresh();
  assert.equal(harness.page.data.applicationStatus, 'APPROVED');
  harness.page.openProfile();
  const opened = harness.wx.calls.find((item) => item.type === 'navigateTo');
  assert.match(opened.url, /\/pages\/roster-profile\/index\?/);
  assert.equal(opened.url.includes(applicationId), true);
});

test('profile save and album download read the response data', async () => {
  const entryId = id(8);
  let savedBody = null;
  const profile = page('pages/roster-profile/index', async (url, method, body) => {
    assert.equal(url, '/v1/me/roster-profile');
    savedBody = body;
    return { data: { id: entryId, status: 'DRAFT' }, meta: { requestId: 'profile' } };
  });
  profile.page.onLoad({ applicationId: id(9) });
  assert.equal(profile.page.data.albumConsent, false);
  profile.page.setData({ playerName: '甲', jerseyNumber: '7' });
  await profile.page.save();
  assert.equal(profile.page.data.entryId, entryId);
  assert.equal(savedBody.albumConsent, false);

  const album = page('pages/roster-album/index', async (url) => {
    if (url.endsWith('/roster-album')) {
      return { data: { token: 'export-token', pageCount: 2 }, meta: { requestId: 'album' } };
    }
    return {
      data: { page: 0, pageCount: 2, pngBase64: 'abc' },
      meta: { requestId: 'download' },
    };
  });
  album.page.onLoad({ orgId: id(1), teamId: id(2), eventId: id(3) });
  await album.page.render();
  assert.equal(album.page.data.token, 'export-token');
  assert.equal(album.page.data.png, 'abc');
  assert.equal(album.page.data.image, 'data:image/png;base64,abc');
});
