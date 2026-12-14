const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validNewPassword } = require('../utils/password-policy');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const invalid = [
  'Abcde',
  'abcdef',
  'ABCDEF',
  '123456',
  '😀'.repeat(6),
  'Éé汉汉汉汉',
  'Aé汉汉汉汉',
  'Ａa汉汉汉汉',
  'Aa' + '😀'.repeat(127),
  'Aa' + 'x'.repeat(127),
];
const valid = ['Abcdef', ' Abcd ', 'Aa😀😀😀😀', 'Aa' + '😀'.repeat(126)];

test('new-password policy uses Unicode code points and requires both ASCII letter cases', () => {
  for (const password of valid) assert.equal(validNewPassword(password), true, password);
  for (const password of [...invalid, '', null, undefined])
    assert.equal(validNewPassword(password), false, String(password));
});

function harness(route) {
  const h = loadPage({ root, route: `pages/${route}/index`, wx: createWx() });
  const calls = [];
  h.requireLocal('utils/api.js').getClient = () => ({
    hasSession: () => false,
    request: async (url, method, payload) => {
      calls.push({ url, method, payload });
      if (url === '/v1/auth/capabilities') return { data: { canRegisterParticipant: true } };
      if (url === '/v1/auth/wechat/capabilities') return { data: { enabled: false } };
      return { data: { completed: true } };
    },
  });
  h.page._closed = false;
  h.page.closed = false;
  return { h, calls };
}

test('native registration rejects invalid new passwords before sending a command', async () => {
  const { h, calls } = harness('account');
  for (const password of invalid) {
    h.page.setData({
      canRegister: true,
      email: 'policy@example.test',
      displayName: '合成用户',
      password,
    });
    h.page.register();
    await h.flush();
    assert.equal(
      calls.some(({ method }) => method === 'POST'),
      false,
    );
    assert.equal(h.page.data.message, '密码需为6–128个字符，且包含英文大写和小写字母');
    assert.equal(h.page.data.password, password);
  }
});

test('native registration sends six-letter and Unicode passwords unchanged', async () => {
  for (const password of valid) {
    const { h, calls } = harness('account');
    h.page.setData({
      canRegister: true,
      email: 'policy@example.test',
      displayName: '合成用户',
      password,
    });
    h.page.register();
    await h.flush();
    assert.equal(
      calls.find(({ url }) => url === '/v1/auth/register-participant').payload.password,
      password,
    );
    assert.equal(h.page.data.password, '');
  }
});

test('recovery validates a provided new password before persisting a pending id or consuming a token', async () => {
  const { h, calls } = harness('account-recovery');
  for (const newPassword of invalid) {
    h.page.setData({ enabled: true, token: 'synthetic-code', newPassword });
    await h.page.consume();
    assert.equal(calls.length, 0);
    assert.equal(h.wx.storage.has('scb-account-recovery-pending-v1'), false);
    assert.equal(h.page.data.error, '新密码需为6–128个字符，且包含英文大写和小写字母');
  }
});

test('recovery preserves valid password text and still allows a verification command without one', async () => {
  for (const newPassword of [...valid, '']) {
    const { h, calls } = harness('account-recovery');
    h.page.setData({ enabled: true, token: 'synthetic-code', newPassword });
    await h.page.consume();
    const body = calls.find(({ url }) => url === '/v1/account-recovery/consume').payload;
    if (newPassword) assert.equal(body.newPassword, newPassword);
    else assert.equal(Object.hasOwn(body, 'newPassword'), false);
    assert.equal(h.page.data.newPassword, '');
  }
});

test('native password entry hints match the policy and permit the UTF-16 size of 128 code points', () => {
  const registration = buildPreview({
    root,
    route: 'pages/account/index',
    data: { user: null, registerMode: true, canRegister: true },
  }).phone;
  assert.match(registration, /密码需为6–128个字符，且包含英文大写和小写字母/);
  assert.match(registration, /data-field="password"[^>]*maxlength="256"/);
  const recovery = buildPreview({
    root,
    route: 'pages/account-recovery/index',
    data: { enabled: true },
  }).phone;
  assert.match(recovery, /新密码需为6–128个字符，且包含英文大写和小写字母/);
  assert.match(recovery, /data-field="newPassword"[^>]*maxlength="256"/);
});
