import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraSlot, DirectorCommand } from '../../../packages/contracts/director.js';
import { DirectorSessions, directorCommand } from './director-sessions.js';

const offer = 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=sendonly\r\n';
const answer = offer.replace('sendonly', 'recvonly');
const match = {
  eventName: '赛事',
  homeTeamName: '主队',
  awayTeamName: '客队',
  courtName: '一号场',
  eventId: randomUUID(),
  id: randomUUID(),
  startsAt: new Date().toISOString(),
  status: 'LIVE',
};
function setup() {
  const sessions = new DirectorSessions();
  const directorId = randomUUID();
  const direct = (type: DirectorCommand['type'], input: Partial<DirectorCommand> = {}) =>
    sessions.command('room', 'owner', match, directorCommand({ directorId, type, ...input }));
  const poll = (token: string) => sessions.camera({ type: 'POLL', token });
  const issue = (slot: CameraSlot = 2) => direct('INVITE', { slot }).invite!.token;
  const join = (slot: CameraSlot = 2) => {
    const camera = sessions.camera({ type: 'JOIN', token: issue(slot), sdp: offer });
    const peer = direct('POLL').peers.find((p) => p.slot === slot && !p.approved)!;
    const ref = { peerId: peer.peerId, revision: peer.revision, slot };
    return { token: camera.token!, peer, ref };
  };
  direct('POLL', { program: 1 });
  return { sessions, direct, issue, join, poll };
}

afterEach(() => vi.restoreAllMocks());

