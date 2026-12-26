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

test('ACCOUNT04 keeps one direct entry per primary task and four global tabs', () => {
  for (const width of [320, 390, 430]) {
    const { body, components } = render({}, width);
    const buttons = [
      ...body.matchAll(/<button [^>]*data-page="([^"]+)"[^>]*data-mini-bindtap="go"/g),
    ];
    assert.deepEqual(
      buttons.map((match) => match[1]),
      [
        'display-profile',
        'club-list',
        'my-events',
        'my-events-create',
        'player-center',
        'roster-profile',
        'roster-apply',
        'roster-progress',
        'fan-submissions',
        'fan-upload',
      ],
    );
    for (const label of [
      '球队管理',
      '我的赛事',
      '创建赛事',
      '我要接单',
      '球员档案',
      '赛事报名',
      '报名进度',
      '我的投稿',
      '账号与隐私',
      '更多服务',
    ])
      assert.equal(body.split(label).length - 1, 1, width + ': ' + label);
    assert.equal((body.match(/class="account-quick-item"/g) || []).length, 3);
    assert.match(body, /球队管理[\s\S]*创建球队[\s\S]*扫码入队[\s\S]*球员档案/);
    assert.match(body, /data-mini-bindtap="showSecurity"/);
    assert.equal(components.find((c) => c.tag === 'scb-nav').properties.active, 'Account');
    assert.equal((body.match(/class="figma-nav__item/g) || []).length, 4);
    assert.doesNotMatch(
      body,
      /角色工作台|机构管理|平台服务资料与独立处理|我的预约|我的订单|比赛记录|赛事入队申请|消息通知|待处理的入队申请/,
    );
    const captain = render(
      {
        clubCount: 2,
        firstClub: { name: '合成球队', role: 'CAPTAIN', pendingCount: 2, memberCount: 6 },
      },
      width,
    ).body;
    assert.match(captain, /已加入 2 支球队[\s\S]*合成球队[\s\S]*待处理的入队申请/);
    const member = render(
      { firstClub: { name: '合成球队', role: 'MEMBER', pendingCount: 2 } },
      width,
    ).body;
    assert.doesNotMatch(member, /待处理的入队申请/);
  }
});

test('ACCOUNT04 keeps guest browsing and hides unavailable login methods', () => {
  const { openData, consentData } = require('./helpers/mobile-fixture.cjs');
  for (const width of [320, 390, 430]) {
    for (const capabilityState of ['closed', 'open', 'unknown']) {
      const data = capabilityState === 'open' ? openData : { capabilityState };
      const guest = render({ user: null, ...data }, width).body;
      assert.match(guest, /更多服务/);
      for (const page of ['watch', 'public-archive', 'live'])
        assert.match(guest, new RegExp('data-page="' + page + '"'));
      const { body } = render({ user: null, ...data, loginOpen: true }, width);
      assert.match(body, /欢迎来到主场/);
      assert.doesNotMatch(guest + body, /同城服务|全部服务|邮箱登录|找回账号|我的入队申请/);
      if (capabilityState === 'open') {
        assert.match(body, /data-mini-bindtap="wechatLogin"[^>]*disabled/);
        assert.match(body, /data-mini-bindtap="openPhone"[^>]*disabled/);
      } else {
        assert.doesNotMatch(body, /微信一键登录|手机号登录|data-mini-bindtap="markTerms"/);
      }
      if (capabilityState === 'closed') assert.match(body, /注册协议暂未发布/);
      if (capabilityState === 'unknown') assert.match(body, /重新核对/);
    }
    const phone = render(
      { user: null, ...consentData, loginOpen: true, phoneOpen: true },
      width,
    ).body;
    assert.match(phone, /手机号登录/);
    assert.match(phone, /获取验证码/);
    assert.match(phone, /验证并登录/);
    const failed = render(
      { user: null, ...openData, loginOpen: true, loginNotice: 'failed' },
      width,
    ).body;
    assert.match(failed, /本次登录尚未完成/);
  }
});
