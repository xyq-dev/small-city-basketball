const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const api = require('../utils/api');
const { loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const { capability, openData, status } = require('./helpers/mobile-fixture.cjs');

const root = path.resolve(__dirname, '..');
const route = 'pages/account/index';
const user = { id: '11111111-1111-4111-8111-111111111111', displayName: '合成球员' };
const render = (data, width = 390) => buildPreview({ root, route, data, width, height: 844 });
const tap = (dataset) => ({ currentTarget: { dataset } });

test('personal account separates submissions and upload, each opening its own page once', () => {
  const { page, wx } = loadPage({ root, route });
  page.setData({ user });
  const { phone } = render(page.data);
  const media = phone.slice(phone.indexOf('class="account-media"'));
  assert.match(
    media,
    /<button[^>]*data-page="fan-submissions"[^>]*>[\s\S]*?我的投稿[\s\S]*?<\/button>\s*<button[^>]*data-page="fan-upload"[^>]*>[\s\S]*?>上传</,
  );
  for (const key of ['fan-submissions', 'fan-upload']) page.go(tap({ page: key }));
  assert.deepEqual(
    wx.calls.map(({ type, url }) => [type, url]),
    [
      ['navigateTo', '/pages/fan-submissions/index'],
      ['navigateTo', '/pages/fan-upload/index'],
    ],
  );
});

test('more services locks the root scroll and navigation, keeps two exits and scopes workbench access', () => {
  const { page } = loadPage({ root, route });
  page.setData({ user });
  page.toggleMore();
  for (const width of [320, 390, 430]) {
    const { phone, components } = render(page.data, width);
    assert.match(phone, /class="account-scroll"[^>]*aria-hidden="true"[^>]*data-mini-scroll=""/);
    assert.equal(components.find((c) => c.tag === 'scb-nav').properties.disabled, true);
    const sheet = phone.slice(phone.indexOf('class="account-overlay"'));
    assert.match(sheet, /role="dialog"[^>]*aria-modal="true"/);
    assert.match(sheet, /class="account-sheet__body"[^>]*data-mini-scroll="y"/);
    assert.equal(sheet.match(/data-mini-bindtap="toggleMore"/g).length, 2);
    assert.equal(sheet.match(/class="account-quick-item"/g).length, 3);
    for (const key of ['participant-materials', 'messages', 'follows', 'governance'])
      assert.equal(sheet.split('data-page="' + key + '"').length, 2);
    assert.doesNotMatch(sheet, /我的工作台|机构管理|data-page="platform"/);
    const assigned = render(
      { ...page.data, roles: [{ key: user.id, text: '合成工作人员' }] },
      width,
    );
    assert.match(assigned.phone, /我的工作台[\s\S]*赛事工作台与直播[\s\S]*记分与赛果复核/);
    assert.doesNotMatch(assigned.phone, /机构管理|data-page="platform"/);
  }
  page.toggleMore();
  const closed = render(page.data);
  assert.doesNotMatch(closed.phone, /class="account-overlay"/);
  assert.match(closed.phone, /class="account-scroll"[^>]*data-mini-scroll="y"/);
  assert.equal(closed.components.find((c) => c.tag === 'scb-nav').properties.disabled, false);
});

test('more services closes on hide or security and never opens in blocked states', () => {
  const { page, wx } = loadPage({ root, route });
  for (const state of [
    { user: null },
    { user, busy: true },
    { user, loading: true },
    { user, securityOpen: true },
  ]) {
    page.setData({ busy: false, loading: false, ...state });
    page.toggleMore();
    assert.equal(page.data.navigationMoreOpen, false);
  }
  page.setData({ securityOpen: false });
  page.uiPreview = true;
  page.toggleMore();
  assert.equal(page.data.navigationMoreOpen, false);
  page.uiPreview = false;
  page.toggleMore();
  page.showSecurity();
  assert.equal(page.data.navigationMoreOpen, false);
  page.closeSecurity();
  page.toggleMore();
  assert.equal(page.data.navigationMoreOpen, true);
  page.onHide();
  assert.equal(page.data.navigationMoreOpen, false);
  assert.equal(wx.calls.length, 0);
});

test('profile uses a Unicode initial without extra requests and clears it after invalid sessions', async () => {
  const requests = [];
  let displayName = '  🏀合成球员  ';
  const client = {
    hasSession: () => true,
    viewerId: () => user.id,
    request: async (url) => {
      requests.push(url);
      if (url === '/v1/auth/session')
        return { data: { user: { ...user, displayName }, organizations: [], teamContexts: [] } };
      return { data: url.endsWith('/status') ? status() : capability };
    },
  };
  const { page } = loadPage({
    root,
    route,
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  await page.load();
  assert.equal(page.data.user.displayName, '🏀合成球员');
  assert.match(render(page.data).phone, /class="account-profile__initial"[^>]*>🏀</);
  assert.deepEqual(requests, [
    '/v1/auth/mobile/capabilities',
    '/v1/auth/session',
    '/v1/auth/mobile/status',
  ]);
  displayName = '  ';
  await page.load();
  assert.equal(page.data.profileInitial, '我');
  assert.match(render(page.data).phone, />未填写显示名称</);
  page.toggleMore();
  displayName = undefined;
  await page.load();
  assert.equal(page.data.user, null);
  assert.equal(page.data.profileInitial, '');
  assert.equal(page.data.navigationMoreOpen, false);
});

test('guest consent only enables providers that are actually available', () => {
  for (const wechatAvailable of [true, false]) {
    const { page, wx } = loadPage({ root, route });
    page.setData({ ...openData, wechatAvailable, phoneAvailable: !wechatAvailable });
    page.openLogin();
    for (const doc of ['terms', 'privacy']) {
      page.openAgreement(tap({ doc }));
      page.closeAgreement();
    }
    for (const consent of [false, true]) {
      if (consent) page.markTerms({ detail: { value: ['yes'] } });
      const { phone } = render(page.data);
      for (const [handler, available] of [
        ['wechatLogin', wechatAvailable],
        ['openPhone', !wechatAvailable],
      ]) {
        const tag = phone.match(
          new RegExp('<button[^>]*data-mini-bindtap="' + handler + '"[^>]*>'),
        )?.[0];
        assert.equal(!!tag, available);
        if (available) assert.equal(tag.includes('disabled'), !consent);
      }
    }
    assert.equal(wx.calls.length, 0);
  }
});

test('guest team square opens public team rankings without entering authenticated archive management', () => {
  const { page, wx } = loadPage({ root, route });
  const guest = render({ user: null, ...openData }).phone;
  assert.match(guest, /data-page="public-archive"[^>]*>[\s\S]*?球队广场/);
  assert.doesNotMatch(guest, /data-page="public-archives"/);
  page.go(tap({ page: 'public-archive' }));
  assert.deepEqual(
    wx.calls.map((call) => call.url),
    ['/pages/public-archive/index?kind=TEAM'],
  );
  assert.match(
    render({ user, navigationMoreOpen: true, serviceGroup: 'permissions' }).phone,
    /data-page="public-archives"/,
  );
});

test('account service groups stay collapsed on entry and never expose unscoped management', () => {
  const { page } = loadPage({ root, route });
  page.setData({ user });
  const toggle = (group) => page.toggleServiceGroup(tap({ group }));
  toggle('history');
  assert.equal(page.data.serviceGroup, '');
  page.toggleMore();
  const more = () => render(page.data).phone;
  assert.doesNotMatch(
    more(),
    /data-page="(?:platform|teams|insurance|sponsor-commerce|guardian|training|dispatch|matching|planned)"/,
  );
  toggle('history');
  assert.match(more(), /data-page="trade-order"[\s\S]*data-page="insurance"/);
  toggle('permissions');
  assert.doesNotMatch(more(), /data-page="trade-order"/);
  assert.match(more(), /data-page="city-operations"[\s\S]*data-page="guardian"/);
  assert.doesNotMatch(more(), /data-page="platform"|data-org=/);
  toggle('permissions');
  assert.equal(page.data.serviceGroup, '');
  toggle('unregistered');
  assert.equal(page.data.serviceGroup, '');
  toggle('history');
  page.toggleMore();
  page.toggleMore();
  assert.equal(page.data.serviceGroup, '');
  page.setData({ teamCount: 1, platformOperator: true });
  assert.match(more(), /data-page="teams"[\s\S]*data-page="platform"/);
  assert.doesNotMatch(more(), /机构管理|data-org="/);
});

test('wechat-only security preserves existing bindings and hides unavailable changes', () => {
  const settings = (mobileStatus) =>
    render({ user, ...openData, phoneAvailable: false, securityOpen: true, mobileStatus }).phone;
  const wechat = settings(status(true, false)).split('<body').at(-1);
  assert.match(wechat, /微信登录[\s\S]*已绑定[\s\S]*账号注销[\s\S]*退出登录/);
  assert.doesNotMatch(wechat, /手机号登录|绑定手机号|data-action="UNBIND/);
  const both = settings(status(true, true)).split('<body').at(-1);
  assert.match(both, /手机号登录[\s\S]*138\*\*\*\*0000/);
  assert.doesNotMatch(both, /data-action="(?:UNBIND|BIND)_/);
});

test('personal team list can reach formal teams and event applications retain their own route', () => {
  const { page, wx } = loadPage({ root, route });
  page.setData({ user });
  for (const key of ['club-list', 'roster-profile', 'roster-apply', 'roster-progress'])
    page.go(tap({ page: key }));
  assert.deepEqual(
    wx.calls.map((c) => c.url),
    [
      '/pages/club/list',
      '/pages/roster-profile/index',
      '/pages/roster-apply/index',
      '/pages/roster-progress/index',
    ],
  );
  const clubs = loadPage({ root, route: 'pages/club/list' });
  clubs.page.setData({ ready: true });
  assert.match(
    buildPreview({ root, route: 'pages/club/list', data: clubs.page.data }).phone,
    /data-mini-bindtap="official"/,
  );
});
