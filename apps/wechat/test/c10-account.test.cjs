const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../utils/api');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const {
  policy,
  capability,
  openData,
  consentData,
  status,
  attempt,
} = require('./helpers/mobile-fixture.cjs');
const root = path.resolve(__dirname, '..');
const user = { id: '11111111-1111-4111-8111-111111111111', displayName: '合成参与者', email: null };
const rootApi = '/v1/auth/mobile';
const render = (data) => buildPreview({ root, route: 'pages/account/index', data });

test('signed-out V6 offers only two login methods, two independent policy links and four-tab guest navigation', () => {
  const guest = render({ user: null, ...openData });
  assert.equal(guest.components.find((c) => c.tag === 'scb-nav').properties.active, 'Account');
  const result = render({ user: null, ...openData, loginOpen: true });
  assert.equal(
    result.components.some((c) => c.tag === 'scb-nav'),
    false,
  );
  assert.doesNotMatch(result.phone, /class="action-bar"|邮箱登录|找回账号|data-field="password"/);
  assert.match(result.phone, /data-mini-bindtap="wechatLogin"[^>]*disabled/);
  assert.match(result.phone, /data-mini-bindtap="openPhone"[^>]*disabled/);
  assert.match(result.phone, /《用户服务协议》[\s\S]*《隐私政策》/);
  const phone = render({ ...consentData, loginOpen: true, phoneOpen: true });
  assert.match(phone.phone, /获取验证码/);
  assert.match(phone.phone, /验证并登录/);
  const signedIn = render({ user, navigationMoreOpen: true });
  assert.equal(signedIn.components.find((c) => c.tag === 'scb-nav').properties.active, 'Account');
  assert.match(signedIn.phone, />球队管理<[\s\S]*>账号与隐私</);
});
test('security view switching cannot bypass an in-flight account action', () => {
  const h = loadPage({ root, route: 'pages/account/index' });
  h.page.setData({ user, message: '合成待核对信息' });
  h.page.showSecurity();
  assert.equal(h.page.data.securityOpen, true);
  h.page.closeSecurity();
  assert.equal(h.page.data.securityOpen, false);
  for (const guard of ['busy', 'commandBusy']) {
    h.page.data.busy = guard === 'busy';
    h.page.commandBusy = guard === 'commandBusy';
    h.page.showSecurity();
    assert.equal(h.page.data.securityOpen, false);
    h.page.data.securityOpen = true;
    h.page.closeSecurity();
    assert.equal(h.page.data.securityOpen, true);
    h.page.data.securityOpen = false;
  }
  assert.equal(h.page.data.message, '合成待核对信息');
  assert.equal(
    h.wx.calls.some((c) => c.type === 'request'),
    false,
  );
});
test('unpublished policy or revoked registration capability fail closed without a third login option', async () => {
  const h = loadPage({ root, route: 'pages/account/index' });
  h.page.setData({
    loginOpen: true,
    capabilityState: 'closed',
    policy: null,
    wechatAvailable: false,
    phoneAvailable: false,
  });
  h.page.markTerms({ detail: { value: ['yes'] } });
  assert.equal(h.page.data.termsRead, false);
  h.page.wechatLogin();
  h.page.openPhone();
  h.page.sendSms();
  await h.flush();
  assert.equal(
    h.wx.calls.some((c) => c.type === 'request'),
    false,
  );
  assert.match(render(h.page.data).phone, /注册协议暂未发布/);
  assert.doesNotMatch(render(h.page.data).phone, /邮箱登录|找回账号/);
  assert.match(
    render({ ...consentData, loginOpen: true, canRegister: false }).phone,
    /新用户注册仅在正式协议通过并开放后可用/,
  );
});
test('blank phone stays local and independent policy reads do not grant consent; unknown capability stays unknown', async () => {
  const urls = [];
  const client = {
    hasSession: () => false,
    request: async (url) => {
      urls.push(url);
      throw new Error('network');
    },
  };
  const h = loadPage({
    root,
    route: 'pages/account/index',
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  h.page.setData({ ...openData, loginOpen: true, phoneOpen: true });
  for (const doc of ['terms', 'privacy']) {
    h.page.openAgreement({ currentTarget: { dataset: { doc } } });
    assert.equal(h.page.data.termsRead, false);
    assert.equal(h.page.data.agreement, doc);
    assert.match(render(h.page.data).phone, /合成测试主体/);
    h.page.closeAgreement();
  }
  h.page.sendSms();
  await h.flush();
  assert.deepEqual(urls, []);
  await h.page.load();
  assert.equal(h.page.data.capabilityState, 'unknown');
  assert.match(render(h.page.data).phone, /暂时无法核对登录能力/);
});
test('failed or gated WeChat authentication never fabricates a session and keeps both choices', async () => {
  for (const code of ['REGISTRATION_DISABLED', 'WECHAT_UNAVAILABLE']) {
    const calls = [];
    const wx = createWx();
    wx.login = (o) => o.success({ code: 'synthetic-code' });
    const client = {
      hasSession: () => false,
      sessionRevision: () => 1,
      viewerId: () => null,
      request: async (url, method, data) => {
        calls.push({ url, method, data });
        if (url === rootApi + '/challenges') return { data: attempt() };
        if (url === rootApi + '/verify') throw Object.assign(new Error('合成认证失败'), { code });
        return { data: capability };
      },
    };
    const h = loadPage({
      root,
      route: 'pages/account/index',
      wx,
      modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
    });
    h.page.setData({ ...consentData, loginOpen: true });
    await h.page.wechatLogin();
    assert.equal(h.page.data.user, null);
    assert.equal(h.page.data.loginNotice, 'failed');
    assert.equal(calls[0].data.agreement.digest, policy.digest);
    assert.equal(calls[1].data.code, 'synthetic-code');
    assert.match(render(h.page.data).phone, /本次登录尚未完成/);
    assert.doesNotMatch(render(h.page.data).phone, /邮箱登录/);
  }
});
test('phone OTP clears changed number attempts, enforces checked policy, and accepts a true session only', async () => {
  let viewer = null;
  let revision = 0;
  const calls = [];
  const client = {
    hasSession: () => !!viewer,
    viewerId: () => viewer,
    sessionRevision: () => revision,
    request: async (url, method, data) => {
      calls.push({ url, method, data });
      if (url === rootApi + '/challenges') return { data: attempt() };
      if (url === rootApi + '/verify') {
        viewer = user.id;
        revision++;
        return { data: { session: { user } } };
      }
      if (url === rootApi + '/status') return { data: status(false, true) };
      if (url === '/v1/auth/session')
        return { data: { user, organizations: [], teamContexts: [] } };
      return { data: capability };
    },
  };
  const h = loadPage({
    root,
    route: 'pages/account/index',
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  h.page.setData({
    ...openData,
    loginOpen: true,
    phoneOpen: true,
    phoneNumber: '13800138000',
    phoneReady: true,
  });
  await h.page.sendSms();
  assert.equal(calls.length, 0);
  h.page.markTerms({ detail: { value: ['yes'] } });
  await h.page.sendSms();
  assert.equal(calls[0].data.phone, '+8613800138000');
  assert.equal(h.page.data.smsReady, true);
  h.page.input({
    currentTarget: { dataset: { field: 'phoneNumber' } },
    detail: { value: '13800138001' },
  });
  assert.equal(h.page.data.smsReady, false);
  h.page.input({ currentTarget: { dataset: { field: 'smsCode' } }, detail: { value: '123456' } });
  await h.page.verifySms();
  assert.equal(calls.length, 1);
  await h.page.sendSms();
  h.page.input({ currentTarget: { dataset: { field: 'smsCode' } }, detail: { value: '123456' } });
  await h.page.verifySms();
  assert.equal(h.page.data.user.id, user.id);
  assert.equal(h.page.data.user.email, null);
  assert.equal(h.page.data.smsCode, '');
  assert.equal(h.page.data.phoneNumber, '');
  assert.equal(
    h.wx.calls.some((c) => c.type === 'setStorageSync'),
    false,
  );
});
test('failed account reads render the error tone after clearing private identity', async () => {
  const client = {
    hasSession: () => true,
    request: async () => {
      throw new Error('合成读取失败');
    },
  };
  const h = loadPage({
    root,
    route: 'pages/account/index',
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  h.page.setData({ user, mobileStatus: status() });
  await h.page.load();
  assert.equal(h.page.data.user, null);
  assert.equal(h.page.data.mobileStatus, null);
  assert.equal(h.page.data.messageTone, 'error');
  assert.match(render(h.page.data).phone, /合成读取失败/);
  assert.doesNotMatch(render(h.page.data).phone, /合成参与者/);
});
test('planned mode and refund-progress switching are presentation-only and reject unknown keys', () => {
  const h = loadPage({ root, route: 'pages/planned/index' });
  h.page.onLoad({ kind: 'https://untrusted.example' });
  assert.equal(h.page.data.selected, 'funds');
  h.page.toggleOptions();
  assert.equal(h.page.data.optionsOpen, true);
  h.page.select({ currentTarget: { dataset: { key: 'refund' } } });
  assert.equal(h.page.data.selected, 'refund');
  assert.equal(h.page.data.optionsOpen, false);
  h.page.showRefundProgress();
  assert.equal(h.page.data.refundProgress, true);
  h.page.select({ currentTarget: { dataset: { key: 'messages' } } });
  h.page.showRefundProgress();
  assert.equal(h.page.data.refundProgress, false);
  assert.equal(
    h.wx.calls.some((c) => c.type === 'request'),
    false,
  );
});

test('all account and planned visual fixtures expand real WXML and retain disabled future actions', () => {
  const directory = path.resolve(__dirname, '../../../tests/mini-program/fixtures');
  const fixtures = fs
    .readdirSync(directory)
    .filter((name) => name.startsWith('c10-account-') && name.endsWith('.json'));
  assert.equal(fixtures.length, 24);
  for (const name of fixtures) {
    const fixture = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
    for (const width of [320, 390, 430]) {
      const result = buildPreview({
        root,
        route: fixture.route,
        data: fixture.data,
        width,
        height: 844,
      });
      for (const text of fixture.expectText)
        assert.ok(result.phone.includes(text), name + ': ' + text);
      // Shared Figma icons plus the account header's brand mark are allowed.
      // Court photos and other homepage content stay rejected on account fixtures.
      const accountBrand = /^assets[\\/]home[\\/](?:brandmark|header-brandmark-3-39)\.svg$/;
      const homepageContent = result.assets.filter(
        (asset) => /^assets[\\/]home[\\/]/.test(asset.path) && !accountBrand.test(asset.path),
      );
      assert.deepEqual(homepageContent, [], name + ': homepage pack content');
      assert.deepEqual(
        result.assets.filter(
          (asset) =>
            !/^assets[\\/]approved-ui[\\/]icon-[a-z-]+\.png$/.test(asset.path) &&
            !/^assets[\\/]ui002[\\/][^\\/]+\.svg$/.test(asset.path) &&
            !accountBrand.test(asset.path) &&
            !(
              fixture.route === 'pages/account/index' &&
              /^assets[\\/]live03[\\/](?:home|event|live-muted|account-active)\.svg$/.test(
                asset.path,
              )
            ) &&
            !(
              fixture.route === 'pages/account/index' &&
              !fixture.data.user &&
              /^assets[\\/]account[\\/](?:home-court\.jpg|(?:avatar|calendar|teams|wechat|phone)\.svg)$/.test(
                asset.path,
              )
            ) &&
            !/^assets[\\/]brand[\\/]logo-city\.png$/.test(asset.path) &&
            !/^assets[\\/]simple[\\/][a-z-]+\.svg$/.test(asset.path) &&
            !/^assets[\\/]figma[\\/][a-z-]+\.svg$/.test(asset.path) &&
            !/^assets[\\/]uir01[\\/](?:icons[\\/])?[a-z-]+\.svg$/.test(asset.path) &&
            !/^assets[\\/]icon-v4[\\/][a-z-]+\.png$/.test(asset.path),
        ),
        [],
        name,
      );
      if (
        fixture.route === 'pages/planned/index' &&
        ['payment', 'unknown', 'refund', 'settlement'].includes(fixture.data.selected)
      )
        assert.match(result.phone, /<button[^>]*disabled>/, name);
    }
  }
});
