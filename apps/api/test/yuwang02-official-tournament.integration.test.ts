import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { call, data, error, eventsPath } from './support.js';
import { court } from './p04-support.js';
import {
  acquire,
  act,
  assign,
  closeHarness,
  createScoringHarness,
  enable,
  envelope,
  finish,
  prepare,
  release,
  sendCommand,
  workbench,
} from './p05b-support.js';
import type { Harness } from './p05b-support.js';
import { start } from './p05-support.js';

describe('YUWANG02 official tournament full PostgreSQL integration', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createScoringHarness();
  }, 120000);

  afterAll(async () => {
    if (h) await closeHarness(h);
  });

  it('publishes and withdraws a roster-free notice, then reviews players and runs the 32-team 8-group 48-match (Jan 10 55m gap) + 8 play-in placeholders -> exact 16 unique Round-of-16 flow with isolation and dependency lock', async () => {
    const orgId = h.owner.orgId;
    const ownerCookie = h.owner.cookie;
    const reviewerCookie = h.owner.cookie;
    const outsiderCookie = h.otherOwner.cookie;

    const cRes = await court(h.api, h.owner, '合成文化体育中心-' + randomUUID().slice(0, 6));
    const courtId = cRes.id;
    const courtName = cRes.name;

    // 1. Create GROUP_KNOCKOUT event with GROUP_PLAYIN_TOP16
    const created = data<any>(
      await call(h.api, 'post', eventsPath(orgId), {
        cookie: ownerCookie,
        body: {
          name: '合成第三届锦标赛-' + randomUUID().slice(0, 6),
          startDate: '2026-12-31',
          endDate: '2027-02-15',
          timezone: 'Asia/Shanghai',
          venueName: courtName,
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
    const eventId = created.id;
    let evVersion = created.version;
    const evBase = `/v1/orgs/${orgId}/events/${eventId}`;

    // Cross-org access denied
    error(await call(h.api, 'get', evBase + '/organizer', { cookie: outsiderCookie }), 404);

    // 2. Configure registration rules with opt-in jersey policy (Foreign 0-29, Local 30-99)
    const regRules = data<any>(
      await call(h.api, 'put', evBase + '/registration-rules', {
        cookie: ownerCookie,
        body: {
          expectedVersion: evVersion,
          minPlayers: 2,
          maxPlayers: 15,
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
      200,
    );
    evVersion = regRules.event.version;

    // Open registration
    const opened = data<any>(
      await call(h.api, 'post', evBase + '/registration-commands', {
        cookie: ownerCookie,
        body: { type: 'OPEN_REGISTRATION', expectedVersion: evVersion },
      }),
      200,
    );
    evVersion = opened.event.version;

    // 3. Import 32 teams across groups A-H
    const teamRows: { teamName: string; group: string }[] = [];
    for (let g = 0; g < 8; g++) {
      const gk = String.fromCharCode(65 + g);
      for (let t = 1; t <= 4; t++) {
        teamRows.push({ teamName: `合成${gk}组${t}村委`, group: gk });
      }
    }
    const teamPreview = data<any>(
      await call(h.api, 'post', evBase + '/team-import/previews', {
        cookie: ownerCookie,
        body: { expectedEventVersion: evVersion, clientRequestId: randomUUID(), rows: teamRows },
      }),
      201,
    );
    const teamCommit = data<any>(
      await call(h.api, 'post', evBase + '/team-import/commit', {
        cookie: ownerCookie,
        body: {
          expectedEventVersion: teamPreview.preview.eventVersion,
          clientRequestId: randomUUID(),
          previewId: teamPreview.preview.id,
          previewHash: teamPreview.preview.previewHash,
        },
      }),
      200,
    );
    expect(teamCommit.entries).toHaveLength(32);

    // 4. Freeze readiness must fail while rosters are missing
    const readinessBefore = data<any>(
      await call(h.api, 'get', evBase + '/organizer/freeze-readiness', { cookie: ownerCookie }),
      200,
    );
    expect(readinessBefore.readyToFreeze).toBe(false);
    expect(readinessBefore.totalEntries).toBe(32);

    expect(readinessBefore.approvedCount).toBe(0);
    expect(readinessBefore.teams.every((t: any) => !t.ready && t.playerCount === 0)).toBe(true);

    // Publish ranking rules and the single official timetable while registration is still open.
    evVersion = readinessBefore.event.version;
    const standingsRes = data<any>(
      await call(h.api, 'put', evBase + '/standings-rules', {
        cookie: ownerCookie,
        body: {
          expectedEventVersion: evVersion,
          winPoints: 2,
          lossPoints: 1,
          drawPoints: 0,
          tiebreakers: ['SCORE_DIFFERENCE', 'POINTS_FOR'],
        },
      }),
      200,
    );
    evVersion = standingsRes.event.version;

    evVersion = data<any>(
      await call(h.api, 'post', evBase + '/standings-rule-commands', {
        cookie: ownerCookie,
        body: {
          type: 'PUBLISH_STANDINGS_RULES',
          rulesetId: standingsRes.rules.id,
          expectedEventVersion: evVersion,
        },
      }),
      200,
    ).event.version;

    const pairs: [number, number][] = [
      [0, 1],
      [2, 3],
      [1, 2],
      [3, 0],
      [1, 3],
      [0, 2],
    ];
    const slots: [string, string][] = [
      ['2026-12-31', '20:00'],
      ['2027-01-01', '19:35'],
      ['2027-01-02', '19:00'],
      ['2027-01-02', '20:25'],
      ['2027-01-03', '19:00'],
      ['2027-01-03', '20:25'],
      ['2027-01-04', '19:30'],
      ['2027-01-05', '19:30'],
      ['2027-01-06', '19:30'],
      ['2027-01-07', '19:30'],
      ['2027-01-08', '19:00'],
      ['2027-01-08', '20:25'],
      ['2027-01-09', '19:00'],
      ['2027-01-09', '20:25'],
      ['2027-01-10', '19:30'],
      ['2027-01-10', '20:25'],
      ['2027-01-11', '19:30'],
      ['2027-01-12', '19:30'],
      ['2027-01-13', '19:30'],
      ['2027-01-14', '19:30'],
      ['2027-01-15', '19:00'],
      ['2027-01-15', '20:25'],
      ['2027-01-16', '19:00'],
      ['2027-01-16', '20:25'],
      ['2027-01-17', '19:30'],
      ['2027-01-18', '19:30'],
      ['2027-01-19', '19:30'],
      ['2027-01-20', '19:30'],
      ['2027-01-21', '19:30'],
      ['2027-01-22', '19:00'],
      ['2027-01-22', '20:25'],
      ['2027-01-23', '19:00'],
      ['2027-01-23', '20:25'],
      ['2027-01-24', '19:30'],
      ['2027-01-25', '19:30'],
      ['2027-01-26', '19:30'],
      ['2027-01-27', '19:00'],
      ['2027-01-27', '20:25'],
      ['2027-01-28', '19:00'],
      ['2027-01-28', '20:25'],
      ['2027-01-29', '19:00'],
      ['2027-01-29', '20:25'],
      ['2027-01-30', '19:00'],
      ['2027-01-30', '20:25'],
      ['2027-01-31', '19:00'],
      ['2027-01-31', '20:25'],
      ['2027-02-01', '19:00'],
      ['2027-02-01', '20:25'],
    ];
    const scheduleRows: any[] = [];
    let sIdx = 0;
    for (let r = 0; r < 6; r++) {
      const [hi, ai] = pairs[r]!;
      for (let g = 0; g < 8; g++) {
        const gk = String.fromCharCode(65 + g);
        const [date, time] = slots[sIdx]!;
        scheduleRows.push({
          officialOrder: sIdx + 1,
          date,
          time,
          group: gk,
          home: `合成${gk}组${hi + 1}村委`,
          away: `合成${gk}组${ai + 1}村委`,
          court: courtName,
        });
        sIdx++;
      }
    }

    const playinConfig = [
      ['P01', '2027-02-03', '19:00', '20:25', 'A', 2, 'C', 3, 49],
      ['P02', '2027-02-03', '20:25', '21:55', 'B', 2, 'D', 3, 50],
      ['P03', '2027-02-04', '19:00', '20:25', 'E', 2, 'G', 3, 51],
      ['P04', '2027-02-04', '20:25', '21:55', 'F', 2, 'H', 3, 52],
      ['P05', '2027-02-07', '19:00', '20:25', 'C', 2, 'A', 3, 53],
      ['P06', '2027-02-07', '20:25', '21:55', 'D', 2, 'B', 3, 54],
      ['P07', '2027-02-08', '19:00', '20:25', 'G', 2, 'E', 3, 55],
      ['P08', '2027-02-08', '20:25', '21:55', 'H', 2, 'F', 3, 56],
    ] as const;

    const noticePath = evBase + '/organizer/schedule-notice/';
    const postNotice = (action: string, body: object, cookie = ownerCookie) =>
      call(h.api, 'post', noticePath + action, { cookie, body });
    const currentVersion = async () =>
      data<any>(await call(h.api, 'get', evBase, { cookie: ownerCookie })).version;
    const noticeInput = {
      rows: scheduleRows,
      mode: 'EXTERNAL_OFFICIAL',
      durationMinutes: 90,
      expectedEventVersion: evVersion,
      city: '合成赛区' + randomUUID().slice(0, 8),
      slots: playinConfig.map(
        ([
          slotCode,
          date,
          time,
          ,
          homeGroupKey,
          homeGroupRank,
          awayGroupKey,
          awayGroupRank,
          officialOrder,
        ]) => ({
          slotCode,
          date,
          time,
          court: courtName,
          homeGroupKey,
          homeGroupRank,
          awayGroupKey,
          awayGroupRank,
          officialOrder,
        }),
      ),
    };
    const listed = async () => {
      const response = await call(
        h.api,
        'get',
        '/v1/public/directory?status=UPCOMING&city=' + encodeURIComponent(noticeInput.city),
      );
      expect(response.headers['set-cookie']).toBeUndefined();
      return data<any[]>(response).map((row) => row.publicEventId);
    };
    const assertNoScoring = async () => {
      const blocked = await call(h.api, 'post', evBase + '/organizer/preview', {
        cookie: ownerCookie,
        body: { rows: scheduleRows, durationMinutes: 90, mode: 'EXTERNAL_OFFICIAL' },
      });
      error(blocked, 409);
      expect(blocked.body.error.code).toBe('SCHEDULE_NOT_OPEN');
      const formal = await h.api.pool.query(
        'SELECT id FROM published_matches WHERE org_id=$1 AND event_id=$2',
        [orgId, eventId],
      );
      expect(formal.rows).toHaveLength(0);
    };
    error(
      await postNotice('preview', { ...noticeInput, slots: noticeInput.slots.slice(0, -1) }),
      422,
    );
    const preview = data<any>(await postNotice('preview', noticeInput));
    expect(preview.conflicts).toEqual([]);
    expect(preview.shortGapWarnings.filter((w: any) => w.requiresConfirmation)).toMatchObject([
      { gapMinutes: 55 },
    ]);
    const publication = { ...noticeInput, hash: preview.hash, confirmPublic: true };
    const unconfirmed = await postNotice('publish', publication);
    error(unconfirmed, 409);
    expect(unconfirmed.body.error.code).toBe('SHORT_GAP_CONFIRMATION_REQUIRED');
    const confirmed = {
      ...publication,
      shortGapConfirmed: true,
      shortGapReason: '已由主办方确认1月10日19:30与20:25双赛短间隔安排',
    };
    error(await postNotice('publish', confirmed, outsiderCookie), 404);
    error(await postNotice('publish', { ...confirmed, confirmPublic: false }), 422);
    error(await postNotice('publish', { ...confirmed, expectedEventVersion: evVersion - 1 }), 409);
    error(await postNotice('publish', { ...confirmed, hash: '0'.repeat(64) }), 409);
    expect(await listed()).toEqual([]);
    const notice = data<any>(await postNotice('publish', confirmed));
    expect(notice).toMatchObject({ matchCount: 48, slotCount: 8 });
    expect(await listed()).toEqual([notice.publicEventId]);
    await assertNoScoring();

    // Spectators have no cookie. Verify every original date, time, opponent and play-in seed.
    const publicBase = '/v1/public/events/' + notice.publicEventId;
    const summary = data<any>(await call(h.api, 'get', publicBase));
    expect(summary).toMatchObject({
      status: 'SCHEDULED',
      totalMatchCount: 56,
      confirmedMatchCount: 0,
    });
    const fixtures = data<any[]>(
      await call(h.api, 'get', publicBase + '/schedule?view=live&limit=50'),
    );
    expect(fixtures).toHaveLength(48);
    expect(new Set(fixtures.map((m) => m.publicMatchId)).size).toBe(48);
    for (const [i, match] of fixtures.entries()) {
      const row = scheduleRows[i];
      expect(match).toMatchObject({
        publicMatchId: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
        officialOrder: row.officialOrder,
        groupKey: row.group,
        courtName,
        startsAt: new Date(row.date + 'T' + row.time + ':00+08:00').toISOString(),
        home: { teamName: row.home },
        away: { teamName: row.away },
        status: 'SCHEDULED',
        score: null,
      });
    }
    const detailPath = '/matches/' + fixtures[0]!.publicMatchId;
    const detail = data<any>(await call(h.api, 'get', publicBase + detailPath));
    expect(detail).toMatchObject({
      publicMatchId: fixtures[0]!.publicMatchId,
      status: 'SCHEDULED',
      score: null,
      clock: null,
      totals: null,
    });
    expect(data(await call(h.api, 'get', publicBase + detailPath + '/media'))).toEqual({
      publicEventId: notice.publicEventId,
      publicMatchId: detail.publicMatchId,
      media: [],
    });
    // Even the owner cannot prepare a spectator-only identifier for official scoring.
    error(
      await sendCommand(
        h,
        detail.publicMatchId,
        h.owner,
        envelope(detail.version, {
          type: 'PREPARE_MATCH',
          payload: { expectedEventVersion: notice.eventVersion },
        }),
      ),
      404,
    );
    const groups = data<any>(await call(h.api, 'get', publicBase + '/groups'));
    expect(groups.groups).toHaveLength(8);
    for (const group of groups.groups) {
      expect(group.rows).toHaveLength(4);
      expect(group.totalMatchCount).toBe(6);
    }
    expect(groups.playinSlots).toMatchObject(
      noticeInput.slots.map((slot) => ({
        slotCode: slot.slotCode,
        officialOrder: slot.officialOrder,
        status: 'WAITING_GROUPS',
        startsAt: new Date(slot.date + 'T' + slot.time + ':00+08:00').toISOString(),
        courtName,
        homeSourceLabel: slot.homeGroupKey + '组第' + slot.homeGroupRank + '名',
        awaySourceLabel: slot.awayGroupKey + '组第' + slot.awayGroupRank + '名',
        publicMatchId: null,
        home: null,
        away: null,
        score: null,
      })),
    );
    const view = JSON.stringify([summary, fixtures, detail, groups]);
    for (const internal of [
      orgId,
      eventId,
      teamCommit.entries[0].entryId,
      confirmed.shortGapReason,
    ])
      expect(view).not.toContain(internal);

    // A ceremony requires a separate explicit choice and follows this exact public link.
    const ceremonies = async () => data<any[]>(await call(h.api, 'get', '/v1/public/ceremonies'));
    expect(await ceremonies()).toEqual([]);
    data(
      await call(h.api, 'post', evBase + '/channel-profile', {
        cookie: ownerCookie,
        body: {
          name: '合成开幕式',
          finderUserName: 'sphOpentest01',
          enabled: true,
          expectedVersion: 0,
        },
      }),
    );
    data(
      await call(h.api, 'post', evBase + '/ceremony', {
        cookie: ownerCookie,
        body: { enabled: true, expectedVersion: 1 },
      }),
    );
    expect(await ceremonies()).toMatchObject([{ publicEventId: notice.publicEventId }]);

    const withdrawal = {
      expectedEventVersion: await currentVersion(),
      publicEventId: notice.publicEventId,
    };
    expect(data<any>(await postNotice('withdraw', withdrawal)).withdrawn).toBe(true);
    expect(await listed()).toEqual([]);
    expect(await ceremonies()).toEqual([]);
    for (const suffix of ['', '/schedule', '/groups', detailPath, detailPath + '/media'])
      error(await call(h.api, 'get', publicBase + suffix), 404);
    const renewedInput = { ...noticeInput, expectedEventVersion: await currentVersion() };
    const renewed = data<any>(await postNotice('preview', renewedInput));
    const replacement = data<any>(
      await postNotice('publish', { ...confirmed, ...renewedInput, hash: renewed.hash }),
    );
    expect(replacement.publicEventId).not.toBe(notice.publicEventId);
    expect(await ceremonies()).toEqual([]);
    expect(await listed()).toEqual([replacement.publicEventId]);
    error(await call(h.api, 'get', publicBase + detailPath), 404);
    const renewedBase = '/v1/public/events/' + replacement.publicEventId;

    // 5. Jersey policy rejects out-of-range numbers on organizer proxy roster preview
    const badRoster = data<any>(
      await call(h.api, 'post', evBase + '/organizer/rosters/preview', {
        cookie: ownerCookie,
        body: {
          rows: [
            { teamName: '合成A组1村委', name: '违规外援', jerseyNo: '35', playerKind: 'FOREIGN' },
            { teamName: '合成A组1村委', name: '违规本土', jerseyNo: '12', playerKind: 'LOCAL' },
          ],
        },
      }),
      200,
    );
    expect(badRoster.valid).toBe(false);
    expect(badRoster.errors.length).toBeGreaterThanOrEqual(2);

    // 6. Bulk organizer proxy player import for all 32 teams (zero 32 fake accounts!)
    const validPlayers = teamRows.flatMap((t) => [
      { teamName: t.teamName, name: `${t.teamName}外援`, jerseyNo: '7', playerKind: 'FOREIGN' },
      { teamName: t.teamName, name: `${t.teamName}本土`, jerseyNo: '33', playerKind: 'LOCAL' },
    ]);
    const submitRosters = async (rows: typeof validPlayers) => {
      const rosterPreview = data<any>(
        await call(h.api, 'post', evBase + '/organizer/rosters/preview', {
          cookie: ownerCookie,
          body: { rows },
        }),
      );
      expect(rosterPreview.valid).toBe(true);
      const rosterCommit = data<any>(
        await call(h.api, 'post', evBase + '/organizer/rosters/commit', {
          cookie: ownerCookie,
          body: {
            rows,
            expectedEventVersion: await currentVersion(),
            hash: rosterPreview.hash,
            submit: true,
          },
        }),
      );
      expect(rosterCommit.teamCount).toBe(rows.length / 2);
      expect(rosterCommit.submittedCount).toBe(rows.length / 2);
      return rosterPreview.teams.map((team: any) => team.entryId);
    };
    const approve = async (entryIds: string[]) => {
      const batchApproved = data<any>(
        await call(h.api, 'post', evBase + '/organizer/entries/batch-review', {
          cookie: reviewerCookie,
          body: {
            action: 'APPROVE',
            entryIds,
            allowOrganizerProxyReview: true,
            reason: '合成队名册与号码区间复核通过',
          },
        }),
      );
      expect(batchApproved.processed).toHaveLength(entryIds.length);
      expect(batchApproved.skipped).toHaveLength(0);
    };

    // 7. Submission alone cannot start scoring. Player data must not enter the public projection.
    const firstTwo = await submitRosters(validPlayers.slice(0, 4));
    await assertNoScoring();
    const pending = data<any[]>(await call(h.api, 'get', renewedBase + '/schedule?limit=50'));
    expect(pending).toHaveLength(48);
    expect(JSON.stringify(pending)).not.toContain(validPlayers[0]!.name);
    await approve(firstTwo);

    // 8. Closing registration with 2 approved and 30 draft teams must not permit a partial freeze.
    const closed = data<any>(
      await call(h.api, 'post', evBase + '/registration-commands', {
        cookie: ownerCookie,
        body: { type: 'CLOSE_REGISTRATION', expectedVersion: await currentVersion() },
      }),
    );
    expect(closed.counts).toMatchObject({ APPROVED: 2, DRAFT: 30, SUBMITTED: 0 });
    const blockedFreeze = await call(h.api, 'post', evBase + '/registration-commands', {
      cookie: ownerCookie,
      body: { type: 'FREEZE_REGISTRATION', expectedVersion: closed.event.version },
    });
    error(blockedFreeze, 422);
    expect(blockedFreeze.body.error.code).toBe('INVALID_REGISTRATION_STATE');
    await assertNoScoring();
    const remaining = await submitRosters(validPlayers.slice(4));
    await assertNoScoring();
    await approve(remaining);
    evVersion = await currentVersion();

    const readinessAfter = data<any>(
      await call(h.api, 'get', evBase + '/organizer/freeze-readiness', { cookie: ownerCookie }),
      200,
    );
    expect(readinessAfter.readyToFreeze).toBe(true);
    expect(readinessAfter.approvedCount).toBe(32);

    evVersion = data<any>(
      await call(h.api, 'post', evBase + '/registration-commands', {
        cookie: ownerCookie,
        body: {
          type: 'FREEZE_REGISTRATION',
          expectedVersion: evVersion,
        },
      }),
      200,
    ).event.version;

    // Freezing the reviewed roster alone does not hide the spectator schedule.
    expect(data<any[]>(await call(h.api, 'get', renewedBase + '/schedule?limit=50'))).toHaveLength(
      48,
    );
    expect(await listed()).toEqual([replacement.publicEventId]);

    // 9. Configure scoring rules
    evVersion = data<any>(
      await call(h.api, 'put', evBase + '/scoring-rules', {
        cookie: ownerCookie,
        body: {
          expectedEventVersion: evVersion,
          regulationPeriods: 1,
          periodDurationSeconds: 600,
          allowedScoreValues: [1, 2, 3],
          tiePolicy: 'OVERTIME',
          overtimeDurationSeconds: 300,
        },
      }),
      200,
    ).event.version;

    // 10. Import 48 cross-year official fixed matches (including Jan 10 19:30 & 20:25 55m gap!)
    const schedPreview = data<any>(
      await call(h.api, 'post', evBase + '/organizer/preview', {
        cookie: ownerCookie,
        body: { rows: scheduleRows, durationMinutes: 90, mode: 'EXTERNAL_OFFICIAL' },
      }),
      200,
    );
    expect(schedPreview.conflicts).toEqual([]);
    const criticalGaps = schedPreview.shortGapWarnings.filter((w: any) => w.requiresConfirmation);
    expect(criticalGaps).toHaveLength(1);
    expect(criticalGaps[0].gapMinutes).toBe(55);

    // Unconfirmed short-gap MUST be rejected!
    error(
      await call(h.api, 'post', evBase + '/organizer/confirm', {
        cookie: ownerCookie,
        body: {
          rows: scheduleRows,
          durationMinutes: 90,
          mode: 'EXTERNAL_OFFICIAL',
          hash: schedPreview.hash,
          expectedEventVersion: evVersion,
        },
      }),
      409,
    );

    // Confirmed short-gap saves draft cleanly!
    const schedConfirmed = data<any>(
      await call(h.api, 'post', evBase + '/organizer/confirm', {
        cookie: ownerCookie,
        body: {
          rows: scheduleRows,
          durationMinutes: 90,
          mode: 'EXTERNAL_OFFICIAL',
          shortGapConfirmed: true,
          shortGapReason: '已由主办方确认1月10日19:30与20:25双赛短间隔安排',
          hash: schedPreview.hash,
          expectedEventVersion: evVersion,
        },
      }),
      200,
    );
    const revId = schedConfirmed.revisionId;

    // Publish schedule revision
    const revDetail = data<any>(
      await call(h.api, 'get', `/v1/orgs/${orgId}/schedule-revisions/${revId}`, {
        cookie: ownerCookie,
      }),
      200,
    );
    const pubSched = data<any>(
      await call(h.api, 'post', `/v1/orgs/${orgId}/schedule-revisions/${revId}/publish`, {
        cookie: ownerCookie,
        body: {
          expectedEventVersion: revDetail.eventVersion,
          expectedRevisionVersion: revDetail.version,
        },
      }),
      200,
    );
    evVersion = pubSched.event.version;

    // The notice must retire as soon as the formal schedule takes over.
    error(await call(h.api, 'get', renewedBase), 404);
    expect(await listed()).toEqual([]);

    // Enable public viewing
    const pv = await enable(h, eventId);
    const publicEventId = pv.publication!.publicEventId;
    evVersion = pv.event.version;

    // 11. The notice's eight slots survive publication without re-entry; edits are available again.
    const inherited = data<any>(
      await call(h.api, 'get', evBase + '/organizer/playin-slots', { cookie: ownerCookie }),
    );
    expect(inherited.slots).toMatchObject(
      noticeInput.slots.map((slot) => ({
        slotCode: slot.slotCode,
        officialOrder: slot.officialOrder,
        startsAt: new Date(slot.date + 'T' + slot.time + ':00+08:00').toISOString(),
        resolvedMatchId: null,
      })),
    );
    const playinSaved = await call(h.api, 'put', evBase + '/organizer/playin-slots', {
      cookie: ownerCookie,
      body: {
        expectedEventVersion: evVersion,
        durationMinutes: 90,
        slots: playinConfig.map(([code, date, s, _e, hg, hr, ag, ar, order]) => ({
          slotCode: code,
          homeGroupKey: hg,
          homeGroupRank: hr,
          awayGroupKey: ag,
          awayGroupRank: ar,
          courtId,
          startsAt: `${date}T${s}:00+08:00`,
          officialOrder: order,
        })),
      },
    });
    expect(playinSaved.status, JSON.stringify(playinSaved.body)).toBe(200);

    // Public /groups shows placeholder "A组第2名" / "C组第3名" before group stage completes!
    const pubBefore = data<any>(
      await call(h.api, 'get', `/v1/public/events/${publicEventId}/groups`),
      200,
    );
    expect(pubBefore.advancementMode).toBe('GROUP_PLAYIN_TOP16');
    expect(pubBefore.playinSlots).toHaveLength(8);
    expect(pubBefore.playinSlots[0].homeSourceLabel).toBe('A组第2名');
    expect(pubBefore.playinSlots[0].awaySourceLabel).toBe('C组第3名');
    expect(pubBefore.playinSlots[0].home).toBeNull();

    // 12. Score & confirm all 48 group matches (testing same-court parallel START_MATCH block!)
    const groupMatches = data<any[]>(
      await call(h.api, 'get', evBase + '/matches?limit=50', { cookie: ownerCookie }),
      200,
    );
    expect(groupMatches).toHaveLength(48);
    const rankFromName = (name: string) => Number(/(\d)村委$/.exec(name)?.[1] ?? 4);

    async function playAndConfirm(
      matchId: string,
      homeWins: boolean,
      testParallelOnNextId?: string,
    ) {
      const wb0 = await workbench(h, matchId, h.owner);
      if (wb0.match.status === 'SCHEDULED') {
        await assign(h, matchId, h.otherOwner);
        await prepare(h, matchId);
      }
      const lease = await acquire(h, matchId, h.otherOwner);
      await start(h, matchId, h.otherOwner, lease);

      // Test same-court parallel START_MATCH block while matchId is LIVE!
      if (testParallelOnNextId) {
        await assign(h, testParallelOnNextId, h.otherOwner);
        await prepare(h, testParallelOnNextId);
        const l2 = await acquire(h, testParallelOnNextId, h.otherOwner);
        const cur2 = await workbench(h, testParallelOnNextId, h.otherOwner);
        const blockedRes = await sendCommand(
          h,
          testParallelOnNextId,
          h.otherOwner,
          envelope(
            cur2.match.version,
            { type: 'START_MATCH', payload: { expectedEventVersion: cur2.event.version } },
            l2,
          ),
        );
        error(blockedRes, 409);
        expect(blockedRes.body.error.code).toBe('COURT_MATCH_IN_PROGRESS');
        await release(h, testParallelOnNextId, h.otherOwner, l2);
      }

      await act(
        h,
        matchId,
        h.otherOwner,
        {
          type: 'RECORD_STAT',
          payload: { kind: 'SCORE', side: homeWins ? 'HOME' : 'AWAY', value: 3 },
        },
        lease,
      );
      await finish(h, matchId, h.otherOwner, lease);
      await act(h, matchId, h.owner, { type: 'CONFIRM_RESULT', payload: {} });
    }

    for (let i = 0; i < groupMatches.length; i++) {
      const m = groupMatches[i]!;
      const homeWins = rankFromName(m.home.teamName) < rankFromName(m.away.teamName);
      await playAndConfirm(m.id, homeWins, i === 0 ? groupMatches[1]!.id : undefined);
    }

    // 13. Verify 8 play-in slots AUTOMATICALLY resolved & bound on 48th confirmation!
    const groupsAfter48 = data<any>(
      await call(h.api, 'get', evBase + '/groups', { cookie: ownerCookie }),
      200,
    );
    expect(groupsAfter48.competition.qualification.status).toBe('PUBLISHED');
    expect(groupsAfter48.competition.playinSlots).toHaveLength(8);
    expect(
      groupsAfter48.competition.playinSlots.every(
        (s: any) => s.status === 'PUBLISHED' && Boolean(s.resolvedMatchId),
      ),
    ).toBe(true);

    // 14. Upstream group match REOPEN_RESULT must be blocked once play-in is published!
    const m0Snap = await workbench(h, groupMatches[0]!.id, h.owner);
    const blockedReopenRes = await sendCommand(
      h,
      groupMatches[0]!.id,
      h.owner,
      envelope(m0Snap.match.version, {
        type: 'REOPEN_RESULT',
        payload: { reason: '验证下游依赖拦截不可静默覆盖' },
      }),
    );
    error(blockedReopenRes, 409);
    expect(blockedReopenRes.body.error.code).toBe('KNOCKOUT_RESULT_CONSUMED');

    // 15. Play & confirm all 8 play-in matches -> verify exact 16 unique Round-of-16 teams!
    for (const slot of groupsAfter48.competition.playinSlots) {
      await playAndConfirm(slot.resolvedMatchId, true);
    }

    const finalGroups = data<any>(
      await call(h.api, 'get', evBase + '/groups', { cookie: ownerCookie }),
      200,
    );
    const r16 = finalGroups.competition.roundOf16;
    expect(r16.ready).toBe(true);
    expect(r16.directQualifiers).toHaveLength(8);
    expect(r16.playinQualifiers).toHaveLength(8);
    expect(r16.qualifiedTeams).toHaveLength(16);
    expect(new Set(r16.qualifiedTeams.map((q: any) => q.entryId)).size).toBe(16);
    expect(finalGroups.competition.nextRound).toBeNull();

    // Public viewing reflects exact 16 teams with zero private org ID leakage!
    const pubFinal = data<any>(
      await call(h.api, 'get', `/v1/public/events/${publicEventId}/groups`),
      200,
    );
    expect(pubFinal.roundOf16.ready).toBe(true);
    expect(pubFinal.roundOf16.qualifiedTeams).toHaveLength(16);
    expect(JSON.stringify(pubFinal).includes(orgId)).toBe(false);
  }, 180000);
});
