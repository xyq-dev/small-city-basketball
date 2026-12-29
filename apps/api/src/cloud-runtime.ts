import type { Pool } from 'pg';
import { readRequiredSecret } from './env.js';
import { CloudDirector, type CloudTest } from './cloud-director.js';
import { PgCloudStore } from './cloud-store.js';
import { TrtcProvider } from './trtc-provider.js';
import { hashToken } from './security.js';
import { resolvePublic, secureInput, TencentCssIngress } from './streaming-provider.js';
import { resourceId } from './validation.js';

// Validate advancing AVC media, not just successful HTTP status, FLV metadata or a codec header.
export async function advancingVideo(input: AsyncIterable<Buffer>) {
  let bytes = Buffer.alloc(0),
    header = false,
    first = -1,
    total = 0;
  for await (const chunk of input) {
    total += chunk.length;
    if (total > 4 * 1024 * 1024) return false;
    bytes = Buffer.concat([bytes, chunk]);
    if (!header) {
      if (bytes.length < 13) continue;
      if (
        bytes.toString('ascii', 0, 3) !== 'FLV' ||
        bytes[3] !== 1 ||
        bytes.readUInt32BE(5) !== 9 ||
        bytes.readUInt32BE(9) !== 0
      )
        return false;
      bytes = bytes.subarray(13);
      header = true;
    }
    while (bytes.length >= 15) {
      const size = bytes.readUIntBE(1, 3),
        end = 11 + size;
      if (bytes.length < end + 4) break;
      if (bytes.readUInt32BE(end) !== end) return false;
      if (
        bytes[0] === 9 &&
        size > 9 &&
        (bytes[11] === 0x17 || bytes[11] === 0x27) &&
        bytes[12] === 1
      ) {
        const ts = bytes[7]! * 0x1000000 + bytes.readUIntBE(4, 3);
        if (first < 0) first = ts;
        else if (ts > first) return true;
      }
      bytes = bytes.subarray(end + 4);
    }
  }
  return false;
}
function required(k: string) {
  const v = process.env['SCB_TRTC_TEST_' + k];
  if (!v || v !== v.trim()) throw Error('Missing cloud test setting ' + k);
  return v;
}
function domain(k: string) {
  const v = required(k);
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v))
    throw Error('Invalid cloud test domain');
  return v;
}
export function readCloudTest(): CloudTest | undefined {
  if (process.env.SCB_TRTC_TEST_ENABLED !== 'true') return;
  if (
    required('PRIVATE_ROOMS') !== 'true' ||
    required('ALLOW_RTMP') !== 'true' ||
    required('APPROVED') !== 'true'
  )
    throw Error('Cloud rehearsal prerequisites not approved');
  const org = resourceId(required('ORG_ID')),
    match = resourceId(required('MATCH_ID'));
  const sdkAppId = Number(required('SDK_APP_ID')),
    region = required('REGION');
  const pushHost = domain('PUSH_HOST'),
    playbackHost = domain('PLAYBACK_HOST'),
    appName = required('APP_NAME');
  const maxSeconds = Number(required('MAX_SECONDS')),
    until = Date.parse(required('UNTIL'));
  if (
    !Number.isSafeInteger(sdkAppId) ||
    sdkAppId < 1 ||
    sdkAppId > 4294967295 ||
    !/^[a-z]{2}-[a-z0-9-]{2,30}$/.test(region) ||
    !Number.isInteger(maxSeconds) ||
    maxSeconds < 30 ||
    maxSeconds > 900 ||
    !Number.isFinite(until) ||
    until > Date.now() + 86400000 ||
    pushHost === playbackHost
  )
    throw Error('Invalid cloud rehearsal limits');
  const secret = (name: string) => readRequiredSecret('SCB_TRTC_TEST_' + name);
  const secretId = secret('SECRET_ID'),
    secretKey = secret('SECRET_KEY');
  const port = new TrtcProvider({
    sdkAppId,
    sdkSecret: secret('SDK_SECRET'),
    region,
    secretId,
    secretKey,
  });
  const css = new TencentCssIngress({
    pushHost,
    playbackHost,
    appName,
    secretId,
    secretKey,
    pushKey: secret('PUSH_KEY'),
    playbackKey: secret('PLAYBACK_KEY'),
    pushProtocol: 'rtmp:',
  });
  const binding = hashToken(
    JSON.stringify({
      org,
      match,
      sdkAppId,
      region,
      pushHost,
      playbackHost,
      appName,
      until,
      maxSeconds,
    }),
  );
  return {
    org,
    match,
    until,
    maxSeconds,
    binding,
    target: pushHost + '/' + appName,
    port,
    async push(stream, expires) {
      await Promise.all([resolvePublic(pushHost), resolvePublic(playbackHost)]);
      return css.lease(stream, new Date(expires)).pushUrl;
    },
    async receiving(stream) {
      const url = new URL(css.lease(stream, new Date(Date.now() + 30000)).pullUrl);
      const response = await secureInput(url);
      const timer = setTimeout(() => response.destroy(), 3500);
      try {
        return await advancingVideo(response);
      } finally {
        clearTimeout(timer);
        response.destroy();
      }
    },
    revoke: (stream) => css.revoke(stream),
  };
}
export function buildCloudDirector(pool: Pool, allowed: boolean) {
  const test = allowed ? readCloudTest() : undefined;
  return new CloudDirector(new PgCloudStore(pool, test?.org ?? '', test?.match ?? ''), test);
}
