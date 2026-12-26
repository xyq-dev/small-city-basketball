const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage, loadComponent } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');

test('UIR01 home uses the light shared chrome, four service shortcuts and no second native title bar', () => {
  const preview = buildPreview({ root, route: 'pages/home/index', width: 390, height: 844 });
  assert.match(preview.phone, /<header class="mini-custom-status"/);
  assert.doesNotMatch(preview.phone, /<header class="mini-native-bar"/);
  assert.match(preview.phone, /搜索赛事、球队、球场/);
  for (const name of ['ranking', 'event', 'calendar', 'upload'])
    assert.ok(preview.assets.some((asset) => asset.path === `assets/icon-v4/${name}.png`));
  for (const text of ['看比分', '看赛事', '近期赛程', '上传素材', '我的赛事与更多服务'])
    assert.ok(preview.phone.includes(text), text);
  const expanded = buildPreview({ root, route: 'pages/home/index', data: { moreOpen: true } });
  for (const text of ['找球场', '找球员', '图片视频'])
    assert.ok(expanded.phone.includes(text), text);
  assert.ok(preview.assets.some((asset) => asset.path === 'assets/home/event-court-v4.jpg'));
  assert.equal(preview.phone.includes('court-edition.svg'), false);
  assert.ok(preview.assets.every((asset) => !/approved-six-screen|design\/C11/.test(asset.path)));
  const events = buildPreview({ root, route: 'pages/watch/index' });
  assert.match(events.phone, /<header class="mini-custom-status"/);
  assert.doesNotMatch(events.phone, /<header class="mini-native-bar"/);
});

test('custom-header respects pending-operation locks and actual status/capsule geometry', () => {
  const h = loadComponent({
    root,
    route: 'components/header/index',
    properties: { disabled: true },
  });
  const events = [];
  h.instance.triggerEvent = (name) => events.push(name);
  h.instance.goBack();
  h.instance.search();
  assert.equal(h.wx.calls.length, 0);
  assert.deepEqual(events, []);
  h.wx.getWindowInfo = () => ({ statusBarHeight: 38, windowWidth: 390 });
  h.wx.getMenuButtonBoundingClientRect = () => ({ width: 86, left: 296, bottom: 82 });
  h.definition.lifetimes.attached.call(h.instance);
  assert.equal(h.instance.data.statusBarHeight, 38);
  assert.equal(h.instance.data.capsulePresent, true);
  h.wx.getWindowInfo = () => ({ statusBarHeight: 10000, windowWidth: 390 });
  h.definition.lifetimes.attached.call(h.instance);
  assert.equal(h.instance.data.statusBarHeight, 38);
});

