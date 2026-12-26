const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const unused = [
  'assets/home/service-court.png',
  'assets/home/service-referee.png',
  'assets/home/icon-player.png',
  'assets/home/icon-team.png',
  'assets/home/icon-trophy.png',
  'assets/home/icon-video.png',
  'assets/approved-ui/court-night.jpg',
  'assets/approved-ui/player-sample-a.jpg',
  'assets/approved-ui/player-sample-b.jpg',
  'assets/approved-ui/player-sample-a-hero.jpg',
  'assets/approved-ui/player-sample-b-hero.jpg',
];

test('preview packaging leaves tests and unused photos in the repo but out of the mini program', () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'project.config.json'), 'utf8'));
  const ignore = config.packOptions && config.packOptions.ignore;
  assert.ok(Array.isArray(ignore));
  assert.ok(ignore.some((item) => item.type === 'folder' && item.value === 'test'));
  assert.ok(ignore.some((item) => item.type === 'suffix' && item.value === '.md'));
  for (const file of unused) {
    assert.ok(fs.existsSync(path.join(root, file)), file);
    assert.ok(
      ignore.some((item) => item.type === 'file' && item.value === file),
      file,
    );
  }
  const runtime = [];
  for (const dir of ['pages', 'components', 'utils', 'styles']) {
    for (const file of fs.readdirSync(path.join(root, dir), { recursive: true })) {
      if (typeof file === 'string' && /\.(js|wxml|wxss|json)$/.test(file))
        runtime.push(path.join(root, dir, file));
    }
  }
  runtime.push(path.join(root, 'app.js'), path.join(root, 'app.json'), path.join(root, 'app.wxss'));
  const names = unused.map((file) => path.basename(file));
  for (const file of runtime) {
    const source = fs.readFileSync(file, 'utf8');
    for (const name of names) assert.ok(!source.includes(name), file + ' references ' + name);
    // A generated home icon path would bypass the literal filename check above.
    assert.doesNotMatch(source, /assets\/home\/(?:icon-|service-)?(?:\{\{|\$\{|['"`])/, file);
    assert.doesNotMatch(source, /(?:^|[^A-Za-z])test\//);
  }
});

const { sourceBytes, checkSize } = require('../../../scripts/check-wechat-main-size.cjs');

test('main size follows subpackage boundaries and exact ignore rules', (t) => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'scb-main-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name, contents) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  };
  const manifest = JSON.stringify({ subpackages: [{ root: 'pages/team' }] });
  write('app.json', manifest);
  write(
    'project.config.json',
    JSON.stringify({
      packOptions: {
        ignore: [
          { type: 'folder', value: 'test' },
          { type: 'file', value: 'assets/legacy.png' },
          { type: 'suffix', value: '.md' },
        ],
      },
    }),
  );
  for (const file of [
    'project.private.config.json',
    'pages/team/index.js',
    'test/sample.js',
    'assets/legacy.png',
    'docs/readme.md',
  ])
    write(file, 'excluded');
  write('pages/teams/index.js', '球队');
  write('assets/legacy.png.bak', 'kept');
  assert.equal(sourceBytes(dir), Buffer.byteLength(manifest + '球队kept'));
});

test('1950 KiB warns, only confirmed overflow fails, and estimates never block preview', () => {
  assert.equal(checkSize({ measured: 1950 * 1024 - 1 }).warning, false);
  assert.equal(checkSize({ measured: 1950 * 1024 }).warning, true);
  assert.equal(checkSize({ measured: 2048 * 1024 }).failed, false);
  const over = checkSize({ measured: 2048 * 1024 + 1 });
  assert.equal(over.failed, true);
  assert.match(over.message, /1 B over limit/);
  assert.throws(() => checkSize({ measured: 0 }), /positive integer/);
  const prior = checkSize({ source: 2302797 });
  assert.equal(prior.bytes, 2072 * 1024);
  assert.equal(prior.warning, true);
  assert.equal(prior.failed, false);
  assert.equal(checkSize({ source: 2302797 - 185787 }).warning, false);
});
