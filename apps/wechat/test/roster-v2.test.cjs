const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../utils/api');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const rosterSample = fs.readFileSync(
  path.resolve(__dirname, '../../../docs/evidence/FULLACC01/roster-album-2480x3508.png'),
);
const rosterSampleBase64 = rosterSample.toString('base64');

function assertRealRoster(bytes) {
  assert.equal(bytes.length, 2811769);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16), 2480);
  assert.equal(bytes.readUInt32BE(20), 3508);
  assert.equal(bytes.equals(rosterSample), true);
}

function assertNoAlbumPayload(updates) {
  const legacy = Buffer.byteLength(
    JSON.stringify({
      page: 0,
      pageCount: 2,
      png: rosterSampleBase64,
      image: 'data:image/png;base64,' + rosterSampleBase64,
    }),
  );
  assert.equal(legacy, 7498122);
  for (const update of updates) {
    const encoded = JSON.stringify(update);
    assert.equal(Object.hasOwn(update, 'png'), false);
    assert.equal(encoded.includes('data:image'), false);
    assert.equal(encoded.includes(rosterSampleBase64), false);
    assert.ok(Buffer.byteLength(encoded) < 4096);
  }
}

function installRosterFiles(harness) {
  const files = new Map();
  harness.wx.env = { USER_DATA_PATH: '/synthetic' };
  harness.wx.getFileSystemManager = () => ({
    writeFile(options) {
      assert.equal(options.encoding, 'base64');
      assert.equal(options.data.includes('data:image'), false);
      files.set(options.filePath, Buffer.from(options.data, 'base64'));
      options.success?.();
    },
    unlink(options) {
      files.delete(options.filePath);
      options.success?.();
    },
  });
  return files;
}

async function settle(times = 8) {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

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
  for (const status of ['LIVE', 'UPCOMING', 'HISTORY']) {
    assert.equal(
      api.pathAllowed('/v1/public/directory?status=' + status + '&limit=20', 'GET'),
      true,
      status,
    );
  }
  assert.equal(api.pathAllowed('/v1/public/directory?status=ALL&limit=20', 'GET'), false);
  assert.equal(api.pathAllowed('/v1/public/archives/rankings?kind=PLAYER', 'GET'), true);
  assert.equal(api.pathAllowed('/v1/public/archives/rankings?kind=TEAM', 'GET'), true);
  assert.equal(
    api.pathAllowed('/v1/public/events/' + 'p'.repeat(43) + '/player-rankings', 'GET'),
    true,
  );
  assert.equal(api.pathAllowed('/v1/me/notifications/settings', 'GET'), true);
  assert.equal(api.pathAllowed('/v1/me/follows', 'POST'), true);
});

