import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';
import { CloudDirector, type CloudTest } from './cloud-director.js';
import type { CloudDocument, CloudStore, Sample } from './cloud-store.js';
import type { CloudAction, CloudSlot } from '../../../packages/contracts/cloud-director.js';
import { parseHandset, parseDesk } from './cloud-validation.js';
import { readCloudTest, advancingVideo } from './cloud-runtime.js';
import { newSessionToken } from './security.js';

function rig() {
  const sample: Sample = {
    match: {
      eventName: '杯赛',
      homeTeamName: '甲',
      awayTeamName: '乙',
      courtName: '球场',
      eventId: randomUUID(),
      id: randomUUID(),
      status: 'LIVE',
      startsAt: '',
    },
    score: '甲 1 : 0 乙',
    ad: '伙伴',
    adId: 'ok',
    allowed: true,
    now: Date.now(),
  };
  let doc: CloudDocument | undefined;
  const store: CloudStore = {
    run: async (fn) =>
      fn(structuredClone(doc), sample, async (d) => {
        doc = structuredClone(d);
      }),
  };
  const port = {
    ticket: vi.fn((strRoomId: string, userId: string) => ({
      userId,
      strRoomId,
      userSig: 'sig',
      privateMapKey: 'key',
      sdkAppId: 1,
      expiresAt: '',
    })),
    kick: vi.fn(async () => {}),
    start: vi.fn(async () => 'task'),
    update: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
  };
  const revoke = vi.fn(async () => true),
    receiving = vi.fn(async () => true);
  const test: CloudTest = {
    org: 'org',
    match: sample.match.id,
    target: 'example.test/live',
    binding: 'v1',
    until: sample.now + 480000,
    maxSeconds: 90,
    port,
    receiving,
    revoke,
    push: async () => 'private',
  };
  const api = new CloudDirector(store, test);
  const desk = (a: CloudAction, owner = 'a') => api.desk('org', sample.match, owner, a);
  const invite = async (slot: CloudSlot) => (await desk({ type: 'INVITE', slot })).invite!.token;
  const join = async (slot: CloudSlot) => {
    const token = (await api.camera({ type: 'JOIN', token: await invite(slot) })).token!;
    const peerId = doc!.peers.find((p) => p.slot === slot)!.peerId;
    await desk({ type: 'APPROVE', peerId });
    await api.camera({ type: 'TICKET', token });
    await api.camera({ type: 'PUBLISH', token, audio: slot === 1 });
    return token;
  };
  const start = () => desk({ type: 'START', version: doc!.version, confirm: true });
  const stop = () => desk({ type: 'STOP', version: doc!.version, confirm: true });
  return { sample, api, port, desk, invite, join, start, stop, doc: () => doc!, revoke, receiving };
}
afterEach(() => vi.unstubAllEnvs());
it('rejects invalid slots, forged destinations, unconfirmed commands and privilege injection', () => {
  for (const input of [
    { type: 'INVITE', slot: 0 },
    { type: 'START', version: 1 },
    { type: 'STOP', version: 1, confirm: false },
    { type: 'START', version: 1, confirm: true, url: 'rtmp://example' },
    { type: 'LAYERS', ad: true, score: true, version: 1, text: 'injected' },
  ])
    expect(() => parseDesk(input)).toThrow();
  expect(() => parseHandset({ type: 'JOIN', token: newSessionToken(), slot: 3 })).toThrow();
  expect(() => parseHandset({ type: 'PUBLISH', token: newSessionToken(), audio: 1 })).toThrow();
});
it('rotates two-minute invites and separates publisher identity from other sessions and roles', async () => {
  const r = rig(),
    old = await r.invite(2),
    fresh = await r.invite(2);
  await expect(r.api.camera({ type: 'JOIN', token: old })).rejects.toMatchObject({ status: 410 });
  await expect(r.desk({ type: 'WATCH' }, 'b')).rejects.toMatchObject({ status: 403 });
  r.sample.now += 120001;
  await expect(r.api.camera({ type: 'JOIN', token: fresh })).rejects.toMatchObject({ status: 410 });
  const device = await r.join(2);
  await expect(r.api.camera({ type: 'PUBLISH', token: device, audio: true })).rejects.toMatchObject(
    { status: 403 },
  );
  await expect(r.start()).rejects.toMatchObject({ status: 409 });
  expect(r.port.start).not.toHaveBeenCalled();
});
it('keeps the cloud task and score clock live for 60 seconds with only phone requests', async () => {
  const r = rig(),
    token = await r.join(1);
  await r.start();
  for (let i = 0; i < 6; i++) {
    r.sample.now += 10000;
    r.sample.score = String(i);
    await r.api.camera({ type: 'POLL', token, publishing: true });
    await r.api.tick();
  }
  expect(r.doc().state).toBe('RECEIVING');
  expect((await r.desk({ type: 'POLL' })).evidence).toMatchObject({ samples: 6, quietSeconds: 50 });
  expect(r.port.update).toHaveBeenCalledTimes(6);
  expect(r.port.stop).not.toHaveBeenCalled();
  r.sample.now += 31000;
  await r.api.tick();
  expect(r.doc().state).toBe('STOPPED');
  expect(r.port.kick).toHaveBeenCalledOnce();
});
it('does not replay uncertain starts or falsely report clean shutdown', async () => {
  const r = rig();
  await r.join(1);
  r.port.start.mockRejectedValueOnce(Error('secret'));
  const result = await r.start();
  expect(result.state).toBe('UNKNOWN');
  expect(JSON.stringify(result)).not.toContain('secret');
  await expect(r.start()).rejects.toMatchObject({ status: 409 });
  await r.api.tick();
  expect(r.doc().state).toBe('STOPPING');
  expect(r.revoke).toHaveBeenCalledOnce();
  expect(r.port.start).toHaveBeenCalledOnce();
});
it('keeps a pending stop until both the original task and its CSS stream are fenced', async () => {
  const r = rig();
  await r.join(1);
  await r.start();
  r.revoke.mockResolvedValueOnce(false);
  expect((await r.stop()).state).toBe('STOPPING');
  r.sample.now += 11000;
  await r.api.tick();
  expect(r.port.stop).toHaveBeenCalledOnce();
  expect(r.revoke).toHaveBeenCalledTimes(2);
  expect(r.doc().state).toBe('STOPPED');
  await expect(r.start()).rejects.toMatchObject({ status: 409 });
});
it('stops when the authorizing session or event is revoked even without any director request', async () => {
  const r = rig();
  await r.join(1);
  await r.start();
  r.sample.allowed = false;
  await r.api.tick();
  expect(r.port.stop).toHaveBeenCalledOnce();
  expect(r.doc().peers).toHaveLength(0);
});
it('fails closed if updating or probing the original task is uncertain', async () => {
  const r = rig();
  await r.join(1);
  await r.join(4);
  await r.start();
  r.receiving.mockRejectedValueOnce(Error('timeout'));
  await r.api.tick();
  expect(r.doc().state).toBe('ACCEPTED');
  r.port.update.mockRejectedValueOnce(Error('timeout'));
  const failed = await r.desk({ type: 'CUT', slot: 4, version: r.doc().version });
  expect(failed.state).toBe('UNKNOWN');
  await r.api.tick();
  expect(r.port.stop).toHaveBeenCalledWith('task');
  expect(r.port.start).toHaveBeenCalledOnce();
});
it('rejects unapproved and incomplete environments', () => {
  vi.stubEnv('SCB_TRTC_TEST_ENABLED', 'false');
  expect(readCloudTest()).toBeUndefined();
  vi.stubEnv('SCB_TRTC_TEST_ENABLED', 'true');
  vi.stubEnv('SCB_TRTC_TEST_APPROVED', 'false');
  expect(() => readCloudTest()).toThrow();
});
it('recognizes advancing H.264 tags across partial reads and rejects metadata or frozen video', async () => {
  const header = Buffer.from('464c5601050000000900000000', 'hex');
  const tag = (ts: number, packet = 1) => {
    const b = Buffer.alloc(26);
    b[0] = 9;
    b[3] = 11;
    b[6] = ts;
    b[11] = 0x17;
    b[12] = packet;
    b[25] = 22;
    return b;
  };
  const check = (...parts: Buffer[]) => advancingVideo(Readable.from([header, ...parts]));
  expect(await check(tag(1, 0), tag(2, 0))).toBe(false);
  expect(await check(tag(1), tag(1))).toBe(false);
  expect(await check(tag(1), tag(2).subarray(0, 7), tag(2).subarray(7))).toBe(true);
});
