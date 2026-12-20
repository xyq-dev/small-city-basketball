const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const api = require('../utils/api');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const { capability, status, attempt } = require('./helpers/mobile-fixture.cjs');
const root = path.resolve(__dirname, '..');
const actor = '11111111-1111-4111-8111-111111111111';
const teamId = '22222222-2222-4222-8222-222222222222';
const jpeg = 'data:image/jpeg;base64,/9j/AA==';
const access = '/v1/me/display-profile';
const member = { id: actor, displayName: '篮球爱好者' };
const session = { user: member, organizations: [], teamContexts: [] };
const club = {
  id: teamId,
  name: '合成黄坡队',
  tone: 'navy',
  role: 'CAPTAIN',
  memberCount: 3,
  pendingCount: 1,
  captainName: '队长',
  region: '',
  version: 1,
  official: null,
};
const profile = { nickname: '合成昵称', avatar: jpeg, version: 3 };
const tap = (action) => ({ currentTarget: { dataset: { action } } });
const form = (nickname) => ({ detail: { value: { nickname } } });
const choose = { detail: { avatarUrl: 'wxfile://tmp/synthetic' } };

function setup(page = 'account', options = {}) {
  const calls = [],
    listeners = new Set();
  const wx = createWx();
  wx.login = ({ success }) => success({ code: 'fixture-code' });
  let current = options.guest ? null : actor,
    rev = 0;
  const change = (id) => {
    current = id;
    rev++;
    for (const fn of listeners) fn();
  };
  const client = {
    viewerId: () => current,
    sessionRevision: () => rev,
    hasSession: () => !!current,
    onSessionChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async request(url, method = 'GET', body) {
      calls.push({ url, method, body: structuredClone(body) });
      if (url === '/v1/auth/mobile/capabilities') return { data: capability };
      if (url === '/v1/auth/mobile/challenges') return { data: attempt() };
      if (url === '/v1/auth/mobile/verify') {
        change(actor);
        return { data: { session } };
      }
      if (url === '/v1/auth/mobile/status') return { data: status(true, false) };
      if (url === '/v1/auth/session') return { data: session };
      if (url === '/v1/me/clubs') return { data: { clubs: [club], applications: [] } };
      if (url === access)
        return { data: options.display ? await options.display(method, body) : profile };
      throw Error('unexpected request ' + url);
    },
  };
  const h = loadPage({
    root,
    route: 'pages/' + page + '/index',
    wx,
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  h.page.onLoad?.(options.query);
  return { ...h, requests: calls, change };
}
test('both team launchers stay ahead of formal controls even with no organization or captain role', () => {
  for (const name of ['account', 'teams']) {
    const { page, wx } = setup(name);
    page.setData({ user: member });
    for (const width of [320, 390, 430]) {
      const { phone } = buildPreview({ root, route: page.route, width, data: page.data });
      const hero = phone.slice(phone.indexOf('class="entry-hero"')).split('扫码入队')[0];
      assert.match(
        hero,
        /data-action="create"[^>]*data-mini-bindtap="clubEntry"[^>]*>[\s\S]*?>创建球队</,
      );
      assert.match(hero, /data-action="scan"/);
      assert.doesNotMatch(hero, /机构|disabled/);
      if (name === 'account')
        assert.match(phone, /data-page="club-list"[^>]*aria-label="我的入队申请"/);
      else assert.match(phone, /我的自由球队[\s\S]*机构球队与赛事/);
    }
    page.clubEntry(tap('create'));
    assert.equal(wx.calls.at(-1).url, '/pages/club/form');
    wx.scanCode = ({ success }) => success({ path: 'pages/club/join?scene=' + 'A'.repeat(22) });
    page.clubEntry(tap('scan'));
    assert.equal(wx.calls.at(-1).url, '/pages/club/join?scene=' + 'A'.repeat(22));
    page.setData({ busy: true });
    page.clubEntry(tap('create'));
    assert.equal(wx.calls.length, 2);
  }
});
test('login restores optional saved display data without another native prompt or profile write', async () => {
  const h = setup('account', { guest: true });
  h.page.onShow();
  await h.flush();
  await h.page.wechatLogin();
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 0);
  h.page.markTerms({ detail: { value: ['yes'] } });
  await h.page.wechatLogin();
  await h.flush();
  assert.equal(h.page.data.user.id, actor);
  assert.equal(h.page.data.profileNickname, profile.nickname);
  assert.equal(h.page.data.profileAvatar, jpeg);
  assert.deepEqual(
    h.requests.filter((r) => r.method === 'POST').map((r) => r.url),
    ['/v1/auth/mobile/challenges', '/v1/auth/mobile/verify'],
  );
  assert.equal(h.page.data.firstClub.name, club.name);
  assert.equal(h.page.data.firstClub.shortName, '黄坡');
  h.page.clubEntry(tap('review'));
  assert.equal(h.wx.calls.at(-1).url, '/pages/club/review?id=' + teamId);
  h.page.go({ currentTarget: { dataset: { page: 'display-profile' } } });
  assert.equal(h.wx.calls.at(-1).url, '/pages/display-profile/index');
  h.change(null);
  assert.equal(h.page.data.user, null);
  assert.equal(h.page.data.firstClub, null);
  assert.equal(h.page.data.profileAvatar, '');
  assert.equal(h.page.data.termsRead, false);
  assert.equal(h.wx.storage.size, 0);
});
test('a missing profile uses the basketball default and a late optional read never leaks to a new viewer', async () => {
  const first = setup('account', { display: () => ({ nickname: null, avatar: null, version: 0 }) });
  first.page.onShow();
  await first.flush();
  assert.equal(first.page.data.user.displayName, '篮球爱好者');
  const { phone } = buildPreview({ root, route: first.page.route, data: first.page.data });
  assert.match(phone, /class="account-profile"[\s\S]*class="entry-ball"/);
  let release;
  const h = setup('account', {
    display: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.loading, false);
  h.change(teamId);
  release(profile);
  await h.flush();
  assert.equal(h.page.data.profileNickname, '');
  assert.equal(h.page.data.profileAvatar, '');
});
test('only a bare, allowed club join route resumes; no invite credential travels through login', async () => {
  const join = '/pages/club/join';
  const h = setup('account', { guest: true, query: { returnTo: encodeURIComponent(join) } });
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.joiningClub, true);
  h.page.markTerms({ detail: { value: ['yes'] } });
  await h.page.wechatLogin();
  await h.flush();
  assert.equal(h.wx.calls.at(-1).url, join);
  assert.ok(!h.requests.some((r) => r.url === access || r.url.includes('apply')));
  for (const target of [
    join + '?scene=private',
    'https://example.org',
    encodeURIComponent(join),
    join + '%',
  ]) {
    const denied = setup('account', { query: { returnTo: encodeURIComponent(target) } });
    assert.equal(denied.page.returnTo, '');
  }
});
test('profile saves at the read revision, bounds Unicode and omits unchanged avatar', async () => {
  const h = setup('display-profile');
  await h.page.onShow();
  await h.page.save(form('🏀'.repeat(17)));
  assert.match(h.page.data.error, /16/);
  await h.page.save(form(' 🏀 '));
  const writes = h.requests.filter((r) => r.method === 'POST');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].body, { nickname: '🏀', version: 3 });
  assert.equal(h.wx.calls.at(-1).type, 'navigateBack');
  assert.equal(h.wx.storage.size, 0);
});
test('avatar selection stays local until submitted, removal is explicit and invalid bytes do not replace the saved file', async () => {
  const h = setup('display-profile');
  await h.page.onShow();
  let bytes = 'bad';
  h.wx.getFileSystemManager = () => ({
    stat: ({ success }) => success({ stats: { size: bytes.length } }),
    readFile: ({ success }) => success({ data: bytes }),
  });
  await h.page.chooseAvatar({ detail: {} });
  await h.page.chooseAvatar(choose);
  assert.equal(h.page.data.avatar, jpeg);
  assert.equal(h.page.data.avatarChanged, false);
  bytes = 'iVBORw0KGgo=';
  await h.page.chooseAvatar(choose);
  assert.equal(h.requests.length, 2);
  await h.page.save(form('合成'));
  assert.deepEqual(h.requests.at(-1).body, {
    nickname: '合成',
    avatar: 'data:image/png;base64,' + bytes,
    version: 3,
  });
  const clear = setup('display-profile');
  await clear.page.onShow();
  clear.page.clearAvatar();
  await clear.page.save(form(''));
  assert.deepEqual(clear.requests.at(-1).body, { nickname: null, avatar: null, version: 3 });
});
test('a changed actor before avatar read completion clears private fields and cancels submit', async () => {
  const h = setup('display-profile');
  await h.page.onShow();
  let release;
  h.wx.getFileSystemManager = () => ({
    stat: ({ success }) => success({ stats: { size: 10 } }),
    readFile: ({ success }) => {
      release = success;
    },
  });
  const pending = h.page.chooseAvatar(choose);
  await h.flush();
  h.change(teamId);
  release({ data: '/9j/AA==' });
  await pending;
  await h.page.save(form('合成'));
  assert.equal(h.page.data.nickname, '');
  assert.equal(h.page.data.avatar, '');
  assert.equal(h.page.data.loaded, false);
  assert.ok(!h.requests.some((r) => r.method === 'POST'));
});
test('a conflicting revision requires a new read and never retries automatically', async () => {
  const h = setup('display-profile', {
    display: (method) => {
      if (method === 'POST') throw Object.assign(Error('stale'), { status: 409 });
      return profile;
    },
  });
  await h.page.onShow();
  await h.page.save(form('一'));
  await h.page.save(form('二'));
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1);
  assert.equal(h.page.data.conflict, true);
  assert.equal(h.wx.calls.length, 0);
});