test('the four main pages keep a score action without a fake live control', () => {
  const home = fs.readFileSync(path.join(__dirname, '../pages/home/index.wxml'), 'utf8');
  const watch = fs.readFileSync(path.join(__dirname, '../pages/watch/index.wxml'), 'utf8');
  assert.match(home, /看比分/);
  assert.match(home, /event-court-v4\.jpg/);
  assert.doesNotMatch(home, /court-edition\.svg/);
  assert.match(home, /看赛事/);
  assert.match(home, /event-court-v4\.jpg/);
  assert.equal((home.match(/class="home-focus"/g) || []).length, 1);
  assert.match(
    home,
    /upcomingMatches\.length \|\| \(publicLoaded && !publicError && !featuredMatch\)/,
  );
  assert.doesNotMatch(home, /home-match home-score/);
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
  assert.doesNotMatch(account, /我的预约|我的订单/);
  assert.match(account, /查看球队和入队申请/);
  assert.match(account, /data-page="roster-apply"[^>]*>[\s\S]*?赛事报名/);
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
  const eventA = 'a'.repeat(43);
  const eventB = 'b'.repeat(43);
  const matchA = 'c'.repeat(43);
  const matchB = 'd'.repeat(43);
  const calls = [];
  let releaseFirst = null;
  function directoryRow(publicEventId, name) {
    return {
      publicEventId,
      name,
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      venueName: '合成馆',
      status: 'RUNNING',
      purpose: 'COMPETITION',
      displayCity: '合成市',
    };
  }
  const client = {
    hasSession: () => true,
    request(path, method = 'GET', body) {
      assert.equal(api.pathAllowed(path, method), true, path);
      calls.push({ path, method, body });
      if (path.startsWith('/v1/public/directory')) {
        const query = new URL('https://basketball.playhubs.cn' + path).searchParams;
        assert.notEqual(query.get('status'), 'ALL');
        assert.equal(['LIVE', 'UPCOMING', 'HISTORY'].includes(query.get('status')), true);
        if (query.get('status') === 'LIVE' && !query.get('cursor')) {
          return {
            data: [directoryRow(eventA, '合成甲')],
            meta: { requestId: 'live-1', nextCursor: 'cursor-a' },
          };
        }
        if (query.get('status') === 'LIVE' && query.get('cursor') === 'cursor-a') {
          return {
            data: [directoryRow(eventB, '合成乙')],
            meta: { requestId: 'live-2', nextCursor: null },
          };
        }
        return { data: [], meta: { requestId: 'other', nextCursor: null } };
      }
      if (path.includes('/schedule')) {
        const match = path.includes(eventA)
          ? {
              publicMatchId: matchA,
              startsAt: '2026-12-14T12:00:00.000Z',
              home: { teamName: '合成主队' },
              away: { teamName: '合成客队' },
            }
          : {
              publicMatchId: matchB,
              startsAt: '2026-12-15T12:00:00.000Z',
              home: { teamName: '合成丙' },
              away: { teamName: '合成丁' },
            };
        const payload = { data: [match], meta: { requestId: 'schedule', nextCursor: null } };
        if (path.includes(eventA))
          return new Promise((resolve) => {
            releaseFirst = () => resolve(payload);
          });
        return payload;
      }
      if (path.startsWith('/v1/fan-media/limits')) {
        return {
          data: { imageMaxBytes: 1024, videoMaxBytes: 2048 },
          meta: { requestId: 'limits' },
        };
      }
      if (path === '/v1/fan-media/assets' && method === 'POST') {
        return {
          data: {
            id: id(4),
            status: 'uploading',
            partSize: 5242880,
            partCount: 1,
            receivedParts: [1],
            kind: body.kind,
            filename: body.filename,
            byteLength: body.byteLength,
            publicEventId: body.publicEventId,
            publicMatchId: body.publicMatchId,
          },
          meta: { requestId: 'asset' },
        };
      }
      if (path.endsWith('/complete') && method === 'POST') {
        return { data: { id: id(4), status: 'pending_review' }, meta: { requestId: 'complete' } };
      }
      throw new Error('unexpected ' + method + ' ' + path);
    },
    requestPublic(path) {
      return this.request(path, 'GET');
    },
  };
  const harness = page('pages/fan-upload/index', client.request.bind(client), {
    '../../utils/api': {
      getClient: () => client,
      allSchedule: api.allSchedule,
      publicTime: api.publicTime,
      publicId: api.publicId,
    },
  });
  await harness.page.onLoad({});
  assert.equal(harness.page.data.direct, true);
  assert.equal(
    calls.some((item) => item.path.startsWith('/v1/public/directory')),
    false,
  );
  harness.page.setData({ direct: false, choosing: true });
  await harness.page.loadChoices();
  const directoryCalls = calls.filter((item) => item.path.startsWith('/v1/public/directory'));
  const statuses = directoryCalls.map((item) =>
    new URL('https://basketball.playhubs.cn' + item.path).searchParams.get('status'),
  );
  assert.equal(statuses.includes('LIVE'), true);
  assert.equal(statuses.includes('UPCOMING'), true);
  assert.equal(statuses.includes('HISTORY'), true);
  assert.equal(statuses.includes('ALL'), false);
  assert.equal(
    directoryCalls.some((item) => item.path.includes('cursor=cursor-a')),
    true,
  );
  assert.equal(harness.page.data.events.length, 3);
  assert.equal(harness.page.data.eventId, '');
  assert.equal(harness.page.data.eventLabel, '请选择');
  assert.equal(harness.page.data.matchLabel, '请选择');
  await harness.page.submit();
  assert.equal(harness.page.data.message, '请先选择赛事。');
  const late = harness.page.pickEvent({ detail: { value: '1' } });
  await harness.page.pickEvent({ detail: { value: '2' } });
  assert.equal(typeof releaseFirst, 'function');
  releaseFirst();
  await late;
  assert.equal(harness.page.data.eventId, eventB);
  assert.equal(harness.page.data.eventLabel, '合成乙');
  assert.equal(harness.page.data.events[harness.page.data.eventIndex].publicEventId, eventB);
  assert.equal(harness.page.data.matchId, '');
  assert.equal(harness.page.data.matchLabel, '请选择');
  assert.equal(harness.page.data.matches[1].publicMatchId, matchB);
  await harness.page.submit();
  assert.equal(harness.page.data.message, '请先选择比赛。');
  harness.page.pickMatch({ detail: { value: '0' } });
  assert.equal(harness.page.data.matchId, '');
  assert.equal(harness.page.data.matchLabel, '请选择');
  await harness.page.submit();
  assert.equal(harness.page.data.message, '请先选择比赛。');
  harness.page.pickMatch({ detail: { value: '1' } });
  assert.equal(harness.page.data.matchId, matchB);
  assert.equal(harness.page.data.matches[harness.page.data.matchIndex].publicMatchId, matchB);
  harness.page.setData({
    files: [
      {
        clientAssetId: id(5),
        path: '/tmp/synthetic.jpg',
        name: 'synthetic.jpg',
        kind: 'image',
        size: 128,
      },
    ],
  });
  await harness.page.submit();
  const posted = calls.find(
    (item) => item.path === '/v1/fan-media/assets' && item.method === 'POST',
  );
  assert.equal(posted.body.publicEventId, eventB);
  assert.equal(posted.body.publicMatchId, matchB);
  assert.equal(
    calls.some((item) => item.path === '/v1/fan-media/assets/' + id(4) + '/complete'),
    true,
  );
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
          publicMediaId: 'v'.repeat(43),
          title: '合成回放',
          kind: 'VIDEO',
          contentType: 'video/mp4',
          contentPath:
            '/v1/public/events/' +
            eventId +
            '/matches/' +
            doneId +
            '/media/' +
            'v'.repeat(43) +
            '/content',
        },
        {
          publicMediaId: 'photo',
          title: '合成照片',
          kind: 'IMAGE',
          contentType: 'image/jpeg',
          contentPath: '/published/photo',
        },
        {
          publicMediaId: 'link',
          title: '外部链接',
          kind: 'VIDEO',
          externalUrl: 'https://example.invalid/clip',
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
  assert.equal(rows.length, 3);
  assert.equal(rows[0].title, '合成回放');
  const playable = await highlights.videos({ request }, eventId, [
    {
      publicMatchId: doneId,
      home: { teamName: '合成丙' },
      away: { teamName: '合成丁' },
    },
  ]);
  assert.equal(playable.length, 1);
  assert.equal(playable[0].title, '合成回放');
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
  assert.equal(harness.page.data.liveBoard.replays.length, 1);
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
  assert.match(urls[2], /pages\/public-archive\/index/);
  assert.match(decodeURIComponent(urls[2]), new RegExp('event=' + second));
  assert.doesNotMatch(urls[2], /kind=PLAYER/);
  assert.doesNotMatch(urls[2], /tab=stats/);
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
  assert.equal(harness.page.data.mine[0].statusLabel, '未通过');
  const applySource = fs.readFileSync(
    path.join(__dirname, '../pages/roster-apply/index.wxml'),
    'utf8',
  );
  assert.match(applySource, /displayName}} · {{item\.statusLabel}}/);
  assert.doesNotMatch(applySource, /displayName}} · {{item\.status}}/);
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
      data: { page: 0, pageCount: 2, pngBase64: rosterSampleBase64 },
      meta: { requestId: 'download' },
    };
  });
  const files = installRosterFiles(album);
  album.page.onLoad({ orgId: id(1), teamId: id(2), eventId: id(3) });
  await album.page.render();
  assert.equal(album.page.data.token, 'export-token');
  assert.equal(album.page.data.png, undefined);
  assert.match(album.page.data.image, /^\/synthetic\/scb-roster-/);
  assert.equal(album.page.data.image.includes(id(2)), true);
  assertRealRoster(files.get(album.page.data.image));
  assertNoAlbumPayload(album.updates);
});

