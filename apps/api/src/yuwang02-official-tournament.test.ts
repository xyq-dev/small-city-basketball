import { describe, expect, it } from 'vitest';
import {
  calculateGroupKnockout,
  defaultPlayinPairs,
  generateGroupPairings,
} from './group-knockout-domain.js';
import { planImport } from './organizer-import.js';
import { assertJerseyNumbers } from './registration-validation.js';
import { parseSheet } from './organizer-sheet.js';
import type {
  GroupKnockoutConfig,
  RegistrationFreezeData,
  ScheduleParticipant,
} from '@small-city-basketball/contracts';
import type { ConfirmedResult } from './standings-domain.js';

function make32Participants(): ScheduleParticipant[] {
  const out: ScheduleParticipant[] = [];
  for (let g = 0; g < 8; g++) {
    const gk = String.fromCharCode(65 + g);
    for (let t = 1; t <= 4; t++) {
      const idx = g * 4 + t;
      const hex = idx.toString(16).padStart(12, '0');
      out.push({
        entryId: `00000000-0000-4000-8000-${hex}`,
        teamId: `00000000-0000-4000-9000-${hex}`,
        teamName: `合成${gk}组${t}队`,
        rosterRevisionId: `00000000-0000-4000-a000-${hex}`,
      });
    }
  }
  return out;
}

function make48OfficialRows(participants: ScheduleParticipant[], court = '合成中心球馆') {
  const byGroup = new Map<string, ScheduleParticipant[]>();
  for (let g = 0; g < 8; g++) {
    const gk = String.fromCharCode(65 + g);
    byGroup.set(gk, participants.slice(g * 4, g * 4 + 4));
  }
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
  const rows: {
    officialOrder: number;
    date: string;
    time: string;
    group: string;
    home: string;
    away: string;
    court: string;
  }[] = [];
  let idx = 0;
  for (let round = 0; round < 6; round++) {
    const [hIdx, aIdx] = pairs[round]!;
    for (let g = 0; g < 8; g++) {
      const gk = String.fromCharCode(65 + g);
      const teamList = byGroup.get(gk)!;
      const [date, time] = slots[idx]!;
      rows.push({
        officialOrder: idx + 1,
        date,
        time,
        group: gk,
        home: teamList[hIdx]!.teamName,
        away: teamList[aIdx]!.teamName,
        court,
      });
      idx++;
    }
  }
  return rows;
}

function makeFreeze(participants: ScheduleParticipant[]): RegistrationFreezeData {
  return {
    id: '00000000-0000-4000-8000-100000000001',
    eventId: '00000000-0000-4000-a000-000000000002',
    rulesetId: '00000000-0000-4000-8000-100000000002',
    rulesetVersion: 1,
    eventVersion: 3,
    createdAt: '2026-12-30T00:00:00.000Z',
    excludedCounts: { DRAFT: 0, REJECTED: 0, WITHDRAWN: 0 },
    entries: participants.map((p, idx) => ({
      entryId: p.entryId,
      teamId: p.teamId,
      teamName: p.teamName,
      rosterRevisionId: `00000000-0000-4000-a000-${(idx + 1).toString(16).padStart(12, '0')}`,
      rosterVersion: 1,
      players: [
        {
          memberId: `00000000-0000-4000-b000-${(idx + 1).toString(16).padStart(12, '0')}`,
          name: `${p.teamName}队长`,
          jerseyNo: '31',
        },
      ],
    })),
  };
}

