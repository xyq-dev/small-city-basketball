import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  assertPlainMajor,
  assertRejectedVersion,
  locateShell,
  shellMajor,
} from './accept-node-probe.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

test('Node 22, 23, and 24 stay plain on PowerShell 5.1 and 7', () => {
  assert.doesNotMatch(fs.readFileSync(new URL(import.meta.url), 'utf8'), new RegExp('nodejs' + '.org'));
  const windowsPowerShell = locateShell('powershell.exe');
  const pwsh = locateShell('pwsh');
  assert.ok(windowsPowerShell, 'Windows PowerShell 5.1 is required');
  assert.ok(pwsh, 'PowerShell 7 is required');
  assert.equal(shellMajor(windowsPowerShell), 5, windowsPowerShell);
  assert.equal(shellMajor(pwsh), 7, pwsh);
  const shells = [windowsPowerShell, pwsh];
  const nodes = [22, 23, 24].map((major) => {
    const bin = process.env[`NODE_TEST_${major}`];
    assert.ok(bin, `NODE_TEST_${major} is required and must be provided by CI`);
    assert.ok(fs.existsSync(bin), bin);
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
    return { major, dir: path.dirname(bin) };
  });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fullacc-matrix-'));
  try {
    const dev = path.join(root, 'dev');
    const dest = path.join(root, 'accept');
    fs.mkdirSync(dev);
    const missing = path.join(root, 'missing.git');
    const scripts = [
      {
        file: path.join(repoRoot, 'docs/tasks/accept-full.ps1'),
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
            assertPlainMajor(shell, script.file, script.args, node.dir, color);
          }
        }
      }
      for (const script of scripts) {
        assertRejectedVersion(shell, script, root, `${path.basename(shell)}-${script.file.length}`);
      }
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