test('album paging stops before a missing page and at the last page', async () => {
  const calls = [];
  const album = page('pages/roster-album/index', async (url, method, body) => {
    calls.push({ url, method, body });
    if (String(url).endsWith('/roster-album')) {
      return { data: { token: 'export-token', pageCount: 2 }, meta: { requestId: 'album' } };
    }
    return {
      data: { page: body.page, pageCount: 2, pngBase64: rosterSampleBase64 },
      meta: { requestId: 'download' },
    };
  });
  const files = installRosterFiles(album);
  await album.page.next();
  await album.page.previous();
  assert.equal(calls.length, 0);
  album.page.onLoad({ orgId: id(1), teamId: id(2), eventId: id(3) });
  await album.page.render();
  album.page.setData({ pageCount: 1, page: 0 });
  await album.page.next();
  album.page.setData({ pageCount: 2, page: 0 });
  await album.page.next();
  assert.equal(album.page.data.page, 1);
  await album.page.next();
  assert.equal(album.page.data.page, 1);
  await album.page.previous();
  assert.equal(album.page.data.page, 0);
  await album.page.previous();
  const downloads = calls.filter((item) => String(item.url).includes('/roster-exports/download'));
  assert.deepEqual(
    downloads.map((item) => item.body.page),
    [0, 1, 0],
  );
  assert.equal(files.size, 1);
  assertRealRoster(files.get(album.page.data.image));
  assertNoAlbumPayload(album.updates);
  const root = path.resolve(__dirname, '..');
  for (const data of [
    { page: 0, pageCount: 0 },
    { page: 0, pageCount: 1 },
    { page: 1, pageCount: 2 },
  ]) {
    const preview = buildPreview({
      root,
      route: 'pages/roster-album/index',
      data,
      width: 390,
      height: 844,
    });
    assert.match(preview.phone, /下一页/);
    assert.match(preview.phone, /<button[^>]*>下一页<\/button>/);
    assert.match(preview.phone, /<button[^>]*disabled[^>]*>下一页<\/button>/);
  }
  const middle = buildPreview({
    root,
    route: 'pages/roster-album/index',
    data: { page: 0, pageCount: 2 },
    width: 390,
    height: 844,
  });
  assert.doesNotMatch(middle.phone, /<button[^>]*disabled[^>]*>下一页<\/button>/);
  const busyPage = buildPreview({
    root,
    route: 'pages/roster-album/index',
    data: { page: 0, pageCount: 2, busy: true, image: 'wxfile://usr/scb-roster.png' },
    width: 390,
    height: 844,
  });
  assert.match(busyPage.phone, /<button[^>]*disabled[^>]*>生成高清名册<\/button>/);
  assert.match(busyPage.phone, /<button[^>]*disabled[^>]*>下一页<\/button>/);
  assert.match(busyPage.phone, /<button[^>]*disabled[^>]*>保存当前页<\/button>/);
});