describe('YUWANG02 external official fixed-schedule import & short-gap risk', () => {
  const event = {
    id: '00000000-0000-4000-a000-000000000002',
    version: 3,
    format: 'GROUP_KNOCKOUT',
    start_date: '2026-12-31',
    end_date: '2027-02-15',
  };
  const courts = [{ id: '00000000-0000-4000-c000-000000000001', name: '合成中心球馆' }];

  it('preserves exact cross-year times, Jan 10 55m short-gap warning, and 85m double-headers without flattening all durations', () => {
    const participants = make32Participants();
    const freeze = makeFreeze(participants);
    const declared = new Map(
      participants.map((p, i) => [p.entryId, String.fromCharCode(65 + Math.floor(i / 4))]),
    );
    const rows = make48OfficialRows(participants);
    const planned = planImport(
      { rows, durationMinutes: 90, mode: 'EXTERNAL_OFFICIAL' },
      freeze,
      event,
      courts,
      declared,
      [],
      { advancementMode: 'GROUP_PLAYIN_TOP16' },
    );

    expect(planned.view.conflicts).toEqual([]);
    const criticalWarnings = planned.shortGapWarnings.filter((w) => w.requiresConfirmation);
    expect(criticalWarnings).toHaveLength(1);
    expect(criticalWarnings[0]!.date).toBe('2027-01-10');
    expect(criticalWarnings[0]!.gapMinutes).toBe(55);
    expect(criticalWarnings[0]!.suggestedDurationMinutes).toBe(55);
    expect(criticalWarnings[0]!.requiresConfirmation).toBe(true);
    // 14 standard 85m double-header days are advisory warnings, not blocking confirmation
    expect(planned.shortGapWarnings.filter((w) => !w.requiresConfirmation)).toHaveLength(14);
    // Match 1 keeps 2026-12-31 20:00 with full 90m occupancy (NOT flattened to 55m)
    expect(planned.view.rows[0]!.date).toBe('2026-12-31');
    expect(planned.view.rows[0]!.time).toBe('20:00');
    expect(planned.view.rows[0]!.officialOrder).toBe(1);
    const durByStart = new Map<string, number>();
    for (const [fixtureKey, idx] of planned.indexes.entries()) {
      const r = planned.view.rows[idx]!;
      durByStart.set(
        `${r.date}T${r.time}:00+08:00`,
        planned.policy.fixtureDurations?.[fixtureKey] ?? planned.policy.slotDurationMinutes,
      );
    }
    expect(durByStart.get('2026-12-31T20:00:00+08:00')).toBe(90);
    // Match 2 keeps 2027-01-01 19:35
    expect(planned.view.rows[1]!.date).toBe('2027-01-01');
    expect(planned.view.rows[1]!.time).toBe('19:35');
    // Double-header 19:00 before 20:25 uses 85m; 20:25 uses full 90m
    expect(durByStart.get('2027-01-02T19:00:00+08:00')).toBe(85);
    expect(durByStart.get('2027-01-02T20:25:00+08:00')).toBe(90);
    // Jan 10 keeps exact 19:30 (55m occupancy) and 20:25 (90m occupancy)
    expect(planned.view.rows[14]!.date).toBe('2027-01-10');
    expect(planned.view.rows[14]!.time).toBe('19:30');
    expect(durByStart.get('2027-01-10T19:30:00+08:00')).toBe(55);
    expect(planned.view.rows[15]!.date).toBe('2027-01-10');
    expect(planned.view.rows[15]!.time).toBe('20:25');
    expect(durByStart.get('2027-01-10T20:25:00+08:00')).toBe(90);
  });

  it('still requires acknowledgment of the 55-minute gap with a shorter default occupancy', () => {
    const participants = make32Participants();
    const plan = planImport(
      { rows: make48OfficialRows(participants), durationMinutes: 45, mode: 'EXTERNAL_OFFICIAL' },
      makeFreeze(participants),
      event,
      courts,
      new Map(),
    );
    expect(plan.requiresShortGapConfirmation).toBe(true);
    expect(plan.shortGapWarnings).toMatchObject([
      { gapMinutes: 55, requiresConfirmation: true, suggestedDurationMinutes: 45 },
    ]);
  });

  it('keeps STANDARD mode strict conflict detection unchanged for 85m/55m overlaps', () => {
    const participants = make32Participants();
    const freeze = makeFreeze(participants);
    const declared = new Map(
      participants.map((p, i) => [p.entryId, String.fromCharCode(65 + Math.floor(i / 4))]),
    );
    const rows = make48OfficialRows(participants);
    const planned = planImport(
      { rows, durationMinutes: 90, mode: 'STANDARD' },
      freeze,
      event,
      courts,
      declared,
      [],
    );
    expect(planned.view.conflicts.length).toBeGreaterThanOrEqual(15);
    expect(planned.shortGapWarnings).toEqual([]);
  });

  it('rejects real overlaps (<30m) even in EXTERNAL_OFFICIAL mode', () => {
    const participants = make32Participants();
    const freeze = makeFreeze(participants);
    const declared = new Map(
      participants.map((p, i) => [p.entryId, String.fromCharCode(65 + Math.floor(i / 4))]),
    );
    const rows = make48OfficialRows(participants);
    rows[15] = { ...rows[15]!, time: '19:50' }; // Only 20m after 19:30 -> real conflict
    const planned = planImport(
      { rows, durationMinutes: 90, mode: 'EXTERNAL_OFFICIAL' },
      freeze,
      event,
      courts,
      declared,
      [],
    );
    expect(planned.view.conflicts.some((c) => c.index === 15)).toBe(true);
  });
});

