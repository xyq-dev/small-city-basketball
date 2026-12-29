import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PRODUCTION_ORIGIN = 'https://basketball.playhubs.cn';

function isPrivateLanIpv4(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((n) => n < 0 || n > 255)) return false;
  if (octets[0] === 10) return true;
  if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
  if (octets[0] === 192 && octets[1] === 168) return true;
  return false;
}

function isLoopbackHost(host) {
  const lower = String(host || '').toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '[::1]' ||
    lower === '::1' ||
    lower.startsWith('127.')
  );
}

export function validateWechatOriginConfig({ target = 'prod', origin = '', badge } = {}) {
  if (target === 'prod') {
    if (origin && origin !== PRODUCTION_ORIGIN) {
      throw new Error('Production target must use the fixed production API origin');
    }
    return {
      API_ORIGIN: PRODUCTION_ORIGIN,
      IS_STAGING: false,
      ENV_BADGE: '',
    };
  }
  if (target !== 'staging' && target !== 'lan-dev') {
    throw new Error('Unsupported target: use prod, staging, or lan-dev');
  }
  if (typeof origin !== 'string' || !origin.trim()) {
    throw new Error('Non-production target requires an explicit --origin URL');
  }
  let parsed;
  try {
    parsed = new URL(origin.trim());
  } catch {
    throw new Error('Invalid --origin URL');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Origin must not include embedded credentials');
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('Origin must not include path, query, or hash');
  }
  if (isLoopbackHost(parsed.hostname)) {
    throw new Error('Loopback origin (localhost / 127.0.0.1) is forbidden for real-device builds');
  }
  if (parsed.origin === PRODUCTION_ORIGIN) {
    throw new Error('Staging target must not point to the production API origin');
  }
  if (target === 'staging') {
    if (parsed.protocol !== 'https:') {
      throw new Error('Staging target requires an https:// origin');
    }
  } else {
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('LAN dev target requires http:// or https://');
    }
    if (!isPrivateLanIpv4(parsed.hostname)) {
      throw new Error('LAN dev target requires a private RFC1918 IPv4 address');
    }
  }
  const label = typeof badge === 'string' && badge.trim() ? badge.trim().slice(0, 12) : '测试环境';
  return {
    API_ORIGIN: parsed.origin,
    IS_STAGING: true,
    ENV_BADGE: label,
  };
}

export function renderApiOriginModule(config) {
  return [
    '// Fixed build-time API origin. Shared links, QR payloads, and user input never select a server.',
    '// Use scripts/configure-wechat-origin.mjs only for local staging/preview builds; never commit a non-production origin.',
    'module.exports = Object.freeze({',
    `  API_ORIGIN: ${JSON.stringify(config.API_ORIGIN)},`,
    `  IS_STAGING: ${JSON.stringify(Boolean(config.IS_STAGING))},`,
    `  ENV_BADGE: ${JSON.stringify(String(config.ENV_BADGE || ''))},`,
    '});',
    '',
  ].join('\n');
}

function parseArgs(argv) {
  const out = { target: 'prod', origin: '', badge: '', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--target') out.target = argv[++i] || '';
    else if (arg === '--origin') out.origin = argv[++i] || '';
    else if (arg === '--badge') out.badge = argv[++i] || '';
    else if (arg === '--dry-run') out.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const config = validateWechatOriginConfig(args);
  const content = renderApiOriginModule(config);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dest = path.join(root, 'apps', 'wechat', 'utils', 'api-origin.js');
  if (!args.dryRun) {
    writeFileSync(dest, content, 'utf8');
  }
  console.log(JSON.stringify({ dest, dryRun: args.dryRun, config }));
}
