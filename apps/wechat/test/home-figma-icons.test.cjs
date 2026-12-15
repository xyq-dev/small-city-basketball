const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const crlfToLf = (bytes) => {
  const parts = [];
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] === 0x0d && bytes[index + 1] === 0x0a) {
      parts.push(0x0a);
      index += 1;
    } else parts.push(bytes[index]);
  }
  return Buffer.from(parts);
};
const assetIdentity = (bytes) =>
  crypto.createHash('sha256').update(crlfToLf(bytes)).digest('hex').toUpperCase();

test('WXICON04 home uses the approved 38px duotone quick icons separately from the Live bottom destination', () => {
  const home = read('pages/home/index.wxml');
  for (const icon of ['ranking', 'event', 'calendar', 'upload'])
    assert.match(home, new RegExp('<figma-icon mode="uir01" name="' + icon + '" size="38"'));
  assert.match(home, /<scb-nav mode="uir01" active="Home"/);
  assert.match(read('components/navigation/index.js'), /key: 'Live', label: '直播', icon: 'live'/);
});

test('home header slots use the exact transparent Figma exports and recorded fingerprints', () => {
  const manifest = JSON.parse(read('test/fixtures/home-figma-icons.json'));
  const header = read('components/header/index.wxml');
  assert.equal(manifest.fileKey, 'QpKOskViUwHFVqSG3uYR9X');
  assert.equal(manifest.frameNodeId, '35:38');
  assert.deepEqual(
    manifest.assets.map(({ nodeId }) => nodeId),
    ['35:41', '35:53', '35:56', '35:60'],
  );

  for (const asset of manifest.assets) {
    const source = read(asset.path);
    const bytes = fs.readFileSync(path.join(root, asset.path));
    assert.equal(
      assetIdentity(bytes),
      asset.sha256,
      `${asset.slot} bytes changed without a Figma export review`,
    );
    assert.match(
      header,
      new RegExp(`src="/${asset.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`),
      `${asset.slot} must remain bound to its audited home-only asset`,
    );
    assert.match(
      source,
      new RegExp(`<svg[^>]*width="${asset.width}"[^>]*height="${asset.height}"`),
    );
    assert.doesNotMatch(source, /<rect\b/, `${asset.slot} must retain a transparent background`);
    assert.ok(asset.wholeNodeExportSha256);
    assert.ok(asset.transparentLayerSha256.length >= 1);
  }

  assert.match(read(manifest.assets[0].path), /stroke-width="3\.2"/);
  assert.match(read(manifest.assets[1].path), /stroke="white"[^>]*stroke-width="1\.8"/);
  assert.match(read(manifest.assets[2].path), /fill="white"[^>]*stroke="white"/);
  assert.match(read(manifest.assets[3].path), /stroke="#63758B"/);
  assert.doesNotMatch(header, /https:\/\/www\.figma\.com\/api\/mcp\/asset\//);
});

test('home header identity treats CRLF as LF and still rejects path or color changes', () => {
  const manifest = JSON.parse(read('test/fixtures/home-figma-icons.json'));
  const brand = manifest.assets[0];
  const lf = crlfToLf(fs.readFileSync(path.join(root, brand.path)));
  const crlf = Buffer.from(
    Array.from(lf, (byte) => (byte === 0x0a ? [0x0d, 0x0a] : [byte])).flat(),
  );
  assert.equal(assetIdentity(lf), brand.sha256);
  assert.equal(assetIdentity(crlf), brand.sha256);
  assert.notEqual(
    crypto.createHash('sha256').update(lf).digest('hex'),
    crypto.createHash('sha256').update(crlf).digest('hex'),
  );

  const pathChanged = Buffer.from(lf);
  const pathMarker = Buffer.from('M14 26.6');
  const pathAt = pathChanged.indexOf(pathMarker);
  assert.notEqual(pathAt, -1);
  pathChanged[pathAt + 1] = '5'.charCodeAt(0);
  assert.notEqual(assetIdentity(pathChanged), brand.sha256);

  const colorChanged = Buffer.from(lf);
  const colorMarker = Buffer.from('stroke="white"');
  const colorAt = colorChanged.indexOf(colorMarker);
  assert.notEqual(colorAt, -1);
  colorChanged[colorAt + 'stroke="'.length] = 'x'.charCodeAt(0);
  assert.notEqual(assetIdentity(colorChanged), brand.sha256);
});

test('UIR01 event card uses a full width 12px surface and wrapping status/title', () => {
  const styles = read('styles/uir01-core.wxss');
  assert.match(styles, /\.uir01-card\s*\{[^}]*width:100%[^}]*border-radius:12px/s);
  assert.match(
    styles,
    /\.uir01-card__title\s*\{[^}]*font-size:20px[^}]*line-height:30px[^}]*overflow-wrap:anywhere/s,
  );
  assert.match(styles, /\.uir01-card__status\s*\{[^}]*font-size:12px[^}]*line-height:18px/s);
  assert.doesNotMatch(styles, /\.uir01-card__status\s*\{[^}]*white-space:nowrap/s);
});
