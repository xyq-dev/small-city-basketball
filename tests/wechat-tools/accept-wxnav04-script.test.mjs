import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { TextDecoder } from 'node:util';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const scriptPath = path.join(repoRoot, 'docs/tasks/accept-wxnav04.ps1');
const cmdPath = path.join(repoRoot, 'docs/tasks/accept-wxnav04.cmd');
const pwsh = [process.env.PWSH, 'pwsh', path.join(os.homedir(), 'pwsh', 'pwsh')].find(
  (candidate) => candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
);

const navSource = [
  'const items = [',
  "  { key: 'Home', label: '首页', icon: 'home' },",
  "  { key: 'Events', label: '赛事', icon: 'event' },",
  "  { key: 'Live', label: '直播', icon: 'live' },",
  "  { key: 'Account', label: '我的', icon: 'account' },",
  '];',
  '',
].join('\n');

function git(cwd, args, extra = {}) {
  const result = execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'accept',
      GIT_AUTHOR_EMAIL: 'accept@example.com',
      GIT_COMMITTER_NAME: 'accept',
      GIT_COMMITTER_EMAIL: 'accept@example.com',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
      ...extra,
    },
  });
  return result.trim();
}

function writeNav(work) {
  const file = path.join(work, 'apps/wechat/components/navigation/index.js');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, navSource);
}

function commitAll(work, message) {
  git(work, ['add', '-A']);
  git(work, ['commit', '-m', message]);
}

function devSnapshot(dir) {
  return {
    head: git(dir, ['rev-parse', 'HEAD']),
    status: git(dir, ['status', '--porcelain', '--untracked-files=all']),
    tracked: fs.readFileSync(path.join(dir, 'tracked.txt'), 'utf8'),
    extra: fs.readFileSync(path.join(dir, 'keep.txt'), 'utf8'),
  };
}

function makeDev(root) {
  const dir = path.join(root, 'dev');
  fs.mkdirSync(dir);
  git(dir, ['init', '-b', 'main']);
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'original\n');
  commitAll(dir, 'dev base');
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'local edit\n');
  fs.writeFileSync(path.join(dir, 'keep.txt'), 'uncommitted\n');
  return dir;
}

function makeGithub(root) {
  const bare = path.join(root, 'github.git');
  const work = path.join(root, 'github-work');
  fs.mkdirSync(work);
  git(work, ['init', '-b', 'main']);
  fs.writeFileSync(path.join(work, 'README'), 'base\n');
  commitAll(work, 'base');
  git(root, ['init', '--bare', '-b', 'main', bare]);
  git(work, ['remote', 'add', 'origin', bare]);
  git(work, ['push', 'origin', 'HEAD:refs/heads/main']);
  writeNav(work);
  fs.writeFileSync(
    path.join(work, 'package.json'),
    JSON.stringify({ scripts: { 'test:wechat': 'node -e "require(\'fs\').writeFileSync(\'tested.txt\',\'ok\')"' } }),
  );
  commitAll(work, 'pull request');
  git(work, ['push', 'origin', 'HEAD:refs/heads/main']);
  const sha = git(work, ['rev-parse', 'HEAD']);
  git(bare, ['update-ref', 'refs/pull/72/head', sha]);
  return { bare, sha, work };
}

function runScript(args, env = {}) {
  const result = spawnSync(
    pwsh,
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...args],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_SYSTEM: '/dev/null',
        WECHAT_DEVTOOLS_CLI: '',
        ...env,
      },
    },
  );
  return {
    status: result.status,
    output: `${result.stdout || ''}\n${result.stderr || ''}`,
  };
}

