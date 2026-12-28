import { randomBytes, randomUUID } from 'node:crypto';
import { test, expect } from 'vitest';
import { call, data } from './support.js';
import { enable, savePublishRules } from './p05b-support.js';
import { createScoringHarness, act, liveMatch, published, closeHarness } from './p05-support.js';
import type {
  DirectorAds,
  DirectorSnapshot,
  OverlayWorkbenchData,
} from '@small-city-basketball/contracts';

test('four cameras use the selected live match, the scorekeeper and approved event publications only', async () => {
  const h = await createScoringHarness(2);
  try {
    const f = await published(h, h.teams.slice(0, 2), { periodDurationSeconds: 600 });
    const event = f.event.event.id;
    await savePublishRules(h, event);
    await enable(h, event);
    const { matchId, lease } = await liveMatch(h, f);
    const base = '/v1/orgs/' + h.owner.orgId + '/matches/' + matchId;
    const cookie = h.owner.cookie,
      directorId = randomUUID();
    const desk = (type: string, extra: object = {}) =>
      call(h.api, 'post', base + '/director', { cookie, body: { type, directorId, ...extra } });
    const get = (part: string) => call(h.api, 'get', base + '/' + part, { cookie });
    const read = async () => data<DirectorAds>(await get('director-ads'));
    expect(
      (await call(h.api, 'post', base + '/director', { body: { type: 'POLL', directorId } }))
        .status,
    ).toBe(401);
    expect(
      (await call(h.api, 'get', base + '/director-ads', { cookie: h.leader.cookie })).status,
    ).toBeGreaterThanOrEqual(400);
    expect((await read()).items).toEqual([]);
    data(await desk('POLL'));
    const inspections = [];
    for (const slot of [1, 2, 3, 4]) {
      const invite = data<DirectorSnapshot>(await desk('INVITE', { slot })).invite!;
      const inspect = () =>
        call(h.api, 'post', '/v1/director/camera', {
          body: { type: 'INSPECT', token: invite.token },
        });
      expect(data(await inspect())).toMatchObject({ slot, state: 'INVITED' });
      inspections.push(inspect);
    }
    data(await desk('CLOSE'));
    for (const inspect of inspections) expect((await inspect()).status).toBeGreaterThanOrEqual(400);
    const campaign = randomUUID(),
      publication = randomUUID();
    await h.api.pool.query(
      `INSERT INTO sponsorship_campaigns(id,org_id,event_id,region_catalog_version,region_id,brand,title,body,starts_at,ends_at,status,created_by,reviewed_by,reviewed_at,review_reason)
 SELECT $1,$2,$3,catalog_version,region_id,'小城市体育','全场加油','测试投放',now()-interval '1 hour',now()+interval '1 hour','APPROVED',$4,$5,now(),'测试审核通过' FROM region_catalog_nodes LIMIT 1`,
      [campaign, h.owner.orgId, event, h.owner.id, h.otherOwner.id],
    );
    expect((await read()).items).toEqual([]);
    await h.api.pool.query(
      'INSERT INTO sponsorship_publications(id,campaign_id,public_key,campaign_version,published_by) VALUES($1,$2,$3,1,$4)',
      [publication, campaign, randomBytes(32).toString('base64url'), h.owner.id],
    );
    expect((await read()).items).toMatchObject([
      { publicationId: publication, brand: '小城市体育' },
    ]);
    await act(
      h,
      matchId,
      h.otherOwner,
      { type: 'RECORD_STAT', payload: { kind: 'SCORE', side: 'HOME', value: 2 } },
      lease,
    );
    await act(h, matchId, h.otherOwner, { type: 'CLOCK_START', payload: {} }, lease);
    expect(data<OverlayWorkbenchData>(await get('overlay')).preview).toMatchObject({
      clock: { running: true },
      score: { home: 2, away: 0 },
    });
    await h.api.pool.query(
      "UPDATE sponsorship_publications SET revoked_at=now(), revoked_by=$2, revoke_reason='测试撤回投放' WHERE id=$1",
      [publication, h.owner.id],
    );
    expect((await read()).items).toEqual([]);
  } finally {
    await closeHarness(h);
  }
}, 60000);
