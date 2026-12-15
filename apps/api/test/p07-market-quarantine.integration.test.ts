import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { expect, test } from 'vitest';
import { quarantineRestoredDatabase } from '../../../ops/recovery/quarantine.mjs';
import { createOwnedRestoreDatabase, p07DatabaseUrls } from './p07-support.js';

test('PM01 restores freeze only open deals and preserve private bids, booked orders and role boundaries', async () => {
  const urls = await p07DatabaseUrls();
  const target = await createOwnedRestoreDatabase();
  const connect = (url: URL) => {
    url.pathname = '/' + target.ownership.databaseName;
    return new Pool({ connectionString: url.toString(), connectionTimeoutMillis: 5000 });
  };
  const runtime = connect(urls.runtime);
  const backup = connect(urls.backup);
  try {
    const ownerId = randomUUID();
    const orgId = randomUUID();
    const teamId = randomUUID();
    const orderId = randomUUID();
    const {
      rows: [settings],
    } = await runtime.query('SELECT fee_bps,version FROM booking_settings WHERE id');
    const terms = {
      title: '合成恢复招募',
      venue: '合成球场',
      reportAt: '2030-01-01T10:00:00.000Z',
      startAt: '2030-01-01T10:30:00.000Z',
      endAt: '2030-01-01T12:00:00.000Z',
      budgetFen: 75000,
      positions: ['PG'],
      feeBps: settings.fee_bps,
      requireAll: true,
      settingsVersion: settings.version,
    };
    await target.pool.query("INSERT INTO users(id,display_name) VALUES($1,'合成领队')", [ownerId]);
    await target.pool.query("INSERT INTO organizations(id,name) VALUES($1,'合成机构')", [orgId]);
    await target.pool.query("INSERT INTO teams(id,org_id,name) VALUES($1,$2,'合成球队')", [
      teamId,
      orgId,
    ]);
    const create = async (mode: 'DIRECT' | 'PUBLIC', status: 'OFFERED' | 'ACCEPTED') => {
      const id = randomUUID();
      const bids = [{ profileId: randomUUID(), position: 'PG', status, serviceFen: 35000 }];
      await runtime.query(
        `INSERT INTO player_market_deals(id,org_id,team_id,owner_id,mode,report_at,terms,bids)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, orgId, teamId, ownerId, mode, terms.reportAt, terms, JSON.stringify(bids)],
      );
      return id;
    };
    const unbooked = await create('DIRECT', 'OFFERED');
    await create('PUBLIC', 'OFFERED');
    const cancelled = await create('DIRECT', 'OFFERED');
    const booked = await create('DIRECT', 'ACCEPTED');
    await runtime.query("UPDATE player_market_deals SET status='CANCELLED',version=2 WHERE id=$1", [
      cancelled,
    ]);
    await runtime.query(
      `INSERT INTO booking_orders(id,org_id,team_id,event_name,team_name,buyer_user_id,scope,fee_bps,
       settings_version,market_deal_id,market_start_at)
       VALUES($1,$2,$3,'合成比赛','合成球队',$4,'SINGLE',$5,$6,$7,$8)`,
      [orderId, orgId, teamId, ownerId, terms.feeBps, terms.settingsVersion, booked, terms.startAt],
    );
    // Even the same owner, team and game cannot attach one deal to another deal's order.
    await expect(
      runtime.query(
        "UPDATE player_market_deals SET order_id=$1,status='BOOKED',version=2 WHERE id=$2",
        [orderId, unbooked],
      ),
    ).rejects.toMatchObject({ code: '23503' });
    await runtime.query(
      "UPDATE player_market_deals SET order_id=$1,status='BOOKED',version=2 WHERE id=$2",
      [orderId, booked],
    );
    const peerId = randomUUID();
    const reviewerId = randomUUID();
    await target.pool.query(
      "INSERT INTO users(id,display_name) VALUES($1,'合成搭档'),($2,'合成审核员')",
      [peerId, reviewerId],
    );
    await target.pool.query(
      `INSERT INTO platform_operators(user_id,status,maintenance_actor_id,reason)
      VALUES($1,'ACTIVE',gen_random_uuid(),'隔离恢复合成审核员')`,
      [reviewerId],
    );
    const members = [];
    for (const userId of [ownerId, peerId]) {
      const profileId = randomUUID();
      await runtime.query(
        `INSERT INTO booking_profiles(id,user_id,display_name,position,height_cm,city,bio,
          price_fen,status,reviewed_by,reviewed_at)
          VALUES($1,$2,'合成球员','PG',180,'合成城市','合成简介',50000,'APPROVED',$3,clock_timestamp())`,
        [profileId, userId, reviewerId],
      );
      members.push({
        profileId,
        profileVersion: 1,
        serviceFen: 35000,
        approved: userId === ownerId,
      });
    }
    const activePack = randomUUID();
    await runtime.query(
      `INSERT INTO player_market_packs(id,owner_id,members)
       VALUES($1,$2,$3),(gen_random_uuid(),$2,$3)`,
      [activePack, ownerId, JSON.stringify(members)],
    );
    await runtime.query(
      `UPDATE player_market_packs SET status='ACTIVE',version=2,
      members=jsonb_set(members,'{1,approved}','true') WHERE id=$1`,
      [activePack],
    );
    const packEvidence = async () =>
      (await backup.query('SELECT id,status,version,members FROM player_market_packs ORDER BY id'))
        .rows;
    const expectedPacks = (await packEvidence()).map((row) => ({
      ...row,
      status: 'CANCELLED',
      version: row.version + 1,
    }));
    expect(expectedPacks).toHaveLength(2);
    for (const sql of [
      'DELETE FROM player_market_packs',
      'UPDATE player_market_packs SET owner_id=owner_id',
      'UPDATE player_market_deals SET terms=terms',
      'DELETE FROM player_market_deals',
      'UPDATE booking_orders SET market_deal_id=NULL,market_start_at=NULL',
    ])
      await expect(runtime.query(sql)).rejects.toMatchObject({ code: '42501' });
    await expect(
      backup.query("UPDATE player_market_deals SET status='CANCELLED'"),
    ).rejects.toMatchObject({ code: '42501' });
    const evidence = async () =>
      (
        await backup.query(
          `SELECT status,version,to_jsonb(d)-ARRAY['version','status','updated_at'] AS facts
       FROM player_market_deals d ORDER BY id`,
        )
      ).rows;
    const before = await evidence();
    expect(before).toHaveLength(4);
    const expected = before.map((row) =>
      row.status === 'OPEN' ? { ...row, status: 'CANCELLED', version: row.version + 1 } : row,
    );
    for (const affected of [2, 0]) {
      const result = await quarantineRestoredDatabase(target);
      expect(result.counts.playerMarketDealsCancelled).toBe(affected);
      expect(result.counts.playerMarketPacksCancelled).toBe(affected);
      expect(await evidence()).toEqual(expected);
      expect(await packEvidence()).toEqual(expectedPacks);
      expect(
        (await backup.query('SELECT market_deal_id FROM booking_orders WHERE id=$1', [orderId]))
          .rows,
      ).toEqual([{ market_deal_id: booked }]);
    }
  } finally {
    await Promise.all([runtime.end(), backup.end()]);
    await target.close();
  }
});
