import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function locateShell(name) {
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

export function shellMajor(file) {
  const result = spawnSync(
    file,
    ['-NoProfile', '-Command', 'Write-Output $PSVersionTable.PSVersion.Major'],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return Number(result.stdout.trim());
}

export function writeFakeNode(dir, kind) {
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

export function probeScript(shell, script, args, nodeDir, color) {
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

export function assertPlainMajor(shell, script, args, nodeDir, color) {
  const result = probeScript(shell, script, args, nodeDir, color);
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /无法从 GitHub 读取/);
  assert.doesNotMatch(result.output, /Cannot convert value/);
  assert.doesNotMatch(result.output, /Int32/);
  assert.doesNotMatch(result.output, /版本输出无效/);
  assert.doesNotMatch(result.output, /版本过低/);
}

export function assertRejectedVersion(shell, script, root, label) {
  const colorDir = path.join(root, `color-${label}`);
  writeFakeNode(colorDir, 'color');
  const colored = probeScript(shell, script.file, script.args, colorDir, 1);
  assert.notEqual(colored.status, 0, colored.output);
  assert.match(colored.output, /版本输出无效/);
  assert.doesNotMatch(colored.output, /Cannot convert value/);
  assert.doesNotMatch(colored.output, /无法从 GitHub 读取/);
  const exitDir = path.join(root, `exit-${label}`);
  writeFakeNode(exitDir, 'exit');
  const failed = probeScript(shell, script.file, script.args, exitDir, 0);
  assert.notEqual(failed.status, 0, failed.output);
  assert.match(failed.output, /退出码 3/);
  assert.doesNotMatch(failed.output, /无法从 GitHub 读取/);
}
