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
      'event-service',
      'all-services',
      'governance',
    ])
      assert.match(body, new RegExp('data-page="' + page + '"[^>]*data-mini-bindtap="go"'));
    assert.match(body, /class="account-quick-item"[^>]*data-mini-bindtap="toggleOrders"/);
    assert.match(body, /aria-label="我的入队申请"[^>]*>[\s\S]*?>入队申请<\/span>/);
    assert.match(body, /data-mini-bindtap="showSecurity"/);
    assert.equal(components.find((c) => c.tag === 'scb-nav').properties.active, 'Account');
    assert.equal((body.match(/class="figma-nav__item/g) || []).length, 4);
    assert.doesNotMatch(body, /角色工作台|机构管理|平台服务资料与独立处理/);
    const expanded = render({ ordersOpen: true }, width).body;
    assert.ok(expanded.indexOf('我的入队申请') < expanded.indexOf('选择订单与预约'));
    assert.ok(expanded.indexOf('选择订单与预约') < expanded.indexOf('我的素材'));
    for (const page of ['local-bookings', 'bookings', 'player-center'])
      assert.match(expanded, new RegExp('data-page="' + page + '"'));
  }
});

test('我的 V4 retains ACCOUNT03 guest login capability and consent explicit at each width', () => {
  for (const width of [320, 390, 430]) {
    for (const wechatState of ['closed', 'open', 'unknown']) {
      const { body } = render({ user: null, wechatState }, width);
      assert.match(body, /class="account-summary__name">游客访问<\/div>/);
      assert.match(body, /游客可浏览/);
      assert.match(body, /未勾选/);
      assert.doesNotMatch(body, /data-mini-bindtap="wechatLogin"|我的入队申请/);
      for (const page of ['watch', 'local', 'public-archives', 'all-services', 'account-recovery'])
        assert.match(body, new RegExp('data-page="' + page + '"'));
      assert.equal((body.match(/data-mini-bindtap="openEmail"/g) || []).length, 1);
      assert.equal((body.match(/data-page="account-recovery"/g) || []).length, 1);
      if (wechatState === 'open') assert.match(body, /data-mini-bindtap="startWechat"/);
      else {
        assert.doesNotMatch(body, /data-mini-bindtap="startWechat"/);
        assert.match(
          body,
          wechatState === 'closed' ? /微信登录暂未开放/ : /data-mini-bindtap="retryWechat"/,
        );
      }
    }
    const consent = render({ user: null, wechatState: 'open', consentOpen: true }, width).body;
    assert.match(consent, /data-mini-bindtap="wechatLogin"[^>]*disabled/);
    for (const loginNotice of ['unbound', 'failed']) {
      const { body } = render({ user: null, wechatState: 'open', loginNotice }, width);
      assert.match(body, /data-mini-bindtap="startWechat"[^>]*disabled/);
      assert.match(
        body,
        loginNotice === 'unbound' ? /当前微信尚未绑定应用账号/ : /本次登录尚未完成/,
      );
    }
  }
});