test('album downloads keep one real roster file and drop late responses', async () => {
  const calls = [];
  const waiting = [];
  const album = page('pages/roster-album/index', async (url, method, body) => {
    calls.push({ url: String(url), body });
    if (String(url).endsWith('/roster-album')) {
      return {
        data: { token: 'export-' + calls.length, pageCount: 2 },
        meta: { requestId: 'album' },
      };
    }
    return new Promise((resolve) => {
      waiting.push(() =>
        resolve({
          data: { page: body.page, pageCount: 2, pngBase64: rosterSampleBase64 },
          meta: { requestId: 'download' },
        }),
      );
    });
  });
  const files = installRosterFiles(album);
  const teamA = id(2);
  const teamB = id(8);
  album.page.onLoad({ orgId: id(1), teamId: teamA, eventId: id(3) });
  const first = album.page.render();
  await settle();
  assert.equal(album.page.data.busy, true);
  const started = calls.length;
  await album.page.render();
  await album.page.next();
  await album.page.previous();
  await album.page.save();
  assert.equal(calls.length, started);
  album.page.onLoad({ orgId: id(1), teamId: teamB, eventId: id(9) });
  waiting.shift()();
  await first;
  assert.equal(album.page.data.teamId, teamB);
  assert.equal(album.page.data.image, '');
  assert.equal(files.size, 0);
  assert.equal(album.page.data.busy, false);
  const second = album.page.render();
  await settle();
  waiting.shift()();
  await second;
  assert.equal(files.size, 1);
  assert.equal(album.page.data.image.includes(teamB), true);
  assert.equal(album.page.data.image.includes(teamA), false);
  assertRealRoster(files.get(album.page.data.image));
  const turning = album.page.next();
  await settle();
  const downloads = calls.filter((item) => item.url.includes('/roster-exports/download')).length;
  await album.page.next();
  await album.page.previous();
  await album.page.render();
  assert.equal(
    calls.filter((item) => item.url.includes('/roster-exports/download')).length,
    downloads,
  );
  waiting.shift()();
  await turning;
  assert.equal(album.page.data.page, 1);
  assert.equal(files.size, 1);
  assertRealRoster(files.get(album.page.data.image));
  const previous = album.page.data.image;
  const again = album.page.render();
  await settle();
  waiting.shift()();
  await again;
  assert.equal(files.has(previous), false);
  assert.equal(files.size, 1);
  assert.notEqual(album.page.data.image, previous);
  assert.equal(album.page.data.page, 0);
  assertRealRoster(files.get(album.page.data.image));
  const shown = album.page.data.image;
  album.page.onUnload();
  assert.equal(album.page.data.image, '');
  assert.equal(files.has(shown), false);
  assert.equal(files.size, 0);
  assertNoAlbumPayload(album.updates);
});