describe('YUWANG02 GROUP_PLAYIN_TOP16 advancement, ties, and exact 16-team Round of 16', () => {
  const EVENT_ID = '00000000-0000-4000-a000-000000000002';
  const REV_ID = '00000000-0000-4000-8000-300000000001';
  const PUB_ID = '00000000-0000-4000-8000-300000000002';
  const SEED = 'a'.repeat(64);
  const policy = {
    slotDurationMinutes: 90,
    minRestMinutes: 0,
    minLocalDayGap: 0,
    courtWindows: [
      {
        courtId: '00000000-0000-4000-8000-200000000001',
        startsAt: '2026-12-31T18:00:00+08:00',
        endsAt: '2027-02-15T23:00:00+08:00',
      },
    ],
  };
  const rules = {
    id: '00000000-0000-4000-8000-300000000003',
    eventId: EVENT_ID,
    version: 1,
    algorithmVersion: 'RR_STANDINGS_V1' as const,
    winPoints: 2,
    lossPoints: 1,
    drawPoints: 0,
    tiebreakers: ['SCORE_DIFFERENCE', 'POINTS_FOR'] as ('SCORE_DIFFERENCE' | 'POINTS_FOR')[],
    createdAt: '2026-12-30T00:00:00.000Z',
  };

  function setup(mode: 'DIRECT_TOP2' | 'GROUP_PLAYIN_TOP16') {
    const participants = make32Participants();
    const config: GroupKnockoutConfig = {
      groupCount: 8,
      seededEntryIds: [],
      importedOrder: participants.map((p) => p.entryId),
      ...(mode === 'GROUP_PLAYIN_TOP16'
        ? { advancementMode: mode, playinPairs: defaultPlayinPairs(8) }
        : {}),
    };
    const source = makeFreeze(participants);
    const generated = generateGroupPairings(source, policy, SEED, config);
    return { participants, source, config, fixtures: generated.fixtures, groups: generated.groups };
  }

  function makeResultRow(
    source: RegistrationFreezeData,
    f: {
      fixtureKey: string;
      roundNo: number;
      positionNo: number;
      homeEntryId: string;
      awayEntryId: string;
    },
    idx: number,
    homeScore: number,
    awayScore: number,
    prefix = 'c',
    startsAt = '2027-01-01T19:00:00+08:00',
    endsAt = '2027-01-01T20:30:00+08:00',
  ) {
    const id = `00000000-0000-4000-8000-${prefix}${idx.toString(16).padStart(11, '0')}`;
    const confId = `00000000-0000-4000-9000-${prefix}${idx.toString(16).padStart(11, '0')}`;
    const cmdId = `00000000-0000-4000-a000-${prefix}${idx.toString(16).padStart(11, '0')}`;
    const actorId = '00000000-0000-4000-a000-000000000003';
    const rulesetId = '00000000-0000-4000-8000-500000000001';
    const home = source.entries.find((e) => e.entryId === f.homeEntryId)!;
    const away = source.entries.find((e) => e.entryId === f.awayEntryId)!;
    const totals = (score: number) => ({ score, fouls: 0, timeouts: 0 });
    const stats = {
      home_score: homeScore,
      away_score: awayScore,
      home_fouls: 0,
      away_fouls: 0,
      home_timeouts: 0,
      away_timeouts: 0,
      period_stats: [{ period: 1, home: totals(homeScore), away: totals(awayScore) }],
      collection_mode: 'TEAM_ONLY',
      player_stats: null,
    };
    return {
      id,
      event_id: EVENT_ID,
      publication_id: PUB_ID,
      revision_id: REV_ID,
      fixture_key: f.fixtureKey,
      round_no: f.roundNo,
      position_no: f.positionNo,
      home_entry_id: home.entryId,
      home_team_id: home.teamId,
      home_team_name: home.teamName,
      home_roster_revision_id: home.rosterRevisionId,
      away_entry_id: away.entryId,
      away_team_id: away.teamId,
      away_team_name: away.teamName,
      away_roster_revision_id: away.rosterRevisionId,
      court_id: '00000000-0000-4000-8000-200000000001',
      court_name: '合成中心球馆',
      starts_at: new Date(startsAt),
      ends_at: new Date(endsAt),
      status: 'FINAL',
      version: 9,
      state: {
        ...structuredClone(stats),
        source_version: 9,
        ruleset_id: rulesetId,
        period: 1,
        clock_running: false,
        remaining_ms: 0,
        last_event_seq: 7,
        latest_confirmation_id: confId,
        requires_reconfirmation: false,
      },
      confirmation: {
        ...structuredClone(stats),
        id: confId,
        match_id: id,
        ruleset_id: rulesetId,
        ruleset_version: 1,
        confirming_user_id: actorId,
        source_match_version: 8,
        last_event_seq: 6,
      },
      last_event: {
        seq: 7,
        type: 'CONFIRM_RESULT',
        actor_id: actorId,
        target_event_id: null,
        command_id: cmdId,
        payload: {},
      },
      last_command: {
        command_id: cmdId,
        actor_id: actorId,
        command_type: 'CONFIRM_RESULT',
        applied_version: 9,
        first_event_seq: 7,
        last_event_seq: 7,
      },
      scoring_rules: { id: rulesetId, version: 1, regulation_periods: 1, tie_policy: 'OVERTIME' },
    } as any;
  }

  it('produces 8 direct winners, 8 cross-group play-in fixtures, and exact 16 unique Round-of-16 qualifiers with no post-R16 schedule', () => {
    const { participants, source, config, fixtures, groups } = setup('GROUP_PLAYIN_TOP16');
    const rankMap = new Map<string, number>();
    for (const g of groups) {
      g.entryIds.forEach((id, idx) => rankMap.set(id, idx + 1));
    }
    const rankOf = (id: string) => rankMap.get(id) ?? 4;
    const nameOf = (id: string) => participants.find((p) => p.entryId === id)?.teamName;
    const groupMatches = fixtures.map((f, i) => {
      const homeWins = rankOf(f.homeEntryId) < rankOf(f.awayEntryId);
      return makeResultRow(source, f, i + 1, homeWins ? 80 : 60, homeWins ? 60 : 80, 'c');
    });

    const beforePlayin = calculateGroupKnockout({
      publicationId: PUB_ID,
      source,
      seed: SEED,
      policy,
      config,
      rules,
      matches: groupMatches,
      draws: [],
      qualification: null,
      roundPublications: [],
      asOf: '2027-02-02T00:00:00.000Z',
    });

    expect(beforePlayin.advancementMode).toBe('GROUP_PLAYIN_TOP16');
    expect(beforePlayin.qualification.status).toBe('READY');
    expect(beforePlayin.nextRound?.fixtures).toHaveLength(8);
    const byKey = new Map(groups.map((g) => [g.groupKey, g.entryIds]));
    const expectedPairs = [
      [nameOf(byKey.get('A')![1]!), nameOf(byKey.get('C')![2]!)],
      [nameOf(byKey.get('B')![1]!), nameOf(byKey.get('D')![2]!)],
      [nameOf(byKey.get('E')![1]!), nameOf(byKey.get('G')![2]!)],
      [nameOf(byKey.get('F')![1]!), nameOf(byKey.get('H')![2]!)],
      [nameOf(byKey.get('C')![1]!), nameOf(byKey.get('A')![2]!)],
      [nameOf(byKey.get('D')![1]!), nameOf(byKey.get('B')![2]!)],
      [nameOf(byKey.get('G')![1]!), nameOf(byKey.get('E')![2]!)],
      [nameOf(byKey.get('H')![1]!), nameOf(byKey.get('F')![2]!)],
    ];
    beforePlayin.nextRound!.fixtures.forEach((f, idx) => {
      expect([nameOf(f.homeEntryId), nameOf(f.awayEntryId)]).toEqual(expectedPairs[idx]);
    });

    const playinMatches = beforePlayin.nextRound!.fixtures.map((f, i) =>
      makeResultRow(
        source,
        f,
        i + 1,
        88,
        74,
        'd',
        '2027-02-03T19:00:00+08:00',
        '2027-02-03T20:25:00+08:00',
      ),
    );

    const afterPlayin = calculateGroupKnockout({
      publicationId: PUB_ID,
      source,
      seed: SEED,
      policy,
      config,
      rules,
      matches: [...groupMatches, ...playinMatches],
      draws: [],
      qualification: {
        id: '00000000-0000-4000-8000-400000000001',
        sourceHash: beforePlayin.qualification.sourceHash,
        sources: beforePlayin.qualification.sources,
        slots: beforePlayin.qualification.slots,
        drawIds: [],
      },
      roundPublications: [{ roundNo: 4, sources: beforePlayin.qualification.sources }],
      asOf: '2027-02-09T00:00:00.000Z',
    });

    expect(afterPlayin.roundOf16?.ready).toBe(true);
    expect(afterPlayin.roundOf16?.directQualifiers).toHaveLength(8);
    expect(afterPlayin.roundOf16?.playinQualifiers).toHaveLength(8);
    expect(afterPlayin.roundOf16?.qualifiedTeams).toHaveLength(16);
    expect(new Set(afterPlayin.roundOf16!.qualifiedTeams.map((q) => q.entryId)).size).toBe(16);
    expect(afterPlayin.nextRound).toBeNull();
  });

  it('detects 3-way tie across ranks 2-3-4 in GROUP_PLAYIN_TOP16 (requiring explicit draw)', () => {
    const { source, config, fixtures, groups } = setup('GROUP_PLAYIN_TOP16');
    const groupA = groups[0]!.entryIds;
    const matches = fixtures.map((f, i) => {
      const hi = groupA.indexOf(f.homeEntryId);
      const ai = groupA.indexOf(f.awayEntryId);
      let homeScore = 80,
        awayScore = 60;
      if (hi >= 0 && ai >= 0) {
        if (hi === 0) [homeScore, awayScore] = [80, 60];
        else if (ai === 0) [homeScore, awayScore] = [60, 80];
        else if ((hi === 1 && ai === 2) || (hi === 2 && ai === 3) || (hi === 3 && ai === 1))
          [homeScore, awayScore] = [70, 60];
        else [homeScore, awayScore] = [60, 70];
      } else if (f.homeEntryId > f.awayEntryId) {
        [homeScore, awayScore] = [60, 80];
      }
      return makeResultRow(source, f, i + 1, homeScore, awayScore, 'e');
    });

    const proj = calculateGroupKnockout({
      publicationId: PUB_ID,
      source,
      seed: SEED,
      policy,
      config,
      rules,
      matches,
      draws: [],
      qualification: null,
      roundPublications: [],
      asOf: '2027-02-02T00:00:00.000Z',
    });
    expect(proj.qualification.status).toBe('TIE_BREAK_REQUIRED');
    expect(proj.groups[0]!.unresolvedTieEntryIds).toHaveLength(3);
    expect(proj.groups[0]!.qualifiedEntryIds).toBeNull();
    expect(proj.nextRound).toBeNull();
  });
});

