import { administrativeResult } from './match-exception-domain.js';
import type { GroupResultSource } from '../../../packages/contracts/match-exceptions.js';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type {
  RegistrationFreezeData,
  SchedulePolicy,
  ScheduleFixtureData,
  StandingsRulesetData,
  KnockoutSource,
  KnockoutBracket,
} from '@small-city-basketball/contracts';
import type {
  GroupKnockoutConfig,
  GroupKnockoutProjection,
  GroupTieDrawData,
  GroupQualificationProof,
  PlayinPairRule,
  PlayinSlotData,
  RoundOf16QualifierData,
} from '@small-city-basketball/contracts';
import { MATCH_STATUSES } from '@small-city-basketball/contracts';
import { invalid, objectInput, resourceId } from './validation.js';
import { canonicalFreeze, generatePairings, parseSchedulePolicy } from './scheduling-domain.js';
import {
  canonicalKnockoutSources,
  calculateKnockout,
  generateKnockoutPairings,
} from './knockout-domain.js';
import { calculateStandings, confirmedResult, resultSourceInvalid } from './standings-domain.js';
import type { ResultRow } from './standings-domain.js';
import { confirmedPlayerStatistics } from './confirmed-player-statistics.js';

const ascii = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const hash = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const key = (r: number, p: number) => `R${r}-P${p}`;
const canonicalSources = (sources: GroupResultSource[]): GroupResultSource[] =>
  sources
    .map((s) => {
      if ('kind' in s && s.kind === 'CANCELLATION') {
        if (
          Object.keys(s).sort().join('|') !==
            [
              'kind',
              'fixtureKey',
              'matchId',
              'adjudicationId',
              'adjudicationVersion',
              'matchVersion',
              'winnerEntryId',
              'loserEntryId',
            ]
              .sort()
              .join('|') ||
          s.winnerEntryId !== null ||
          s.loserEntryId !== null ||
          s.adjudicationVersion !== 2 ||
          !Number.isInteger(s.matchVersion) ||
          s.matchVersion < 1
        )
          resultSourceInvalid();
        return {
          kind: 'CANCELLATION' as const,
          fixtureKey: s.fixtureKey,
          matchId: s.matchId,
          adjudicationId: s.adjudicationId,
          adjudicationVersion: s.adjudicationVersion,
          matchVersion: s.matchVersion,
          winnerEntryId: null,
          loserEntryId: null,
        };
      }
      return canonicalKnockoutSources([s as KnockoutSource])[0]!;
    })
    .sort((a, b) => ascii(a.fixtureKey, b.fixtureKey));