test('home header reports one chrome height and refreshes it after a narrow resize', () => {
  const h = loadComponent({
    root,
    route: 'components/header/index',
    properties: { mode: 'home' },
  });
  const layouts = [];
  h.instance.triggerEvent = (name, detail) => {
    if (name === 'layoutchange') layouts.push(detail);
  };
  h.wx.getWindowInfo = () => ({ statusBarHeight: 47, windowWidth: 390 });
  h.wx.getMenuButtonBoundingClientRect = () => ({ width: 86, left: 296, bottom: 83 });
  h.definition.lifetimes.attached.call(h.instance);
  assert.equal(layouts.at(-1).height, 152);
  assert.equal(layouts.at(-1).narrow, false);
  h.wx.getWindowInfo = () => ({ statusBarHeight: 47, windowWidth: 320 });
  h.wx.getMenuButtonBoundingClientRect = () => ({ width: 86, left: 226, bottom: 83 });
  h.definition.pageLifetimes.resize.call(h.instance);
  assert.equal(layouts.at(-1).height, 196);
  assert.equal(layouts.at(-1).narrow, true);

  // The home scroll pane now fills the space between the measured header
  // and the in-flow safe-area bar. The browser matrix checks actual bounds.
  const view = buildPreview({ root, route: 'pages/home/index', width: 320, height: 844 });
  assert.equal(view.components.find((c) => c.tag === 'scb-nav').properties.inFlow, true);
  assert.doesNotMatch(view.phone, /class="home-scroll"[^>]*style="height:/);
  assert.match(view.phone, /class="figma-nav figma-nav--flow figma-nav--uir01"/);
});

test('home position shortcuts pass only finite positions, while rebuilt extensions retain original entries', () => {
  const h = loadPage({ root, route: 'pages/home/index' });
  h.page.position({ currentTarget: { dataset: { position: '__proto__' } } });
  assert.equal(h.wx.calls.length, 0);
  h.page.position({ currentTarget: { dataset: { position: 'PG' } } });
  assert.ok(h.wx.calls.some((call) => call.url === '/pages/players/index?position=PG'));
  assert.equal(h.page.data.moreOpen, false);
  h.page.toggleMore();
  const preview = buildPreview({ root, route: 'pages/home/index', data: h.page.data });
  assert.match(preview.phone, /按位置找球员/);
  assert.match(preview.phone, /查看我的预约/);
  assert.match(preview.phone, /进入本人球员中心/);
  assert.match(preview.phone, /不会自动加入赛事报名名单/);
});

test('header dark-to-light transitions update native status text rather than leaving white text on permission screens', () => {
  const h = loadComponent({ root, route: 'components/header/index', properties: { dark: true } });
  const colors = [];
  h.wx.setNavigationBarColor = (value) => colors.push(value.frontColor);
  h.definition.lifetimes.attached.call(h.instance);
  h.definition.observers.dark.call(h.instance, false);
  assert.deepEqual(colors, ['#ffffff', '#000000']);
});

test('image compatibility keeps declared native aspectFill/widthFix rather than stretching portrait photos', () => {
  const fixture = require('../../../tests/mini-program/fixtures/c11-player-detail-ready.json');
  const preview = buildPreview({ root, route: fixture.route, data: fixture.data });
  assert.match(preview.phone, /data-mini-image-mode="aspectFill"/);
  const media = require('../../../tests/mini-program/fixtures/c10-public-match-media.json');
  const mediaPreview = buildPreview({ root, route: media.route, data: media.data });
  assert.match(mediaPreview.phone, /data-mini-image-mode="widthFix"/);
  assert.match(preview.phone, /\[data-mini-image-mode=aspectFill\]\{object-fit:cover\}/);
  assert.match(preview.phone, /\[data-mini-image-mode=widthFix\]\{height:auto\}/);
});

test('Figma tabs and fixed actions are isolated from legacy global button spacing', () => {
  const tabs = fs.readFileSync(path.join(root, 'components/figma-tabs/index.wxss'), 'utf8');
  const pages = fs.readFileSync(path.join(root, 'styles/figma-pages.wxss'), 'utf8');
  const system = fs.readFileSync(path.join(root, 'styles/figma-system.wxss'), 'utf8');
  const header = fs.readFileSync(path.join(root, 'components/header/index.wxss'), 'utf8');
  assert.match(tabs, /\.figma-tab\.is-active\s*\{[^}]*background:#102a45[^}]*color:#ffffff/s);
  assert.match(system, /(?:^|\n)button\s*\{[^}]*background:\s*transparent/s);
  assert.doesNotMatch(system, /\.scb-ui-page button\s*\{[^}]*background:\s*transparent/s);
  assert.match(pages, /\.figma-page button\s*\{[^}]*margin:\s*0/s);
  assert.match(pages, /\.figma-page__content--actions\s*\{[^}]*80px/s);
  assert.match(pages, /\.figma-page \.figma-action\s*\{[^}]*margin:\s*0/s);
  assert.match(header, /\.figma-header__title\s*\{[^}]*text-align:left/s);
  assert.doesNotMatch(header, /\.figma-header__title\s*\{[^}]*position:absolute/s);
});

test('UIR01 main routes opt into the shared light header and four-item navigation across the four V4 destinations', () => {
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  for (const page of ['home', 'watch', 'account']) {
    const source = read(`pages/${page}/index.wxml`);
    assert.match(source, /<scb-header[^>]*mode="uir01"/, page);
    assert.match(source, /<scb-nav[^>]*mode="uir01"/, page);
  }
  const navigation = read('components/navigation/index.wxml');
  assert.match(navigation, /height:\{\{64\+\(safeBottom>12 \? safeBottom : 12\)\}\}px/);
  assert.match(navigation, /size="\{\{[^}]*\? 30 : 26\}\}"/);
  const styles = read('components/navigation/index.wxss');
  assert.match(styles, /\.figma-nav--uir01/);
  assert.match(
    read('styles/uir01-core.wxss'),
    /\.uir01-section-title[^}]*font-size:18px[^}]*line-height:28px/s,
  );
});
