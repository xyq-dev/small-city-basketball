import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type {
  BookingOrderData,
  BookingPlayerData,
  TeamData,
} from '@small-city-basketball/contracts';
import type { MarketEligibility, MarketResult } from '../../../packages/contracts/player-market.js';
import { createApi } from '../src/app.js';
import { maintainPlatformOperator } from '../src/commerce/platform-operator.js';
import { migrate } from '../src/database/migrate.js';
import { hashPassword } from '../src/security.js';
import { entry, openRegistration, team } from './p03-support.js';
import type { Actor } from './p03-support.js';
import { ORIGIN, PASSWORD, call, data, error, login, testDatabaseUrl } from './support.js';
import type { Api, User } from './support.js';

const marketPath = '/v1/player-bookings/market';

async function rewindMarketClock(pool: Pool, orderId: string, appearanceId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role = 'replica'");
    const stamp = new Date();
    const startAt = new Date(stamp.getTime() - 2 * 3_600_000).toISOString();
    await client.query(`UPDATE booking_orders SET market_start_at=$2 WHERE id=$1`, [
      orderId,
      startAt,
    ]);
    await client.query(
      `UPDATE booking_appearances
       SET report_at=$2,start_at=$3,end_at=$4,version=version+1,updated_at=$5
       WHERE id=$1`,
      [
        appearanceId,
        new Date(stamp.getTime() - 3 * 3_600_000).toISOString(),
        startAt,
        new Date(stamp.getTime() - 3_600_000).toISOString(),
        stamp.toISOString(),
      ],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
const base = Date.now() + 86_400_000;
const at = (hours: number) => new Date(base + hours * 3_600_000).toISOString();

describe('PM02 · 市场订单履约与赛事资格（隔离 PostgreSQL + HTTP）', { concurrent: false }, () => {
  let api: Api;
  let owner: User;
  let leader: Actor;
  let pg: Actor;
  let center: Actor;
  let operator: Actor;
  let stranger: Actor;
  let rosterTeam: TeamData;
  let settingsVersion: number;
  let eventId: string;

  function send(actor: Actor, body: object) {
    return call(api, 'post', marketPath + '/commands', { cookie: actor.cookie, body });
  }
  const offer = (profile: BookingPlayerData, serviceFen: number) => ({
    profileId: profile.id,
    profileVersion: profile.version,
    serviceFen,
  });
  const act = (dealId: string, expectedVersion: number, action: string, extra: object = {}) => ({
    dealId,
    expectedVersion,
    action,
    commandId: randomUUID(),
    ...extra,
  });

  beforeAll(async () => {
    const databaseUrl = testDatabaseUrl();
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      await migrate(pool);
    } finally {
      await pool.end();
    }
    api = await createApi({ databaseUrl, appOrigin: ORIGIN });
    const hash = await hashPassword(PASSWORD);
    async function fixture(label: string, organization = false): Promise<User> {
      const id = randomUUID();
      const user = {
        id,
        email: 'pm02-' + id + '@example.test',
        orgId: organization ? randomUUID() : '',
        cookie: '',
      };
      await api.pool.query(
        'INSERT INTO users(id,email,display_name,password_hash) VALUES ($1,$2,$3,$4)',
        [id, user.email, '合成二期' + label, hash],
      );
      if (organization) {
        await api.pool.query('INSERT INTO organizations(id,name) VALUES ($1,$2)', [
          user.orgId,
          '合成二期机构' + id.slice(0, 8),
        ]);
        await api.pool.query(
          "INSERT INTO organization_memberships(org_id,user_id,role) VALUES ($1,$2,'ORG_OWNER')",
          [user.orgId, id],
        );
      }
      user.cookie = await login(api, user);
      return user;
    }
    async function player(actor: Actor, position: string) {
      const submitted = data<BookingPlayerData>(
        await call(api, 'put', '/v1/player-bookings/profile', {
          cookie: actor.cookie,
          body: {
            commandId: randomUUID(),
            expectedVersion: 0,
            displayName: '合成球员' + position,
            position,
            heightCm: 180,
            city: '合成高州',
            bio: '合成球员',
            priceFen: 40000,
            travelFen: 0,
            accommodationFen: 0,
            availability: [{ startAt: at(-2), endAt: at(240) }],
            adultConfirmed: true,
          },
        }),
      );
      return data<BookingPlayerData>(
        await call(api, 'post', `/v1/player-bookings/profiles/${submitted.id}/review`, {
          cookie: operator.cookie,
          body: {
            commandId: randomUUID(),
            expectedVersion: submitted.version,
            status: 'APPROVED',
            reason: '合成审核',
          },
        }),
      );
    }
    owner = await fixture('owner', true);
    leader = await fixture('leader');
    pg = await fixture('pg');
    center = await fixture('center');
    operator = await fixture('operator');
    stranger = await fixture('outsider');
    await maintainPlatformOperator(api.pool, {
      email: operator.email,
      status: 'ACTIVE',
      reason: '合成市场审核',
    });
    rosterTeam = await team(api, owner, '合成青锋', leader);
    eventId = (await openRegistration(api, owner, '合成青锋杯')).event.id;
    await entry(api, owner, eventId, rosterTeam, leader);
    const pgProfile = await player(pg, 'PG');
    const centerProfile = await player(center, 'C');
    settingsVersion = data<{ settingsVersion: number }>(
      await call(api, 'get', marketPath, { cookie: leader.cookie }),
    ).settingsVersion;
    Object.assign(pg, { profile: pgProfile });
    Object.assign(center, { profile: centerProfile });
  }, 120000);

  afterAll(async () => {
    if (api) {
      await api.app.close();
      await api.pool.end();
    }
  });

  function profileOf(actor: Actor) {
    return (actor as Actor & { profile: BookingPlayerData }).profile;
  }

  async function orderOf(id: string) {
    return data<BookingOrderData>(
      await call(api, 'get', '/v1/player-bookings/orders/' + id, { cookie: leader.cookie }),
    );
  }
  async function appearanceCommand(
    order: BookingOrderData,
    appearanceId: string,
    type: string,
    actor: Actor,
    extra: object = {},
  ) {
    const item = order.appearances.find((row) => row.id === appearanceId);
    return call(api, 'post', `/v1/player-bookings/orders/${order.id}/commands`, {
      cookie: actor.cookie,
      body: {
        commandId: randomUUID(),
        expectedVersion: item?.version,
        appearanceId,
        type,
        ...extra,
      },
    });
  }

  test('同一笔市场订单完成议价、转预约、接单、到场、确认和评价', async () => {
    const point = profileOf(pg);
    const post = profileOf(center);
    const created = data<MarketResult>(
      await send(leader, {
        action: 'CREATE',
        commandId: randomUUID(),
        orgId: owner.orgId,
        teamId: rosterTeam.id,
        title: '合成自由约球',
        venue: '合成体育中心',
        reportAt: at(20),
        startAt: at(21),
        endAt: at(23),
        mode: 'DIRECT',
        purpose: 'FREE',
        eventId: null,
        matchId: null,
        positions: ['PG', 'C'],
        budgetFen: 60000,
        requireAll: true,
        offers: [offer(point, 18000), offer(post, 35000)],
        settingsVersion,
        eligibilityConfirmed: true,
      }),
    );
    const dealId = created.dealId;
    data(await send(pg, act(dealId, 1, 'ACCEPT', { profileId: point.id })));
    data(
      await send(
        center,
        act(dealId, 2, 'BID', { profileVersion: post.version, serviceFen: 32000 }),
      ),
    );
    data(await send(leader, act(dealId, 3, 'ACCEPT', { profileId: post.id })));
    const preview = data<MarketResult>(await send(leader, act(dealId, 4, 'PREVIEW'))).preview!;
    expect(preview.quotes.map((row) => row.serviceFen).sort()).toEqual([18000, 32000]);
    expect(preview.quotes.every((row) => row.travelFen === 0 && row.accommodationFen === 0)).toBe(
      true,
    );
    expect(preview.quotes.reduce((sum, row) => sum + row.platformFeeFen, 0)).toBe(5000);
    expect(preview.quotes.reduce((sum, row) => sum + row.totalFen, 0)).toBe(55000);
    const acceptedTermsIds = Object.fromEntries(
      preview.quotes.map((row) => [row.profileId, row.termsId]),
    );
    const booked = data<MarketResult>(
      await send(
        leader,
        act(dealId, 4, 'BOOK', { eligibilityConfirmed: true, settingsVersion, acceptedTermsIds }),
      ),
    );
    error(
      await send(
        leader,
        act(dealId, 5, 'BOOK', { eligibilityConfirmed: true, settingsVersion, acceptedTermsIds }),
      ),
      409,
    );
    let order = await orderOf(booked.orderId!);
    const first = order.appearances.find((row) => row.profileId === point.id)!;
    const second = order.appearances.find((row) => row.profileId === post.id)!;
    order = await orderOf(
      data<BookingOrderData>(
        await appearanceCommand(order, first.id, 'ACCEPT', pg, { eligibilityConfirmed: true }),
      ).id,
    );
    order = await orderOf(
      data<BookingOrderData>(
        await appearanceCommand(order, second.id, 'ACCEPT', center, { eligibilityConfirmed: true }),
      ).id,
    );
    error(await appearanceCommand(order, first.id, 'ARRIVE', leader), 409);
    error(await appearanceCommand(order, first.id, 'COMPLETE', leader), 409);
    order = await orderOf(
      data<BookingOrderData>(
        await appearanceCommand(order, second.id, 'CANCEL', center, { reason: '合成退出' }),
      ).id,
    );
    expect(order.appearances.find((row) => row.id === second.id)?.status).toBe('CANCELLED');
    expect(order.appearances.find((row) => row.id === first.id)?.status).toBe('ACCEPTED');
    await rewindMarketClock(api.pool, order.id, first.id);
    order = await orderOf(order.id);
    order = await orderOf(
      data<BookingOrderData>(await appearanceCommand(order, first.id, 'ARRIVE', pg)).id,
    );
    order = await orderOf(
      data<BookingOrderData>(await appearanceCommand(order, first.id, 'COMPLETE', leader)).id,
    );
    expect(order.appearances.find((row) => row.id === first.id)?.status).toBe('COMPLETED');
    expect(order.appearances.find((row) => row.id === second.id)?.status).toBe('CANCELLED');
    const review = await call(api, 'post', '/v1/me/governance/reviews', {
      cookie: leader.cookie,
      body: {
        commandId: randomUUID(),
        sourceKind: 'PLAYER_BOOKING',
        sourceId: first.id,
        score: 5,
        body: '合成出场评价',
        publicConsent: true,
      },
    });
    expect(review.status).toBe(200);
    const disputed = await orderOf(
      data<BookingOrderData>(
        await appearanceCommand(order, first.id, 'DISPUTE', pg, { reason: '合成争议' }),
      ).id,
    );
    expect(disputed.appearances.find((row) => row.id === first.id)?.status).toBe('DISPUTED');
    const resumed = await orderOf(
      data<BookingOrderData>(
        await appearanceCommand(disputed, first.id, 'RESOLVE_DISPUTE', operator, {
          reason: '合成完成',
          resolution: 'COMPLETE',
        }),
      ).id,
    );
    await api.pool.query(
      `UPDATE booking_appearances
       SET completed_at=clock_timestamp()-interval '25 hours',version=version+1,updated_at=clock_timestamp()
       WHERE id=$1`,
      [first.id],
    );
    const late = await appearanceCommand(await orderOf(resumed.id), first.id, 'DISPUTE', leader, {
      reason: '超过一天',
    });
    error(late, 409);
  }, 60000);

  test('部分成团、超时、历史自由约球和跨机构都按服务端结果处理', async () => {
    const point = profileOf(pg);
    const partial = data<MarketResult>(
      await send(leader, {
        action: 'CREATE',
        commandId: randomUUID(),
        orgId: owner.orgId,
        teamId: rosterTeam.id,
        title: '合成部分成团',
        venue: '合成体育中心',
        reportAt: at(30),
        startAt: at(31),
        endAt: at(33),
        mode: 'DIRECT',
        positions: ['PG', 'C'],
        budgetFen: 80000,
        requireAll: false,
        offers: [offer(point, 18000), offer(profileOf(center), 32000)],
        settingsVersion,
        eligibilityConfirmed: true,
      }),
    );
    data(await send(pg, act(partial.dealId, 1, 'ACCEPT', { profileId: point.id })));
    data(
      await send(center, act(partial.dealId, 2, 'DECLINE', { profileId: profileOf(center).id })),
    );
    const preview = data<MarketResult>(
      await send(leader, act(partial.dealId, 3, 'PREVIEW')),
    ).preview!;
    expect(preview.quotes).toHaveLength(1);
    expect(preview.quotes[0]?.serviceFen).toBe(18000);
    const partialBook = data<MarketResult>(
      await send(
        leader,
        act(partial.dealId, 3, 'BOOK', {
          eligibilityConfirmed: true,
          settingsVersion,
          acceptedTermsIds: { [preview.quotes[0]!.profileId]: preview.quotes[0]!.termsId },
        }),
      ),
    );
    expect((await orderOf(partialBook.orderId!)).appearances).toHaveLength(1);
    const past = randomUUID();
    const reportAt = new Date(Date.now() - 3_600_000).toISOString();
    await api.pool.query(
      `INSERT INTO player_market_deals(id,org_id,team_id,owner_id,mode,status,report_at,terms,bids)
       VALUES($1,$2,$3,$4,'DIRECT','OPEN',$5,$6::jsonb,$7::jsonb)`,
      [
        past,
        owner.orgId,
        rosterTeam.id,
        leader.id,
        reportAt,
        JSON.stringify({
          title: '合成历史邀约',
          venue: '合成体育中心',
          reportAt,
          startAt: new Date(Date.now() - 1_800_000).toISOString(),
          endAt: new Date(Date.now() + 1_800_000).toISOString(),
          positions: ['PG'],
          budgetFen: 30000,
          requireAll: true,
          feeBps: 1000,
          settingsVersion,
        }),
        JSON.stringify([
          {
            profileId: point.id,
            profileVersion: point.version,
            position: 'PG',
            serviceFen: 18000,
            travelFen: 0,
            accommodationFen: 0,
            status: 'ACCEPTED',
          },
        ]),
      ],
    );
    error(await send(leader, act(past, 1, 'PREVIEW')), 409);
  });

  test('赛事邀请在资格不足时不能转预约，外援最后名额并发只有一人通过', async () => {
    const point = profileOf(pg);
    const created = data<MarketResult>(
      await send(leader, {
        action: 'CREATE',
        commandId: randomUUID(),
        orgId: owner.orgId,
        teamId: rosterTeam.id,
        title: '合成赛事邀请',
        venue: '合成体育中心',
        reportAt: at(40),
        startAt: at(41),
        endAt: at(43),
        mode: 'DIRECT',
        purpose: 'EVENT',
        eventId,
        matchId: null,
        positions: ['PG'],
        budgetFen: 30000,
        requireAll: true,
        offers: [offer(point, 18000)],
        settingsVersion,
        eligibilityConfirmed: true,
      }),
    );
    data(await send(pg, act(created.dealId, 1, 'ACCEPT', { profileId: point.id })));
    const preview = data<MarketResult>(await send(leader, act(created.dealId, 2, 'PREVIEW')));
    const eligibility = preview.preview?.eligibility as MarketEligibility;
    expect(eligibility.canBook).toBe(false);
    expect(eligibility.players[0]?.code).toBe('NOT_BOUND');
    expect(eligibility.checkId).toBeTruthy();
    const blocked = await send(
      leader,
      act(created.dealId, 2, 'BOOK', {
        eligibilityConfirmed: true,
        settingsVersion,
        acceptedTermsIds: Object.fromEntries(
          preview.preview!.quotes.map((row) => [row.profileId, row.termsId]),
        ),
        eligibilityCheckId: eligibility.checkId,
      }),
    );
    error(blocked, 409);
    expect(blocked.body.error.code).toBe('MARKET_ELIGIBILITY_BLOCKED');
    const events = data<{ events: { id: string }[] }>(
      await call(api, 'get', `${marketPath}/events?orgId=${owner.orgId}&teamId=${rosterTeam.id}`, {
        cookie: leader.cookie,
      }),
    );
    expect(events.events.some((item) => item.id === eventId)).toBe(true);
    error(
      await call(api, 'get', `${marketPath}/events?orgId=${owner.orgId}&teamId=${rosterTeam.id}`, {
        cookie: stranger.cookie,
      }),
      404,
    );

    data(
      await call(api, 'post', `/v1/orgs/${owner.orgId}/events/${eventId}/roster-rule`, {
        cookie: owner.cookie,
        body: { maxForeignPlayers: 1 },
      }),
    );
    data(
      await call(api, 'post', `/v1/orgs/${owner.orgId}/events/${eventId}/lineup-constraint`, {
        cookie: owner.cookie,
        body: { onCourtForeignMax: 4, onCourtLocalMin: 1 },
      }),
    );
    const issued = data<{ token: string }>(
      await call(
        api,
        'post',
        `/v1/orgs/${owner.orgId}/teams/${rosterTeam.id}/events/${eventId}/roster-invites`,
        {
          cookie: leader.cookie,
          body: { maxUses: 4, expiresInHours: 24 },
        },
      ),
      201,
    );
    async function enroll(actor: Actor, jersey: string) {
      const applied = data<{ application: { id: string } }>(
        await call(api, 'post', '/v1/roster-applications', {
          cookie: actor.cookie,
          body: {
            token: issued.token,
            displayName: '合成' + jersey,
            clientRequestId: randomUUID(),
          },
        }),
        201,
      );
      data(
        await call(
          api,
          'post',
          `/v1/orgs/${owner.orgId}/teams/${rosterTeam.id}/events/${eventId}/roster-applications/${applied.application.id}/review`,
          {
            cookie: leader.cookie,
            body: { decision: 'APPROVED', reason: '确认报名', expectedVersion: 1 },
          },
        ),
      );
      return data<{ id: string }>(
        await call(api, 'post', '/v1/me/roster-profile', {
          cookie: actor.cookie,
          body: {
            applicationId: applied.application.id,
            playerName: '合成球员' + jersey,
            jerseyNumber: jersey,
            position: 'PG',
            heightCm: 188,
            weightKg: 80,
            kind: 'FOREIGN',
            albumConsent: true,
          },
        }),
      );
    }
    const extra = await (async () => {
      const id = randomUUID();
      const user = { id, email: 'pm02-' + id + '@example.test', orgId: '', cookie: '' };
      await api.pool.query(
        'INSERT INTO users(id,email,display_name,password_hash) VALUES ($1,$2,$3,$4)',
        [id, user.email, '合成外援乙', await hashPassword(PASSWORD)],
      );
      user.cookie = await login(api, user);
      return user;
    })();
    const left = await enroll(pg, '7');
    const right = await enroll(extra, '8');
    const raced = await Promise.all([
      call(api, 'post', `/v1/me/roster-entries/${left.id}/submit`, { cookie: pg.cookie }),
      call(api, 'post', `/v1/me/roster-entries/${right.id}/submit`, { cookie: extra.cookie }),
    ]);
    const codes = raced.map((item) => item.status).sort();
    expect(codes).toEqual([200, 422]);
    expect(raced.find((item) => item.status === 422)?.body.error.code).toBe('FOREIGN_LIMIT');

    const otherTeam = await team(api, owner, '合成跨队', leader);
    const otherInvite = data<{ token: string }>(
      await call(
        api,
        'post',
        `/v1/orgs/${owner.orgId}/teams/${otherTeam.id}/events/${eventId}/roster-invites`,
        {
          cookie: leader.cookie,
          body: { maxUses: 2, expiresInHours: 24 },
        },
      ),
      201,
    );
    const crossed = await call(api, 'post', '/v1/roster-applications', {
      cookie: pg.cookie,
      body: { token: otherInvite.token, displayName: '跨队', clientRequestId: randomUUID() },
    });
    error(crossed, 409);
    expect(crossed.body.error.code).toBe('ROSTER_CROSS_TEAM');
  }, 60000);
});
