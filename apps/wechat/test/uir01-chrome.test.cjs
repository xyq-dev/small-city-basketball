const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadComponent } = require('./helpers/native-page.cjs');
const root = path.resolve(__dirname, '..');

test('UIR01 header uses a light native bar and reports capsule-safe geometry after resize', () => {
  const h = loadComponent({
    root,
    route: 'components/header/index',
    properties: { mode: 'uir01', home: true, dark: true, back: false, showCity: true },
  });
  const colors = [];
  const events = [];
  h.wx.setNavigationBarColor = (value) => colors.push(value.frontColor);
  h.instance.triggerEvent = (name, detail) => events.push({ name, detail });
  h.wx.getWindowInfo = () => ({ statusBarHeight: 44, windowWidth: 390 });
  h.wx.getMenuButtonBoundingClientRect = () => ({ width: 86, left: 296, bottom: 80 });
  h.definition.lifetimes.attached.call(h.instance);
  assert.deepEqual(colors, ['#000000']);
  assert.equal(events.at(-1).detail.height, 94);
  assert.equal(h.instance.data.capsuleReserve, 102);
  h.wx.getWindowInfo = () => ({ statusBarHeight: 47, windowWidth: 320 });
  h.wx.getMenuButtonBoundingClientRect = () => ({ width: 86, left: 226, bottom: 83 });
  h.definition.pageLifetimes.resize.call(h.instance);
  assert.equal(events.at(-1).detail.height, 97);
  assert.equal(h.instance.data.narrow, true);
  assert.equal(h.instance.data.capsuleReserve, 102);
});

test('UIR01 header city and back actions respect pending-operation locks', () => {
  const h = loadComponent({
    root,
    route: 'components/header/index',
    properties: { mode: 'uir01', disabled: true },
  });
  const emitted = [];
  h.instance.triggerEvent = (name) => emitted.push(name);
  h.instance.city();
  h.instance.goBack();
  assert.deepEqual(emitted, []);
  assert.equal(h.wx.calls.length, 0);
  h.instance.properties.disabled = false;
  h.instance.city();
  h.instance.goBack();
  assert.deepEqual(emitted, ['city']);
  assert.equal(h.wx.calls.filter((call) => call.type === 'navigateBack').length, 1);
});

test('UIR01 bottom navigation preserves finite routes and native safe-area recovery', () => {
  const h = loadComponent({
    root,
    route: 'components/navigation/index',
    properties: { mode: 'uir01', active: 'Home' },
  });
  h.wx.getWindowInfo = () => ({ screenHeight: 844, safeArea: { bottom: 810 } });
  h.definition.lifetimes.attached.call(h.instance);
  assert.equal(h.instance.data.safeBottom, 34);
  for (const key of ['Home', '__proto__', 'constructor', 'unknown'])
    h.instance.go({ currentTarget: { dataset: { key } } });
  assert.equal(h.wx.calls.length, 0);
  for (const key of ['Events', 'Local', 'Teams', 'Account'])
    h.instance.go({ currentTarget: { dataset: { key } } });
  assert.deepEqual(
    h.wx.calls.map((call) => call.url),
    ['/pages/watch/index', '/pages/local/index', '/pages/teams/index', '/pages/account/index'],
  );
  h.instance.properties.disabled = true;
  h.instance.go({ currentTarget: { dataset: { key: 'Local' } } });
  assert.equal(h.wx.calls.length, 4);
  h.wx.getWindowInfo = () => ({ screenHeight: 844, safeArea: { bottom: 99999 } });
  h.definition.pageLifetimes.resize.call(h.instance);
  assert.equal(h.instance.data.safeBottom, 34);
});

// The loading component previously looped over a number, leaving its text column blank.
test('loading placeholders render real line elements for both configured row counts', () => {
  const { buildPreview } = require('./helpers/native-preview.cjs');
  for (const [data, count] of [
    [{ publicLoading: true, scheduleLoading: false }, 3],
    [{ publicLoading: false, scheduleLoading: true }, 2],
  ]) {
    const preview = buildPreview({ root, route: 'pages/home/index', data });
    assert.equal(
      (preview.phone.match(/class="figma-skeleton__line(?:\s+is-short)?\s*"/g) || []).length,
      count,
    );
  }
});