test('acceptance script is UTF-8 with BOM and does not clone the local checkout', () => {
  const bytes = fs.readFileSync(scriptPath);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(bytes.includes(13) && bytes.includes(10), true);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(3));
  assert.match(text, /首页/);
  assert.match(text, /refs\/pull\/\$PullRequest\/head/);
  assert.match(text, /process\.stdout\.write/);
  assert.match(text, /\$versionCode -ne 0/);
  assert.doesNotMatch(text, /node -p/);
  assert.match(text, /https:\/\/github.com\/xyq-dev\/small-city-basketball\.git/);
  assert.match(text, /merge --ff-only/);
  assert.doesNotMatch(text, /clone --no-local/);
  assert.doesNotMatch(text, /reset --hard/);
  assert.doesNotMatch(text, /git -C \$DevDir/);
  assert.doesNotMatch(text, /git -C \$source/);
  const asSystemAnsi = new TextDecoder('gb18030').decode(bytes.subarray(3));
  assert.equal(asSystemAnsi.includes('首页'), false);

  const cmd = fs.readFileSync(cmdPath);
  assert.ok(
    [...cmd].every((byte) => byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte < 127)),
  );
  assert.match(cmd.toString('ascii'), /accept-wxnav04\.ps1/);
  assert.match(cmd.toString('ascii'), /ExecutionPolicy Bypass/);
});

