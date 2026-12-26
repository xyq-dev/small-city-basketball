// Offline CI estimate. Only DevTools can measure the compiled main package.
const fs = require('node:fs');
const path = require('node:path');

const warningBytes = 1950 * 1024;
const limitBytes = 2048 * 1024;
// 581fe62b: sourceBytes() on a clean checkout, paired with the rounded preview error.
const baseline = { source: 2302797, compiled: 2072 * 1024 };

function sourceBytes(root) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const app = read('app.json');
  const config = read('project.config.json');
  const subpackages = app.subpackages ?? app.subPackages ?? [];
  const folders = subpackages.map(({ root }) => root.replace(/\/$/, ''));
  const files = new Set(['project.config.json', 'project.private.config.json']);
  const suffixes = [];
  for (const rule of config.packOptions?.ignore ?? []) {
    if (rule.type === 'file') files.add(rule.value);
    else if (rule.type === 'folder') folders.push(rule.value.replace(/\/$/, ''));
    else if (rule.type === 'suffix') suffixes.push(rule.value);
    // Unknown rules are conservatively counted, never silently subtracted.
  }
  let bytes = 0;
  function visit(directory) {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      const relative = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!folders.includes(relative)) visit(relative);
      } else if (!files.has(relative) && !suffixes.some((suffix) => relative.endsWith(suffix))) {
        bytes += fs.statSync(path.join(root, relative)).size;
      }
    }
  }
  visit('');
  return bytes;
}

function checkSize({ source, measured }) {
  const actual = measured !== undefined;
  const bytes = actual ? measured : baseline.compiled + source - baseline.source;
  if (actual && (!Number.isSafeInteger(bytes) || bytes <= 0))
    throw new Error('Expected a positive integer main-package byte count from DevTools');
  const warning = bytes >= warningBytes;
  const failed = actual && bytes > limitBytes;
  const kib = (n) => (n / 1024).toFixed(1);
  const kind = actual ? 'DevTools main package' : 'Estimated main package (verify with DevTools)';
  const remaining = limitBytes - bytes;
  const room = remaining < 0 ? 'over limit' : 'remaining';
  const value = actual ? `${bytes} B (${kib(bytes)} KiB)` : `${kib(bytes)} KiB`;
  const gap = actual ? Math.abs(remaining) + ' B' : kib(Math.abs(remaining)) + ' KiB';
  const message = `${kind}: ${value}, ${gap} ${room}. Warning at 1950 KiB, limit 2048 KiB.`;
  return { bytes, warning, failed, message };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const root = path.resolve(__dirname, '../apps/wechat');
  let result;
  if (!args.length) {
    const source = sourceBytes(root);
    console.log(
      'WeChat main source: ' +
        source +
        ' B (delta vs 581fe62b: ' +
        (source - baseline.source) +
        ' B)',
    );
    result = checkSize({ source });
  } else if (args.length === 2 && args[0] === '--main-bytes' && /^\d+$/.test(args[1])) {
    result = checkSize({ measured: Number(args[1]) });
  } else {
    throw new Error('Usage: node scripts/check-wechat-main-size.cjs [--main-bytes BYTES]');
  }
  if (result.warning) {
    const level = result.failed ? 'error' : 'warning';
    console.warn(
      (process.env.GITHUB_ACTIONS ? '::' + level + '::' : level + ': ') + result.message,
    );
  } else {
    console.log(result.message);
  }
  if (result.failed) process.exitCode = 1;
}

module.exports = { sourceBytes, checkSize };
