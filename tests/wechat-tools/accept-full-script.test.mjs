import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { TextDecoder } from 'node:util';

function findPwsh() {
  const candidates = [process.env.PWSH, path.join(os.homedir(), 'pwsh', 'pwsh')].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  for (const command of ['pwsh', 'powershell.exe']) {
    try {
      const found = execFileSync(locator, [command], { encoding: 'utf8' })
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
      if (found && fs.existsSync(found)) return found;
    } catch {
      /* The next command name may exist. */
    }
  }
  return undefined;
}

const repoRoot = path.resolve(import.meta.dirname, '../..');
const scriptPath = path.join(repoRoot, 'docs/tasks/accept-full.ps1');
const cmdPath = path.join(repoRoot, 'docs/tasks/accept-full.cmd');
const branch = 'cursor/full-acceptance-74f3';
const pwsh = findPwsh();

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
    JSON.stringify({
      scripts: { 'test:wechat': "node -e \"require('fs').writeFileSync('tested.txt','ok')\"" },
    }),
  );
  commitAll(work, 'acceptance branch');
  const sha = git(work, ['rev-parse', 'HEAD']);
  git(work, ['push', 'origin', `HEAD:refs/heads/${branch}`]);
  return { bare, sha, work };
}

function writeFakeCli(file) {
  if (process.platform === 'win32') {
    fs.writeFileSync(
      file,
      ['@echo off', '>>"%ACCEPT_CLI_LOG%" echo %*', 'exit /b 0', ''].join('\r\n'),
    );
    return;
  }
  fs.writeFileSync(file, '#!/bin/sh\nprintf "%s\\n" "$*" >> "$ACCEPT_CLI_LOG"\nexit 0\n');
  fs.chmodSync(file, 0o755);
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
        SCB_DEVTOOLS_SEARCH: '',
        ...env,
      },
    },
  );
  return {
    status: result.status,
    output: `${result.stdout || ''}\n${result.stderr || ''}`,
  };
}

test('full acceptance script is UTF-8 with BOM and does not clone the local checkout', () => {
  const bytes = fs.readFileSync(scriptPath);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(bytes.includes(13) && bytes.includes(10), true);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(3));
  assert.match(text, /首页/);
  assert.match(text, /refs\/heads\/\$Branch/);
  assert.match(text, /\[string\]\$Branch = 'main'/);
  assert.match(text, /SCB_DEVTOOLS_SEARCH/);
  assert.match(text, /process\.stdout\.write/);
  assert.match(text, /\$versionCode -ne 0/);
  assert.doesNotMatch(text, /node -p/);
  assert.match(text, /https:\/\/github.com\/xyq-dev\/small-city-basketball\.git/);
  assert.match(text, /merge --ff-only/);
  assert.match(text, /请在开发者工具中导入/);
  assert.match(text, /exit 2/);
  assert.doesNotMatch(text, /clone --no-local/);
  assert.doesNotMatch(text, /reset --hard/);
  assert.doesNotMatch(text, /git -C \$DevDir/);
  assert.doesNotMatch(text, /git -C \$source/);
  const asSystemAnsi = new TextDecoder('gb18030').decode(bytes.subarray(3));
  assert.equal(asSystemAnsi.includes('首页'), false);

  const cmd = fs.readFileSync(cmdPath);
  const cmdText = cmd.toString('utf8');
  const marker = '# FULLACC01-SCRIPT';
  const markerAt = cmdText.indexOf(marker);
  assert.ok(markerAt > 0);
  const header = cmdText.slice(0, markerAt);
  assert.match(header, /ExecutionPolicy Bypass/);
  assert.doesNotMatch(header, /accept-full\.ps1/);
  assert.equal(cmdText.slice(markerAt).replace(/\r\n/g, '\n'), text.replace(/\r\n/g, '\n'));
});

