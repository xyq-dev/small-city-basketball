/** YUWANG01: real PostgreSQL organization court operations, not personal bookings. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { LocalBookingData } from '../../../packages/contracts/local-services.js';
import { LocalServicesService } from '../src/local-services-service.js';
import { REGION_CATALOG_VERSION } from '../src/region-catalog-data.js';
import { closeHarness, court, createHarness } from './p04-support.js';
import type { Harness } from './p04-support.js';
import { call, data, error, ORIGIN } from './support.js';
import type { User } from './support.js';

type BookingPage = { items: LocalBookingData[]; limit: number };
const path = (orgId: string) => `/v1/orgs/${orgId}/local-services/bookings`;

describe('YUWANG01 organization court booking projection', { concurrent: false }, () => {
  let h: Harness;
  let local: LocalServicesService;
  let regionId: string;
  let ownCourt: string;
  let foreignCourt: string;
  let staffBooking: string;
  let serial = 0;

  beforeAll(async () => {
    h = await createHarness(0);
    local = new LocalServicesService(h.api.pool, {
      databaseUrl: h.databaseUrl,
      appOrigin: ORIGIN,
    });
    regionId = (
      await h.api.pool.query(
        "SELECT region_id FROM region_catalog_nodes WHERE catalog_version=$1 AND level='COUNTY' ORDER BY source_code LIMIT 1",
        [REGION_CATALOG_VERSION],
      )
    ).rows[0].region_id;
    // The provider administers A and owns B; owner A remains neither buyer nor provider.
    await h.api.pool.query(
      "UPDATE organization_memberships SET role='ORG_ADMIN' WHERE org_id=$1 AND user_id=$2",
      [h.owner.orgId, h.otherOwner.id],
    );
    await h.api.pool.query(
      "INSERT INTO organization_memberships(org_id,user_id,role) VALUES($1,$2,'ORG_ADMIN')",
      [h.otherOwner.orgId, h.owner.id],
    );
    ownCourt = await booking(h.owner, 'COURT');
    foreignCourt = await booking(h.otherOwner, 'COURT');
    staffBooking = await booking(h.owner, 'SCORER');
    // A's owner has no B authority during any assertion below.
    await h.api.pool.query('DELETE FROM organization_memberships WHERE org_id=$1 AND user_id=$2', [
      h.otherOwner.orgId,
      h.owner.id,
    ]);
  }, 90000);

  afterAll(async () => {
    if (h) await closeHarness(h);
  });

  async function booking(organization: User, kind: 'COURT' | 'SCORER') {
    const actualCourt =
      kind === 'COURT' ? await court(h.api, organization, '合成渔网杯场地') : null;
    const startsAt = new Date(Date.now() + (72 + serial++ * 4) * 3600000).toISOString();
    const endsAt = new Date(Date.parse(startsAt) + 3600000).toISOString();
    const created = await local.createListing(h.otherOwner.cookie, organization.orgId, {
      commandId: randomUUID(),
      kind,
      title: `合成预约供给 ${serial}`,
      description: '隔离数据库预约投影测试',
      address: '合成公开经营场馆',
      region: { catalogVersion: REGION_CATALOG_VERSION, regionId },
      coverageRegionIds: [regionId],
      providerUserId: h.otherOwner.id,
      courtId: actualCourt?.id ?? null,
      qualificationNote: '合成独立核验资料，仅限测试',
      terms: '核对实际地点及取消规则；本测试不收款',
    });
    await local.listingCommand(h.otherOwner.cookie, created.resourceId, {
      commandId: randomUUID(),
      type: 'SUBMIT',
      expectedVersion: 1,
      reason: '提交独立核验',
    });
    await local.listingCommand(h.owner.cookie, created.resourceId, {
      commandId: randomUUID(),
      type: 'APPROVE',
      expectedVersion: 2,
      reason: '独立核验合成主体及服务范围',
      qualifiedUntil: new Date(Date.now() + 365 * 86400000).toISOString(),
      qualificationChecked: true,
      scopeChecked: true,
    });
    await local.listingCommand(h.otherOwner.cookie, created.resourceId, {
      commandId: randomUUID(),
      type: 'PUBLISH',
      expectedVersion: 3,
      reason: '发布已独立核验供给',
    });
    const slot = await local.createSlot(h.otherOwner.cookie, created.resourceId, {
      commandId: randomUUID(),
      expectedVersion: 4,
      startsAt,
      endsAt,
    });
    const receipt = await local.book(h.leader.cookie, {
      commandId: randomUUID(),
      listingId: created.resourceId,
      slotId: slot.slotId,
      serviceRegion: { catalogVersion: REGION_CATALOG_VERSION, regionId },
      acceptedTerms: true,
      ...(kind === 'COURT' ? {} : { serviceAddress: '合成公开比赛场馆' }),
    });
    return receipt.resourceId as string;
  }

  test('an organization owner sees its court bookings without being buyer or provider', async () => {
    const result = data<BookingPage>(
      await call(h.api, 'get', path(h.owner.orgId), { cookie: h.owner.cookie }),
    );
    expect(result.limit).toBe(200);
    expect(result.items.map((item) => item.id)).toEqual([ownCourt]);
    expect(result.items[0]).toMatchObject({
      kind: 'COURT',
      canActAs: 'ADMIN',
      paymentStatus: 'NOT_ENABLED',
    });
    expect(result.items.some((item) => [foreignCourt, staffBooking].includes(item.id))).toBe(false);
    for (const item of result.items) {
      for (const privateField of [
        'buyer_user_id',
        'provider_user_id',
        'org_id',
        'snapshot',
        'checkin_hash',
        'password_hash',
        'email',
        'phone',
      ])
        expect(item).not.toHaveProperty(privateField);
    }
  });

  test('an active organization administrator is authorized, while personal results stay personal', async () => {
    const organization = data<BookingPage>(
      await call(h.api, 'get', path(h.owner.orgId), { cookie: h.otherOwner.cookie }),
    );
    expect(organization.items.map((item) => item.id)).toEqual([ownCourt]);
    expect(organization.items[0]?.canActAs).toBe('PROVIDER');
    const personal = data<BookingPage>(
      await call(h.api, 'get', '/v1/local-bookings', { cookie: h.owner.cookie }),
    );
    expect(personal.items.map((item) => item.id)).not.toContain(ownCourt);
    const buyer = data<BookingPage>(
      await call(h.api, 'get', '/v1/local-bookings', { cookie: h.leader.cookie }),
    );
    expect(buyer.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([ownCourt, foreignCourt, staffBooking]),
    );
  });

  test('anonymous, non-members and cross-organization selectors reveal no bookings', async () => {
    error(await call(h.api, 'get', path(h.owner.orgId)), 401);
    error(await call(h.api, 'get', path(h.owner.orgId), { cookie: h.leader.cookie }), 404);
    error(await call(h.api, 'get', path(h.otherOwner.orgId), { cookie: h.owner.cookie }), 404);
    error(await call(h.api, 'get', path('not-a-resource-id'), { cookie: h.owner.cookie }), 404);
  });

  test('a current EVENT_MANAGER membership is insufficient, even for the booking provider', async () => {
    await h.api.pool.query(
      "UPDATE organization_memberships SET role='EVENT_MANAGER' WHERE org_id=$1 AND user_id=$2",
      [h.owner.orgId, h.otherOwner.id],
    );
    try {
      error(await call(h.api, 'get', path(h.owner.orgId), { cookie: h.otherOwner.cookie }), 403);
    } finally {
      await h.api.pool.query(
        "UPDATE organization_memberships SET role='ORG_ADMIN' WHERE org_id=$1 AND user_id=$2",
        [h.owner.orgId, h.otherOwner.id],
      );
    }
  });

  test('membership and organization deactivation take effect on the next read', async () => {
    await h.api.pool.query(
      "UPDATE organization_memberships SET status='DISABLED' WHERE org_id=$1 AND user_id=$2",
      [h.owner.orgId, h.otherOwner.id],
    );
    try {
      error(await call(h.api, 'get', path(h.owner.orgId), { cookie: h.otherOwner.cookie }), 404);
    } finally {
      await h.api.pool.query(
        "UPDATE organization_memberships SET status='ACTIVE' WHERE org_id=$1 AND user_id=$2",
        [h.owner.orgId, h.otherOwner.id],
      );
    }
    await h.api.pool.query("UPDATE users SET status='DISABLED' WHERE id=$1", [h.owner.id]);
    try {
      error(await call(h.api, 'get', path(h.owner.orgId), { cookie: h.owner.cookie }), 401);
    } finally {
      await h.api.pool.query("UPDATE users SET status='ACTIVE' WHERE id=$1", [h.owner.id]);
    }
    await h.api.pool.query("UPDATE organizations SET status='DISABLED' WHERE id=$1", [
      h.owner.orgId,
    ]);
    try {
      error(await call(h.api, 'get', path(h.owner.orgId), { cookie: h.owner.cookie }), 404);
    } finally {
      await h.api.pool.query("UPDATE organizations SET status='ACTIVE' WHERE id=$1", [
        h.owner.orgId,
      ]);
    }
  });

  test('expiry is projected without writing booking history or payment state', async () => {
    await h.api.pool.query(
      "UPDATE local_bookings SET hold_expires_at=clock_timestamp()-interval '1 minute',version=version+1,updated_at=clock_timestamp() WHERE id=$1",
      [ownCourt],
    );
    const result = data<BookingPage>(
      await call(h.api, 'get', path(h.owner.orgId), { cookie: h.owner.cookie }),
    );
    expect(result.items[0]).toMatchObject({
      id: ownCourt,
      status: 'EXPIRED',
      paymentStatus: 'NOT_ENABLED',
    });
    expect(
      (await h.api.pool.query('SELECT status FROM local_bookings WHERE id=$1', [ownCourt])).rows[0],
    ).toMatchObject({ status: 'HELD' });
  });

  test('the organization history is bounded and ordered by newest creation first', async () => {
    const ids = Array.from({ length: 205 }, () => randomUUID());
    // Synthetic closed history exercises the real query bound without creating
    // new reservations or payment state. All rows remain owned by this harness.
    await h.api.pool.query(
      `INSERT INTO local_bookings(id,org_id,listing_id,slot_id,buyer_user_id,provider_user_id,status,starts_at,ends_at,snapshot,created_at)
       SELECT history.id,b.org_id,b.listing_id,b.slot_id,b.buyer_user_id,b.provider_user_id,'CANCELLED',b.starts_at,b.ends_at,b.snapshot,
              statement_timestamp()+history.position*interval '1 millisecond'
       FROM unnest($1::uuid[]) WITH ORDINALITY AS history(id,position)
       CROSS JOIN local_bookings b WHERE b.id=$2`,
      [ids, ownCourt],
    );
    const result = data<BookingPage>(
      await call(h.api, 'get', path(h.owner.orgId), { cookie: h.owner.cookie }),
    );
    expect(result.limit).toBe(200);
    expect(result.items.map((item) => item.id)).toEqual(ids.slice(-200).reverse());
    expect(result.items.every((item) => item.status === 'CANCELLED')).toBe(true);
  });
});
