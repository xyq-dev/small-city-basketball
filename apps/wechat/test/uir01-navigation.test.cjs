const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const repository = path.resolve(root, '../..');
const tap = (dataset) => ({ currentTarget: { dataset } });

test('UIR01 all services keeps eight distinct existing destinations, including public and private teams', () => {
  const h = loadPage({ root, route: 'pages/all-services/index' });
  const targets = [
    ['watch', '/pages/watch/index'],
    ['recruitment', '/pages/recruitment/index'],
    ['public-archive', '/pages/public-archive/index?kind=TEAM'],
    ['media', '/pages/media/index'],
    ['players', '/pages/players/index'],
    ['teams', '/pages/teams/index'],
    ['court', '/pages/local/index?kind=COURT'],
    ['local', '/pages/local/index'],
  ];
  assert.deepEqual(
    Array.from(h.page.data.items, (item) => item.key),
    targets.map(([key]) => key),
  );
  for (const [key, target] of targets) {
    h.page.open(tap({ key }));
    assert.equal(h.wx.calls.at(-1).url, target);
  }
  h.page.open(tap({ key: 'unsupported' }));
  assert.equal(h.wx.calls.length, 8);
  assert.equal(
    h.wx.calls.some((c) => c.type === 'request'),
    false,
  );
  const account = loadPage({ root, route: 'pages/account/index' });
  account.page.go(tap({ page: 'all-services' }));
  assert.equal(account.wx.calls.at(-1).url, '/pages/all-services/index');
});

test('UIR01 unavailable private team offers public recovery without loading or granting member capabilities', async () => {
  for (const status of [403, 404]) {
    const h = loadPage({ root, route: 'pages/team/index' });
    const ui = h.requireLocal('utils/ui.js');
    const registration = h.requireLocal('utils/registration.js');
    ui.session = async () => ({ user: { id: 'viewer' }, teamContexts: [] });
    ui.begin = () => 1;
    ui.live = () => true;
    registration.createRepository = () => ({
      team: async () => {
        throw { status, message: '不可访问' };
      },
    });
    h.page.onLoad({
      orgId: '10000000-0000-4000-8000-000000000001',
      teamId: '20000000-0000-4000-8000-000000000001',
    });
    await h.page.load();
    assert.equal(h.page.data.unavailable, true);
    assert.equal(h.page.data.team, null);
    assert.equal(h.page.data.canRegister, false);
    const html = buildPreview({
      root,
      route: h.page.route,
      data: h.page.data,
      width: 390,
      height: 844,
    }).phone;
    assert.match(html, /查看公开球队档案/);
    assert.doesNotMatch(html, /签发加入码|添加长期成员|管理本届报名/);
    h.page.openPublicArchive();
    assert.equal(h.wx.calls.at(-1).url, '/pages/public-archive/index?kind=TEAM');
    assert.equal(
      h.wx.calls.some((c) => c.type === 'request'),
      false,
    );
  }
});

test('UIR01 state fixtures render genuine controls at 320, 390 and 430 widths', () => {
  const catalog = JSON.parse(
    fs.readFileSync(path.join(repository, 'tests/mini-program/uir01-state-scenarios.json')),
  );
  for (const scenario of catalog) {
    const fixture = JSON.parse(
      fs.readFileSync(path.join(repository, 'tests/mini-program/fixtures', scenario.fixture)),
    );
    const page = loadPage({ root, route: scenario.route }).page;
    page.setData(fixture.data);
    for (const width of [320, 390, 430]) {
      const html = buildPreview({
        root,
        route: scenario.route,
        data: page.data,
        width,
        height: 844,
      }).phone;
      for (const copy of scenario.expectText)
        assert.ok(html.includes(copy), `${scenario.name}: ${copy}`);
      if (scenario.name === 'uir01-cancel-empty') {
        assert.match(html, /type="checkbox"/);
        assert.match(html, /<button[^>]*data-type="CANCEL"[^>]*disabled/);
      }
      if (scenario.name === 'uir01-cancel-unknown')
        assert.doesNotMatch(html, /class="[^"]*figma-feedback--success/);
    }
  }
});
