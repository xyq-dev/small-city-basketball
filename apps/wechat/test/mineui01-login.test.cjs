const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const { openData } = require('./helpers/mobile-fixture.cjs');

const root = path.resolve(__dirname, '..');
const route = 'pages/account/index';
function render(page) {
  const html = buildPreview({ root, route, width: 390, height: 844, data: page.data }).phone;
  const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag);
  function enabled(action) {
    const button = buttons.find((tag) => tag.includes('data-mini-bindtap="' + action + '"'));
    return button ? !button.includes(' disabled') : undefined;
  }
  return { html, buttons, enabled };
}

test('MINEUI01 guest profile controls follow consent and WeChat availability, even after withdrawal', () => {
  for (const wechatAvailable of [true, false]) {
    const { page, wx } = loadPage({ root, route });
    page.setData({ ...openData, wechatAvailable });
    const guestButtons = render(page).buttons;
    for (const guest of ['watch', 'public-archive', 'live'])
      assert.ok(
        guestButtons.some(
          (tag) => tag.includes('data-page="' + guest + '"') && !tag.includes(' disabled'),
        ),
      );
    page.openLogin();
    for (const value of [null, ['yes'], []]) {
      if (value) page.markTerms({ detail: { value } });
      const consent = value?.length === 1;
      const { html, buttons, enabled } = render(page);
      assert.equal(enabled('wechatLogin'), wechatAvailable ? consent : undefined);
      assert.equal(enabled('openPhone'), consent);
      assert.equal(
        html.includes('data-mini-bindchooseavatar="chooseLoginAvatar"'),
        consent && wechatAvailable,
      );
      assert.equal(html.includes('type="nickname"'), consent && wechatAvailable);
      assert.ok(!buttons.some((tag) => /data-page="(watch|public-archive|live)"/.test(tag)));
    }
    assert.equal(wx.calls.length, 0);
  }
});

test('MINEUI01 switching to SMS and back preserves the join target without leaking form drafts', () => {
  const { page, wx } = loadPage({ root, route });
  const join = '/pages/club/join';
  page.onLoad({ returnTo: encodeURIComponent(join) });
  page.setData(openData);
  page.markTerms({ detail: { value: ['yes'] } });
  page.loginNicknameChanged({ detail: { value: '候选昵称' } });
  assert.match(render(page).html, /value="候选昵称"/);
  page.openPhone();
  assert.equal(render(page).enabled('sendSms'), false);
  page.input({
    currentTarget: { dataset: { field: 'phoneNumber' } },
    detail: { value: '13800000000' },
  });
  const { html: sms, enabled } = render(page);
  assert.equal(enabled('sendSms'), true);
  assert.equal(enabled('verifySms'), false);
  assert.match(sms, /data-field="phoneNumber"/);
  assert.match(sms, /data-field="smsCode"/);
  assert.match(sms, /data-mini-bindtap="closePhone"/);
  assert.doesNotMatch(sms, /chooseLoginAvatar|loginNicknameChanged|候选昵称/);
  page.closePhone();
  const back = render(page).html;
  assert.match(back, /data-mini-bindinput="loginNicknameChanged"/);
  assert.doesNotMatch(back, /候选昵称|13800000000|data-mini-bindtap="verifySms"/);
  assert.equal(page.returnTo, join);
  assert.equal(page.data.joiningClub, true);
  assert.equal(wx.calls.length, 0);
});