test('saving the real roster page uses the album and keeps the preview file', async () => {
  const album = page('pages/roster-album/index', async (url) => {
    if (String(url).endsWith('/roster-album')) {
      return { data: { token: 'export-token', pageCount: 1 }, meta: { requestId: 'album' } };
    }
    return {
      data: { page: 0, pageCount: 1, pngBase64: rosterSampleBase64 },
      meta: { requestId: 'download' },
    };
  });
  const files = installRosterFiles(album);
  const saved = [];
  const previews = [];
  let setting = {};
  let authorize = 'success';
  let opened = null;
  album.wx.getSetting = (options) => options.success({ authSetting: { ...setting } });
  album.wx.authorize = (options) => {
    if (authorize === 'success') {
      setting['scope.writePhotosAlbum'] = true;
      options.success();
    } else options.fail({ errMsg: 'authorize:fail auth deny' });
  };
  album.wx.showModal = (options) => options.success({ confirm: options._confirm === true });
  album.wx.openSetting = (options) => {
    opened = true;
    options.success({ authSetting: { 'scope.writePhotosAlbum': options._granted === true } });
  };
  album.wx.saveImageToPhotosAlbum = (options) => {
    saved.push(options.filePath);
    if (options._fail) options.fail({ errMsg: 'saveImageToPhotosAlbum:fail' });
    else options.success();
  };
  album.wx.previewImage = (options) => {
    previews.push(options.urls[0]);
    options.success?.();
  };
  album.page.onLoad({ orgId: id(1), teamId: id(2), eventId: id(3) });
  await album.page.save();
  assert.equal(saved.length, 0);
  await album.page.render();
  const image = album.page.data.image;
  assertRealRoster(files.get(image));
  album.page.preview();
  assert.deepEqual(previews, [image]);
  await album.page.save();
  assert.deepEqual(saved, [image]);
  assert.equal(album.page.data.notice, '已保存到系统相册。');
  assert.equal(album.page.data.image, image);
  assert.equal(files.has(image), true);

  setting = {};
  authorize = 'deny';
  saved.length = 0;
  await album.page.save();
  assert.equal(saved.length, 0);
  assert.equal(album.page.data.error, '没有获得相册权限，这一页还在预览里。');
  assert.equal(album.page.data.image, image);

  setting = { 'scope.writePhotosAlbum': false };
  album.wx.showModal = (options) => options.success({ confirm: false, cancel: true });
  await album.page.save();
  assert.equal(saved.length, 0);
  assert.equal(opened, null);
  assert.equal(album.page.data.error, '没有获得相册权限，这一页还在预览里。');

  album.wx.showModal = (options) => options.success({ confirm: true });
  album.wx.openSetting = (options) => {
    opened = 'denied';
    options.success({ authSetting: { 'scope.writePhotosAlbum': false } });
  };
  await album.page.save();
  assert.equal(opened, 'denied');
  assert.equal(saved.length, 0);
  assert.equal(album.page.data.image, image);

  album.wx.openSetting = (options) => {
    opened = 'granted';
    options.success({ authSetting: { 'scope.writePhotosAlbum': true } });
  };
  await album.page.save();
  assert.equal(opened, 'granted');
  assert.deepEqual(saved, [image]);
  assert.equal(album.page.data.notice, '已保存到系统相册。');

  album.wx.saveImageToPhotosAlbum = (options) => {
    saved.push('failed');
    options.fail({ errMsg: 'saveImageToPhotosAlbum:fail' });
  };
  setting = { 'scope.writePhotosAlbum': true };
  await album.page.save();
  assert.equal(album.page.data.error, '这一页没有保存成功，请重试。');
  assert.equal(album.page.data.notice, '');
  assert.equal(album.page.data.image, image);
  assertRealRoster(files.get(image));
  assertNoAlbumPayload(album.updates);
});

test('an old roster page cannot delete the file written by a new page', async () => {
  const files = new Map();
  const delayed = [];
  const paths = [];
  function shareFiles(harness, late) {
    harness.wx.env = { USER_DATA_PATH: '/synthetic' };
    harness.wx.getFileSystemManager = () => ({
      writeFile(options) {
        paths.push(options.filePath);
        const finish = () => {
          assert.equal(options.encoding, 'base64');
          files.set(options.filePath, Buffer.from(options.data, 'base64'));
          options.success?.();
        };
        if (late) delayed.push(finish);
        else finish();
      },
      unlink(options) {
        files.delete(options.filePath);
        options.success?.();
      },
    });
  }
  const request = async (url) => {
    if (String(url).endsWith('/roster-album')) {
      return { data: { token: 'export-token', pageCount: 1 }, meta: { requestId: 'album' } };
    }
    return {
      data: { page: 0, pageCount: 1, pngBase64: rosterSampleBase64 },
      meta: { requestId: 'download' },
    };
  };
  const older = page('pages/roster-album/index', request);
  const newer = page('pages/roster-album/index', request);
  assert.notEqual(older.page, newer.page);
  shareFiles(older, true);
  shareFiles(newer, false);
  const query = { orgId: id(1), teamId: id(2), eventId: id(3) };
  older.page.onLoad(query);
  const leaving = older.page.render();
  await settle();
  assert.equal(delayed.length, 1);
  older.page.onUnload();
  newer.page.onLoad(query);
  await newer.page.render();
  const kept = newer.page.data.image;
  assert.match(kept, /^\/synthetic\/scb-roster-[0-9a-f-]{36}-[0-9a-f-]{36}-[0-9a-f-]{36}\.png$/);
  assert.equal(paths.length, 2);
  assert.notEqual(paths[0], paths[1]);
  assert.equal(paths[1], kept);
  assertRealRoster(files.get(kept));
  delayed.shift()();
  await leaving;
  assert.equal(older.page.data.image, '');
  assert.equal(newer.page.data.image, kept);
  assert.equal(files.has(kept), true);
  assert.equal(files.has(paths[0]), false);
  assertRealRoster(files.get(kept));
  assertNoAlbumPayload(older.updates);
  assertNoAlbumPayload(newer.updates);
});

