const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const api = require('../utils/api');
const { loadPage, loadComponent } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const { openData } = require('./helpers/mobile-fixture.cjs');

const root = path.resolve(__dirname, '..');
const route = 'pages/account/index';
const tap = (dataset) => ({ currentTarget: { dataset } });
const consent = { detail: { value: ['yes'] } };
function render(page) {
  const { phone, assets } = buildPreview({ root, route, data: page.data });
  return { phone: phone.slice(phone.indexOf('<body')).replace(/src="data:[^"]+"/g, ''), assets };
}

test('MINEUI02 shows the guest profile before login and never reads private values into it', () => {
  const { page, wx } = loadPage({ root, route });
  page.onLoad();
  page.setData({ ...openData, profileNickname: '上一个账号', clubCount: 783 });
  const guest = render(page);
  assert.match(guest.phone, /授权登录[\s\S]*我的篮球[\s\S]*家乡的主场[\s\S]*近期赛程/);
  assert.equal((guest.phone.match(/>--</g) || []).length, 4);
  assert.doesNotMatch(guest.phone, /上一个账号|>783<|微信一键登录|手机号登录/);
  assert.match(guest.phone, /data-mini-bindtap="openUpcoming"/);
  for (const doc of ['terms', 'privacy']) {
    assert.match(guest.phone, new RegExp('data-doc="' + doc + '"'));
    page.openAgreement(tap({ doc }));
    assert.equal(page.data.agreement, doc);
    page.loginBack();
    assert.equal(page.data.agreement, '');
    assert.equal(page.data.loginOpen, false);
    assert.equal(page.data.termsRead, false);
  }
  page.openLogin();
  const login = render(page);
  assert.match(login.phone, /微信一键登录[\s\S]*手机号登录[\s\S]*暂不登录/);
  assert.doesNotMatch(login.phone, /更多服务|我的篮球/);
  for (const screen of [guest, login])
    assert.ok(screen.assets.some((asset) => /brand[\\/]logo-city\.png$/.test(asset.path)));
  assert.equal(wx.calls.length, 0);
});

test('MINEUI02 header handles back inside login but retains native back on other pages', () => {
  const { components } = buildPreview({ root, route, data: { ...openData, loginOpen: true } });
  const header = components.find((component) => component.tag === 'scb-header');
  assert.equal(header.properties.back, true);
  const local = loadComponent({ root, route: header.path, properties: header.properties });
  const events = [];
  local.instance.triggerEvent = (name) => events.push(name);
  local.instance.goBack();
  local.instance.properties.disabled = true;
  local.instance.goBack();
  assert.deepEqual(events, ['back']);
  assert.equal(local.wx.calls.length, 0);
  const native = loadComponent({ root, route: header.path });
  native.instance.goBack();
  assert.equal(native.wx.calls[0].type, 'navigateBack');
});

test('MINEUI02 only resumes a permitted personal shortcut, and cancellation clears that intent', () => {
  const { page, wx } = loadPage({ root, route });
  page.onLoad();
  page.setData(openData);
  const { phone } = render(page);
  for (const [target, url] of [
    ['club-list', '/pages/club/list'],
    ['roster-progress', '/pages/roster-progress/index'],
    ['bookings', '/pages/bookings/index?view=sent'],
    ['fan-submissions', '/pages/fan-submissions/index'],
  ]) {
    assert.match(phone, new RegExp('data-target="' + target + '"'));
    page.openLogin(tap({ target }));
    page.openLogin(tap({ target: 'bookings' }));
    assert.equal(page.returnTo, url);
    assert.equal(page.data.loginOpen, true);
    assert.equal(page.data.hasReturn, true);
    page.closeLogin();
    assert.equal(page.data.hasReturn, false);
    assert.equal(page.returnTo, '');
  }
  for (const target of ['platform', 'https://example.org', 'constructor']) {
    page.openLogin(tap({ target }));
    assert.equal(page.returnTo, '');
    page.closeLogin();
  }
  assert.equal(wx.calls.length, 0);
});

test('MINEUI02 back unwinds policy and phone views, then discards credentials and invitation', () => {
  const { page, wx } = loadPage({ root, route });
  page.onLoad({ returnTo: encodeURIComponent('/pages/club/join') });
  page.setData(openData);
  page.markTerms(consent);
  page.openPhone();
  page.input({ ...tap({ field: 'phoneNumber' }), detail: { value: '13800000000' } });
  page.input({ ...tap({ field: 'smsCode' }), detail: { value: '123456' } });
  page.openAgreement(tap({ doc: 'terms' }));
  page.loginBack();
  assert.equal(page.data.phoneOpen, true);
  assert.equal(page.data.agreement, '');
  page.loginBack();
  assert.equal(page.data.phoneOpen, false);
  assert.equal(page.data.loginOpen, true);
  assert.equal(page.data.phoneNumber, '');
  assert.equal(page.data.smsCode, '');
  assert.equal(page.data.termsRead, true);
  page.loginNicknameChanged({ detail: { value: '本地草稿' } });
  page.setData({ loginAvatar: 'wxfile://synthetic' });
  page.loginBack();
  assert.equal(page.data.loginOpen, false);
  assert.equal(page.returnTo, '');
  assert.equal(page.data.joiningClub, false);
  page.openLogin();
  assert.equal(page.data.termsRead, false);
  for (const key of ['loginAvatar', 'loginNickname', 'acceptedDigest'])
    assert.equal(page.data[key], '');
  assert.equal(wx.calls.length, 0);
});

test('MINEUI02 a pending login locks navigation without clearing the active consent', () => {
  const { page, wx } = loadPage({ root, route });
  page.setData(openData);
  page.openLogin();
  page.markTerms(consent);
  for (const lock of ['busy', 'commandBusy']) {
    page.setData({ busy: lock === 'busy' });
    page.commandBusy = lock === 'commandBusy';
    page.loginBack();
    page.closeLogin();
    assert.equal(page.data.loginOpen, true);
    assert.equal(page.data.acceptedDigest, openData.policy.digest);
  }
  assert.equal(wx.calls.length, 0);
});

test('MINEUI02 public matches and live shortcuts use the existing guest destinations', () => {
  for (const [key, url] of [
    ['watch', '/pages/watch/index'],
    ['live', '/pages/watch/index?mode=live'],
  ]) {
    const { page, wx } = loadPage({ root, route });
    page.go(tap({ page: key }));
    assert.deepEqual(
      wx.calls.map((c) => [c.type, c.url]),
      [['redirectTo', url]],
    );
  }
});

test('MINEUI02 schedule checks the local public directory and falls back to events', async () => {
  const publicEventId = 'A'.repeat(43);
  for (const result of ['UPCOMING', 'empty', 'error']) {
    const requests = [];
    const client = {
      async requestPublic(url) {
        requests.push(url);
        if (result === 'error') throw Error('offline');
        if (result !== 'UPCOMING' || !url.includes('status=UPCOMING')) return { data: [] };
        return {
          data: [
            {
              publicEventId,
              name: '测试赛事',
              startDate: '2026-12-27',
              endDate: '2026-12-27',
              venueName: null,
              displayCity: '高州',
              purpose: 'LIVE',
              status: 'SCHEDULED',
            },
          ],
        };
      },
    };
    const { page, wx } = loadPage({
      root,
      route,
      modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
    });
    wx.storage.set('scb.browseCity.v1', { version: 1, selected: '高州', chosen: true });
    await page.openUpcoming();
    assert.deepEqual(
      requests.map((url) => new URLSearchParams(url.split('?')[1]).get('status')),
      result === 'error' ? ['LIVE'] : ['LIVE', 'UPCOMING'],
    );
    for (const url of requests) assert.ok(url.includes('city=' + encodeURIComponent('高州')));
    assert.deepEqual(
      wx.calls.filter((c) => c.url).map((c) => c.url),
      [
        result === 'UPCOMING'
          ? '/pages/event/index?event=' + publicEventId + '&tab=schedule'
          : '/pages/watch/index',
      ],
    );
  }
});

test('MINEUI02 repeated schedule taps share a lookup and a late reply cannot replace login', async () => {
  let hits = 0;
  const pending = Promise.withResolvers();
  const client = {
    requestPublic() {
      hits++;
      return pending.promise;
    },
  };
  const { page, wx } = loadPage({
    root,
    route,
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  page.setData(openData);
  const first = page.openUpcoming();
  const second = page.openUpcoming();
  page.openLogin();
  pending.resolve({ data: [] });
  await Promise.all([first, second]);
  assert.equal(hits, 1);
  assert.equal(page.data.loginOpen, true);
  assert.equal(page.data.schedulePending, false);
  assert.ok(!wx.calls.some((call) => call.url));
});

test('MINEUI02 rechecking login capability invalidates pending schedule navigation', async () => {
  const pending = Promise.withResolvers();
  const client = {
    requestPublic: () => pending.promise,
    request: async () => ({ data: require('./helpers/mobile-fixture.cjs').capability }),
    hasSession: () => false,
  };
  const { page, wx, flush } = loadPage({
    root,
    route,
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  page.setData({ capabilityState: 'unknown' });
  const lookup = page.openUpcoming();
  page.retryMobile();
  await flush();
  assert.equal(page.data.capabilityState, 'open');
  assert.equal(page.data.schedulePending, false);
  pending.resolve({ data: [] });
  await lookup;
  assert.ok(!wx.calls.some((call) => call.url));
});
