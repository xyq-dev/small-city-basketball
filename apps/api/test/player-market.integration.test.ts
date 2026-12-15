import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { beforeAll, afterAll, describe, test, expect } from 'vitest';
import type {
  BookingPlayerData,
  TeamData,
  BookingOrderData,
} from '@small-city-basketball/contracts';
import type { MarketResult, MarketWorkspace } from '../../../packages/contracts/player-market.js';
import { hashPassword } from '../src/security.js';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { maintainPlatformOperator } from '../src/commerce/platform-operator.js';
import { grant, team } from './p03-support.js';
import type { Actor } from './p03-support.js';
import { ORIGIN, PASSWORD, call, data, error, login, testDatabaseUrl } from './support.js';
import type { Api, User } from './support.js';

const path = '/v1/player-bookings/market';
const base = Date.now();
const hour = 3600000;
const at = (offset: number) => new Date(base + offset * hour).toISOString();
describe('PM01 · 单场报价及预约（隔离 PostgreSQL + HTTP）', { concurrent: false }, () => {
  let api: Api,
    owner: User,
    leader: Actor,
    pg: Actor,
    center: Actor,
    operator: Actor,
    stranger: Actor,
    t: TeamData,
    p: BookingPlayerData,
    q: BookingPlayerData,
    settingsVersion: number;
  function send(actor: Actor, body: object) {
    return call(api, 'post', path + '/commands', { cookie: actor.cookie, body });
  }
  async function workspace(actor: Actor) {
    return data<MarketWorkspace>(await call(api, 'get', path, { cookie: actor.cookie }));
  }
  async function createPlayer(actor: Actor, position: string) {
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
          priceFen: 65000,
          travelFen: 500,
          accommodationFen: 200,
          availability: [{ startAt: at(-1), endAt: at(120) }],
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
  function create(overrides: object = {}) {
    return {
      action: 'CREATE',
      commandId: randomUUID(),
      orgId: owner.orgId,
      teamId: t.id,
      title: '合成招募',
      venue: '合成球馆',
      reportAt: at(12),
      startAt: at(13),
      endAt: at(15),
      mode: 'PUBLIC',
      positions: ['PG', 'C'],
      budgetFen: 140000,
      requireAll: true,
      offers: [],
      settingsVersion,
      eligibilityConfirmed: true,
      ...overrides,
    };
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
  const find = async (actor: Actor, id: string) =>
    (await workspace(actor)).deals.find((d) => d.id === id);
  const terms = (preview: MarketResult['preview']) =>
    Object.fromEntries(preview!.quotes.map((q) => [q.profileId, q.termsId]));
  beforeAll(async () => {
    const databaseUrl = testDatabaseUrl();
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      await migrate(pool);
    } finally {
      await pool.end();
    }
    api = await createApi({
      databaseUrl,
      appOrigin: ORIGIN,
    });
    // Other PostgreSQL suites may already have created accounts without
    // bootstrapping the instance. This fixture owns its organization and only
    // uses the regular login, without touching instance-wide setup state.
    const hash = await hashPassword(PASSWORD);
    async function fixture(label: string, organization = false): Promise<User> {
      const id = randomUUID();
      const user = {
        id,
        email: 'pm01-' + id + '@example.test',
        orgId: organization ? randomUUID() : '',
        cookie: '',
      };
      await api.pool.query(
        'INSERT INTO users(id,email,display_name,password_hash) VALUES ($1,$2,$3,$4)',
        [id, user.email, '合成市场' + label, hash],
      );
      if (organization) {
        await api.pool.query('INSERT INTO organizations(id,name) VALUES ($1,$2)', [
          user.orgId,
          '合成市场机构' + id.slice(0, 8),
        ]);
        await api.pool.query(
          "INSERT INTO organization_memberships(org_id,user_id,role) VALUES ($1,$2,'ORG_OWNER')",
          [user.orgId, id],
        );
      }
      user.cookie = await login(api, user);
      return user;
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
    t = await team(api, owner, '合成球队', leader);
    p = await createPlayer(pg, 'PG');
    q = await createPlayer(center, 'C');
    settingsVersion = (await workspace(owner)).settingsVersion;
  }, 90000);
  afterAll(async () => {
    if (api) {
      await api.app.close();
      await api.pool.end();
    }
  });
  test('定向组合只显示本人分配，私邀还价需发起人确认，原子转单且不可重复收费', async () => {
    const body = create({ mode: 'DIRECT', offers: [offer(p, 40000), offer(q, 50000)] });
    const created = data<MarketResult>(await send(leader, body));
    const id = created.dealId;
    expect(data(await send(leader, body))).toEqual(created);
    error(await send(leader, { ...body, title: '变更原命令' }), 409);
    expect(await find(stranger, id)).toBeUndefined();
    expect((await find(leader, id))?.budgetFen).toBe(body.budgetFen);
    const invite = await find(pg, id);
    expect(invite?.budgetFen).toBeNull();
    expect(invite?.bids).toEqual([
      expect.objectContaining({
        profileId: p.id,
        status: 'INVITED',
        serviceFen: 40000,
        mine: true,
      }),
    ]);
    error(
      await send(stranger, act(id, 1, 'BID', { serviceFen: 50000, profileVersion: q.version })),
      404,
    );
    error(await send(pg, act(id, 1, 'ACCEPT', { profileId: q.id })), 403);
    error(await send(leader, act(id, 1, 'ACCEPT', { profileId: p.id })), 403);
    data(await send(pg, act(id, 1, 'ACCEPT', { profileId: p.id })));
    error(await send(leader, act(id, 2, 'PREVIEW')), 409);
    data(await send(center, act(id, 2, 'BID', { profileVersion: q.version, serviceFen: 51000 })));
    error(await send(center, act(id, 3, 'ACCEPT', { profileId: q.id })), 403);
    data(await send(leader, act(id, 3, 'ACCEPT', { profileId: q.id })));
    expect(await find(leader, id)).toMatchObject({
      serviceFen: 91000,
      platformFeeFen: 8000,
      travelFen: 1000,
      accommodationFen: 400,
      totalFen: 100400,
    });
    const { preview } = data<MarketResult>(await send(leader, act(id, 4, 'PREVIEW')));
    expect(preview?.enabled).toBe(false);
    expect(preview?.quotes).toHaveLength(2);
    const acceptedTermsIds = terms(preview);
    const book = act(id, 4, 'BOOK', {
      eligibilityConfirmed: true,
      settingsVersion,
      acceptedTermsIds,
    });
    error(
      await send(leader, {
        ...book,
        acceptedTermsIds: { ...acceptedTermsIds, [p.id]: 'a'.repeat(64) },
      }),
      409,
    );
    expect((await find(leader, id))?.status).toBe('OPEN');
    const both = await Promise.all([send(leader, book), send(leader, book)]);
    const result = data<MarketResult>(both[0]);
    expect(data(both[1])).toEqual(result);
    expect(result.orderId).toBeTruthy();
    const order = data<BookingOrderData>(
      await call(api, 'get', '/v1/player-bookings/orders/' + result.orderId, {
        cookie: leader.cookie,
      }),
    );
    expect(order.appearances.map((a) => a.serviceFen).sort()).toEqual([40000, 51000]);
    expect(order.appearances.every((a) => a.status === 'REQUESTED')).toBe(true);
    expect(order.appearances.reduce((n, a) => n + a.platformFeeFen, 0)).toBe(8000);
    const mine = await find(pg, id);
    expect(mine?.orderId).toBe(result.orderId);
    expect(mine?.platformFeeFen).toBe(
      order.appearances.find((a) => a.profileId === p.id)?.platformFeeFen,
    );
    expect(mine?.serviceFen).toBe(40000);
    expect(mine?.budgetFen).toBeNull();
    expect(
      (await api.pool.query('SELECT id FROM booking_orders WHERE market_deal_id=$1', [id]))
        .rowCount,
    ).toBe(1);
    error(await send(leader, act(id, 5, 'CANCEL')), 409);
  });
  test('公开招募仅公开席位，不公开对手报价，版本冲突不动原报价，允许部分成团', async () => {
    const id = data<MarketResult>(
      await send(
        leader,
        create({ requireAll: false, reportAt: at(26), startAt: at(27), endAt: at(29) }),
      ),
    ).dealId;
    error(await send(stranger, act(id, 1, 'BID', { serviceFen: 10000, profileVersion: 1 })), 409);
    data(await send(pg, act(id, 1, 'BID', { serviceFen: 12000, profileVersion: p.version })));
    expect(await find(stranger, id)).toMatchObject({
      bids: [],
      bidCount: 1,
      totalFen: 0,
      budgetFen: 140000,
    });
    error(await send(leader, act(id, 1, 'ACCEPT', { profileId: p.id })), 409);
    error(await send(center, act(id, 2, 'DECLINE', { profileId: p.id })), 403);
    data(await send(leader, act(id, 2, 'ACCEPT', { profileId: p.id })));
    expect(await find(center, id)).toMatchObject({
      acceptedPositions: ['PG'],
      bids: [],
      totalFen: 0,
    });
    const { preview } = data<MarketResult>(await send(leader, act(id, 3, 'PREVIEW')));
    expect(preview?.quotes[0]).toMatchObject({
      serviceFen: 12000,
      travelFen: 500,
      accommodationFen: 200,
      platformFeeFen: 1200,
      totalFen: 13900,
    });
    data(await send(pg, act(id, 3, 'DECLINE', { profileId: p.id })));
    error(
      await send(
        leader,
        act(id, 3, 'BOOK', {
          eligibilityConfirmed: true,
          settingsVersion,
          acceptedTermsIds: terms(preview),
        }),
      ),
      409,
    );
    error(await send(leader, act(id, 4, 'PREVIEW')), 409);
    data(await send(leader, act(id, 4, 'CANCEL')));
    expect(await find(center, id)).toBeUndefined();
    expect((await find(pg, id))?.status).toBe('CANCELLED');
  });
  test('预算、授权、档案版本、位置、有效时间与接单可用性均由服务端核对', async () => {
    error(await call(api, 'get', path), 401);
    error(await send(stranger, create()), 404);
    error(
      await send(leader, create({ mode: 'DIRECT', positions: ['C'], offers: [offer(p, 50000)] })),
      409,
    );
    error(
      await send(
        leader,
        create({ mode: 'DIRECT', positions: ['PG'], offers: [offer(p, 50000)], budgetFen: 50000 }),
      ),
      409,
    );
    error(
      await send(
        leader,
        create({
          mode: 'DIRECT',
          positions: ['C'],
          offers: [{ ...offer(q, 20000), profileVersion: q.version + 1 }],
        }),
      ),
      409,
    );
    error(
      await send(
        leader,
        create({
          mode: 'DIRECT',
          positions: ['C'],
          offers: [offer(q, 30000)],
          reportAt: at(150),
          startAt: at(151),
          endAt: at(152),
        }),
      ),
      409,
    );
    error(await send(leader, create({ reportAt: at(-3), startAt: at(-2), endAt: at(-1) })), 422);
    const request = create({ positions: ['C'], budgetFen: 10000 });
    const id = data<MarketResult>(await send(leader, request)).dealId;
    error(await send(pg, act(id, 1, 'BID', { profileVersion: p.version, serviceFen: 1000 })), 409);
    data(await send(center, act(id, 1, 'BID', { profileVersion: q.version, serviceFen: 10000 })));
    error(await send(leader, act(id, 2, 'ACCEPT', { profileId: q.id })), 409);
    expect((await find(leader, id))?.bids[0]?.status).toBe('OFFERED');
    await grant(api, owner, t, leader, 'DISABLED');
    try {
      expect(await find(leader, id)).toBeUndefined();
      error(await send(leader, request), 404);
      error(await send(leader, act(id, 2, 'CANCEL')), 404);
    } finally {
      await grant(api, owner, t, leader);
    }
  });

  test('同队同一场独立订单分别封顶，其他订单不影响已核预览和历史单', async () => {
    const invite = async (actor: Actor, profile: BookingPlayerData) => {
      const id = data<MarketResult>(
        await send(
          leader,
          create({
            reportAt: at(44),
            startAt: at(45),
            endAt: at(47),
            positions: [profile.position],
            mode: 'DIRECT',
            offers: [offer(profile, 55000)],
          }),
        ),
      ).dealId;
      data(await send(actor, act(id, 1, 'ACCEPT', { profileId: profile.id })));
      return id;
    };
    const preview = async (id: string) =>
      data<MarketResult>(await send(leader, act(id, 2, 'PREVIEW'))).preview;
    const book = (id: string, snapshot: MarketResult['preview']) =>
      send(
        leader,
        act(id, 2, 'BOOK', {
          eligibilityConfirmed: true,
          settingsVersion,
          acceptedTermsIds: terms(snapshot),
        }),
      );
    const first = await invite(pg, p);
    const second = await invite(center, q);
    const old = await preview(second);
    expect(old?.quotes[0]?.platformFeeFen).toBe(5500);
    data(await book(first, await preview(first)));
    data(await book(second, old));
    expect((await find(leader, first))?.platformFeeFen).toBe(5500);
    expect(await find(leader, second)).toMatchObject({
      status: 'BOOKED',
      platformFeeFen: 5500,
      totalFen: 61200,
    });
    expect(await find(center, second)).toMatchObject({
      status: 'BOOKED',
      platformFeeFen: 5500,
      totalFen: 61200,
    });
  });

  test('新公开招募、本人发起、参与和最近转单分别可见，共享列表上限且不泄露定向邀请', async () => {
    const request = () =>
      create({
        mode: 'DIRECT',
        positions: ['PG'],
        reportAt: at(65),
        startAt: at(66),
        endAt: at(67),
        offers: [offer(p, 10000)],
      });
    const id = data<MarketResult>(await send(leader, request())).dealId;
    data(await send(pg, act(id, 1, 'ACCEPT', { profileId: p.id })));
    const { preview } = data<MarketResult>(await send(leader, act(id, 2, 'PREVIEW')));
    data(
      await send(
        leader,
        act(id, 2, 'BOOK', {
          eligibilityConfirmed: true,
          settingsVersion,
          acceptedTermsIds: terms(preview),
        }),
      ),
    );
    const seeds = [
      data<MarketResult>(await send(leader, create())).dealId,
      data<MarketResult>(await send(owner, create())).dealId,
      data<MarketResult>(await send(owner, request())).dealId,
    ];
    // Simulate competing feeds without issuing hundreds of rate-limited requests.
    const duplicates = await api.pool.query<{ id: string }>(
      `INSERT INTO player_market_deals(id,org_id,team_id,owner_id,mode,report_at,terms,bids)
        SELECT gen_random_uuid(),org_id,team_id,owner_id,mode,report_at,terms,bids
        FROM player_market_deals CROSS JOIN generate_series(1,205)
        WHERE id=ANY($1::uuid[]) RETURNING id`,
      [seeds],
    );
    try {
      const creator = (await workspace(leader)).deals;
      const player = (await workspace(pg)).deals;
      const other = (await workspace(owner)).deals;
      for (const list of [creator, player, other]) {
        expect(list).toHaveLength(200);
        expect(new Set(list.map((deal) => deal.id)).size).toBe(200);
        expect(
          list.some((deal) => !deal.owner && deal.mode === 'PUBLIC' && deal.status === 'OPEN'),
        ).toBe(true);
      }
      for (const list of [creator, player])
        expect(list.find((deal) => deal.id === id)?.status).toBe('BOOKED');
      expect(creator.some((deal) => deal.owner && deal.status === 'OPEN')).toBe(true);
      expect(other.some((deal) => deal.owner && deal.status === 'OPEN')).toBe(true);
      expect(player.some((deal) => deal.mode === 'DIRECT' && deal.status === 'OPEN')).toBe(true);
      expect(creator.some((deal) => !deal.owner && deal.mode === 'DIRECT')).toBe(false);
    } finally {
      await api.pool.query(
        "UPDATE player_market_deals SET status='CANCELLED', version=version+1 WHERE id=ANY($1::uuid[])",
        [[...seeds, ...duplicates.rows.map((row) => row.id)]],
      );
    }
  });
});