describe('director pairing', () => {
  it('issues a scoped non-consuming preview and atomically consumes exactly one invitation', () => {
    const { sessions, direct, issue, poll } = setup();
    const token = issue();
    const inspect = { type: 'INSPECT', token };
    const expected = {
      state: 'INVITED',
      slot: 2,
      revision: 0,
      answer: null,
      code: '',
      match: {
        eventName: '赛事',
        homeTeamName: '主队',
        awayTeamName: '客队',
        courtName: '一号场',
      },
    };
    expect(sessions.camera(inspect)).toEqual(expected);
    expect(sessions.camera(inspect)).toEqual(expected);
    expect(direct('POLL')).toEqual({ peers: [] });
    const request = { type: 'JOIN', token, sdp: offer };
    const mobile = sessions.camera(request);
    expect(mobile.code).toMatch(/^\d{4}$/);
    expect(mobile.token).toHaveLength(43);
    expect(mobile.token).not.toBe(token);
    expect(() => sessions.camera(request)).toThrowError(
      expect.objectContaining({ code: 'INVITE_EXPIRED' }),
    );
    expect(() => poll(token)).toThrowError(expect.objectContaining({ code: 'CAMERA_ENDED' }));
    expect(poll(mobile.token!).token).toBeUndefined();
    const state = direct('POLL');
    expect(JSON.stringify(state)).not.toContain(mobile.token);
    expect(state.peers[0]).toMatchObject({ approved: false, code: mobile.code, slot: 2, offer });
  });

  it('keeps phone sources distinct, requires a real answer and only signals PROGRAM for the selected approved source', () => {
    const { join, direct, poll } = setup();
    expect(() => join(1)).toThrowError(expect.objectContaining({ code: 'SLOT_ON_AIR' }));
    direct('POLL', { program: 0 });
    const [a, b, c, d] = [join(1), join(2), join(3), join(4)];
    expect(() => direct('APPROVE', a.ref)).toThrowError(
      expect.objectContaining({ code: 'SIGNAL_PENDING' }),
    );
    for (const device of [a, b, c, d]) {
      direct('ANSWER', { ...device.ref, sdp: answer });
      expect(poll(device.token)).toMatchObject({ state: 'PENDING', answer });
      direct('APPROVE', device.ref);
      expect(poll(device.token).state).toBe('PREVIEW');
    }
    const snapshot = direct('POLL', { program: 1, preview: 4 });
    expect(snapshot.peers.map((p) => p.offer)).toEqual([null, null, null, null]);
    expect([a, b, c, d].map((device) => poll(device.token).state)).toEqual([
      'PROGRAM',
      'READY',
      'READY',
      'PREVIEW',
    ]);
    expect(() => direct('REMOVE', a.ref)).toThrowError(
      expect.objectContaining({ code: 'SLOT_ON_AIR' }),
    );
    direct('REMOVE', b.ref);
    expect(poll(b.token).state).toBe('ENDED');
    expect(poll(a.token).state).toBe('PROGRAM');
  });

  it('rejects TURN candidates in both phone and director descriptions', () => {
    const { sessions, direct, issue, join } = setup();
    const relay = 'a=candidate:1 1 UDP 1 192.0.2.1 1234 typ relay\r\n';
    const token = issue();
    expect(() => sessions.camera({ type: 'JOIN', token, sdp: offer + relay })).toThrow();
    const device = join(3);
    expect(() => direct('ANSWER', { ...device.ref, sdp: answer + relay })).toThrow();
  });
  it('retains original feed on rejection and fences approval if the old device is now on air', () => {
    const { issue, join, direct, poll } = setup();
    const old = join();
    direct('ANSWER', { ...old.ref, sdp: answer });
    direct('APPROVE', old.ref);
    const denied = join();
    direct('REJECT', denied.ref);
    expect(poll(denied.token).state).toBe('REJECTED');
    expect(poll(old.token).state).toBe('PREVIEW');
    const next = join();
    direct('ANSWER', { ...next.ref, sdp: answer });
    direct('POLL', { program: 2, preview: 1 });
    expect(() => issue()).toThrowError(expect.objectContaining({ code: 'SLOT_ON_AIR' }));
    expect(() => direct('APPROVE', next.ref)).toThrowError(
      expect.objectContaining({ code: 'SLOT_ON_AIR' }),
    );
    expect(poll(old.token).state).toBe('PROGRAM');
    direct('POLL', { program: 1 });
    direct('APPROVE', next.ref);
    expect(direct('APPROVE', next.ref).peers).toHaveLength(1);
    expect(poll(next.token).state).toBe('PREVIEW');
    expect(poll(old.token).state).toBe('ENDED');
    expect(() => direct('REMOVE', old.ref)).toThrowError(
      expect.objectContaining({ code: 'PEER_CHANGED' }),
    );
  });

  it('reconnects to standby, drops stale answers and denies ambiguous or repeated camera revisions', () => {
    const { sessions, join, direct, poll } = setup();
    const { token, ref } = join();
    direct('ANSWER', { ...ref, sdp: answer });
    direct('APPROVE', ref);
    direct('POLL', { program: 2 });
    const retry = { type: 'OFFER', token, sdp: offer, revision: 1 };
    expect(sessions.camera(retry)).toMatchObject({ revision: 2, answer: null, state: 'READY' });
    expect(() => sessions.camera(retry)).toThrowError(
      expect.objectContaining({ code: 'PEER_CHANGED' }),
    );
    expect(() => direct('ANSWER', { ...ref, sdp: answer })).toThrowError(
      expect.objectContaining({ code: 'PEER_CHANGED' }),
    );
    expect(() => direct('ANSWER', { ...ref, slot: 3, revision: 2, sdp: answer })).toThrowError(
      expect.objectContaining({ code: 'PEER_CHANGED' }),
    );
    direct('ANSWER', { ...ref, revision: 2, sdp: answer });
    expect(poll(token).state).toBe('READY');
    expect(sessions.camera({ type: 'LEAVE', token }).state).toBe('ENDED');
    expect(direct('POLL').peers).toHaveLength(0);
  });

  it('invalidates old codes on reissue/revocation, and expires even when a browser keeps inspecting', () => {
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { sessions, direct, issue } = setup();
    const inspect = (token: string) => sessions.camera({ type: 'INSPECT', token });
    const old = issue(),
      second = issue();
    expect(() => inspect(old)).toThrow();
    direct('REVOKE', { slot: 2 });
    expect(() => inspect(second)).toThrow();
    const active = issue();
    for (let i = 0; i < 12; i++) {
      expect(inspect(active).state).toBe('INVITED');
      now += 10000;
      direct('POLL');
    }
    expect(() => inspect(active)).toThrowError(expect.objectContaining({ code: 'INVITE_EXPIRED' }));
  });

  it('expires disconnected devices, pending requests, and the director even with device heartbeats', () => {
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { sessions, direct, join, poll } = setup();
    const abandoned = join(3),
      pending = join(2);
    for (let i = 0; i < 12; i++) {
      now += 10000;
      direct('POLL');
      poll(pending.token);
    }
    expect(() => poll(abandoned.token)).toThrow();
    expect(poll(pending.token).state).toBe('ENDED');
    const fresh = join();
    now += 10000;
    poll(fresh.token);
    now += 10000;
    expect(() => poll(fresh.token)).toThrowError(expect.objectContaining({ code: 'CAMERA_ENDED' }));
    expect(
      sessions.command('room', 'replacement', match, { type: 'POLL', directorId: randomUUID() })
        .peers,
    ).toEqual([]);
  });

  it('isolates operator and room, rejects stale bindings when the court changes, and clears on exit', () => {
    const { sessions, direct, join, poll } = setup();
    const p = join(),
      cmd = { directorId: randomUUID(), type: 'POLL' as const };
    expect(() => sessions.command('room', 'other', match, cmd)).toThrowError(
      expect.objectContaining({ code: 'DIRECTOR_BUSY' }),
    );
    expect(sessions.command('other', 'owner', match, cmd).peers).toEqual([]);
    expect(() =>
      sessions.command('room', 'owner', { ...match, courtName: '变更' }, cmd),
    ).toThrowError(expect.objectContaining({ code: 'MATCH_CHANGED' }));
    expect(() => poll(p.token)).toThrow();
    direct('POLL');
    const p2 = join();
    direct('CLOSE');
    expect(() => poll(p2.token)).toThrow();
  });

  it('rejects invalid slots, forged scope fields and oversized or non-video offers without consuming the code', () => {
    const { issue, sessions } = setup();
    const token = issue();
    for (const bad of [
      offer + 'm=audio 9 RTP/AVP 0\r\n',
      'invalid',
      offer + 'x'.repeat(32768),
      undefined,
    ])
      expect(() => sessions.camera({ type: 'JOIN', token, sdp: bad })).toThrowError(
        expect.objectContaining({ status: 422 }),
      );
    expect(() => sessions.camera({ type: 'INSPECT', token, orgId: 'injected' })).toThrow();
    for (const slot of [0, 5, '1'])
      expect(() => directorCommand({ type: 'INVITE', directorId: randomUUID(), slot })).toThrow();
    expect(() => directorCommand({ type: 'POLL', directorId: randomUUID(), preview: 6 })).toThrow();
    expect(sessions.camera({ type: 'INSPECT', token }).slot).toBe(2);
  });
});