test('PowerShell acceptance scenarios', { skip: pwsh ? false : 'pwsh is not installed on this runner' }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wxnav04-'));
  try {
    const dev = makeDev(root);
    const before = devSnapshot(dev);
    const { bare, sha, work } = makeGithub(root);
    const dest = path.join(root, 'accept');

    const first = runScript([
      '-Dest',
      dest,
      '-Github',
      bare,
      '-PullRequest',
      '72',
      '-DevDir',
      dev,
      '-SkipTests',
      '-SkipDevTools',
    ]);
    assert.equal(first.status, 0, first.output);
    assert.match(first.output, new RegExp(`验收提交 ${sha}`));
    assert.equal(git(dest, ['rev-parse', 'HEAD']), sha);
    assert.equal(path.resolve(git(dest, ['remote', 'get-url', 'origin'])), path.resolve(bare));
    assert.equal(git(dest, ['status', '--porcelain']), '');
    assert.deepEqual(devSnapshot(dev), before);

    const again = runScript([
      '-Dest',
      dest,
      '-Github',
      bare,
      '-PullRequest',
      '72',
      '-DevDir',
      dev,
      '-SkipTests',
      '-SkipDevTools',
    ]);
    assert.equal(again.status, 0, again.output);
    assert.equal(git(dest, ['rev-parse', 'HEAD']), sha);
    assert.equal(git(dest, ['status', '--porcelain']), '');
    assert.deepEqual(devSnapshot(dev), before);

    const missingDest = path.join(root, 'missing');
    const missing = runScript([
      '-Dest',
      missingDest,
      '-Github',
      bare,
      '-PullRequest',
      '99',
      '-DevDir',
      dev,
      '-SkipTests',
      '-SkipDevTools',
    ]);
    assert.notEqual(missing.status, 0);
    assert.match(missing.output, /没有 PR #99/);
    assert.equal(fs.existsSync(missingDest), false);
    assert.deepEqual(devSnapshot(dev), before);

    fs.writeFileSync(path.join(dest, 'local-note.txt'), 'keep this\n');
    const dirty = runScript([
      '-Dest',
      dest,
      '-Github',
      bare,
      '-PullRequest',
      '72',
      '-DevDir',
      dev,
      '-SkipTests',
      '-SkipDevTools',
    ]);
    assert.notEqual(dirty.status, 0);
    assert.match(dirty.output, /未提交修改/);
    assert.equal(fs.readFileSync(path.join(dest, 'local-note.txt'), 'utf8'), 'keep this\n');
    assert.equal(git(dest, ['rev-parse', 'HEAD']), sha);
    fs.unlinkSync(path.join(dest, 'local-note.txt'));

    fs.writeFileSync(path.join(dest, 'diverged.txt'), 'local commit\n');
    commitAll(dest, 'local only');
    const localHead = git(dest, ['rev-parse', 'HEAD']);
    const diverged = runScript([
      '-Dest',
      dest,
      '-Github',
      bare,
      '-PullRequest',
      '72',
      '-DevDir',
      dev,
      '-SkipTests',
      '-SkipDevTools',
    ]);
    assert.notEqual(diverged.status, 0, diverged.output);
    assert.match(diverged.output, /不能快进/);
    assert.equal(git(dest, ['rev-parse', 'HEAD']), localHead);
    assert.equal(fs.readFileSync(path.join(dest, 'diverged.txt'), 'utf8'), 'local commit\n');
    assert.deepEqual(devSnapshot(dev), before);

    const localBare = path.join(root, 'local.git');
    const localWork = path.join(root, 'local-work');
    git(root, ['init', '--bare', '-b', 'main', localBare]);
    git(root, ['clone', bare, localWork]);
    git(localWork, ['reset', '--hard', `${sha}^`]);
    git(localWork, ['remote', 'remove', 'origin']);
    git(localWork, ['remote', 'add', 'origin', localBare]);
    git(localWork, ['push', 'origin', 'HEAD:refs/heads/main']);
    const repaired = path.join(root, 'repaired');
    git(root, ['clone', localBare, repaired]);
    assert.notEqual(git(repaired, ['rev-parse', 'HEAD']), sha);
    assert.equal(path.resolve(git(repaired, ['remote', 'get-url', 'origin'])), path.resolve(localBare));
    const repair = runScript([
      '-Dest',
      repaired,
      '-Github',
      bare,
      '-PullRequest',
      '72',
      '-DevDir',
      dev,
      '-SkipDevTools',
    ]);
    assert.equal(repair.status, 0, repair.output);
    assert.equal(git(repaired, ['rev-parse', 'HEAD']), sha);
    assert.equal(path.resolve(git(repaired, ['remote', 'get-url', 'origin'])), path.resolve(bare));
    assert.equal(fs.readFileSync(path.join(repaired, 'tested.txt'), 'utf8'), 'ok');
    fs.unlinkSync(path.join(repaired, 'tested.txt'));
    assert.equal(git(repaired, ['status', '--porcelain']), '');
    assert.deepEqual(devSnapshot(dev), before);

    const cliLog = path.join(root, 'cli.log');
    const cli = path.join(root, 'cli.bat');
    fs.writeFileSync(
      cli,
      '#!/bin/sh\nprintf "%s\\n" "$*" >> "$ACCEPT_CLI_LOG"\nexit 0\n',
    );
    fs.chmodSync(cli, 0o755);
    const opened = runScript(
      ['-Dest', repaired, '-Github', bare, '-PullRequest', '72', '-DevDir', dev, '-SkipTests'],
      { WECHAT_DEVTOOLS_CLI: cli, ACCEPT_CLI_LOG: cliLog },
    );
    assert.equal(opened.status, 0, opened.output);
    assert.match(fs.readFileSync(cliLog, 'utf8'), /open --project/);
    assert.match(fs.readFileSync(cliLog, 'utf8'), /apps[\\/]wechat/);

    fs.writeFileSync(
      path.join(work, 'package.json'),
      JSON.stringify({ scripts: { 'test:wechat': 'node -e "process.exit(1)"' } }),
    );
    commitAll(work, 'fail tests');
    git(work, ['push', 'origin', 'HEAD:refs/heads/main']);
    const badSha = git(work, ['rev-parse', 'HEAD']);
    git(bare, ['update-ref', 'refs/pull/72/head', badSha]);
    const failedTests = runScript(
      ['-Dest', repaired, '-Github', bare, '-PullRequest', '72', '-DevDir', dev],
      { WECHAT_DEVTOOLS_CLI: cli, ACCEPT_CLI_LOG: cliLog },
    );
    assert.notEqual(failedTests.status, 0, failedTests.output);
    assert.match(failedTests.output, /测试未通过/);
    assert.equal(git(repaired, ['rev-parse', 'HEAD']), badSha);
    const logAfterFailure = fs.readFileSync(cliLog, 'utf8');
    assert.equal(logAfterFailure.split('\n').filter(Boolean).length, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
