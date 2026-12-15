const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview, registeredRoutes } = require('./helpers/native-preview.cjs');

const root = path.resolve(__dirname, '..');
const repo = path.resolve(root, '../..');

test('scoreboards keep a dark background when the preview disables the button', () => {
  const home = fs.readFileSync(path.join(root, 'pages/home/index.wxss'), 'utf8');
  const watch = fs.readFileSync(path.join(root, 'pages/watch/index.wxss'), 'utf8');
  assert.match(home, /button\.home-focus\[disabled\]\s*\{[^}]*background-color:#102a45/);
  assert.match(home, /button\.home-focus\[disabled\]\s*\{[^}]*color:#fff/);
  // LIVEUI01 keeps the scores in a view so that only the live action
  // is disabled while account verification is in progress.
  assert.match(watch, /\.watch-scoreboard\s*\{[^}]*background:#102a45[^}]*color:#fff/);
  assert.match(
    watch,
    /\.watch-scoreboard__action\[disabled\]\s*\{[^}]*background:#526983[^}]*color:#fff[^}]*opacity:1/,
  );
  const enabled = buildPreview({
    root,
    route: 'pages/home/index',
    data: {
      uiPreview: false,
      featuredMatch: {
        statusLabel: '进行中',
        home: { teamName: '高州队' },
        away: { teamName: '客队' },
        score: { home: 68, away: 61 },
        startLabel: '今晚 19:30',
      },
    },
  }).phone;
  const preview = buildPreview({
    root,
    route: 'pages/home/index',
    data: {
      uiPreview: true,
      featuredMatch: {
        statusLabel: '进行中',
        home: { teamName: '高州队' },
        away: { teamName: '客队' },
        score: { home: 68, away: 61 },
        startLabel: '今晚 19:30',
      },
    },
  }).phone;
  assert.match(enabled, /class="home-focus"/);
  assert.doesNotMatch(enabled, /class="home-focus"[^>]*disabled/);
  assert.match(preview, /class="home-focus"[^>]*disabled/);
  for (const html of [enabled, preview]) {
    assert.match(html, /button\.home-focus\[disabled\]\s*\{[^}]*background-color:#102a45/);
    assert.match(html, /68 : 61/);
    assert.match(html, /home-focus__teamname[^>]*>高州队</);
    assert.match(html, /home-focus__teamname[^>]*>客队</);
    assert.match(html, /今晚 19:30/);
  }
});

test('UIR01 homepage search, quick entries and section actions keep 44px touch targets', () => {
  const css = fs.readFileSync(path.join(root, 'styles/uir01-core.wxss'), 'utf8');
  assert.match(css, /\.uir01-search\s*\{[^}]*min-height:44px/);
  assert.match(css, /\.uir01-text-action\s*\{[^}]*min-height:44px/);
  assert.match(css, /\.uir01-quick-item\s*\{[^}]*min-height:62px/);
});

test('UIR01 homepage uses four quick entries and keeps all eight services reachable', () => {
  const source = fs.readFileSync(path.join(root, 'pages/home/index.wxml'), 'utf8');
  const quick = source.slice(
    source.indexOf('class="uir01-quick"'),
    source.indexOf('</view>\n    <view wx:if=', source.indexOf('class="uir01-quick"')),
  );
  assert.equal((quick.match(/class="uir01-quick-item"/g) || []).length, 4);
  assert.match(source, /data-page="all-services" bindtap="go"/);
  for (const action of ['openScores', 'openEvents', 'openUpcoming'])
    assert.match(quick, new RegExp('bindtap="' + action + '"'));
  assert.match(quick, /data-page="fan-upload" bindtap="go"/);
  for (const action of ['openCourt', 'openPlayers'])
    assert.match(source, new RegExp('bindtap="' + action + '"'));
  assert.match(source, /data-page="media" bindtap="go"/);
});

test('homepage empty state keeps an enabled all-events recovery action', () => {
  const h = loadPage({ root, route: 'pages/home/index' });
  h.page.setData({ publicLoaded: true, publicEvents: [], publicError: '' });
  const html = buildPreview({ root, route: h.page.route, data: h.page.data }).phone;
  assert.match(html, /暂无进行中赛事/);
  assert.match(html, /查看全部赛事/);
  assert.doesNotMatch(html, /公开赛事暂时无法读取/);
});

test('layout checks register fixture routes from the main package and subpackages', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const routes = registeredRoutes(manifest);
  const registered = new Set(routes);
  const fixtures = path.join(repo, 'tests/mini-program/fixtures');
  for (const file of fs.readdirSync(fixtures).filter((name) => name.endsWith('.json'))) {
    const fixture = JSON.parse(fs.readFileSync(path.join(fixtures, file), 'utf8'));
    assert.ok(registered.has(fixture.route), file + ' -> ' + fixture.route);
  }
  const spec = fs.readFileSync(path.join(repo, 'tests/e2e/mini-program.spec.ts'), 'utf8');
  const evidence = fs.readFileSync(
    path.join(repo, 'scripts/check-mini-layout-evidence.mjs'),
    'utf8',
  );
  assert.match(spec, /registeredRoutes\(manifest\)/);
  assert.doesNotMatch(spec, /manifest\.pages\)\.toContain\(scenario\.route\)/);
  assert.doesNotMatch(evidence, /manifest\.pages\.includes\(fixture\.route\)/);
  // Fixture membership alone still passes if the initial matrix stays on the six tab
  // pages. Initial scenarios have to follow the same full route list, including a
  // subpackage page, with one name each. A second joiner must not turn a missing
  // subpackage root into the segment "undefined".
  assert.match(spec, /const routes = registeredRoutes\(manifest\)/);
  assert.match(spec, /\.\.\.routes\.map\(\(route\)/);
  assert.doesNotMatch(spec, /manifest\.pages\.map\(\(route\)/);
  assert.match(evidence, /registered-routes\.cjs/);
  assert.match(evidence, /const routes = registeredRoutes\(manifest\)/);
  assert.match(evidence, /Duplicate initial native scenario/);
  assert.doesNotMatch(evidence, /function registeredRoutes/);
  assert.doesNotMatch(evidence, /manifest\.pages\.map\(\(route\)/);
  assert.doesNotMatch(evidence, /String\(pack\.root\)/);
  const joined = registeredRoutes({
    pages: ['pages/home/index'],
    subpackages: [{ pages: ['index'] }],
  });
  assert.equal(joined.includes('undefined/index'), false);
  assert.ok(routes.includes('pages/city-select/index'));
  assert.ok(routes.length > manifest.pages.length);
  assert.ok(routes.includes('pages/watch/index'));
  // MOBILE27 keeps the rebuilt homepage in the same matrix. The basketball
  // illustration is gone; the court photo is the measured poster.
  assert.match(spec, /expect\(metrics\.header\?\.height\)\.toBe\(94\)/);
  assert.match(spec, /expect\(metrics\.hero\)\.toBeNull\(\)/);
  assert.match(spec, /expect\(metrics\.courtIllustration\)\.toBe\(0\)/);
  assert.match(spec, /expect\(metrics\.poster\?\.x\)\.toBe\(16\)/);
  assert.match(spec, /expect\(metrics\.poster\?\.height\)\.toBe\(140\)/);
  assert.match(spec, /latest:WXICON04:/);
  assert.match(spec, /latest:MOBILE27:/);
  // UI006 uses a 44px status inset plus a 44px navigation row on rebuilt secondary pages.
  assert.match(spec, /expect\(metrics\.header\?\.height\)\.toBe\(88\)/);
});

test('UIR01 all-events and all-services links preserve distinct real routes', () => {
  const wx = createWx();
  const h = loadPage({ root, route: 'pages/home/index', wx });
  h.page.onLoad({});
  h.page.openEvents();
  h.page.go({ currentTarget: { dataset: { page: 'all-services' } } });
  assert.deepEqual(
    wx.calls.filter((call) => call.type === 'navigateTo').map((call) => call.url),
    ['/pages/watch/index', '/pages/all-services/index'],
  );
  for (const width of [320, 390, 430]) {
    const html = buildPreview({
      root,
      route: h.page.route,
      data: { publicEvents: [], publicLoaded: true },
      width,
    }).phone;
    assert.match(html, /data-mini-bindtap="openEvents"/);
    assert.match(html, /data-page="all-services"/);
  }
});
