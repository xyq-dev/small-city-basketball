import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest';
import { migrate } from '../src/database/migrate.js';
import { maintainPlatformOperator } from '../src/commerce/platform-operator.js';
import { PlayerBookingService } from '../src/player-booking/service.js';
import { TradeService } from '../src/trade-service.js';
import type { Actor } from '../src/service.js';
import type { TradePayments } from '../src/trade-provider.js';
import { ORIGIN, testDatabaseUrl } from './support.js';

describe('PM01 negotiated booking over isolated PostgreSQL with simulated merchant', () => {
  const orgId = randomUUID(),
    teamId = randomUUID(),
    ownerId = randomUUID(),
    reviewerId = randomUUID();
  const base = Date.now() + 2 * 86400000;
  const profiles = Array.from({ length: 5 }, () => ({ id: randomUUID(), userId: randomUUID() }));
  const date = (offset: number) => new Date(base + offset * 60000).toISOString();
  let pool: Pool;
  let settings: { version: number; fee_bps: number };
  const payments: TradePayments = {
    enabled: true,
    native: vi.fn(),
    queryOrder: vi.fn(),
    refund: vi.fn(),
    queryRefund: vi.fn(),
    verifyNotification: vi.fn(),
    downloadBill: vi.fn(),
  };
  function bookings(merchant = '合成收款方') {
    const options = { databaseUrl: testDatabaseUrl(), appOrigin: ORIGIN };
    return new PlayerBookingService(
      pool,
      options,
      merchant ? merchantService(merchant) : undefined,
    );
  }
  function merchantService(merchant = '合成收款方') {
    const options = { databaseUrl: testDatabaseUrl(), appOrigin: ORIGIN };
    return new TradeService(pool, options, {
      encryptionKey: Buffer.alloc(32, 7),
      merchants: {
        [orgId]: {
          key: 'test-pm01-pricing',
          merchantId: '1900000152',
          appId: 'wx1234567890abcdef',
          displayName: merchant,
          playerFeesEnabled: true,
          payments,
          receivers: {},
        },
      },
    });
  }
  beforeAll(async () => {
    pool = new Pool({ connectionString: testDatabaseUrl() });
    await migrate(pool);
    for (const userId of [ownerId, reviewerId, ...profiles.map((p) => p.userId)]) {
      await pool.query(
        "INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,'合成报价测试',repeat('x',100))",
        [userId, userId + '@example.test'],
      );
    }
    await maintainPlatformOperator(pool, {
      email: reviewerId + '@example.test',
      status: 'ACTIVE',
      reason: '合成市场议价测试',
    });
    await pool.query("INSERT INTO organizations(id,name) VALUES($1,'合成市场机构')", [orgId]);
    await pool.query(
      "INSERT INTO organization_memberships(org_id,user_id,role) VALUES($1,$2,'ORG_OWNER')",
      [orgId, ownerId],
    );
    await pool.query("INSERT INTO teams(id,org_id,name) VALUES($1,$2,'合成市场队')", [
      teamId,
      orgId,
    ]);
    for (const p of profiles) {
      await pool.query(
        `INSERT INTO booking_profiles(id,user_id,display_name,position,height_cm,city,bio,price_fen,travel_fen,accommodation_fen,availability,status,reviewed_by,reviewed_at)
       VALUES ($1,$2,'模拟控卫','PG',180,'测试城市','合成球员',100000,350,225,$3::jsonb,'APPROVED',$4,clock_timestamp())`,
        [p.id, p.userId, JSON.stringify([{ startAt: date(-5), endAt: date(1440) }]), reviewerId],
      );
    }
    settings = (await pool.query('SELECT version, fee_bps FROM booking_settings WHERE id')).rows[0];
    expect(settings.fee_bps).toBe(1000);
  });
  afterAll(async () => {
    await pool?.end();
  });

  async function makeDeal(offset: number, prices: number[], from = 0) {
    const dealId = randomUUID(),
      people = profiles.slice(from, from + prices.length);
    const bids = people.map((p, i) => ({
      profileId: p.id,
      profileVersion: 1,
      position: 'PG',
      serviceFen: prices[i]!,
      travelFen: 350,
      accommodationFen: 225,
      status: 'ACCEPTED',
    }));
    const slot = {
      reportAt: date(offset),
      startAt: date(offset + 10),
      endAt: date(offset + 90),
      venue: '合成测试场',
    };
    const terms = {
      ...slot,
      title: '合成单场',
      positions: people.map(() => 'PG'),
      budgetFen: 1000000,
      requireAll: true,
      settingsVersion: settings.version,
      feeBps: settings.fee_bps,
    };
    await pool.query(
      `INSERT INTO player_market_deals(id,org_id,team_id,owner_id,mode,report_at,terms,bids)
     VALUES($1,$2,$3,$4,'DIRECT',$5,$6::jsonb,$7::jsonb)`,
      [dealId, orgId, teamId, ownerId, slot.reportAt, JSON.stringify(terms), JSON.stringify(bids)],
    );
    return {
      origin: {
        dealId,
        services: Object.fromEntries(bids.map((b) => [b.profileId, b.serviceFen])),
      },
      input: {
        orgId,
        teamId,
        eventName: terms.title,
        scope: 'SINGLE',
        eligibilityConfirmed: true,
        reviewedSettingsVersion: settings.version,
        reviewedProfileVersions: Object.fromEntries(bids.map((b) => [b.profileId, 1])),
        appearances: bids.map((b) => ({
          ...slot,
          profileId: b.profileId,
          label: terms.title,
          conditional: false,
        })),
      },
    };
  }
  type Deal = Awaited<ReturnType<typeof makeDeal>>;
  async function transact<T>(fn: (c: PoolClient) => Promise<T>) {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const value = await fn(c);
      await c.query('COMMIT');
      return value;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }
  const actor = { user: { id: ownerId } } as Actor;
  const preview = (deal: Deal, service = bookings()) =>
    transact(
      async (c) =>
        (
          await service.prepareMarketOrder(
            c,
            actor,
            { ...deal.input, commandId: randomUUID() },
            deal.origin,
            true,
          )
        ).preview,
    );
  const book = (
    deal: Deal,
    terms: Awaited<ReturnType<typeof preview>>,
    service = bookings(),
    consent = terms.enabled,
  ) =>
    transact(async (c) => {
      const acceptedTermsIds = Object.fromEntries(
        terms.quotes.map((q) => [q.profileId, q.termsId]),
      );
      const prepared = await service.prepareMarketOrder(
        c,
        actor,
        {
          ...deal.input,
          commandId: randomUUID(),
          acceptedTermsIds,
          ...(consent ? { chargeConsent: true } : {}),
        },
        deal.origin,
      );
      const order = await prepared.execute();
      await c.query(
        "UPDATE player_market_deals SET status='BOOKED',version=version+1,order_id=$2 WHERE id=$1",
        [deal.origin.dealId, order.id],
      );
      return order;
    });
  it('fully binds negotiated terms, payee and cap to each source; never initiates payment', async () => {
    const d = await makeDeal(0, [60000, 20000]);
    const p = await preview(d);
    expect(p.enabled).toBe(true);
    expect(p.quotes.map((q) => q.platformFeeFen).sort()).toEqual([2000, 6000]);
    await expect(book(d, p, bookings(''), false)).rejects.toMatchObject({
      code: 'MARKET_QUOTE_CHANGED',
    });
    await expect(book(d, p, bookings('不同主体'))).rejects.toMatchObject({
      code: 'MARKET_QUOTE_CHANGED',
    });
    await expect(book(d, p, bookings(), false)).rejects.toMatchObject({
      code: 'TRADE_EXPLICIT_CONSENT_REQUIRED',
    });
    expect(
      (await pool.query('SELECT id FROM booking_orders WHERE market_deal_id=$1', [d.origin.dealId]))
        .rowCount,
    ).toBe(0);
    const order = await book(d, p);
    expect(order.totals).toMatchObject({
      confirmedServiceFen: 80000,
      confirmedPlatformFeeFen: 8000,
      confirmedTravelFen: 700,
      confirmedAccommodationFen: 450,
      confirmedTotalFen: 89150,
      paidFen: 0,
    });
    expect(order.appearances.every((a) => a.status === 'REQUESTED')).toBe(true);
    const charged = await pool.query(
      `SELECT t.total_fen,t.quote FROM trade_orders t JOIN booking_appearances a ON t.source_id=a.id AND t.kind='PLAYER_APPEARANCE' WHERE a.order_id=$1`,
      [order.id],
    );
    expect(charged.rowCount).toBe(2);
    expect(charged.rows.map((r) => r.quote.termsId).sort()).toEqual(
      p.quotes.map((q) => q.termsId).sort(),
    );
    expect(payments.native).not.toHaveBeenCalled();
    await expect(
      pool.query(
        'UPDATE booking_appearances SET version=version+1, platform_fee_fen=platform_fee_fen-1,total_fen=total_fen-1 WHERE order_id=$1',
        [order.id],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
  it('independently prices concurrent same-team bookings even if the first player later cancels', async () => {
    const d1 = await makeDeal(200, [100000]),
      d2 = await makeDeal(200, [60000], 1);
    const p1 = await preview(d1),
      p2 = await preview(d2);
    const [first, other] = await Promise.all([book(d1, p1), book(d2, p2)]);
    expect(first.totals.confirmedPlatformFeeFen).toBe(8000);
    expect(other.totals.confirmedPlatformFeeFen).toBe(6000);
    const third = await makeDeal(200, [40000], 2);
    const before = await preview(third);
    expect(before.quotes[0]!.platformFeeFen).toBe(4000);
    await pool.query(
      "UPDATE booking_appearances SET status='CANCELLED',version=version+1 WHERE order_id=$1",
      [first.id],
    );
    expect(await preview(third)).toEqual(before);
    expect((await book(third, before)).totals.confirmedPlatformFeeFen).toBe(4000);
  });
  it('prevents charging a cancellable group discount at preview, conversion and source charge capture', async () => {
    const d = await makeDeal(700, [90000, 30000]);
    const disabled = bookings('');
    const free = await preview(d, disabled);
    expect(free.quotes.map((q) => q.platformFeeFen).sort()).toEqual([2000, 6000]);
    const blocked = { code: 'MARKET_BUNDLE_CHARGE_UNAVAILABLE' };
    await expect(preview(d)).rejects.toMatchObject(blocked);
    await expect(book(d, free, bookings(), true)).rejects.toMatchObject(blocked);
    const order = await book(d, free, disabled);
    expect(order.totals.confirmedPlatformFeeFen).toBe(8000);
    await pool.query(
      "UPDATE booking_appearances SET status='DECLINED',version=version+1 WHERE order_id=$1 AND service_fen=90000",
      [order.id],
    );
    const remaining = (
      await pool.query(
        'SELECT id,platform_fee_fen FROM booking_appearances WHERE order_id=$1 AND service_fen=30000',
        [order.id],
      )
    ).rows[0]!;
    expect(remaining.platform_fee_fen).toBe(2000);
    await expect(
      transact((c) =>
        merchantService().captureSourceCharge(c, actor, {
          kind: 'PLAYER_APPEARANCE',
          sourceId: remaining.id,
          chargeConsent: true,
        }),
      ),
    ).rejects.toMatchObject(blocked);
    expect(
      (
        await pool.query(
          'SELECT id FROM trade_orders WHERE source_id IN (SELECT id FROM booking_appearances WHERE order_id=$1)',
          [order.id],
        )
      ).rowCount,
    ).toBe(0);
    expect(payments.native).not.toHaveBeenCalled();
  });
  it('refuses an inconsistent trusted adapter quote at the database boundary with full rollback', async () => {
    const d = await makeDeal(450, [25000]);
    const wrong = { ...d, origin: { ...d.origin, services: { [profiles[0]!.id]: 1000 } } };
    const p = await preview(wrong);
    await expect(book(wrong, p)).rejects.toMatchObject({ code: '23514' });
    expect(
      (await pool.query('SELECT id FROM booking_orders WHERE market_deal_id=$1', [d.origin.dealId]))
        .rowCount,
    ).toBe(0);
  });
});
