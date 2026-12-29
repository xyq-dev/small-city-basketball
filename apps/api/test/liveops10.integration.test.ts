import { randomUUID, randomBytes } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import type { CloudCamera, CloudDesk } from '@small-city-basketball/contracts';
import { CloudDirector, type CloudTest } from '../src/cloud-director.js';
import { PgCloudStore } from '../src/cloud-store.js';
import type { CloudMix } from '../src/cloud-port.js';
import { call, data } from './support.js';
import { enable, savePublishRules } from './p05b-support.js';
import { createScoringHarness, act, liveMatch, published, closeHarness } from './p05-support.js';

test('four camera approval, receipt fencing, page-independent overlays, failover and stop survive rebuilding the controller', async () => {
  const h = await createScoringHarness(2);
  try {
    const f = await published(h, h.teams.slice(0, 2), { periodDurationSeconds: 600 });
    const event = f.event.event.id,
      org = h.owner.orgId;
    await savePublishRules(h, event);
    await enable(h, event);
    const { matchId, lease } = await liveMatch(h, f);
    const url = '/v1/orgs/' + org + '/matches/' + matchId + '/cloud-director';
    const post = (body: object, cookie = h.owner.cookie) =>
      call(h.api, 'post', url, { cookie, body });
    const handset = (body: object) => call(h.api, 'post', '/v1/cloud-director/camera', { body });
    expect((await call(h.api, 'post', url, { body: { type: 'POLL' } })).status).toBe(401);
    expect((await post({ type: 'POLL' }, h.leader.cookie)).status).toBeGreaterThanOrEqual(400);
    expect(data<CloudDesk>(await post({ type: 'POLL' })).enabled).toBe(false);
    expect((await post({ type: 'WATCH' })).status).toBe(403);
    const start = vi.fn(async (_mix: CloudMix, _url: string) => 'task-1');
    const update = vi.fn(async (_id: string, _seq: number, _mix: CloudMix) => {});
    const stop = vi.fn(async () => {});
    const revoke = vi.fn(async () => true);
    const adapter: CloudTest = {
      org,
      match: matchId,
      binding: 'rehearsal',
      target: 'test.invalid/live',
      until: Date.now() + 900000,
      maxSeconds: 240,
      push: async () => 'rtmp://test.invalid/live/not-returned',
      receiving: async () => true,
      revoke,
      port: {
        start,
        update,
        stop,
        kick: async () => {},
        ticket: (strRoomId, userId, role) => ({
          strRoomId,
          userId,
          userSig: 'test-sig',
          privateMapKey: role,
          sdkAppId: 1,
          expiresAt: new Date(Date.now() + 45000).toISOString(),
        }),
      },
    };
    const build = () => new CloudDirector(new PgCloudStore(h.api.pool, org, matchId), adapter);
    let server = build();
    const service = h.api.app.get(CloudDirector);
    vi.spyOn(service, 'desk').mockImplementation((...args) => server.desk(...args));
    vi.spyOn(service, 'camera').mockImplementation((a) => server.camera(a));
    const desk = async (body: object) => data<CloudDesk>(await post(body));
    const phone = async (body: object) => data<CloudCamera>(await handset(body));
    const observer = (await desk({ type: 'WATCH' })).ticket!;
    expect(observer.privateMapKey).toBe('watch');
    const tokens: string[] = [];
    for (const slot of [1, 2, 3, 4]) {
      const inv = (await desk({ type: 'INVITE', slot })).invite!;
      const candidate = await phone({ type: 'JOIN', token: inv.token });
      expect((await handset({ type: 'JOIN', token: inv.token })).status).toBe(410);
      const token = candidate.token!;
      tokens.push(token);
      expect((await handset({ type: 'TICKET', token })).status).toBe(403);
      const p = (await desk({ type: 'POLL' })).peers.find((x) => x.slot === slot)!;
      expect(p.code).toEqual(candidate.code);
      await desk({ type: 'APPROVE', peerId: p.peerId });
      expect((await phone({ type: 'TICKET', token })).ticket).toMatchObject({
        userId: p.userId,
        strRoomId: observer.strRoomId,
        privateMapKey: slot === 1 ? 'main' : 'camera',
      });
      await phone({ type: 'PUBLISH', token, audio: slot === 1 });
    }
    const campaign = randomUUID(),
      ad = randomUUID();
    await h.api.pool.query(
      `INSERT INTO sponsorship_campaigns(id,org_id,event_id,region_catalog_version,region_id,brand,title,body,starts_at,ends_at,status,created_by,reviewed_by,reviewed_at,review_reason)
 SELECT $1,$2,$3,catalog_version,region_id,'测试伙伴','现场角标','赛场测试',now()-interval '1 hour',now()+interval '1 hour','APPROVED',$4,$5,now(),'测试审核通过' FROM region_catalog_nodes LIMIT 1`,
      [campaign, org, event, h.owner.id, h.otherOwner.id],
    );
    await h.api.pool.query(
      'INSERT INTO sponsorship_publications(id,campaign_id,public_key,campaign_version,published_by) VALUES($1,$2,$3,1,$4)',
      [ad, campaign, randomBytes(32).toString('base64url'), h.owner.id],
    );
    const first = await desk({ type: 'POLL' });
    const { version } = await desk({
      type: 'LAYERS',
      version: first.version,
      score: true,
      ad: true,
    });
    const command = { type: 'START', version, confirm: true };
    expect((await post({ ...command, pushUrl: 'rtmp://test.invalid/arbitrary' })).status).toBe(422);
    const receipts = await Promise.all([post(command), post(command)]);
    expect(receipts.map((r) => r.status).sort()).toEqual([200, 409]);
    const accepted = data<CloudDesk>(receipts.find((r) => r.status === 200)!);
    expect(accepted.state).toBe('ACCEPTED');
    expect(start).toHaveBeenCalledOnce();
    expect(start.mock.calls[0]![0].ad).toBe('测试伙伴');
    const switched = await desk({ type: 'CUT', slot: 4, version: accepted.version });
    expect(switched.program).toBe(4);
    expect(update.mock.calls[0]![2].video).toBe(switched.peers[3]?.userId);
    expect(update.mock.calls[0]![2].audio).toBe(switched.peers[0]?.userId);
    // No director request during the following block. Recreate the worker using only persisted data.
    server = build();
    await act(
      h,
      matchId,
      h.otherOwner,
      { type: 'RECORD_STAT', payload: { kind: 'SCORE', side: 'HOME', value: 2 } },
      lease,
    );
    await h.api.pool.query(
      "UPDATE sponsorship_publications SET revoked_at=now(),revoked_by=$2,revoke_reason='测试撤下' WHERE id=$1",
      [ad, h.owner.id],
    );
    await server.tick();
    const after = update.mock.calls.at(-1)!;
    expect(after[2].score).toContain('2 : 0');
    expect(after[2].ad).toBe('');
    expect((await phone({ type: 'POLL', token: tokens[3] })).program).toBe(true);
    await phone({ type: 'LEAVE', token: tokens[3] });
    await server.tick();
    const back = await desk({ type: 'POLL' });
    expect(back).toMatchObject({ state: 'RECEIVING', program: 1 });
    expect(update.mock.calls.map((x) => x[1])).toEqual([1, 2, 3]);
    const serialized = JSON.stringify(
      (
        await h.api.pool.query('SELECT document FROM cloud_director_tests WHERE match_id=$1', [
          matchId,
        ])
      ).rows,
    );
    for (const secret of [...tokens, 'not-returned', 'test-sig']) {
      expect(serialized).not.toContain(secret);
      expect(JSON.stringify(back)).not.toContain(secret);
    }
    expect((await desk({ type: 'STOP', version: back.version, confirm: true })).state).toBe(
      'STOPPED',
    );
    expect(stop).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledOnce();
    expect((await phone({ type: 'POLL', token: tokens[0] })).state).toBe('ENDED');
  } finally {
    await closeHarness(h);
  }
}, 60000);
