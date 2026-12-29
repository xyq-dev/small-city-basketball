import { randomBytes, randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, test, expect } from 'vitest';
import { StreamingService } from '../src/streaming-service.js';
import { openStreamSecret } from '../src/streaming-domain.js';
import type { EventChannelProfileData } from '../../../packages/contracts/streaming.js';
import type { PublicScheduleMatchData } from '@small-city-basketball/contracts';
import { call, data, error, staffPath, ORIGIN } from './support.js';
import {
  anonymous,
  act,
  closeHarness,
  createScoringHarness,
  enable,
  disable,
  liveMatch,
  publicSchedulePath,
  published,
  savePublishRules,
} from './p05b-support.js';
import type { Harness, PublishedFixture } from './p05b-support.js';

describe('LIVEWX01 organizer profile and spectator score', () => {
  let h: Harness, first: PublishedFixture, second: PublishedFixture;
  const profile = {
    name: '合成号 A',
    finderUserName: 'sphTest0001',
    enabled: true,
    expectedVersion: 0,
  };
  const path = (id: string, org = h.owner.orgId) => `/v1/orgs/${org}/events/${id}/channel-profile`;
  const ownerGet = (id: string) => call(h.api, 'get', path(id), { cookie: h.owner.cookie });
  beforeAll(async () => {
    h = await createScoringHarness();
    first = await published(h, h.teams.slice(0, 3), {
      regulationPeriods: 4,
      periodDurationSeconds: 600,
    });
    second = await published(h, h.teams.slice(0, 2));
  }, 90000);
  afterAll(async () => {
    if (h) await closeHarness(h);
  });
  test('only current managers; versioned per event even within an org; fail closed on revocation, invalid inputs and retries', async () => {
    const a = first.event.event.id,
      b = second.event.event.id;
    const cookie = h.otherOwner.cookie;
    const delegate = (status: string) =>
      call(h.api, 'put', staffPath(h.owner.orgId, a, h.otherOwner.id), {
        cookie: h.owner.cookie,
        body: { role: 'EVENT_MANAGER', status },
      });
    error(await call(h.api, 'get', path(a)), 401);
    error(await call(h.api, 'get', path(a), { cookie }), 404);
    data(await delegate('ACTIVE'));
    error(await call(h.api, 'post', path(b), { cookie, body: profile }), 404);
    error(await call(h.api, 'get', path(a, h.otherOwner.orgId), { cookie }), 404);
    error(await call(h.api, 'post', path(a), { cookie, body: profile, origin: null }), 403);
    for (const bad of [
      { finderUserName: 'https://invalid.test' },
      { name: 'a\\n\\n#' },
      { enabled: 'false' },
      { version: 0 },
      { push: { matchId: second.matches[0]!.id, clear: true, templateKey: 'x' } },
    ])
      error(await call(h.api, 'post', path(a), { cookie, body: { ...profile, ...bad } }), 422);
    const saved = await Promise.all(
      [1, 2].map(() => call(h.api, 'post', path(a), { cookie, body: profile })),
    );
    expect(saved.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(data<EventChannelProfileData>(await ownerGet(a))).toMatchObject({
      version: 1,
      enabled: true,
      templates: [],
    });
    expect(data<EventChannelProfileData>(await ownerGet(b))).toMatchObject({
      version: 0,
      enabled: false,
      name: '',
    });
    data(await delegate('DISABLED'));
    error(
      await call(h.api, 'post', path(a), { cookie, body: { ...profile, expectedVersion: 1 } }),
      404,
    );
    error(await call(h.api, 'get', path(a), { cookie }), 404);
  });
  test('public live view alone tracks the scorer, independently from platform verification and publication', async () => {
    const fixture = await published(h, h.teams.slice(0, 2), {
      regulationPeriods: 4,
      periodDurationSeconds: 600,
    });
    const id = fixture.event.event.id;
    await savePublishRules(h, id);
    const key = (await enable(h, id)).publication!.publicEventId;
    const read = async (live = true) =>
      data<PublicScheduleMatchData[]>(
        await anonymous(h, publicSchedulePath(key) + (live ? '?view=live' : '')),
      )[0]!;
    const write = (expectedVersion: number, enabled: boolean) =>
      call(h.api, 'post', path(id), {
        cookie: h.owner.cookie,
        body: { ...profile, enabled, expectedVersion },
      });
    data(await write(0, true));
    expect(await read()).not.toHaveProperty('channelProfile');
    const game = await liveMatch(h, fixture);
    await act(
      h,
      game.matchId,
      h.otherOwner,
      { type: 'RECORD_STAT', payload: { kind: 'SCORE', side: 'HOME', value: 3 } },
      game.lease,
    );
    const row = await read();
    expect(row.channelProfile).toEqual({
      name: profile.name,
      finderUserName: profile.finderUserName,
    });
    expect(row.score).toEqual({ home: 3, away: 0 });
    expect(row.periodScores?.[0]).toEqual({ period: 1, home: 3, away: 0 });
    expect(row.clock?.period).toBe(1);
    expect(row.liveChannels).toBeUndefined();
    expect(await read(false)).not.toHaveProperty('channelProfile');
    expect(data<EventChannelProfileData>(await ownerGet(id)).matches[0]?.score).toEqual(row.score);
    data(await write(1, false));
    expect(await read()).not.toHaveProperty('channelProfile');
    await disable(h, id);
    error(await anonymous(h, publicSchedulePath(key) + '?view=live'), 404);
  });
  test('match targets are write-only, scoped, encrypted and never selectable from another match', async () => {
    const fixture = await published(h, h.teams.slice(0, 3));
    const eventId = fixture.event.event.id;
    const { orgId, cookie } = h.owner;
    const key = randomBytes(32);
    const template = {
      key: 'cup',
      orgId,
      eventId,
      finderUserName: profile.finderUserName,
      platform: 'WECHAT_CHANNELS' as const,
      host: 'relay.example.com',
      appPath: 'live',
      accountSlot: randomUUID(),
      verifiedUntil: new Date(Date.now() + 3600000).toISOString(),
      fenPerMinute: 1,
    };
    const service = new StreamingService(
      h.api.pool,
      { databaseUrl: h.databaseUrl, appOrigin: ORIGIN },
      { encryptionKey: key.toString('base64'), templates: [template] },
    );
    const matchId = fixture.matches[0]!.id;
    const push = { matchId, templateKey: template.key, publishKey: randomUUID() };
    const save = (body: object) =>
      service.eventProfile(cookie, orgId, eventId, { body: { ...profile, ...body } });
    try {
      expect((await service.eventProfile(cookie, orgId, second.event.event.id)).templates).toEqual(
        [],
      );
      expect((await service.channels(cookie, orgId)).templates).toEqual([]);
      await expect(
        save({ push: { ...push, matchId: second.matches[0]!.id } }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(save({ push, finderUserName: 'sphOther999' })).rejects.toMatchObject({
        code: 'STREAM_TARGET_UNVERIFIED',
      });
      await expect(save({ push: { ...push, protocol: 'rtmp' } })).rejects.toMatchObject({
        code: 'STREAM_TARGET_UNVERIFIED',
      });
      const saved = await save({ push });
      expect(saved.matches.filter((m) => m.pushConfigured).map((m) => m.id)).toEqual([matchId]);
      expect(JSON.stringify(saved)).not.toContain(push.publishKey);
      expect(JSON.stringify(saved)).not.toContain('relay.example.com');
      const record = (
        await h.api.pool.query(
          'SELECT id, credential_ciphertext FROM live_channel_accounts WHERE match_id=$1',
          [matchId],
        )
      ).rows[0];
      expect(openStreamSecret(key, record.id, record.credential_ciphertext)).toBe(
        'rtmps://relay.example.com/live/' + push.publishKey,
      );
      expect(
        JSON.stringify(
          (
            await h.api.pool.query('SELECT metadata FROM audit_logs WHERE resource_id=$1', [
              eventId,
            ])
          ).rows,
        ),
      ).not.toContain(push.publishKey);
      await expect(
        save({ expectedVersion: 1, finderUserName: 'sphOther999' }),
      ).rejects.toMatchObject({ code: 'CHANNEL_ACCOUNT_IN_USE' });
      await expect(
        save({ expectedVersion: 1, push: { ...push, templateKey: 'unknown' } }),
      ).rejects.toMatchObject({ code: 'STREAM_TARGET_UNVERIFIED' });
      expect((await service.workspace(cookie, orgId, matchId)).channels.map((x) => x.id)).toContain(
        record.id,
      );
      for (const other of [fixture.matches[1]!.id, second.matches[0]!.id]) {
        expect(
          (await service.workspace(cookie, orgId, other)).channels.map((x) => x.id),
        ).not.toContain(record.id);
        await expect(
          service.command(cookie, orgId, other, {
            clientRequestId: randomUUID(),
            type: 'CREATE',
            channelIds: [record.id],
            maximumSeconds: 60,
            budgetFen: 10,
            record: false,
          }),
        ).rejects.toMatchObject({ code: 'STREAM_TARGET_UNVERIFIED' });
      }
      const cleared = await save({ expectedVersion: 1, push: { matchId, clear: true } });
      expect(cleared.matches.some((m) => m.pushConfigured)).toBe(false);
      expect(
        (await service.workspace(cookie, orgId, matchId)).channels.map((x) => x.id),
      ).not.toContain(record.id);
    } finally {
      await service.onModuleDestroy();
    }
  });
});
