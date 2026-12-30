import { soloPage } from './solo-page-support.js';
import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { call, data, error, eventsPath } from './support.js';
import { courtsPath, closeHarness, createHarness, type Harness } from './p04-support.js';
import { savePublishRules } from './p05b-support.js';
import { stewardCsv } from './steward-fixture.js';

describe('AISTEWARD01 | event-scoped announcement from a single workbook', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness(0);
  }, 120000);
  afterAll(async () => {
    if (h) await closeHarness(h);
  });
  async function makeEvent(venueName: string) {
    const cookie = h.owner.cookie;
    const event = data<any>(
      await call(h.api, 'post', eventsPath(h.owner.orgId), {
        cookie,
        body: {
          name: '合成赛事' + randomUUID().slice(0, 6),
          startDate: '2026-12-31',
          endDate: '2027-02-08',
          timezone: 'Asia/Shanghai',
          venueName,
          format: 'GROUP_KNOCKOUT',
          organizer: {
            region: '合成赛区',
            playersPerSide: 5,
            teamCount: 32,
            cover: 'court',
            advancementMode: 'GROUP_PLAYIN_TOP16',
          },
        },
      }),
      201,
    );
    const path = eventsPath(h.owner.orgId) + '/' + event.id;
    const rules = data<any>(
      await call(h.api, 'put', path + '/registration-rules', {
        cookie,
        body: {
          expectedVersion: event.version,
          minPlayers: 5,
          maxPlayers: 12,
          zeroAndDoubleZeroDistinct: true,
          requireIdentity: false,
          requireInsurance: false,
          jerseyPolicy: {
            enabled: true,
            foreignMin: 0,
            foreignMax: 29,
            localMin: 30,
            localMax: 99,
          },
        },
      }),
    );
    data(
      await call(h.api, 'post', path + '/registration-commands', {
        cookie,
        body: { type: 'OPEN_REGISTRATION', expectedVersion: rules.event.version },
      }),
    );
    const rank = await savePublishRules(h, event.id, {
      winPoints: 2,
      lossPoints: 1,
      drawPoints: 0,
      tiebreakers: ['SCORE_DIFFERENCE', 'POINTS_FOR'],
    });
    return { path, id: event.id, version: rank.event.version };
  }
  it('reconciles 32 entries, keeps the original minutes, isolates permissions, rolls back failure and publishes 48 + 8 exactly once', async () => {
    const { api, owner, otherOwner } = h;
    const original = process.env.SCB_STEWARD_FIXTURE;
    const normalized = original?.endsWith('.csv');
    const input = original
      ? {
          filename: normalized ? 'schedule.csv' : 'schedule.xlsx',
          base64: readFileSync(original).toString('base64'),
        }
      : { filename: 'schedule.csv', base64: Buffer.from(stewardCsv()).toString('base64') };
    const venueName = original ? '石鼓文化体育中心' : '合成场馆';
    data(
      await call(api, 'post', courtsPath(owner.orgId), {
        cookie: owner.cookie,
        body: { name: venueName },
      }),
      201,
    );
    const e = await makeEvent(venueName),
      other = await makeEvent(venueName);
    const post = (op: string, body: object, cookie = owner.cookie, path = e.path) =>
      call(api, 'post', path + '/organizer/steward/' + op, { body, cookie });
    const counts = async (id: string) =>
      Number(
        (
          await api.pool.query(
            'SELECT count(*) AS n FROM entries WHERE org_id=$1 AND event_id=$2',
            [owner.orgId, id],
          )
        ).rows[0].n,
      );
    for (const op of ['parse', 'preview', 'publish']) {
      error(await post(op, {}, otherOwner.cookie), 404);
      error(await post(op, {}, owner.cookie, e.path.replace(owner.orgId, otherOwner.orgId)), 404);
    }
    await api.pool.query(
      "INSERT INTO event_staff(org_id,event_id,user_id,role) VALUES($1,$2,$3,'EVENT_MANAGER')",
      [owner.orgId, e.id, otherOwner.id],
    );
    error(await post('parse', input, otherOwner.cookie, other.path), 404);
    const parsed = data<any>(await post('parse', input, otherOwner.cookie));
    expect(parsed).toMatchObject({ method: 'RULES', teamCount: 32, groupCount: 8 });
    expect(parsed.corrections).toHaveLength(normalized ? 0 : 35);
    const { rows, slots } = parsed;
    const city = '合成赛区' + randomUUID().slice(0, 6);
    const options = { rows, slots, city, durationMinutes: 90, expectedEventVersion: e.version };
    error(await post('preview', options, otherOwner.cookie), 403);
    const closeSlots = structuredClone(slots);
    closeSlots[1].time = '19:55';
    const warning = data<any>(await post('preview', { ...options, slots: closeSlots }));
    expect(warning.shortGapWarnings).toContainEqual(
      expect.objectContaining({
        officialOrder: 49,
        nextOfficialOrder: 50,
        requiresConfirmation: true,
        gapMinutes: 55,
      }),
    );
    closeSlots[1].time = '19:10';
    error(await post('preview', { ...options, slots: closeSlots }), 409);
    const preview = data<any>(await post('preview', options));
    expect(preview).toMatchObject({ newTeamCount: 32, reusedTeamCount: 0, conflicts: [] });
    expect(preview.shortGapWarnings.filter((w: any) => w.requiresConfirmation)).toMatchObject([
      { officialOrder: 15, nextOfficialOrder: 16, gapMinutes: 55 },
    ]);
    const body = {
      ...options,
      hash: preview.hash,
      confirmPublic: true,
      shortGapConfirmed: true,
      shortGapReason: '主办方已核对第15和第16场并保留原定开赛时间',
    };
    error(await post('publish', { ...body, confirmPublic: false }), 422);
    error(await post('publish', { ...body, shortGapConfirmed: false }), 409);
    error(await post('publish', { ...body, city: '其他赛区' }), 409);
    error(
      await post(
        'publish',
        { ...body, expectedEventVersion: other.version },
        owner.cookie,
        other.path,
      ),
      409,
    );
    error(await post('publish', body, otherOwner.cookie), 403);
    expect(await counts(e.id)).toBe(0);
    const lookup = async () =>
      data<any[]>(
        await call(
          api,
          'get',
          '/v1/public/directory?status=UPCOMING&city=' + encodeURIComponent(city),
        ),
      );
    expect(await lookup()).toEqual([]);
    // Simulate a late persistence failure in the isolated database, after draft insertion.
    const trigger = 'steward_' + randomUUID().replaceAll('-', '');
    await api.pool
      .query(`CREATE FUNCTION ${trigger}() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'steward rollback'; END $$;
 CREATE TRIGGER ${trigger} BEFORE UPDATE ON organizer_settings FOR EACH ROW WHEN (NEW.event_id='${e.id}' AND NEW.schedule_notice IS NOT NULL) EXECUTE FUNCTION ${trigger}()`);
    try {
      error(await post('publish', body), 500);
    } finally {
      await api.pool.query(
        `DROP TRIGGER ${trigger} ON organizer_settings; DROP FUNCTION ${trigger}()`,
      );
    }
    expect(await counts(e.id)).toBe(0);
    expect(await lookup()).toEqual([]);
    const responses = await Promise.all([post('publish', body), post('publish', body)]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const result = data<any>(responses.find((r) => r.status === 200)!);
    expect(result).toMatchObject({ matchCount: 48, slotCount: 8 });
    expect(await counts(e.id)).toBe(32);
    expect(await counts(other.id)).toBe(0);
    expect((await lookup()).map((x) => x.publicEventId)).toEqual([result.publicEventId]);
    const readiness = data<any>(
      await call(api, 'get', e.path + '/organizer/freeze-readiness', { cookie: owner.cookie }),
    );
    expect(readiness).toMatchObject({ approvedCount: 0, totalEntries: 32, readyToFreeze: false });
    expect(
      (await api.pool.query('SELECT id FROM published_matches WHERE event_id=$1', [e.id])).rowCount,
    ).toBe(0);
    const base = '/v1/public/events/' + result.publicEventId;
    expect(data(await call(api, 'get', base))).toMatchObject({
      totalMatchCount: 56,
      status: 'SCHEDULED',
    });
    const fixtures = data<any[]>(await call(api, 'get', base + '/schedule?view=live&limit=50'));
    const groups = data<any>(await call(api, 'get', base + '/groups'));
    expect(fixtures).toHaveLength(48);
    expect(groups.groups).toHaveLength(8);
    expect(groups.playinSlots).toHaveLength(8);
    // Announcement-stage matches are useful for the one-person crew before roster freeze.
    const soloBase = e.path + '/organizer/solo';
    const getSolo = (path: string, cookie = owner.cookie) => call(api, 'get', path, { cookie });
    const soloGames = data<any[]>(await getSolo(soloBase));
    expect(soloGames).toHaveLength(48);
    expect(soloGames.map((g) => g.matchId).sort()).toEqual(
      fixtures.map((m) => m.publicMatchId).sort(),
    );
    const chosen = fixtures[8];
    const url = soloBase + '/' + chosen.publicMatchId;
    expect(data(await getSolo(url, otherOwner.cookie))).toMatchObject({
      matchId: chosen.publicMatchId,
      notice: true,
    });
    error(
      await getSolo(other.path + '/organizer/solo/' + chosen.publicMatchId, otherOwner.cookie),
      404,
    );
    const write = (body: object) => call(api, 'post', url, { cookie: owner.cookie, body });
    error(await write({ action: 'SAVE', mode: 'SYNC', expectedVersion: 0 }), 409);
    const app = await soloPage(api, owner, e.id);
    try {
      expect(app.page.data.choices).toHaveLength(48);
      await app.page.choose({ currentTarget: { dataset: { id: chosen.publicMatchId } } });
      expect(app.page.data.game).toMatchObject({ matchId: chosen.publicMatchId, version: 1 });
      app.page.setup();
      await app.page.save();
      expect(app.page.data.game.mode).toBe('MANUAL');
    } finally {
      app.unload();
    }
    const ready = data<any>(await getSolo(url));
    expect(ready.opening).toContain(chosen.home.teamName);
    expect(ready.opening).toContain(chosen.away.teamName);
    if (original)
      expect(ready).toMatchObject({
        home: '九罡村委',
        away: '黄坡村委',
        startsAt: '2027-01-06T11:30:00.000Z',
      });

    const viewer = base + '/matches/' + chosen.publicMatchId + '?solo=1';
    const spectator = data<any>(await call(api, 'get', viewer));
    expect(spectator.solo).toEqual({ mode: 'MANUAL', report: null });
    expect(spectator.score).toBeNull();
    expect(JSON.stringify(spectator)).not.toContain(ready.opening);
    const lines: string[] = [];
    for (const [i, m] of [...fixtures, ...groups.playinSlots].entries()) {
      const row = i < 48 ? rows[i] : slots[i - 48];
      expect(m).toMatchObject({
        officialOrder: i + 1,
        courtName: venueName,
        startsAt: new Date(row.date + 'T' + row.time + ':00+08:00').toISOString(),
        score: null,
      });
      if (i < 48)
        expect(m).toMatchObject({
          groupKey: row.group,
          home: { teamName: row.home },
          away: { teamName: row.away },
        });
      else
        expect(m).toMatchObject({
          slotCode: row.slotCode,
          homeSourceLabel: row.homeGroupKey + '组第' + row.homeGroupRank + '名',
          awaySourceLabel: row.awayGroupKey + '组第' + row.awayGroupRank + '名',
          status: 'WAITING_GROUPS',
        });
      const seed = (v: string) => v.replace(/组第|名/g, '');
      lines.push(
        [
          String(i + 1).padStart(2, '0'),
          row.date,
          row.time,
          m.groupKey ?? m.slotCode,
          m.home?.teamName ?? seed(m.homeSourceLabel),
          m.away?.teamName ?? seed(m.awaySourceLabel),
        ].join(' '),
      );
    }
    const publicData = JSON.stringify([fixtures, groups]);
    for (const secret of [owner.orgId, e.id, body.shortGapReason])
      expect(publicData).not.toContain(secret);
    if (original)
      expect(createHash('sha256').update(lines.join('\n')).digest('hex')).toBe(
        process.env.SCB_STEWARD_EXPECTED_SHA256,
      );
    // A new preview after withdrawal can reuse only this event's entries.
    const withdrawal = data<any>(
      await call(api, 'post', e.path + '/organizer/schedule-notice/withdraw', {
        cookie: owner.cookie,
        body: { expectedEventVersion: result.eventVersion, publicEventId: result.publicEventId },
      }),
    );
    error(await call(api, 'get', base), 404);
    error(await getSolo(url), 404);
    error(await call(api, 'get', viewer), 404);
    const updated = { ...options, expectedEventVersion: withdrawal.eventVersion };
    const manager = data<any>(await post('preview', updated, otherOwner.cookie));
    expect(manager).toMatchObject({ newTeamCount: 0, reusedTeamCount: 32 });
    error(await post('publish', { ...body, ...updated, hash: manager.hash }), 409);
    const wrong = await post(
      'preview',
      { ...options, expectedEventVersion: other.version },
      owner.cookie,
      other.path,
    );
    error(wrong, 422);
    expect(await counts(other.id)).toBe(0);
    const again = data<any>(
      await post('publish', { ...body, ...updated, hash: manager.hash }, otherOwner.cookie),
    );
    expect(again.publicEventId).not.toBe(result.publicEventId);
    expect(await counts(e.id)).toBe(32);
    expect(await counts(other.id)).toBe(0);
  }, 120000);
});
