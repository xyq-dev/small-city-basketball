const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage, loadComponent } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');

const root = path.resolve(__dirname, '..');
const assets = path.join(root, 'assets/approved-ui');
const sources = path.resolve(root, '../../tools/wechat-icons/src');
const tones = ['navy', 'orange', 'gray', 'white', 'green'];
const registry = require('../utils/icon-registry');
const originals = [
  'home',
  'event',
  'live',
  'account',
  'calendar',
  'ranking',
  'player',
  'teams',
  'registration',
  'booking',
  'order',
  'join',
  'upload',
  'replay',
  'follow',
  'reminder',
];

function png(file) {
  const bytes = fs.readFileSync(file);
  assert.ok(bytes.subarray(1, 4).toString() === 'PNG', file);
  // IHDR: width, height, bit depth, colour type (6 = RGBA).
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colour: bytes[25] };
}
function templates(directory, found = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== 'test') templates(file, found);
    else if (entry.name.endsWith('.wxml')) found.push(file);
  }
  return found;
}

test('legacy icon library retains every transparent 120px PNG tone alongside the imported UI001 vectors', () => {
  const names = fs.readdirSync(sources).map((file) => file.replace(/\.svg$/, ''));
  assert.ok(names.length >= 28);
  for (const name of names) {
    assert.match(fs.readFileSync(path.join(sources, name + '.svg'), 'utf8'), /currentColor/);
    for (const tone of tones) {
      const info = png(path.join(assets, 'icon-' + name + '-' + tone + '.png'));
      assert.deepEqual(info, { width: 120, height: 120, colour: 6 }, name + '-' + tone);
    }
  }
  assert.deepEqual(
    fs.readdirSync(assets).filter((file) => /^icon-.*\.svg$/.test(file)),
    [],
  );
});

test('approved originals are independent SVGs and have native 192px RGBA renderings', () => {
  const files = fs.readdirSync(path.join(root, 'assets/icon-v4'));
  assert.deepEqual(
    files.filter((file) => file.endsWith('.svg')).sort(),
    originals.map((name) => name + '.svg').sort(),
  );
  assert.deepEqual(
    files.filter((file) => file.endsWith('.png')).sort(),
    originals.map((name) => name + '.png').sort(),
  );
  for (const name of originals) {
    const svg = fs.readFileSync(path.join(root, 'assets/icon-v4', name + '.svg'), 'utf8');
    assert.match(svg, /viewBox="0 0 64 64"/);
    assert.doesNotMatch(svg, /<(?:image|text|script|foreignObject)\b|(?:href|src)=/i);
    assert.deepEqual(
      png(path.join(root, 'assets/icon-v4', name + '.png')),
      { width: 192, height: 192, colour: 6 },
      name,
    );
    assert.equal(registry.duotoneIcons['icon-' + name], '/assets/icon-v4/' + name + '.png');
  }
  for (const [alias, name] of Object.entries({
    schedule: 'calendar',
    standings: 'ranking',
    receipt: 'order',
    transaction: 'order',
    bell: 'reminder',
    media: 'replay',
  })) {
    assert.equal(registry.duotoneIcons['icon-' + alias], registry.duotoneIcons['icon-' + name]);
  }
});

test('every literal icon name/tone in native templates resolves to an approved asset', () => {
  for (const file of templates(root)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const [tag] of source.matchAll(/<(?:scb-icon|figma-icon)\b[^>]*>/g)) {
      const name = /\bname="([a-z-]+)"/.exec(tag);
      const tone = /\btone="([a-z]+)"/.exec(tag);
      if (!name) continue; // dynamic names are checked by nav rendering
      const key = 'icon-' + name[1];
      const duotone = registry.duotoneIcons[key];
      const vector = registry.vectorIcons[key];
      const legacy = registry.pngIcons[key];
      const value = tone ? tone[1] : 'navy';
      assert.ok(duotone || vector || legacy, path.relative(root, file) + ': ' + name[1]);
      if (duotone) assert.ok(fs.existsSync(path.join(root, duotone)));
      if (vector) {
        for (const variant of ['figma', 'uir01/icons']) {
          assert.ok(fs.existsSync(path.join(root, 'assets', variant, vector + '.svg')), vector);
        }
      }
      if (legacy) {
        assert.ok(registry.pngTones['tone-' + value], value);
        assert.ok(
          fs.existsSync(path.join(assets, 'icon-' + legacy + '-' + value + '.png')),
          legacy,
        );
      }
    }
  }
  for (const key of ['search', 'privacy', 'help', 'grid']) {
    assert.ok(registry.vectorIcons['icon-' + key] || registry.pngIcons['icon-' + key]);
    assert.equal(registry.duotoneIcons['icon-' + key], undefined, key);
  }
});