export const DEFAULT_PLAYIN_PAIRS_8: readonly PlayinPairRule[] = [
  { slotCode: 'P01', homeGroupKey: 'A', homeGroupRank: 2, awayGroupKey: 'C', awayGroupRank: 3 },
  { slotCode: 'P02', homeGroupKey: 'B', homeGroupRank: 2, awayGroupKey: 'D', awayGroupRank: 3 },
  { slotCode: 'P03', homeGroupKey: 'E', homeGroupRank: 2, awayGroupKey: 'G', awayGroupRank: 3 },
  { slotCode: 'P04', homeGroupKey: 'F', homeGroupRank: 2, awayGroupKey: 'H', awayGroupRank: 3 },
  { slotCode: 'P05', homeGroupKey: 'C', homeGroupRank: 2, awayGroupKey: 'A', awayGroupRank: 3 },
  { slotCode: 'P06', homeGroupKey: 'D', homeGroupRank: 2, awayGroupKey: 'B', awayGroupRank: 3 },
  { slotCode: 'P07', homeGroupKey: 'G', homeGroupRank: 2, awayGroupKey: 'E', awayGroupRank: 3 },
  { slotCode: 'P08', homeGroupKey: 'H', homeGroupRank: 2, awayGroupKey: 'F', awayGroupRank: 3 },
];
export const DEFAULT_PLAYIN_PAIRS_4: readonly PlayinPairRule[] = [
  { slotCode: 'P01', homeGroupKey: 'A', homeGroupRank: 2, awayGroupKey: 'C', awayGroupRank: 3 },
  { slotCode: 'P02', homeGroupKey: 'B', homeGroupRank: 2, awayGroupKey: 'D', awayGroupRank: 3 },
  { slotCode: 'P03', homeGroupKey: 'C', homeGroupRank: 2, awayGroupKey: 'A', awayGroupRank: 3 },
  { slotCode: 'P04', homeGroupKey: 'D', homeGroupRank: 2, awayGroupKey: 'B', awayGroupRank: 3 },
];
export function defaultPlayinPairs(groupCount: 4 | 8): PlayinPairRule[] {
  return (groupCount === 8 ? DEFAULT_PLAYIN_PAIRS_8 : DEFAULT_PLAYIN_PAIRS_4).map((p) => ({
    ...p,
  }));
}
export function parsePlayinPairs(raw: unknown, groupCount: 4 | 8): PlayinPairRule[] {
  if (!Array.isArray(raw) || raw.length !== groupCount)
    invalid(`附加赛对阵配置必须精确包含 ${groupCount} 场`);
  const validGroups = new Set(
    Array.from({ length: groupCount }, (_, i) => String.fromCharCode(65 + i)),
  );
  const seenCodes = new Set<string>();
  const seenSeeds = new Set<string>();
  return raw.map((item, idx) => {
    const p = objectInput(item, [
      'slotCode',
      'homeGroupKey',
      'homeGroupRank',
      'awayGroupKey',
      'awayGroupRank',
    ]);
    const expectedCode = `P0${idx + 1}`;
    const slotCode =
      typeof p.slotCode === 'string' ? p.slotCode.trim().toUpperCase() : expectedCode;
    if (!/^P0[1-8]$/.test(slotCode) || seenCodes.has(slotCode)) invalid('附加赛场次编号无效或重复');
    seenCodes.add(slotCode);
    const homeGroupKey =
      typeof p.homeGroupKey === 'string' ? p.homeGroupKey.trim().toUpperCase() : '';
    const awayGroupKey =
      typeof p.awayGroupKey === 'string' ? p.awayGroupKey.trim().toUpperCase() : '';
    const homeGroupRank = Number(p.homeGroupRank);
    const awayGroupRank = Number(p.awayGroupRank);
    if (
      !validGroups.has(homeGroupKey) ||
      !validGroups.has(awayGroupKey) ||
      homeGroupKey === awayGroupKey ||
      !Number.isInteger(homeGroupRank) ||
      !Number.isInteger(awayGroupRank) ||
      homeGroupRank < 2 ||
      homeGroupRank > 3 ||
      awayGroupRank < 2 ||
      awayGroupRank > 3
    )
      invalid('附加赛必须为不同小组第2名与第3名的交叉对阵');
    const hs = `${homeGroupKey}${homeGroupRank}`;
    const as = `${awayGroupKey}${awayGroupRank}`;
    if (seenSeeds.has(hs) || seenSeeds.has(as)) invalid('同一小组名次不能重复参加多场附加赛');
    seenSeeds.add(hs);
    seenSeeds.add(as);
    return { slotCode, homeGroupKey, homeGroupRank, awayGroupKey, awayGroupRank };
  });
}
export function parseGroupConfig(
  freeze: RegistrationFreezeData,
  raw: unknown,
): GroupKnockoutConfig {
  const input = objectInput(raw, [
    'groupCount',
    'seededEntryIds',
    'importedOrder',
    'advancementMode',
    'playinPairs',
  ]);
  if (![2, 4, 8].includes(Number(input.groupCount)) || !Number.isInteger(input.groupCount))
    invalid('分组数须为2、4或8');
  const groupCount = input.groupCount as 2 | 4 | 8;
  const advancementMode =
    input.advancementMode === undefined || input.advancementMode === 'DIRECT_TOP2'
      ? 'DIRECT_TOP2'
      : input.advancementMode === 'GROUP_PLAYIN_TOP16'
        ? 'GROUP_PLAYIN_TOP16'
        : invalid('不支持的晋级模式');
  if (advancementMode === 'GROUP_PLAYIN_TOP16') {
    if (groupCount !== 4 && groupCount !== 8) invalid('小组赛+附加赛晋级模式仅支持4组或8组');
    if (freeze.entries.length < groupCount * 4)
      invalid('小组赛+附加赛晋级模式要求每组至少4支冻结球队');
  } else if (input.playinPairs !== undefined) {
    invalid('仅小组赛+附加赛晋级模式可配置附加赛对阵');
  }
  const playinPairs =
    advancementMode === 'GROUP_PLAYIN_TOP16' && input.playinPairs !== undefined
      ? parsePlayinPairs(input.playinPairs, groupCount as 4 | 8)
      : undefined;
  const seeded = input.seededEntryIds;
  if (
    !Array.isArray(seeded) ||
    seeded.length > groupCount ||
    seeded.some((id) => typeof id !== 'string')
  )
    invalid('种子队数量不能超过组数');
  const seededEntryIds = (seeded as string[]).map(resourceId);
  const entries = new Set(freeze.entries.map((e) => e.entryId));
  if (
    freeze.entries.length < groupCount * 2 ||
    freeze.entries.length > 32 ||
    new Set(seededEntryIds).size !== seededEntryIds.length ||
    seededEntryIds.some((id) => !entries.has(id))
  )
    invalid('每组至少2队，种子队须为不重复冻结球队');
  const extra =
    advancementMode === 'GROUP_PLAYIN_TOP16'
      ? {
          advancementMode: 'GROUP_PLAYIN_TOP16' as const,
          ...(playinPairs ? { playinPairs } : {}),
        }
      : {};
  if (input.importedOrder !== undefined) {
    const ids = input.importedOrder;
    if (
      !Array.isArray(ids) ||
      seeded.length ||
      ids.length !== entries.size ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !entries.has(id))
    )
      invalid('导入分组必须完整覆盖本届冻结球队');
    return { groupCount, seededEntryIds: [], importedOrder: [...ids], ...extra };
  }
  return { groupCount, seededEntryIds: [...seededEntryIds].sort(ascii), ...extra };
}
export function groupTieOrder(seed: string, tiedEntryIds: string[]): string[] {
  if (
    !/^[0-9a-f]{64}$/.test(seed) ||
    tiedEntryIds.length < 2 ||
    new Set(tiedEntryIds).size !== tiedEntryIds.length
  )
    invalid('同分抽签来源无效');
  return [...tiedEntryIds].sort((a, b) => ascii(hash([seed, a]), hash([seed, b])) || ascii(a, b));
}
export function generateGroupPairings(
  freeze: RegistrationFreezeData,
  policy: SchedulePolicy,
  seed: string,
  raw: unknown,
) {
  const source = canonicalFreeze(freeze),
    config = parseGroupConfig(source, raw),
    normalizedPolicy = parseSchedulePolicy(policy);
  generateKnockoutPairings(source, normalizedPolicy, seed); // shared strict frozen-source validation
  const seeded = new Set(config.seededEntryIds);
  const ranked = (ids: string[]) =>
    ids.sort((a, b) => ascii(hash([seed, a]), hash([seed, b])) || ascii(a, b));
  const orderedEntryIds = config.importedOrder ?? [
    ...ranked([...seeded]),
    ...ranked(source.entries.map((e) => e.entryId).filter((id) => !seeded.has(id))),
  ];
  const groups = Array.from({ length: config.groupCount }, (_, i) => ({
    groupKey: String.fromCharCode(65 + i),
    entryIds: [] as string[],
  }));
  orderedEntryIds.forEach((id, i) => {
    const band = Math.floor(i / config.groupCount),
      col = i % config.groupCount;
    groups[band % 2 ? config.groupCount - 1 - col : col]!.entryIds.push(id);
  });
  const stride = Math.ceil(Math.max(...groups.map((g) => g.entryIds.length)) / 2);
  const fixtures: ScheduleFixtureData[] = [];
  const roundByes = new Map<number, string[]>();
  let groupRoundCount = 0;
  groups.forEach((g, i) => {
    const entries = source.entries.filter((e) => g.entryIds.includes(e.entryId));
    const rr = generatePairings({ ...source, entries }, normalizedPolicy, hash([seed, g.groupKey]));
    groupRoundCount = Math.max(groupRoundCount, rr.rounds.length);
    for (const r of rr.rounds)
      if (r.byeEntryId)
        roundByes.set(r.roundNo, [...(roundByes.get(r.roundNo) ?? []), r.byeEntryId]);
    for (const f of rr.fixtures) {
      const positionNo = i * stride + f.positionNo;
      fixtures.push({ ...f, positionNo, fixtureKey: key(f.roundNo, positionNo) });
    }
  });
  fixtures.sort((a, b) => a.roundNo - b.roundNo || a.positionNo - b.positionNo);
  const rounds = Array.from({ length: groupRoundCount }, (_, i) => ({
    roundNo: i + 1,
    byeEntryId: null,
    byeEntryIds: roundByes.get(i + 1) ?? [],
  }));
  return {
    inputHash: hash({
      algorithmVersion: 'GK_BALANCED_V1',
      freeze: source,
      policy: normalizedPolicy,
      config,
    }),
    pairingHash: hash({
      algorithmVersion: 'GK_BALANCED_V1',
      seed,
      groups,
      orderedEntryIds,
      rounds,
      fixtures,
    }),
    orderedEntryIds,
    fixtures,
    rounds,
    groups,
    groupRoundCount,
    config,
  };
}
function shiftKey(value: string, delta: number) {
  const m = /^R(\d+)-P(\d+)$/.exec(value);
  if (!m) return resultSourceInvalid();
  return key(Number(m[1]) + delta, Number(m[2]));
}
function fixedBracket(input: {
  publicationId: string;
  source: RegistrationFreezeData;
  seed: string;
  policy: SchedulePolicy;
  seats: string[];
  offset: number;
  matches: ResultRow[];
  asOf: string;
  roundPublications: { roundNo: number; sources: GroupResultSource[] }[];
}): KnockoutBracket {
  const toLocal = (s: KnockoutSource) => ({
    ...s,
    fixtureKey: shiftKey(s.fixtureKey, -input.offset),
  });
  const bracket = calculateKnockout({
    publicationId: input.publicationId,
    source: {
      ...input.source,
      entries: input.source.entries.filter((e) => input.seats.includes(e.entryId)),
    },
    seed: input.seed,
    policy: input.policy,
    fixedSeats: input.seats,
    matches: input.matches.map((m) => ({
      ...m,
      fixture_key: shiftKey(m.fixture_key, -input.offset),
      round_no: m.round_no - input.offset,
    })),
    asOf: input.asOf,
    roundPublications: input.roundPublications.map((p) => ({
      roundNo: p.roundNo - input.offset,
      sources: p.sources.map(toLocal),
    })),
  });
  const globalSource = (s: KnockoutSource) => ({
    ...s,
    fixtureKey: shiftKey(s.fixtureKey, input.offset),
  });
  return {
    ...bracket,
    rounds: bracket.rounds.map((r) => ({
      ...r,
      roundNo: r.roundNo + input.offset,
      slots: r.slots.map((s) => ({
        ...s,
        roundNo: s.roundNo + input.offset,
        fixtureKey: shiftKey(s.fixtureKey, input.offset),
        homeSource: s.homeSource ? shiftKey(s.homeSource, input.offset) : null,
        awaySource: s.awaySource ? shiftKey(s.awaySource, input.offset) : null,
      })),
    })),
    nextRound: bracket.nextRound
      ? {
          ...bracket.nextRound,
          roundNo: bracket.nextRound.roundNo + input.offset,
          sources: bracket.nextRound.sources.map(globalSource),
          fixtures: bracket.nextRound.fixtures.map((f) => ({
            ...f,
            roundNo: f.roundNo + input.offset,
            fixtureKey: shiftKey(f.fixtureKey, input.offset),
          })),
        }
      : null,
  };
}
export interface PlayinSlotRow {
  id: string;
  slot_code: string;
  position_no: number;
  official_order: number | null;
  home_group_key: string;
  home_group_rank: number;
  away_group_key: string;
  away_group_rank: number;
  court_id: string;
  court_name: string;
  starts_at: Date | string;
  ends_at: Date | string;
  resolved_match_id: string | null;
  version: number;
}
export function calculateGroupKnockout(input: {
  publicationId: string;
  source: RegistrationFreezeData;
  seed: string;
  policy: SchedulePolicy;
  config: GroupKnockoutConfig;
  rules: StandingsRulesetData;
  matches: ResultRow[];
  asOf: string;
  draws?: GroupTieDrawData[];
  qualification?: GroupQualificationProof | null;
  roundPublications?: { roundNo: number; sources: GroupResultSource[] }[];
  playinSlotRows?: PlayinSlotRow[];
}): GroupKnockoutProjection {
  let draw: ReturnType<typeof generateGroupPairings>;
  try {
    draw = generateGroupPairings(input.source, input.policy, input.seed, input.config);
  } catch {
    return resultSourceInvalid();
  }
  if (!input.rules || input.rules.eventId !== input.source.eventId) resultSourceInvalid();
  const expected = new Map(draw.fixtures.map((f) => [f.fixtureKey, f]));
  const entrants = new Map(input.source.entries.map((e) => [e.entryId, e]));
  const groupMatches = input.matches.filter((m) => m.round_no <= draw.groupRoundCount),
    elimination = input.matches.filter((m) => m.round_no > draw.groupRoundCount);
  if (
    groupMatches.length !== expected.size ||
    new Set(input.matches.map((m) => m.id)).size !== input.matches.length ||
    new Set(input.matches.map((m) => m.fixture_key)).size !== input.matches.length ||
    new Set(input.matches.map((m) => m.revision_id)).size !== 1
  )
    resultSourceInvalid();
  const sources: GroupResultSource[] = [];
  for (const m of groupMatches) {
    const f = expected.get(m.fixture_key);
    if (
      !f ||
      f.roundNo !== m.round_no ||
      f.positionNo !== m.position_no ||
      f.homeEntryId !== m.home_entry_id ||
      f.awayEntryId !== m.away_entry_id ||
      m.event_id !== input.source.eventId ||
      m.publication_id !== input.publicationId
    )
      resultSourceInvalid();
    if (
      !/^[0-9a-f-]{36}$/i.test(m.id) ||
      !Number.isInteger(m.version) ||
      m.version < 1 ||
      !(MATCH_STATUSES as readonly string[]).includes(m.status) ||
      !m.court_id ||
      typeof m.court_name !== 'string' ||
      !Number.isFinite(new Date(m.starts_at).getTime()) ||
      !Number.isFinite(new Date(m.ends_at).getTime()) ||
      new Date(m.starts_at) >= new Date(m.ends_at)
    )
      resultSourceInvalid();
    for (const side of ['home', 'away'] as const) {
      const frozen = entrants.get(m[`${side}_entry_id`]);
      if (
        !frozen ||
        m[`${side}_team_id`] !== frozen.teamId ||
        m[`${side}_team_name`] !== frozen.teamName ||
        m[`${side}_roster_revision_id`] !== frozen.rosterRevisionId
      )
        resultSourceInvalid();
    }
    if (m.state && m.scoring_rules?.tie_policy !== 'OVERTIME') resultSourceInvalid();
    const admin = administrativeResult(m);
    const result = admin ? null : confirmedResult(m),
      stats = admin ? null : confirmedPlayerStatistics(m);
    if (admin)
      sources.push(
        admin.source ?? {
          kind: 'CANCELLATION',
          fixtureKey: m.fixture_key,
          matchId: m.id,
          adjudicationId: admin.adjudicationId,
          adjudicationVersion: admin.adjudicationVersion,
          matchVersion: m.exception_request.source_match_version,
          winnerEntryId: null,
          loserEntryId: null,
        },
      );
    if (stats)
      for (const side of ['home', 'away'] as const) {
        const expectedPlayers = [...entrants.get(m[`${side}_entry_id`])!.players]
          .map(({ memberId, name, jerseyNo }) => ({ memberId, name, jerseyNo }))
          .sort((a, b) => ascii(a.memberId, b.memberId));
        const actual = stats[side].players
          .map(({ memberId, name, jerseyNo }) => ({ memberId, name, jerseyNo }))
          .sort((a, b) => ascii(a.memberId, b.memberId));
        if (!isDeepStrictEqual(expectedPlayers, actual)) resultSourceInvalid();
      }
    if (result) {
      if (result.homeScore === result.awayScore) resultSourceInvalid();
      sources.push({
        fixtureKey: m.fixture_key,
        matchId: m.id,
        confirmationId: result.confirmationId,
        matchVersion: result.sourceMatchVersion + 1,
        winnerEntryId: result.homeScore > result.awayScore ? m.home_entry_id : m.away_entry_id,
      });
    }
  }
  const isPlayin = draw.config.advancementMode === 'GROUP_PLAYIN_TOP16';
  const qualifyCutoff = isPlayin ? 3 : 2;
  const playinPairs = isPlayin
    ? (draw.config.playinPairs ?? defaultPlayinPairs(draw.config.groupCount as 4 | 8))
    : [];
  const usedDrawIds: string[] = [];
  const groups = draw.groups.map((g) => {
    const participants = g.entryIds.map((id) => {
      const { entryId, teamId, teamName, rosterRevisionId } = entrants.get(id)!;
      return { entryId, teamId, teamName, rosterRevisionId };
    });
    const standings = calculateStandings({
      participants,
      matches: groupMatches.filter((m) => g.entryIds.includes(m.home_entry_id)),
      rules: input.rules,
      publicationId: input.publicationId,
      asOf: input.asOf,
      mode: 'PUBLISHED',
    });
    let qualifiedEntryIds: string[] | null = null,
      unresolvedTieEntryIds: string[] = [],
      applied: GroupTieDrawData | null = null;
    if (standings.isComplete) {
      const topRanks = new Set(
        standings.rows
          .slice(0, qualifyCutoff)
          .filter((r) => r.tied)
          .map((r) => r.rank),
      );
      const tied = standings.rows
        .filter((r) => topRanks.has(r.rank))
        .map((r) => r.entryId)
        .sort(ascii);
      const candidates = (input.draws ?? []).filter(
        (d) => d.groupKey === g.groupKey && d.sourceHash === standings.sourceHash,
      );
      if (candidates.length > 1) resultSourceInvalid();
      if (tied.length) {
        const candidate = candidates[0];
        if (candidate) {
          if (!/^[0-9a-f]{64}$/.test(candidate.seed)) resultSourceInvalid();
          if (
            !isDeepStrictEqual([...candidate.tiedEntryIds].sort(ascii), tied) ||
            !isDeepStrictEqual(candidate.orderedEntryIds, groupTieOrder(candidate.seed, tied))
          )
            resultSourceInvalid();
          applied = candidate;
          usedDrawIds.push(candidate.id);
        } else unresolvedTieEntryIds = tied;
      } else if (candidates.length) resultSourceInvalid();
      if (!unresolvedTieEntryIds.length) {
        const ordered = [...standings.rows];
        if (applied) {
          const order = new Map(applied.orderedEntryIds.map((id, i) => [id, i]));
          ordered.sort(
            (a, b) =>
              a.rank! - b.rank! || (order.get(a.entryId) ?? 0) - (order.get(b.entryId) ?? 0),
          );
        }
        qualifiedEntryIds = ordered.slice(0, qualifyCutoff).map((r) => r.entryId);
      }
    }
    return {
      groupKey: g.groupKey,
      label: `${g.groupKey}组`,
      participants,
      standings,
      qualifiedEntryIds,
      unresolvedTieEntryIds,
      draw: applied,
    };
  });
  const groupByKey = new Map(groups.map((g) => [g.groupKey, g]));
  const allComplete = groups.every((g) => g.standings.isComplete),
    ready = allComplete && groups.every((g) => !!g.qualifiedEntryIds);
  const slots: string[] = [];
  if (ready) {
    if (isPlayin) {
      for (const pair of playinPairs) {
        const homeGroup = groupByKey.get(pair.homeGroupKey);
        const awayGroup = groupByKey.get(pair.awayGroupKey);
        const homeId = homeGroup?.qualifiedEntryIds?.[pair.homeGroupRank - 1];
        const awayId = awayGroup?.qualifiedEntryIds?.[pair.awayGroupRank - 1];
        if (!homeId || !awayId) resultSourceInvalid();
        slots.push(homeId, awayId);
      }
    } else {
      for (let i = 0; i < groups.length; i += 2)
        slots.push(groups[i]!.qualifiedEntryIds![0]!, groups[i + 1]!.qualifiedEntryIds![1]!);
      for (let i = 0; i < groups.length; i += 2)
        slots.push(groups[i + 1]!.qualifiedEntryIds![0]!, groups[i]!.qualifiedEntryIds![1]!);
    }
  }
  const qualificationHash = hash({
    algorithmVersion: 'GK_BALANCED_V1',
    publicationId: input.publicationId,
    inputHash: draw.inputHash,
    pairingHash: draw.pairingHash,
    groups: groups.map((g) => [
      g.groupKey,
      g.standings.sourceHash,
      g.draw?.id ?? null,
      g.qualifiedEntryIds,
    ]),
    sources: canonicalSources(sources),
    slots,
  });
  const qualification = input.qualification ?? null;
  if (
    qualification &&
    (!ready ||
      qualification.sourceHash !== qualificationHash ||
      !isDeepStrictEqual(qualification.slots, slots) ||
      !isDeepStrictEqual(canonicalSources(qualification.sources), canonicalSources(sources)) ||
      !isDeepStrictEqual([...qualification.drawIds].sort(ascii), usedDrawIds.sort(ascii)))
  )
    resultSourceInvalid();
  if (!qualification && (elimination.length || (input.roundPublications ?? []).length))
    resultSourceInvalid();
  if (isPlayin && elimination.some((m) => m.round_no > draw.groupRoundCount + 1))
    resultSourceInvalid();
  const bracket =
    qualification && !isPlayin
      ? fixedBracket({
          publicationId: input.publicationId,
          source: input.source,
          seed: input.seed,
          policy: input.policy,
          seats: slots,
          offset: draw.groupRoundCount,
          matches: elimination,
          roundPublications: input.roundPublications ?? [],
          asOf: input.asOf,
        })
      : null;
  if (qualification) {
    for (const m of elimination.filter((m) => m.round_no === draw.groupRoundCount + 1)) {
      for (const entry of [m.home_entry_id, m.away_entry_id]) {
        const prior = groupMatches.filter(
          (g) => g.home_entry_id === entry || g.away_entry_id === entry,
        );
        if (prior.some((g) => new Date(m.starts_at) < new Date(g.ends_at))) resultSourceInvalid();
      }
    }
  }
  const participantOf = (entryId: string | null) => {
    if (!entryId) return null;
    const e = entrants.get(entryId);
    return e
      ? {
          entryId: e.entryId,
          teamId: e.teamId,
          teamName: e.teamName,
          rosterRevisionId: e.rosterRevisionId,
        }
      : null;
  };
  let playinSlots: PlayinSlotData[] | undefined;
  let roundOf16: GroupKnockoutProjection['roundOf16'] | undefined;
  let playinConfirmedCount = 0;
  let playinAdjudicatedCount = 0;
  let playinCancelledCount = 0;
  if (isPlayin) {
    const playinMatchesByPos = new Map<number, ResultRow>();
    for (const m of elimination) {
      if (m.round_no !== draw.groupRoundCount + 1) resultSourceInvalid();
      playinMatchesByPos.set(m.position_no, m);
    }
    const slotRowByPos = new Map((input.playinSlotRows ?? []).map((r) => [r.position_no, r]));
    const playinQualifiers: RoundOf16QualifierData[] = [];
    playinSlots = playinPairs.map((pair, idx) => {
      const pos = idx + 1;
      const row = slotRowByPos.get(pos);
      const publishedMatch = playinMatchesByPos.get(pos) ?? null;
      const homeGroup = groupByKey.get(pair.homeGroupKey);
      const awayGroup = groupByKey.get(pair.awayGroupKey);
      const homeEntryId =
        publishedMatch?.home_entry_id ??
        homeGroup?.qualifiedEntryIds?.[pair.homeGroupRank - 1] ??
        null;
      const awayEntryId =
        publishedMatch?.away_entry_id ??
        awayGroup?.qualifiedEntryIds?.[pair.awayGroupRank - 1] ??
        null;
      let winnerEntryId: string | null = null;
      if (publishedMatch) {
        if (publishedMatch.state && publishedMatch.scoring_rules?.tie_policy !== 'OVERTIME')
          resultSourceInvalid();
        const admin = administrativeResult(publishedMatch);
        const res = admin ? null : confirmedResult(publishedMatch);
        if (admin) {
          if (admin.kind === 'CANCELLED') playinCancelledCount++;
          else {
            playinAdjudicatedCount++;
            winnerEntryId = admin.source?.winnerEntryId ?? null;
          }
        } else if (res) {
          if (res.homeScore === res.awayScore) resultSourceInvalid();
          playinConfirmedCount++;
          winnerEntryId =
            res.homeScore > res.awayScore
              ? publishedMatch.home_entry_id
              : publishedMatch.away_entry_id;
        }
      }
      if (winnerEntryId && publishedMatch) {
        const w = participantOf(winnerEntryId);
        if (w) {
          const wGroup = groups.find((g) => g.participants.some((p) => p.entryId === w.entryId));
          playinQualifiers.push({
            entryId: w.entryId,
            teamId: w.teamId,
            teamName: w.teamName,
            sourceType: 'PLAYIN_WINNER',
            sourceLabel: `附加赛${pair.slotCode}胜者`,
            groupKey: wGroup?.groupKey ?? pair.homeGroupKey,
            slotCode: pair.slotCode,
            matchId: publishedMatch.id,
          });
        }
      }
      const startsAt = publishedMatch
        ? new Date(publishedMatch.starts_at).toISOString()
        : row
          ? new Date(row.starts_at).toISOString()
          : '';
      const endsAt = publishedMatch
        ? new Date(publishedMatch.ends_at).toISOString()
        : row
          ? new Date(row.ends_at).toISOString()
          : '';
      const plannedDurationMinutes =
        startsAt && endsAt
          ? Math.max(1, Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60000))
          : input.policy.slotDurationMinutes;
      const eitherTie =
        !!homeGroup?.unresolvedTieEntryIds.length || !!awayGroup?.unresolvedTieEntryIds.length;
      const status: PlayinSlotData['status'] = winnerEntryId
        ? 'FINAL'
        : publishedMatch
          ? 'PUBLISHED'
          : homeEntryId && awayEntryId
            ? 'READY'
            : eitherTie
              ? 'TIE_BREAK_REQUIRED'
              : 'WAITING_GROUPS';
      return {
        id: row?.id ?? `virtual:${pair.slotCode}`,
        slotCode: pair.slotCode,
        positionNo: pos,
        officialOrder: row?.official_order ?? null,
        homeGroupKey: pair.homeGroupKey,
        homeGroupRank: pair.homeGroupRank,
        awayGroupKey: pair.awayGroupKey,
        awayGroupRank: pair.awayGroupRank,
        homeSourceLabel: `${pair.homeGroupKey}组第${pair.homeGroupRank}名`,
        awaySourceLabel: `${pair.awayGroupKey}组第${pair.awayGroupRank}名`,
        courtId: publishedMatch?.court_id ?? row?.court_id ?? '',
        courtName: publishedMatch?.court_name ?? row?.court_name ?? '',
        startsAt,
        endsAt,
        plannedDurationMinutes,
        status,
        resolvedMatchId: publishedMatch?.id ?? row?.resolved_match_id ?? null,
        homeTeam: participantOf(homeEntryId),
        awayTeam: participantOf(awayEntryId),
        winner: participantOf(winnerEntryId),
        version: row?.version ?? 1,
      };
    });
    const directQualifiers: RoundOf16QualifierData[] = [];
    for (const g of groups) {
      const firstId = g.qualifiedEntryIds?.[0] ?? null;
      const first = participantOf(firstId);
      if (first) {
        directQualifiers.push({
          entryId: first.entryId,
          teamId: first.teamId,
          teamName: first.teamName,
          sourceType: 'GROUP_WINNER',
          sourceLabel: `${g.groupKey}组第1名`,
          groupKey: g.groupKey,
        });
      }
    }
    const qualifiedTeams = [...directQualifiers, ...playinQualifiers];
    const uniqueQualifiedIds = new Set(qualifiedTeams.map((t) => t.entryId));
    if (uniqueQualifiedIds.size !== qualifiedTeams.length) resultSourceInvalid();
    const expectedTotal = draw.config.groupCount * 2;
    roundOf16 = {
      ready:
        allComplete &&
        !!qualification &&
        directQualifiers.length === draw.config.groupCount &&
        playinQualifiers.length === playinPairs.length &&
        uniqueQualifiedIds.size === expectedTotal,
      directQualifiers,
      playinQualifiers,
      qualifiedTeams,
    };
  }
  const totalMatchCount = isPlayin
    ? draw.fixtures.length + playinPairs.length
    : draw.fixtures.length +
      draw.config.groupCount * 2 -
      1 +
      ((input.policy as SchedulePolicy & { thirdPlaceMatch?: boolean }).thirdPlaceMatch ? 1 : 0);
  const isComplete = isPlayin
    ? !!roundOf16?.ready && allComplete
    : !!bracket?.isComplete && allComplete;
  const placements: GroupKnockoutProjection['placements'] = [];
  if (isComplete && !isPlayin) {
    const qualified = new Map(bracket!.placements.map((p) => [p.entryId, p]));
    for (const g of groups)
      for (const row of g.standings.rows) {
        const p = qualified.get(row.entryId);
        placements.push({
          entryId: row.entryId,
          teamName: row.teamName,
          groupKey: g.groupKey,
          groupRank: row.rank,
          stage: p ? 'KNOCKOUT' : 'GROUP_ELIMINATED',
          rank: p?.rank ?? null,
          tied: p?.tied ?? row.tied,
        });
      }
    placements.sort(
      (a, b) =>
        (a.rank ?? 999) - (b.rank ?? 999) ||
        ascii(a.groupKey, b.groupKey) ||
        ascii(a.entryId, b.entryId),
    );
  } else if (isComplete && isPlayin && roundOf16) {
    const qualifiedSet = new Set(roundOf16.qualifiedTeams.map((t) => t.entryId));
    for (const g of groups) {
      for (const row of g.standings.rows) {
        const inR16 = qualifiedSet.has(row.entryId);
        placements.push({
          entryId: row.entryId,
          teamName: row.teamName,
          groupKey: g.groupKey,
          groupRank: row.rank,
          stage: inR16 ? 'KNOCKOUT' : 'GROUP_ELIMINATED',
          rank: null,
          tied: false,
        });
      }
    }
    placements.sort(
      (a, b) =>
        (a.stage === 'KNOCKOUT' ? 0 : 1) - (b.stage === 'KNOCKOUT' ? 0 : 1) ||
        ascii(a.groupKey, b.groupKey) ||
        (a.groupRank ?? 99) - (b.groupRank ?? 99),
    );
  }
  const sourceHash = hash({
    qualificationHash,
    qualificationId: qualification?.id ?? null,
    bracket: bracket?.sourceHash ?? null,
    ...(isPlayin
      ? {
          playinWinners: playinSlots?.map((s) => [s.slotCode, s.winner?.entryId ?? null]) ?? [],
        }
      : {}),
  });
  const initialFixtures = ready
    ? Array.from({ length: slots.length / 2 }, (_, i): ScheduleFixtureData => ({
        fixtureKey: key(draw.groupRoundCount + 1, i + 1),
        roundNo: draw.groupRoundCount + 1,
        positionNo: i + 1,
        homeEntryId: slots[i * 2]!,
        awayEntryId: slots[i * 2 + 1]!,
        courtId: null,
        startsAt: null,
        endsAt: null,
      }))
    : [];
  // In GROUP_PLAYIN_TOP16, NEVER auto-generate unconfirmed post-R16 rounds after the 8 play-in games.
  const nextRound = qualification
    ? isPlayin
      ? null
      : (bracket?.nextRound ?? null)
    : ready
      ? {
          roundNo: draw.groupRoundCount + 1,
          sourceHash: qualificationHash,
          sources: canonicalSources(sources),
          fixtures: initialFixtures,
        }
      : null;
  const adjudicatedMatchCount =
      groups.reduce((sum, g) => sum + (g.standings.adjudicatedMatchCount ?? 0), 0) +
      (bracket?.adjudicatedMatchCount ?? playinAdjudicatedCount),
    cancelledMatchCount =
      groups.reduce((sum, g) => sum + (g.standings.cancelledMatchCount ?? 0), 0) +
      (bracket?.cancelledMatchCount ?? playinCancelledCount);
  return {
    ...(adjudicatedMatchCount + cancelledMatchCount
      ? {
          adjudicatedMatchCount,
          cancelledMatchCount,
          resolvedMatchCount:
            groups.reduce(
              (sum, g) => sum + (g.standings.resolvedMatchCount ?? g.standings.confirmedMatchCount),
              0,
            ) +
            (bracket
              ? (bracket.resolvedMatchCount ?? bracket.confirmedMatchCount)
              : playinConfirmedCount + playinAdjudicatedCount + playinCancelledCount),
        }
      : {}),
    algorithmVersion: 'GK_BALANCED_V1',
    ...(isPlayin ? { advancementMode: 'GROUP_PLAYIN_TOP16' as const } : {}),
    groupCount: draw.config.groupCount,
    sourceHash,
    asOf: input.asOf,
    groupRoundCount: draw.groupRoundCount,
    totalMatchCount,
    publishedMatchCount: input.matches.length,
    confirmedMatchCount:
      sources.filter((s) => !('kind' in s)).length +
      (bracket ? bracket.confirmedMatchCount : playinConfirmedCount),
    isComplete,
    groups,
    qualification: {
      status: qualification
        ? 'PUBLISHED'
        : !allComplete
          ? 'WAITING'
          : !ready
            ? 'TIE_BREAK_REQUIRED'
            : 'READY',
      sourceHash: qualificationHash,
      sources: canonicalSources(sources),
      slots,
      unresolvedGroups: groups.filter((g) => g.unresolvedTieEntryIds.length).map((g) => g.groupKey),
      publicationId: qualification?.id ?? null,
    },
    bracket,
    ...(isPlayin ? { playinSlots, roundOf16 } : {}),
    placements,
    nextRound,
  };
}