describe('YUWANG02 per-event opt-in jersey policy & player sheet parsing', () => {
  const jerseyPolicy = {
    enabled: true,
    foreignMin: 0,
    foreignMax: 29,
    localMin: 30,
    localMax: 99,
  };

  it('enforces foreign 0-29 and local 30-99 only when jerseyPolicy.enabled is true', () => {
    expect(() =>
      assertJerseyNumbers(
        [
          { jerseyNo: '7', playerKind: 'FOREIGN' },
          { jerseyNo: '33', playerKind: 'LOCAL' },
        ],
        true,
        jerseyPolicy,
      ),
    ).not.toThrow();

    expect(() =>
      assertJerseyNumbers([{ jerseyNo: '35', playerKind: 'FOREIGN' }], true, jerseyPolicy),
    ).toThrow(/外援，球衣号码须在 0–29/);

    expect(() =>
      assertJerseyNumbers([{ jerseyNo: '12', playerKind: 'LOCAL' }], true, jerseyPolicy),
    ).toThrow(/本土球员，球衣号码须在 30–99/);

    // Other events without jerseyPolicy enabled remain completely unaffected!
    expect(() =>
      assertJerseyNumbers(
        [
          { jerseyNo: '12', playerKind: 'LOCAL' },
          { jerseyNo: '35', playerKind: 'FOREIGN' },
        ],
        true,
        { ...jerseyPolicy, enabled: false },
      ),
    ).not.toThrow();
  });

  it('parses players CSV with teamName, name, jerseyNo, playerKind', async () => {
    const csv = Buffer.from(
      '球队名称,姓名,号码,球员类型\n合成A组1队,合成一号,7,外援\n合成A组1队,合成二号,31,本土\n',
      'utf8',
    ).toString('base64');
    const parsed = await parseSheet({ kind: 'players', filename: 'roster.csv', base64: csv });
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      teamName: '合成A组1队',
      name: '合成一号',
      jerseyNo: '7',
      playerKind: 'FOREIGN',
    });
    expect(parsed.rows[1]).toMatchObject({
      teamName: '合成A组1队',
      name: '合成二号',
      jerseyNo: '31',
      playerKind: 'LOCAL',
    });
  });
});