test('the workbench shows Chinese labels and keeps the server enums', () => {
  const root = path.resolve(__dirname, '..');
  const preview = buildPreview({
    root,
    route: 'pages/roster-workbench/index',
    data: {
      events: [{ id: id(3), name: '城市篮球邀请赛' }],
      eventIndex: 0,
      board: {
        role: 'CAPTAIN',
        foreignPlayers: 1,
        maxForeignPlayers: 3,
        invites: [],
        applications: [
          { id: id(4), display_name: '合成甲', status: 'PENDING', version: 1 },
          { id: id(5), display_name: '合成乙', status: 'APPROVED', version: 2 },
          { id: id(6), display_name: '合成丙', status: 'REJECTED', version: 3 },
          { id: id(7), display_name: '合成丁', status: 'WITHDRAWN', version: 4 },
        ],
        entries: [],
      },
    },
    width: 390,
    height: 1400,
  });
  assert.match(preview.phone, /身份 领队/);
  assert.match(preview.phone, /合成甲 · 待审核/);
  assert.match(preview.phone, /合成乙 · 已通过/);
  assert.match(preview.phone, /合成丙 · 未通过/);
  assert.match(preview.phone, /合成丁 · 已撤回/);
  assert.doesNotMatch(preview.phone, /身份 CAPTAIN/);
  assert.doesNotMatch(preview.phone, / · PENDING| · APPROVED| · REJECTED| · WITHDRAWN/);
  assert.equal(preview.data.board.role, 'CAPTAIN');
  assert.equal(preview.data.board.applications[0].status, 'PENDING');
});

test('a late roster board does not replace the later event', async () => {
  const first = id(21);
  const second = id(22);
  let release = null;
  const harness = page('pages/roster-workbench/index', async (url) => {
    if (url.endsWith('/events/' + first + '/roster')) {
      return new Promise((resolve) => {
        release = () =>
          resolve({
            data: { role: 'PLAYER', eventName: '上一届' },
            meta: { requestId: 'old' },
          });
      });
    }
    if (url.endsWith('/events/' + second + '/roster')) {
      return { data: { role: 'CAPTAIN', eventName: '本届' }, meta: { requestId: 'new' } };
    }
    throw new Error(url);
  });
  harness.page.onLoad({ orgId: id(3), teamId: id(4) });
  harness.page.setData({
    events: [
      { id: first, name: '上一届' },
      { id: second, name: '本届' },
    ],
    eventIndex: 0,
  });
  const late = harness.page.load();
  await Promise.resolve();
  harness.page.pickEvent({ detail: { value: '1' } });
  await harness.page.load();
  assert.equal(typeof release, 'function');
  release();
  await late;
  assert.equal(harness.page.data.board.eventName, '本届');
  assert.equal(harness.page.data.board.role, 'CAPTAIN');
});

test('reopening the original invite restores the caller application in Chinese', async () => {
  const applicationId = id(11);
  const harness = page('pages/roster-apply/index', async (url, method, body) => {
    assert.equal(url, '/v1/roster-invites/resolve');
    assert.equal(method, 'POST');
    assert.equal(api.pathAllowed(url, method), true);
    if (body.token === 'approved-token') {
      return {
        data: {
          teamName: '合成队',
          eventName: '合成本届',
          open: true,
          application: { id: applicationId, status: 'APPROVED', reviewReason: null },
        },
        meta: { requestId: 'approved' },
      };
    }
    if (body.token === 'withdrawn-token') {
      return {
        data: {
          teamName: '合成队',
          eventName: '合成本届',
          open: false,
          application: { id: applicationId, status: 'WITHDRAWN', reviewReason: null },
        },
        meta: { requestId: 'withdrawn' },
      };
    }
    return {
      data: {
        teamName: '合成队',
        eventName: '合成本届',
        open: false,
        application: {
          id: applicationId,
          status: 'REJECTED',
          reviewReason: '不是本队球员',
        },
      },
      meta: { requestId: 'rejected' },
    };
  });
  harness.page.onLoad({ token: 'original-token' });
  await harness.page.onShow();
  assert.equal(harness.page.data.applicationStatus, 'REJECTED');
  assert.equal(harness.page.data.statusLabel, '未通过');
  assert.equal(harness.page.data.reviewReason, '不是本队球员');
  assert.equal(harness.page.data.statusLabel.includes('REJECTED'), false);
  harness.page.setData({ token: 'approved-token' });
  await harness.page.resolve();
  assert.equal(harness.page.data.statusLabel, '已通过，可以填写本人资料');
  harness.page.openProfile();
  const opened = harness.wx.calls.find((item) => item.type === 'navigateTo');
  assert.match(opened.url, /roster-profile/);
  harness.page.setData({ token: 'withdrawn-token' });
  await harness.page.resolve();
  assert.equal(harness.page.data.statusLabel, '已撤回');
});

