const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const directory = require('../utils/directory');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const brandPath = path.join(root, 'assets/home/header-brandmark-3-39.svg');
const brandExpected = 'AA0CEC08D2FD1AB0262674FFC5EAAAE65E20E373322689DD68CAEA8E18C33EC7';

const crlfToLf = (bytes) => {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0x0d && bytes[i + 1] === 0x0a) {
      parts.push(0x0a);
      i += 1;
    } else parts.push(bytes[i]);
  }
  return Buffer.from(parts);
};

const brandIdentity = (bytes) =>
  createHash('sha256').update(crlfToLf(bytes)).digest('hex').toUpperCase();

test('a successful empty directory is distinct from loading, failure and rows', () => {
  assert.equal(
    directory.successfulEmpty({ loaded: true, loading: false, error: '', items: [] }),
    true,
  );
  assert.equal(
    directory.successfulEmpty({ loaded: false, loading: true, error: '', items: [] }),
    false,
  );
  assert.equal(
    directory.successfulEmpty({ loaded: false, loading: false, error: '读取失败', items: [] }),
    false,
  );
  assert.equal(
    directory.successfulEmpty({
      loaded: true,
      loading: false,
      error: '',
      items: [{ publicEventId: 'a', name: '合成冬季杯' }],
    }),
    false,
  );
});

test('UIR01 events binds real directory rows and separate loading, error and empty states', () => {
  const page = read('pages/watch/index.wxml');
  const script = read('pages/watch/index.js');
  const style = read('styles/uir01-core.wxss');
  assert.equal(page.includes('城市篮球邀请赛'), false);
  assert.match(page, /city-label="\{\{!figmaState \? citySelection.label : ''\}\}"/);
  assert.match(page, /wx:elif="\{\{directoryEmpty\}\}"/);
  assert.match(page, /bindtap="pickDirGroup"/);
  assert.match(page, /bind:action="resetDirGroup"/);
  assert.match(page, /bindtap="clearDirCity"/);
  assert.match(page, /bindtap="chooseCity"/);
  assert.match(script, /directory\.successfulEmpty\(/);
  assert.match(script, /resetDirGroup\(\)/);
  assert.doesNotMatch(script, /items\[0\]/);
  assert.ok(page.indexOf('id="watch-directory"') < page.indexOf('赛事入口'));
  for (const id of ['watch-private', 'watch-recent', 'watch-link-entry'])
    assert.ok(page.includes(`id="${id}"`), id);
  assert.match(style, /\.uir01-page \.uir01-tab[^}]*min-height:44px/s);
  assert.match(style, /\.uir01-page \.uir01-tab\.is-active[^}]*background:#132c49/s);
});

test('the local active tab wins its own rule and only the local title is 21/30', () => {
  const local = read('pages/local/index.wxss');
  const shared = read('styles/figma-pages.wxss');
  assert.match(
    local,
    /\.local-rebuild \.local-tabs > \.local-tab\.is-active[^}]*background:#132c49[^}]*color:#fff/s,
  );
  assert.match(
    local,
    /\.local-rebuild \.local-summary \.figma-title[^}]*font-size:21px[^}]*font-weight:700[^}]*line-height:30px/s,
  );
  assert.match(shared, /\.figma-title\s*\{[^}]*font-size:\s*18px[^}]*line-height:\s*26px/s);
  assert.match(read('pages/local/index.wxml'), /kind==='COURT' \? 'is-selected'/);
  assert.match(read('pages/local/index.js'), /kind: 'COURT'/);
});

test('the white header uses the Figma 3:39 export and the home header stays separate', () => {
  const header = read('components/header/index.wxml');
  const asset = fs.readFileSync(brandPath);
  assert.equal(brandIdentity(asset), brandExpected);
  assert.match(asset.toString('utf8'), /mask0_3_39/);
  assert.match(header, /mode==='home'[\s\S]*header-brandmark-35-41\.svg/);
  assert.match(header, /mode==='account'[\s\S]*header-brandmark-3-39\.svg/);
  assert.match(read('components/v3-chrome/index.wxml'), /src="\/assets\/home\/brandmark\.svg"/);
  assert.match(read('pages/home/index.wxml'), /mode="uir01" name="event"/);
  assert.match(read('components/navigation/index.wxml'), /name="\{\{item\.icon\}\}"/);
  assert.match(read('components/navigation/index.js'), /icon: 'teams'/);
});

test('brand identity treats CRLF as LF and still rejects other asset changes', () => {
  const lf = crlfToLf(fs.readFileSync(brandPath));
  const crlf = Buffer.from(
    Array.from(lf, (byte) => (byte === 0x0a ? [0x0d, 0x0a] : [byte])).flat(),
  );
  assert.equal(brandIdentity(lf), brandExpected);
  assert.equal(brandIdentity(crlf), brandExpected);
  assert.notEqual(
    createHash('sha256').update(lf).digest('hex'),
    createHash('sha256').update(crlf).digest('hex'),
  );
  const changed = Buffer.from(lf);
  const at = changed.indexOf('mask0_3_39');
  assert.notEqual(at, -1);
  changed[at + 'mask0_3_39'.length - 1] = '8'.charCodeAt(0);
  assert.notEqual(brandIdentity(changed), brandExpected);
});

test('UIR01 team actions remain gated by the current team capability and preserve onboarding destinations', () => {
  const page = read('pages/teams/index.wxml');
  const style = read('styles/uir01-core.wxss');
  assert.match(page, /bindtap="events"[^>]*!primaryTeam.canRegister/);
  assert.match(page, /data-id="\{\{primaryTeam.id\}\}" bindtap="team"/);
  for (const destination of ['team-request', 'team-join', 'public-archive'])
    assert.ok(page.includes(`data-page="${destination}"`), destination);
  assert.match(style, /\.uir01-page \.uir01-menu-row[^}]*min-height:52px/s);
});
