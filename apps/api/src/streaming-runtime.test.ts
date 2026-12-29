import { afterEach, describe, expect, it, vi } from 'vitest';
import { readStreamingOptions } from './streaming-runtime.js';
afterEach(() => vi.unstubAllEnvs());
describe('E01 real provider runtime is an explicit closed configuration boundary', () => {
  it('defaults closed and does not read unrelated secret values or construct external resources', () => {
    vi.stubEnv('SCB_STREAMING_ENABLED', undefined);
    vi.stubEnv('SCB_CSS_SECRET_KEY', 'synthetic-secret-that-must-not-be-read');
    expect(readStreamingOptions()).toEqual({ autoDispatch: false, authorizeRecording: undefined });
  });
  it('admits only a public display name as an optional target field and never a playback address', () => {
    vi.stubEnv('SCB_STREAMING_ENABLED', 'true');
    vi.stubEnv('SCB_CSS_PUSH_HOST', undefined);
    const base = {
      key: 'cup',
      orgId: '00000000-0000-4000-8000-000000000001',
      platform: 'WECHAT_CHANNELS',
      host: 'relay.example.com',
      appPath: 'live',
      accountSlot: 'slot',
      verifiedUntil: '2030-01-01T00:00:00Z',
      fenPerMinute: 1,
    };
    for (const bad of [
      { protocol: 'https' },
      { protocol: null },
      { protocol: 'rtmp:' },
      { port: 1935 },
      { host: '127.0.0.1' },
      { appPath: '../foreign' },
      { publicAccountName: 'https://private.test' },
      { publicAccountName: ' 草场' },
      { publicUrl: 'https://private.test' },
    ]) {
      vi.stubEnv('SCB_STREAMING_TARGETS_JSON', JSON.stringify([{ ...base, ...bad }]));
      expect(() => readStreamingOptions()).toThrow('Invalid organization-bound streaming targets');
    }
    for (const protocol of ['rtmp', 'rtmps']) {
      vi.stubEnv('SCB_STREAMING_TARGETS_JSON', JSON.stringify([{ ...base, protocol }]));
      expect(() => readStreamingOptions()).toThrow('Incomplete streaming configuration');
    }
    vi.stubEnv(
      'SCB_STREAMING_TARGETS_JSON',
      JSON.stringify([{ ...base, publicAccountName: '村队·篮球 01' }]),
    );
    // A valid template reaches the next mandatory field; no credentials or external resources.
    expect(() => readStreamingOptions()).toThrow('Incomplete streaming configuration');
  });
  it('rejects ambiguous flags and missing or non organization-bound configurations before any execution', () => {
    vi.stubEnv('SCB_STREAMING_ENABLED', 'yes');
    expect(() => readStreamingOptions()).toThrow('Invalid streaming configuration');
    vi.stubEnv('SCB_STREAMING_ENABLED', 'true');
    vi.stubEnv(
      'SCB_STREAMING_TARGETS_JSON',
      '[{"host":"untrusted.example.com","publishKey":"must-not-be-accepted"}]',
    );
    expect(() => readStreamingOptions()).toThrow('Invalid organization-bound streaming targets');
  });
});