test('live reminder reads subscription settings and stays closed when WeChat is not enabled', async () => {
  const calls = [];
  function harnessFor(settings) {
    return loadPage({
      root: path.resolve(__dirname, '..'),
      route: 'pages/watch/index',
      wx: createWx(),
      modules: {
        '../../utils/api': {
          getClient: () => ({
            hasSession: () => true,
            request: async (url, method = 'GET') => {
              calls.push({ url, method });
              assert.equal(api.pathAllowed(url, method), true, url);
              assert.equal(url.includes('/follows'), false);
              return { data: settings, meta: { requestId: 'settings' } };
            },
          }),
        },
      },
    });
  }
  const closed = harnessFor({
    wechatEnabled: false,
    kinds: [{ kind: 'MATCH_STARTING', templateId: null }],
  });
  await closed.page.remind({ currentTarget: { dataset: { event: 'e'.repeat(43) } } });
  assert.match(closed.page.data.remindNote, /暂未开放/);
  assert.equal(
    calls.some((item) => item.url.includes('/follows')),
    false,
  );
  assert.equal(calls[0].url, '/v1/me/notifications/settings');
  calls.length = 0;
  const open = harnessFor({
    wechatEnabled: true,
    kinds: [{ kind: 'MATCH_STARTING', templateId: 'tmpl-synthetic' }],
  });
  await open.page.remind({ currentTarget: { dataset: { event: 'e'.repeat(43) } } });
  const destination = open.wx.calls.find((item) => item.type === 'navigateTo');
  assert.match(destination.url, /notification-settings/);
  assert.equal(
    calls.some((item) => item.url.includes('/follows')),
    false,
  );
});

test('an unsigned invite offers WeChat login and returns to the same invite', async () => {
  const token = 'invite-token-synthetic';
  let signedIn = false;
  const harness = page('pages/roster-apply/index', async () => {
    if (!signedIn) {
      const error = new Error('未登录');
      error.code = 'UNAUTHENTICATED';
      throw error;
    }
    return {
      data: {
        teamName: '合成队',
        eventName: '合成本届',
        open: true,
        application: { id: id(12), status: 'REJECTED', reviewReason: '不是本队球员' },
      },
      meta: { requestId: 'restore' },
    };
  });
  harness.page.onLoad({ token });
  await harness.page.onShow();
  assert.equal(harness.page.data.needsLogin, true);
  assert.equal(harness.page.data.summary, null);
  harness.page.wechatLogin();
  const opened = harness.wx.calls.find((item) => item.type === 'navigateTo');
  assert.match(opened.url, /\/pages\/account\/index\?/);
  const returned = decodeURIComponent(opened.url);
  assert.match(returned, /\/pages\/roster-apply\/index\?token=invite-token-synthetic/);
  signedIn = true;
  await harness.page.onShow();
  assert.equal(harness.page.data.needsLogin, false);
  assert.equal(harness.page.data.applicationStatus, 'REJECTED');
  assert.equal(harness.page.data.reviewReason, '不是本队球员');
  assert.equal(harness.page.data.statusLabel, '未通过');
});

test('approved and pending applications hide the form and only rejection shows the reason', () => {
  const source = fs.readFileSync(path.join(__dirname, '../pages/roster-apply/index.wxml'), 'utf8');
  assert.match(source, /applicationStatus!=='APPROVED' && applicationStatus!=='PENDING'/);
  assert.match(source, /applicationStatus==='REJECTED' && reviewReason/);
  assert.match(source, /item\.status==='REJECTED' && item\.reviewReason/);
  assert.doesNotMatch(source, /wx:if="\{\{reviewReason\}\}"/);
  assert.doesNotMatch(source, /wx:if="\{\{item\.reviewReason\}\}"/);
});

test('an event player board requests that event and keeps the cross-event board separate', async () => {
  const eventId = 'p'.repeat(43);
  const calls = [];
  const client = {
    requestPublic(path) {
      calls.push(path);
      assert.equal(api.pathAllowed(path, 'GET'), true, path);
      return Promise.resolve({
        data: {
          kind: 'PLAYER',
          entries: [],
          notice: path.includes('/player-rankings') ? '本届' : '跨届',
          asOf: '2026-12-14T00:00:00.000Z',
        },
        meta: { requestId: 'rank' },
      });
    },
    sessionRevision: () => 0,
    onSessionChange: () => () => {},
    viewerId: () => null,
  };
  const apiMock = { getClient: () => client, publicId: api.publicId };
  const harness = loadPage({
    root: path.resolve(__dirname, '..'),
    route: 'pages/public-archive/index',
    wx: createWx(),
    modules: {
      '../../utils/api': apiMock,
      [path.resolve(__dirname, '../utils/api.js')]: apiMock,
    },
  });
  harness.page.onLoad({ event: eventId });
  await harness.page.load();
  assert.equal(calls[0], '/v1/public/events/' + eventId + '/player-rankings');
  assert.equal(
    calls.some((path) => path.includes('/archives/rankings')),
    false,
  );
  assert.equal(harness.page.data.eventBoard, true);
  await harness.page.rankings();
  assert.equal(calls.at(-1), '/v1/public/archives/rankings?kind=PLAYER');
  assert.equal(harness.page.data.eventBoard, false);
  assert.equal(harness.page.data.notice, '跨届');
});

