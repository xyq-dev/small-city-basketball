const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildPreview } = require('./helpers/native-preview.cjs');

const root = path.resolve(__dirname, '..');
const user = {
  id: '11111111-1111-4111-8111-111111111111',
  displayName: '合成球员',
  email: 'synthetic@example.test',
};

function render(data, width = 390) {
  const preview = buildPreview({
    root,
    route: 'pages/account/index',
    width,
    height: 844,
    data: { user, loading: false, busy: false, ...data },
  });
  return { ...preview, body: preview.phone.slice(preview.phone.indexOf('<body')) };
}

test('我的 V4 retains ACCOUNT03 one personal shortcut per task and the four registered global tabs', () => {
  for (const width of [320, 390, 430]) {
    const { body, components } = render({}, width);
    for (const label of [
      '我的报名',
      '我的预约',
      '我的订单',
      '我的入队申请',
      '上传素材',
      '我的投稿',
    ])
      assert.equal(body.split(label).length - 1, 1, width + ': ' + label);
    for (const page of [
      'participant-materials',
      'trade-order',
      'roster-apply',
      'fan-upload',
      'fan-submissions',
      'teams',
      'performance',
      'follows',
      'messages',
      'governance',
    ])
      assert.match(body, new RegExp('data-page="' + page + '"[^>]*data-mini-bindtap="go"'));
    const services = render({ navigationMoreOpen: true }, width).body;
    for (const page of ['event-service', 'all-services']) {
      assert.doesNotMatch(body, new RegExp('data-page="' + page + '"'));
      assert.match(services, new RegExp('data-page="' + page + '"[^>]*data-mini-bindtap="go"'));
    }
    assert.match(body, /class="account-quick-item"[^>]*data-mini-bindtap="toggleOrders"/);
    assert.match(body, /aria-label="我的入队申请"[^>]*>[\s\S]*?>入队申请<\/span>/);
    assert.match(body, /data-mini-bindtap="showSecurity"/);
    assert.equal(components.find((c) => c.tag === 'scb-nav').properties.active, 'Account');
    assert.equal((body.match(/class="figma-nav__item/g) || []).length, 4);
    assert.doesNotMatch(body, /角色工作台|机构管理|平台服务资料与独立处理/);
    const expanded = render({ ordersOpen: true }, width).body;
    assert.ok(expanded.indexOf('我的入队申请') < expanded.indexOf('选择订单与预约'));
    assert.ok(expanded.indexOf('我的球队') < expanded.indexOf('创建球队'));
    assert.ok(expanded.indexOf('扫码入队') < expanded.indexOf('我的入队申请'));
    assert.ok(expanded.indexOf('球队管理') < expanded.indexOf('我的预约'));
    assert.ok(expanded.indexOf('我的预约') < expanded.indexOf('选择订单与预约'));
    assert.ok(expanded.indexOf('选择订单与预约') < expanded.indexOf('赛事入队申请'));
    for (const page of ['local-bookings', 'bookings', 'player-center'])
      assert.match(expanded, new RegExp('data-page="' + page + '"'));
  }
});

test('我的 V6 retains guest browsing and only two logins, closed and unchecked states at each width', () => {
  const { openData, consentData } = require('./helpers/mobile-fixture.cjs');
  for (const width of [320, 390, 430]) {
    for (const capabilityState of ['closed', 'open', 'unknown']) {
      const data = capabilityState === 'open' ? openData : { capabilityState };
      const { body } = render({ user: null, ...data }, width);
      assert.match(body, /欢迎来到主场/);
      assert.match(body, /游客可浏览/);
      assert.match(body, /微信一键登录/);
      assert.match(body, /手机号登录/);
      assert.doesNotMatch(body, /邮箱登录|找回账号|我的入队申请/);
      for (const page of ['watch', 'local', 'public-archive', 'all-services'])
        assert.match(body, new RegExp('data-page="' + page + '"'));
      assert.match(body, /data-mini-bindtap="wechatLogin"[^>]*disabled/);
      assert.match(body, /data-mini-bindtap="openPhone"[^>]*disabled/);
      if (capabilityState === 'closed') assert.match(body, /注册协议暂未发布/);
      if (capabilityState === 'unknown') assert.match(body, /重新核对/);
    }
    const phone = render({ user: null, ...consentData, phoneOpen: true }, width).body;
    assert.match(phone, /手机号登录/);
    assert.match(phone, /获取验证码/);
    assert.match(phone, /验证并登录/);
    const failed = render({ user: null, ...openData, loginNotice: 'failed' }, width).body;
    assert.match(failed, /本次登录尚未完成/);
  }
});