test('Four destinations use V4 or the LIVEUI03 spectator icons and exactly one active item', () => {
  for (const active of ['Home', 'Events', 'Live', 'Account']) {
    const nav = loadComponent({
      root,
      route: 'components/navigation/index',
      properties: { active },
    });
    assert.deepEqual(
      nav.instance.data.items.map((item) => item.icon),
      ['home', 'event', 'live', 'account'],
    );
  }
  for (const [route, active, data] of [
    ['pages/home/index', 'Home'],
    ['pages/watch/index', 'Events'],
    ['pages/watch/index', 'Live', { liveOnly: true }],
    ['pages/account/index', 'Account'],
  ]) {
    const preview = buildPreview({ root, route, data });
    const files = preview.assets.map((asset) => asset.path);
    const simple = active === 'Live' || active === 'Account';
    const names = ['home', 'event', 'live', 'account'];
    const keys = ['Home', 'Events', 'Live', 'Account'];
    const selected = names[keys.indexOf(active)];
    for (const name of names) {
      const icon =
        active === 'Live'
          ? 'assets/live03/' + name + '.svg'
          : simple && name !== selected
            ? 'assets/simple/tab-' + name + '.svg'
            : 'assets/icon-v4/' + name + '.png';
      assert.ok(files.includes(icon), route + ': ' + icon);
    }
    if (active === 'Live') {
      assert.equal(
        (preview.phone.split('<body>')[1].match(/class="figma-nav__camera"/g) || []).length,
        1,
      );
      assert.equal(
        (preview.phone.split('<body>')[1].match(/class="figma-nav__muted"/g) || []).length,
        3,
      );
    } else {
      const tabs = preview.components
        .filter((component) => component.tag === 'figma-icon')
        .slice(simple ? -1 : -4);
      assert.deepEqual(
        tabs.map((item) => item.properties.name),
        simple ? [selected] : names,
      );
      assert.deepEqual(
        tabs.map((item) => item.properties.size),
        simple ? [26] : keys.map((key) => (key === active ? 30 : 26)),
      );
    }
    const current = preview.phone.matchAll(
      /class="figma-nav__item is-active"[^>]*data-key="([^"]+)"/g,
    );
    assert.deepEqual(
      Array.from(current, (match) => match[1]),
      [active],
    );
  }
  const html = fs.readFileSync(path.join(root, 'components/navigation/index.wxml'), 'utf8');
  assert.match(html, /<figma-icon/);
  assert.match(html, /active=/);
  assert.doesNotMatch(html, /nav-dot/);
});

test('rebuilt home entries use mapped Figma icons; positions keep labels and filters', () => {
  const html = fs.readFileSync(path.join(root, 'pages/home/index.wxml'), 'utf8');
  for (const name of [
    'name="ranking"',
    'name="event"',
    'name="calendar"',
    'name="upload"',
    'name="player"',
    'name="court"',
    'name="camera"',
  ])
    assert.match(html, new RegExp(name.replace('.', '\\.')));
  assert.match(html, /data-position="\{\{item\.code\}\}"/);
  const h = loadPage({ root, route: 'pages/home/index' });
  h.page.openCourt();
  h.page.openReferee();
  h.page.openTeamData();
  assert.deepEqual(
    h.wx.calls.filter((call) => call.type === 'navigateTo').map((call) => call.url),
    [
      '/pages/local/index?kind=COURT',
      '/pages/local/index?kind=REFEREE',
      '/pages/public-archive/index?kind=TEAM',
    ],
  );
  assert.deepEqual(
    h.page.data.positions.map((p) => [p.code, p.name, p.icon]),
    [
      ['PG', '控卫', 'pos-pg'],
      ['SG', '分卫', 'pos-sg'],
      ['SF', '小前', 'pos-sf'],
      ['PF', '大前', 'pos-pf'],
      ['C', '中锋', 'pos-c'],
    ],
  );
  for (const position of h.page.data.positions)
    assert.ok(fs.existsSync(path.join(assets, 'icon-' + position.icon + '-navy.png')));
});

test('no Unicode glyph or dot is used as a functional icon inside buttons', () => {
  const figmaSectionLink =
    /^<button class="home-section__more" bindtap="(?:openEvents|openLocal)" disabled="\{\{uiPreview\}\}">(?:更多赛事|查看全部|全部赛事) ›<\/button>$/;
  for (const file of templates(root)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const [button] of source.matchAll(/<button\b[\s\S]*?<\/button>/g)) {
      if (figmaSectionLink.test(button.replace(/\r\n/g, '\n'))) continue;
      assert.doesNotMatch(button, /[⋯●○✓✔＋→←›‹]/, path.relative(root, file));
    }
    // Dropdown indicators (also in pickers) must be the chevron icon, never a glyph.
    assert.doesNotMatch(source, /[⌄⌃ˇ∨]/, path.relative(root, file));
  }
});
