// Run the emitted page setup and update functions with simulated host lifecycles.
// This is a JS contract test. It does not exercise native controls, WXML or device APIs.
import * as vue from 'vue';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { strict as assert } from 'node:assert';
import vm from 'node:vm';
import { fixtures, eventId, matchId, event, game } from './fixtures.mjs';
const paths = ['pages/home/index', 'pages/event/index', 'pages/match/index'];
const read = (file) => readFileSync(file, 'utf8');
const size = (dir) =>
  readdirSync(dir).reduce((sum, n) => {
    const path = join(dir, n),
      stat = statSync(path);
    return sum + (stat.isDirectory() ? size(path) : stat.size);
  }, 0);

for (const target of ['mp-weixin', 'app-android', 'app-ios']) {
  const dir = join('dist/build', target);
  const definitions = new Map(),
    hooks = new Map(),
    timers = new Set();
  const state = fixtures();
  let heldMedia,
    hold = false,
    override;
  const delays = new Map();
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const hook = (name, callback) => hooks.set(name, callback);
  const bridge = {
    getStorageSync() {
      return '';
    },
    stopPullDownRefresh() {},
    request({ url, method, header, success }) {
      assert.equal(method, 'GET');
      assert.equal(header.Cookie, undefined);
      assert.ok(url.startsWith('https://basketball.playhubs.cn/v1/public/'));
      const { code, body } = state.respond(url);
      if (url.includes('/matches/' + matchId + '?')) {
        assert.ok(url.endsWith('?solo=1'));
        if (override && body) body.data = override;
      }
      if (hold && url.endsWith('/media')) {
        heldMedia = () => success({ statusCode: 404, data: {} });
        return;
      }
      success({ statusCode: code, data: body || {} });
    },
  };
  const context = vm.createContext({
    uni: bridge,
    console,
    setInterval(fn, delay) {
      delays.set(fn, delay);
      timers.add(fn);
      return fn;
    },
    clearInterval(fn) {
      delays.delete(fn);
      timers.delete(fn);
    },
    __uniConfig: { styles: {} },
    __definePage: (path, page) => definitions.set(path, page),
    Vue: {
      ...vue,
      withDirectives: (vnode) => vnode,
      injectHook: hook,
      onUnmounted() {},
      getCurrentInstance: () => null,
      createVueApp: () => ({ _component: {}, provide() {}, mount() {} }),
    },
    wx: { ...bridge },
  });
  const setupHook = (name) => (fn) => hook(name, fn);
  if (target === 'mp-weixin') {
    const manifest = JSON.parse(read(join(dir, 'app.json')));
    assert.deepEqual(manifest.pages, paths);
    assert.ok(size(dir) < 2 * 1024 * 1024);
    const vendor = {
      ...vue,
      index: bridge,
      _export_sfc: (page) => page,
      onLoad: setupHook('onLoad'),
      onShow: setupHook('onShow'),
      onHide: setupHook('onHide'),
      onUnload: setupHook('onUnload'),
      onPullDownRefresh: setupHook('onPullDownRefresh'),
      onShareAppMessage: setupHook('onShareAppMessage'),
      onUnmounted() {},
      getCurrentInstance: () => null,
      e: Object.assign,
      t: vue.toDisplayString,
      f: vue.renderList,
      o: (fn) => fn,
      p: (props) => props,
      n: vue.normalizeClass,
    };
    const cache = new Map([[join(dir, 'common/vendor.js'), vendor]]);
    function load(file) {
      if (cache.has(file)) return cache.get(file);
      const mod = {};
      cache.set(file, mod);
      const run = vm.runInContext('(function(require,exports){' + read(file) + '\n})', context, {
        filename: file,
      });
      run((path) => load(join(dirname(file), path)), mod);
      return mod;
    }
    for (const path of paths) {
      context.wx.createPage = (page) => definitions.set(path, page);
      load(join(dir, path + '.js'));
      for (const ext of ['.wxss', '.wxml', '.json']) assert.ok(existsSync(join(dir, path + ext)));
      const components = JSON.parse(read(join(dir, path + '.json'))).usingComponents;
      for (const ref of Object.values(components))
        assert.ok(existsSync(join(dir, dirname(path), ref + '.wxml')));
    }
  } else {
    const config = read(join(dir, 'app-config-service.js'));
    const manifest = JSON.parse(read(join(dir, 'manifest.json')));
    assert.equal(manifest.name, '小城市篮球');
    assert.equal(manifest.version.name, '1.0.0');
    assert.equal(manifest.version.code, '100');
    assert.ok(manifest['@platforms'].includes(target === 'app-ios' ? 'iPhone' : 'android'));
    for (const path of paths) {
      assert.ok(config.includes(path));
      assert.ok(existsSync(join(dir, path + '.css')));
    }
    vm.runInContext(read(join(dir, 'app-service.js')), context, {
      filename: target + '/app-service.js',
    });
  }
  assert.deepEqual([...definitions.keys()], paths);
  for (const path of paths) {
    hooks.clear();
    state.mode = path === 'pages/home/index' ? 'offline' : 'ok';
    const render = definitions.get(path).setup({});
    hooks.get('onLoad')({ event: eventId, match: matchId });
    hooks.get('onShow')();
    await new Promise((resolve) => setImmediate(resolve));
    const snapshot = () =>
      JSON.stringify(render({}, []), (k, v) =>
        ['ctx', 'component', 'appContext', 'dynamicChildren'].includes(k) ? undefined : v,
      );
    if (path === 'pages/home/index') {
      const poll = async () => {
        const before = state.requests.length;
        for (const fn of timers) fn();
        await new Promise((resolve) => setImmediate(resolve));
        assert.ok(state.requests.length > before, target + ' must retry the directory');
      };
      assert.ok(snapshot().includes('公开数据暂时无法读取'));
      await poll();
      assert.ok(snapshot().includes('公开数据暂时无法读取'));
      assert.ok(!snapshot().includes('暂无公开赛事'));
      state.mode = 'ok';
      await poll();
      assert.ok(!snapshot().includes('公开数据暂时无法读取'));
    }
    const loaded = snapshot();
    assert.equal(timers.size, 2);
    state.mode = 'offline';
    hooks.get('onPullDownRefresh')();
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(
      snapshot().includes('公开数据暂时无法读取') && snapshot().includes(event.name),
      path + ' transient failure',
    );
    state.mode = 'ok';
    hooks.get('onPullDownRefresh')();
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(!snapshot().includes('公开数据暂时无法读取'));
    assert.ok(loaded.includes(event.name), path + ' did not render event');
    assert.ok(loaded.includes('52') && loaded.includes('48'), path + ' missing score');
    if (path === 'pages/match/index') {
      const poll = async (delay) => {
        const f = [...timers].find((fn) => delays.get(fn) === delay);
        assert.ok(f, target + ' expected ' + delay + 'ms refresh');
        f();
        await settle();
      };
      hold = true;
      hooks.get('onPullDownRefresh')();
      await settle();
      assert.ok(heldMedia && snapshot().includes('52'));
      const before = state.requests.length;
      override = {
        ...game,
        version: 4,
        score: { home: 57, away: 48 },
        periods: null,
        solo: { mode: 'SYNC', plays: [{ period: 3, side: 'HOME', value: 2, home: 57, away: 48 }] },
      };
      await poll(2000);
      assert.equal(state.requests.length, before + 1, 'slow media must not hold up the next score');
      assert.ok(snapshot().includes('57') && snapshot().includes('"第3节"'));
      override = { ...game, version: 5, score: { home: 55, away: 48 }, periods: null };
      await poll(2000);
      assert.ok(snapshot().includes('55') && !snapshot().includes('"第3节"'));
      override = { ...game, version: 4 };
      await poll(2000);
      assert.ok(snapshot().includes('正在等待最新比分') && snapshot().includes('55'));
      hold = false;
      hooks.get('onHide')();
      assert.equal(timers.size, 0);
      override = { ...game, version: 6, status: 'FINAL', resultStatus: 'CONFIRMED', clock: null };
      hooks.get('onShow')();
      await settle();
      heldMedia();
      await settle();
      assert.ok(snapshot().includes('正式赛果已确认') && !snapshot().includes('撤回'));
      await poll(30000);
      override = undefined;
    }
    state.mode = 'gone';
    hooks.get('onPullDownRefresh')();
    await new Promise((resolve) => setImmediate(resolve));
    const cleared = snapshot();
    assert.ok(
      cleared.includes('公开链接已失效') && !cleared.includes(event.name),
      path + ' did not clear revoked data',
    );
    hooks.get('onHide')();
    hooks.get('onUnload')();
    assert.equal(timers.size, 0);
  }
  console.log(
    'PASS',
    target,
    size(dir),
    'bytes · 3 pages, score changes, corrections, slow media, foreground, final, revocation, cleanup (simulated host)',
  );
}