test(
  'PowerShell full acceptance scenarios',
  { skip: pwsh ? false : 'pwsh is not installed on this runner' },
  () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fullacc-'));
    try {
      const dev = makeDev(root);
      const before = devSnapshot(dev);
      const { bare, sha, work } = makeGithub(root);
      const dest = path.join(root, 'accept');
      const common = ['-Github', bare, '-Branch', branch, '-DevDir', dev];

      const first = runScript(['-Dest', dest, ...common, '-SkipTests', '-SkipDevTools']);
      assert.equal(first.status, 0, first.output);
      assert.match(first.output, new RegExp(`验收提交 ${sha}`));
      assert.equal(git(dest, ['rev-parse', 'HEAD']), sha);
      assert.equal(path.resolve(git(dest, ['remote', 'get-url', 'origin'])), path.resolve(bare));
      assert.equal(git(dest, ['status', '--porcelain']), '');
      assert.deepEqual(devSnapshot(dev), before);

      const again = runScript(['-Dest', dest, ...common, '-SkipTests', '-SkipDevTools']);
      assert.equal(again.status, 0, again.output);
      assert.equal(git(dest, ['rev-parse', 'HEAD']), sha);
      assert.deepEqual(devSnapshot(dev), before);

      const missingDest = path.join(root, 'missing');
      const missing = runScript([
        '-Dest',
        missingDest,
        '-Github',
        bare,
        '-Branch',
        'cursor/missing-74f3',
        '-DevDir',
        dev,
        '-SkipTests',
        '-SkipDevTools',
      ]);
      assert.notEqual(missing.status, 0);
      assert.match(missing.output, /没有分支 cursor\/missing-74f3/);
      assert.equal(fs.existsSync(missingDest), false);
      assert.deepEqual(devSnapshot(dev), before);

      fs.writeFileSync(path.join(dest, 'local-note.txt'), 'keep this\n');
      const dirty = runScript(['-Dest', dest, ...common, '-SkipTests', '-SkipDevTools']);
      assert.notEqual(dirty.status, 0);
      assert.match(dirty.output, /未提交修改/);
      assert.equal(fs.readFileSync(path.join(dest, 'local-note.txt'), 'utf8'), 'keep this\n');
      assert.equal(git(dest, ['rev-parse', 'HEAD']), sha);
      fs.unlinkSync(path.join(dest, 'local-note.txt'));

      fs.writeFileSync(path.join(dest, 'diverged.txt'), 'local commit\n');
      commitAll(dest, 'local only');
      const localHead = git(dest, ['rev-parse', 'HEAD']);
      const diverged = runScript(['-Dest', dest, ...common, '-SkipTests', '-SkipDevTools']);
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
      const repair = runScript(['-Dest', repaired, ...common, '-SkipDevTools']);
      assert.equal(repair.status, 0, repair.output);
      assert.equal(git(repaired, ['rev-parse', 'HEAD']), sha);
      assert.equal(
        path.resolve(git(repaired, ['remote', 'get-url', 'origin'])),
        path.resolve(bare),
      );
      assert.equal(fs.readFileSync(path.join(repaired, 'tested.txt'), 'utf8'), 'ok');
      fs.unlinkSync(path.join(repaired, 'tested.txt'));
      assert.equal(git(repaired, ['status', '--porcelain']), '');
      assert.deepEqual(devSnapshot(dev), before);

      const absent = runScript(['-Dest', repaired, ...common, '-SkipTests']);
      assert.equal(absent.status, 2, absent.output);
      assert.match(absent.output, /请在开发者工具中导入/);
      assert.match(absent.output, /apps[\\/]wechat/);
      assert.deepEqual(devSnapshot(dev), before);

      const cliLog = path.join(root, 'cli.log');
      const cli = path.join(root, 'cli.bat');
      writeFakeCli(cli);
      const opened = runScript(['-Dest', repaired, ...common, '-SkipTests'], {
        WECHAT_DEVTOOLS_CLI: cli,
        ACCEPT_CLI_LOG: cliLog,
      });
      assert.equal(opened.status, 0, opened.output);
      assert.match(fs.readFileSync(cliLog, 'utf8'), /open --project/);
      assert.match(fs.readFileSync(cliLog, 'utf8'), /apps[\\/]wechat/);

      git(bare, ['update-ref', 'refs/heads/main', sha]);
      const merged = path.join(root, 'merged');
      const fromMain = runScript([
        '-Dest',
        merged,
        '-Github',
        bare,
        '-DevDir',
        dev,
        '-SkipTests',
        '-SkipDevTools',
      ]);
      assert.equal(fromMain.status, 0, fromMain.output);
      assert.match(fromMain.output, /分支 main/);
      assert.equal(git(merged, ['rev-parse', 'HEAD']), sha);
      assert.deepEqual(devSnapshot(dev), before);

      fs.writeFileSync(
        path.join(work, 'package.json'),
        JSON.stringify({ scripts: { 'test:wechat': 'node -e "process.exit(1)"' } }),
      );
      commitAll(work, 'fail tests');
      git(work, ['push', 'origin', `HEAD:refs/heads/${branch}`]);
      const badSha = git(work, ['rev-parse', 'HEAD']);
      const failedTests = runScript(['-Dest', repaired, ...common], {
        WECHAT_DEVTOOLS_CLI: cli,
        ACCEPT_CLI_LOG: cliLog,
      });
      assert.notEqual(failedTests.status, 0, failedTests.output);
      assert.match(failedTests.output, /测试未通过/);
      assert.equal(git(repaired, ['rev-parse', 'HEAD']), badSha);
      const logAfterFailure = fs.readFileSync(cliLog, 'utf8');
      assert.equal(logAfterFailure.split('\n').filter(Boolean).length, 1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  },
);

test(
  'Windows cmd entry executes the embedded acceptance script',
  { skip: process.platform === 'win32' ? false : 'accept-full.cmd is executed on Windows' },
  () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fullacc-cmd-'));
    try {
      const dev = makeDev(root);
      const before = devSnapshot(dev);
      const { bare, sha } = makeGithub(root);
      const dest = path.join(root, 'accept');
      const result = spawnSync(
        'cmd.exe',
        [
          '/d',
          '/c',
          cmdPath,
          '-Dest',
          dest,
          '-Github',
          bare,
          '-Branch',
          branch,
          '-DevDir',
          dev,
          '-SkipDevTools',
        ],
        {
          encoding: 'utf8',
          input: '\r\n',
          timeout: 120000,
          env: {
            ...process.env,
            GIT_CONFIG_GLOBAL: '/dev/null',
            GIT_CONFIG_SYSTEM: '/dev/null',
            WECHAT_DEVTOOLS_CLI: '',
            SCB_DEVTOOLS_SEARCH: '',
          },
        },
      );
      const output = `${result.stdout || ''}\n${result.stderr || ''}`;
      assert.equal(result.status, 0, output);
      assert.match(output, new RegExp(`验收提交 ${sha}`));
      assert.equal(git(dest, ['rev-parse', 'HEAD']), sha);
      assert.equal(fs.readFileSync(path.join(dest, 'tested.txt'), 'utf8'), 'ok');
      assert.deepEqual(devSnapshot(dev), before);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  },
);

function locateShell(name) {
  if (name === 'pwsh') {
    const candidates = [process.env.PWSH, path.join(os.homedir(), 'pwsh', 'pwsh')].filter(Boolean);
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
  }
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  try {
    const found = execFileSync(locator, [name], { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (found && fs.existsSync(found)) return found;
  } catch {
    /* This shell is absent on the current machine. */
  }
  return undefined;
}

function shellMajor(file) {
  const result = spawnSync(
    file,
    ['-NoProfile', '-Command', 'Write-Output $PSVersionTable.PSVersion.Major'],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return Number(result.stdout.trim());
}

async function downloadFile(url, destination) {
  const response = await fetch(url);
  assert.equal(response.ok, true, `${url} returned ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(destination));
}

async function nodeBinary(major) {
  const fromEnv = process.env[`NODE_TEST_${major}`];
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const arch = process.arch === 'x64' || process.arch === 'arm64' ? process.arch : '';
  assert.ok(arch, `unsupported architecture ${process.arch}`);
  const cacheRoot = path.join(os.homedir(), '.cache', 'scb-node-majors');
  fs.mkdirSync(cacheRoot, { recursive: true });
  const indexPath = path.join(cacheRoot, 'index.json');
  let index;
  if (
    fs.existsSync(indexPath) &&
    Date.now() - fs.statSync(indexPath).mtimeMs < 24 * 60 * 60 * 1000
  ) {
    index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  } else {
    const response = await fetch('https://nodejs.org/dist/index.json');
    assert.equal(response.ok, true, `nodejs.org index returned ${response.status}`);
    index = await response.json();
    fs.writeFileSync(indexPath, JSON.stringify(index));
  }
  const release = index.find(
    (item) => item.version.startsWith(`v${major}.`) && !item.version.includes('-'),
  );
  assert.ok(release, `Node.js ${major} has no release`);
  const version = release.version.slice(1);
  const folder = `node-v${version}-${process.platform}-${arch}`;
  const binary = path.join(
    cacheRoot,
    folder,
    process.platform === 'win32' ? 'node.exe' : path.join('bin', 'node'),
  );
  if (!fs.existsSync(binary)) {
    const archiveName = process.platform === 'win32' ? `${folder}.zip` : `${folder}.tar.xz`;
    const archive = path.join(cacheRoot, archiveName);
    if (!fs.existsSync(archive)) {
      await downloadFile(`https://nodejs.org/dist/v${version}/${archiveName}`, archive);
    }
    execFileSync('tar', ['-xf', archive, '-C', cacheRoot], { stdio: 'inherit' });
  }
  assert.ok(fs.existsSync(binary), binary);
  return binary;
}

function writeFakeNode(dir, kind) {
  fs.mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32') {
    const body =
      kind === 'color'
        ? [
            '@echo off',
            "powershell.exe -NoProfile -Command \"[Console]::Out.Write([char]27 + '[33m23' + [char]27 + '[39m' + [char]10)\"",
            'exit /b 0',
            '',
          ]
        : ['@echo off', 'echo 23', 'exit /b 3', ''];
    fs.writeFileSync(path.join(dir, 'node.cmd'), body.join('\r\n'));
    return;
  }
  const body =
    kind === 'color'
      ? '#!/bin/sh\nprintf "\\033[33m23\\033[39m\\n"\nexit 0\n'
      : '#!/bin/sh\nprintf "23\\n"\nexit 3\n';
  const file = path.join(dir, 'node');
  fs.writeFileSync(file, body);
  fs.chmodSync(file, 0o755);
}

function probeScript(shell, script, args, nodeDir, color) {
  const env = {
    ...process.env,
    FORCE_COLOR: String(color),
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
    WECHAT_DEVTOOLS_CLI: '',
    SCB_DEVTOOLS_SEARCH: '',
    PATH: `${nodeDir}${path.delimiter}${process.env.PATH || ''}`,
  };
  delete env.NO_COLOR;
  if (process.platform === 'win32') env.Path = env.PATH;
  const result = spawnSync(
    shell,
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
    { encoding: 'utf8', env },
  );
  return { status: result.status, output: `${result.stdout || ''}\n${result.stderr || ''}` };
}

test(
  'Node major stays numeric under FORCE_COLOR for PowerShell 5.1 and 7',
  {
    skip:
      process.platform === 'win32' || locateShell('pwsh')
        ? false
        : 'pwsh is not installed on this runner',
  },
  async () => {
    const shells = [locateShell('pwsh')];
    assert.ok(shells[0], 'PowerShell 7 is required');
    assert.equal(shellMajor(shells[0]), 7, shells[0]);
    if (process.platform === 'win32') {
      const windowsPowerShell = locateShell('powershell.exe');
      assert.ok(windowsPowerShell, 'Windows PowerShell 5.1 is required');
      assert.equal(shellMajor(windowsPowerShell), 5, windowsPowerShell);
      shells.push(windowsPowerShell);
    }
    const nodes = [];
    for (const major of [22, 23, 24]) {
      const bin = await nodeBinary(major);
      const shown = execFileSync(bin, ['-p', 'process.versions.node'], {
        encoding: 'utf8',
        env: { ...process.env, FORCE_COLOR: '0' },
      }).trim();
      assert.equal(Number(shown.split('.')[0]), major, shown);
      const colorEnv = { ...process.env, FORCE_COLOR: '1' };
      delete colorEnv.NO_COLOR;
      const colored = execFileSync(bin, ['-p', 'Number(process.versions.node.split(".")[0])'], {
        env: colorEnv,
      });
      assert.ok(colored.includes(0x1b), `Node ${major} did not color node -p output`);
      nodes.push({ major, dir: path.dirname(bin) });
    }
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fullacc-node-'));
    try {
      const dev = path.join(root, 'dev');
      const dest = path.join(root, 'accept');
      fs.mkdirSync(dev);
      const missing = path.join(root, 'missing.git');
      const scripts = [
        {
          file: scriptPath,
          args: [
            '-Dest',
            dest,
            '-Github',
            missing,
            '-Branch',
            'main',
            '-DevDir',
            dev,
            '-SkipTests',
            '-SkipDevTools',
          ],
        },
        {
          file: path.join(repoRoot, 'docs/tasks/accept-wxnav04.ps1'),
          args: [
            '-Dest',
            dest,
            '-Github',
            missing,
            '-PullRequest',
            '72',
            '-DevDir',
            dev,
            '-SkipTests',
            '-SkipDevTools',
          ],
        },
      ];
      for (const shell of shells) {
        for (const node of nodes) {
          for (const color of [0, 1]) {
            for (const script of scripts) {
              const result = probeScript(shell, script.file, script.args, node.dir, color);
              assert.notEqual(result.status, 0, result.output);
              assert.match(result.output, /无法从 GitHub 读取/);
              assert.doesNotMatch(result.output, /Cannot convert value/);
              assert.doesNotMatch(result.output, /Int32/);
              assert.doesNotMatch(result.output, /版本输出无效/);
              assert.doesNotMatch(result.output, /版本过低/);
            }
          }
        }
        for (const script of scripts) {
          const colorDir = path.join(root, `color-${path.basename(shell)}`);
          writeFakeNode(colorDir, 'color');
          const colored = probeScript(shell, script.file, script.args, colorDir, 1);
          assert.notEqual(colored.status, 0, colored.output);
          assert.match(colored.output, /版本输出无效/);
          assert.doesNotMatch(colored.output, /Cannot convert value/);
          assert.doesNotMatch(colored.output, /无法从 GitHub 读取/);
          const exitDir = path.join(root, `exit-${path.basename(shell)}`);
          writeFakeNode(exitDir, 'exit');
          const failed = probeScript(shell, script.file, script.args, exitDir, 0);
          assert.notEqual(failed.status, 0, failed.output);
          assert.match(failed.output, /退出码 3/);
          assert.doesNotMatch(failed.output, /无法从 GitHub 读取/);
        }
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  },
);