test('two event boards share and reopen their own rankings, and only the cross-event board switches teams', async () => {
  const eventA = 'a'.repeat(43);
  const eventB = 'b'.repeat(43);
  const names = { [eventA]: '合成甲组', [eventB]: '合成乙组' };
  const calls = [];
  function openBoard() {
    const client = {
      requestPublic(requestPath) {
        calls.push(requestPath);
        assert.equal(api.pathAllowed(requestPath, 'GET'), true, requestPath);
        const eventId = requestPath.includes('/player-rankings') ? requestPath.split('/')[4] : '';
        return Promise.resolve({
          data: {
            kind: requestPath.includes('kind=TEAM') ? 'TEAM' : 'PLAYER',
            eventName: names[eventId] || '',
            entries: [],
            notice: eventId ? '本届' + names[eventId] : '跨届',
            asOf: '2026-12-14T00:00:00.000Z',
          },
          meta: { requestId: 'rank' },
        });
      },
      sessionRevision: () => 0,
      onSessionChange: () => () => {},
      viewerId: () => null,
    };
    const apiMock = { getClient: () => client, publicId: api.publicId };
    return loadPage({
      root: path.resolve(__dirname, '..'),
      route: 'pages/public-archive/index',
      wx: createWx(),
      modules: {
        '../../utils/api': apiMock,
        [path.resolve(__dirname, '../utils/api.js')]: apiMock,
      },
    });
  }
  const { buildPreview } = require('./helpers/native-preview.cjs');
  const first = openBoard();
  first.page.onLoad({ event: eventA });
  await first.page.load();
  const shareA = first.page.onShareAppMessage();
  assert.equal(shareA.path, '/pages/public-archive/index?event=' + eventA);
  assert.equal(shareA.title, '合成甲组本届球员榜');
  assert.equal(shareA.path.includes(eventB), false);
  assert.equal(shareA.title.includes('跨届'), false);
  const eventHtml = buildPreview({
    root: path.resolve(__dirname, '..'),
    route: 'pages/public-archive/index',
    data: first.page.data,
  }).phone;
  assert.match(eventHtml, /查看公开跨届榜单/);
  assert.equal(eventHtml.includes('>球队<'), false);

  const reopened = openBoard();
  reopened.page.onLoad({ event: shareA.path.split('event=')[1] });
  await reopened.page.load();
  assert.equal(calls.at(-1), '/v1/public/events/' + eventA + '/player-rankings');
  assert.equal(reopened.page.onShareAppMessage().title, '合成甲组本届球员榜');
  assert.equal(
    calls.some((requestPath) => requestPath.includes(eventB)),
    false,
  );

  const second = openBoard();
  second.page.onLoad({ event: eventB });
  await second.page.load();
  const shareB = second.page.onShareAppMessage();
  assert.equal(shareB.path, '/pages/public-archive/index?event=' + eventB);
  assert.equal(shareB.title, '合成乙组本届球员榜');
  assert.equal(shareB.path.includes(eventA), false);
  const beforeCross = calls.length;
  await second.page.rankings();
  assert.equal(second.page.data.eventBoard, false);
  assert.equal(calls.at(-1), '/v1/public/archives/rankings?kind=PLAYER');
  const crossShare = second.page.onShareAppMessage();
  assert.equal(crossShare.path, '/pages/public-archive/index?kind=PLAYER');
  assert.equal(crossShare.title, '篮球公开跨届榜单');
  const crossHtml = buildPreview({
    root: path.resolve(__dirname, '..'),
    route: 'pages/public-archive/index',
    data: second.page.data,
  }).phone;
  assert.match(crossHtml, />球队</);
  await second.page.secondaryTab();
  assert.equal(calls.at(-1), '/v1/public/archives/rankings?kind=TEAM');
  assert.equal(second.page.onShareAppMessage().path, '/pages/public-archive/index?kind=TEAM');
  await second.page.kind({ currentTarget: { dataset: { kind: 'PLAYER' } } });
  assert.equal(calls.at(-1), '/v1/public/archives/rankings?kind=PLAYER');
  assert.equal(
    calls.slice(beforeCross).some((requestPath) => requestPath.includes('/player-rankings')),
    false,
  );
});
