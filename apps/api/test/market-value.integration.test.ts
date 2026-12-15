import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { expect, test } from 'vitest';
import { PlayerValueService } from '../src/player-booking/value.js';
import { hashToken, newSessionToken } from '../src/security.js';
import { GovernanceService } from '../src/governance-service.js';
import { migrate } from '../src/database/migrate.js';
import { maintainPlatformOperator } from '../src/commerce/platform-operator.js';
import { ORIGIN, testDatabaseUrl } from './support.js';

test('PM01 only counts published, buyer-to-player, uncontested reviews for visible profiles', async () => {
  const databaseUrl = testDatabaseUrl();
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  const options = { databaseUrl, appOrigin: ORIGIN };
  const values = new PlayerValueService(pool, options);
  const governance = new GovernanceService(pool, options);
  async function actor() {
    const id = randomUUID(),
      email = id + '@example.test',
      token = newSessionToken();
    await pool.query(
      "INSERT INTO users(id,email,password_hash,display_name) VALUES($1,$2,repeat('x',100),'合成样本')",
      [id, email],
    );
    await pool.query(
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(gen_random_uuid(),$1,$2,now()+interval '30 min')",
      [id, hashToken(token)],
    );
    return { id, email, cookie: 'scb.sid=' + token };
  }
  try {
    await migrate(pool);
    await expect(values.workspace(undefined)).rejects.toMatchObject({ status: 401 });
    const buyer = await actor(),
      player = await actor(),
      reviewer = await actor(),
      viewer = await actor();
    const org = randomUUID(),
      team = randomUUID(),
      profile = randomUUID(),
      order = randomUUID(),
      appearance = randomUUID();
    const get = async () =>
      (await values.workspace(viewer.cookie)).players.find((p) => p.profileId === profile);
    await maintainPlatformOperator(pool, {
      email: reviewer.email,
      status: 'ACTIVE',
      reason: '合成评分审核',
    });
    await pool.query("INSERT INTO organizations(id,name) VALUES($1,'样本机构')", [org]);
    await pool.query("INSERT INTO teams(id,org_id,name) VALUES($1,$2,'样本球队')", [team, org]);
    await pool.query(
      `INSERT INTO booking_profiles(id,user_id,display_name,position,height_cm,city,bio,price_fen,status,reviewed_by,reviewed_at)
    VALUES($1,$2,'样本控卫','PG',181,'样本城','',15000,'APPROVED',$3,now())`,
      [profile, player.id, reviewer.id],
    );
    await pool.query(
      `INSERT INTO booking_orders(id,org_id,team_id,event_name,team_name,buyer_user_id,scope,fee_bps,settings_version)
      SELECT $1,$2,$3,'样本赛','样本球队',$4,'SINGLE',fee_bps,version FROM booking_settings WHERE id`,
      [order, org, team, buyer.id],
    );
    await pool.query(
      `INSERT INTO booking_appearances(id,order_id,profile_id,player_user_id,label,status,report_at,start_at,end_at,venue,service_fen,platform_fee_fen,total_fen,expires_at)
    SELECT $1,$2,$3,$4,'样本场次','REQUESTED',now()-interval '2 hours',now()-interval '2 hours',now()-interval '1 hour','样本',10000,fee_bps,10000+fee_bps,clock_timestamp()+interval '5 min' FROM booking_settings WHERE id`,
      [appearance, order, profile, player.id],
    );
    const body = {
      sourceKind: 'PLAYER_BOOKING',
      sourceId: appearance,
      score: 4,
      body: '合成评论不应返回',
      publicConsent: true,
      commandId: randomUUID(),
    };
    await expect(governance.createReview(buyer.cookie, body)).rejects.toMatchObject({
      status: 404,
    });
    await pool.query(
      `UPDATE booking_appearances SET version=2,status='COMPLETED',accepted_at=report_at,arrived_at=start_at,completed_at=end_at,expires_at=NULL WHERE id=$1`,
      [appearance],
    );
    await expect(governance.createReview(viewer.cookie, body)).rejects.toMatchObject({
      status: 404,
    });
    const result = await Promise.allSettled([
      governance.createReview(buyer.cookie, body),
      governance.createReview(buyer.cookie, { ...body, commandId: randomUUID() }),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(result.find((r) => r.status === 'rejected')?.reason).toMatchObject({
      code: 'REVIEW_ALREADY_EXISTS',
    });
    const id = (
      await pool.query('SELECT id FROM governance_reviews WHERE source_id=$1', [appearance])
    ).rows[0].id;
    const command = {
      commandId: randomUUID(),
      expectedVersion: 1,
      type: 'PUBLISH',
      reason: '合成测试审核通过',
    };
    expect(await get()).toMatchObject({
      rating: null,
      ratingCount: 0,
      completed: 1,
      completionRate: 100,
      score: null,
    });
    await governance.reviewCommand(reviewer.cookie, id, command);
    const visible = await get();
    expect(visible).toEqual({
      profileId: profile,
      score: null,
      level: null,
      coverage: 5,
      rating: 4,
      ratingCount: 1,
      completed: 1,
      completionRate: 100,
      pointsPerGame: null,
      matches: 0,
      growthPercent: null,
    });
    const ticket = randomUUID();
    await pool.query(
      `INSERT INTO governance_cases(id,org_id,requester_id,kind,title,source_kind,source_id) VALUES($1,$2,$3,'REPORT','样本调查','PLAYER_BOOKING',$4)`,
      [ticket, org, player.id, appearance],
    );
    expect(await get()).toMatchObject({ rating: null, completed: 0, completionRate: null });
    await pool.query("UPDATE governance_cases SET version=version+1,status='CLOSED' WHERE id=$1", [
      ticket,
    ]);
    expect(await get()).toEqual(visible);
    // An appeal may itself be appealed without repeating the booking ID.
    const appeal = randomUUID(),
      nextAppeal = randomUUID();
    await pool.query(
      `INSERT INTO governance_cases(id,org_id,requester_id,kind,title,parent_case_id,status)
       VALUES($1,$2,$3,'APPEAL','合成第一次申诉',$4,'RESOLVED'),
             ($5,$2,$3,'APPEAL','合成再次申诉',$1,'OPEN')`,
      [appeal, org, player.id, ticket, nextAppeal],
    );
    expect(await get()).toMatchObject({ rating: null, ratingCount: 0, completed: 0 });
    await pool.query("UPDATE governance_cases SET version=version+1,status='CLOSED' WHERE id=$1", [
      nextAppeal,
    ]);
    expect(await get()).toEqual(visible);
    await governance.reviewCommand(buyer.cookie, id, {
      ...command,
      commandId: randomUUID(),
      expectedVersion: 2,
      type: 'WITHDRAW',
    });
    expect(await get()).toMatchObject({ rating: null, ratingCount: 0, completed: 1 });
    await pool.query(
      "UPDATE booking_profiles SET version=version+1,status='DISABLED' WHERE id=$1",
      [profile],
    );
    expect(await get()).toBeUndefined();
  } finally {
    await pool.end();
  }
}, 90000);
