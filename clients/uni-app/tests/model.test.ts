import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi, type RequestPublic } from '../src/lib/api';
import {
  columns,
  clock,
  days,
  game as normalize,
  status,
  result,
  focus,
  participants,
  publicId,
  Unavailable,
} from '../src/lib/model';
import { fixtures, game, eventId, matchId, event, teams } from './fixtures.mjs';

test('schedule and match detail agree on overtime with different regulation fields', () => {
  const extra = { ...game, clock: { ...game.clock, period: 5 } };
  const schedule = { ...extra, rules: undefined, regulationPeriods: 4 };
  assert.match(clock(schedule, 0, 0), /^加时1 /);
  assert.equal(clock(schedule, 0, 0), clock(extra, 0, 0));
  assert.match(clock({ ...schedule, regulationPeriods: 2 }, 0, 0), /^加时3 /);
});

test('knockout teams include byes and unpublished pairs once, even before a schedule exists', () => {
  const rounds = [
    {
      roundNo: 1,
      label: '首轮',
      slots: [
        { positionNo: 1, status: 'BYE', bye: teams[0], winner: teams[0] },
        { positionNo: 2, status: 'WAITING', home: teams[1], away: teams[2] },
      ],
    },
  ];
  const table = { publicEventId: eventId, rounds };
  assert.deepEqual(participants(table, []), teams.slice(0, 3));
  assert.equal(participants({ publicEventId: eventId, bracket: table }, [game]).length, 3);
});

test('invalid teams in knockout and play-in slots cannot be followed', async () => {
  const invalid = { ...teams[0], teamKey: 'bad' };
  for (const fields of [
    { rounds: [{ slots: [{ bye: invalid }] }] },
    { playinSlots: [{ home: invalid }] },
    { roundOf16: { qualifiedTeams: [{ team: invalid }] } },
  ]) {
    const api = createApi((async () => ({
      data: { publicEventId: eventId, ...fields },
      meta: {},
    })) as RequestPublic);
    await assert.rejects(api.table(event), /球队资料无效/);
  }
});

test('Beijing calendar rollover and live priority', () => {
  const rows = fixtures().rows;
  assert.equal(days(rows, Date.parse('2026-12-28T16:00Z'))[2].weekday, '今天');
  assert.equal(focus(rows, 0).first.publicMatchId, matchId);
  assert.equal(focus(rows, 0).next?.home.teamName, '甘竹队');
});
test('period validation, corrections and overtime', () => {
  assert.deepEqual(
    columns(game).map((c) => c.home),
    [21, 18, 13, '—'],
  );
  assert.deepEqual(columns({ ...game, score: { home: 55, away: 48 } }), []);
  assert.deepEqual(columns({ ...game, clock: { ...game.clock, period: 4 } }), []);
  assert.equal(columns({ ...game, rules: { regulationPeriods: 2 } }).at(-1)?.title, '加时1');
});
test('server clock anchor and zero floor', () => {
  const live = { ...game, clock: { ...game.clock, running: true } };
  assert.match(clock(live, 100, 1100), /06:27/);
  assert.match(clock(live, 100, 999000), /00:00/);
  assert.equal(clock({ ...live, serverTime: '' }, 0, 1), '');
});
test('administrative outcomes hide stats and do not promote a winner from the score', () => {
  for (const kind of ['CANCELLED', 'FORFEIT']) {
    const m = normalize({ ...game, adjudication: { kind } }, eventId);
    assert.equal(m.score, null);
    assert.equal(m.clock, null);
    assert.equal(m.totals, null);
    assert.deepEqual(columns(m), []);
    assert.doesNotMatch(result(m), /52/);
    assert.equal(status(m), kind === 'CANCELLED' ? '已取消' : '弃权裁定');
  }
});
test('bad links, foreign events and match swaps fail closed', async () => {
  for (const id of ['../x', ' ', eventId + '?', eventId + '/', null])
    assert.throws(() => publicId(id), Unavailable);
  const api = createApi((async () => ({ data: game, meta: {} })) as RequestPublic);
  await assert.rejects(api.match(eventId, 'Z'.repeat(43)), Unavailable);
  await assert.rejects(api.event('Z'.repeat(43)), Unavailable);
  assert.throws(() => normalize({ ...game, score: { home: -1, away: 5 } }, eventId));
});
test('directory, schedule, standings, detail and media contracts', async () => {
  const state = fixtures();
  const api = createApi(
    (async (path) => state.respond('/v1/public/' + path).body) as RequestPublic,
  );
  assert.equal((await api.directory('LIVE')).items.length, 3);
  assert.equal((await api.schedule(eventId)).length, 8);
  assert.equal((await api.table(event)).groups?.length, 4);
  assert.deepEqual((await api.match(eventId, matchId)).score, game.score);
  assert.deepEqual(await api.media(eventId, matchId), []);
});
test('cursor pagination and loop detection', async () => {
  const rows = fixtures().rows;
  let n = 0;
  const api = createApi((async (path: string) => {
    if (n) assert.match(path, /view=live&cursor=a$/);
    return { data: [rows[n++]], meta: { nextCursor: n === 1 ? 'a' : null } };
  }) as RequestPublic);
  assert.equal((await api.schedule(eventId)).length, 2);
  const broken = createApi((async () => ({
    data: [],
    meta: { nextCursor: 'a' },
  })) as RequestPublic);
  await assert.rejects(broken.schedule(eventId), /分页重复/);
});
test('media can only be embedded from the current public match', async () => {
  const bad = {
    publicMediaId: 'V'.repeat(43),
    contentPath: 'https://invalid.example/test',
    externalUrl: 'javascript:invalid',
  };
  const api = createApi((async () => ({
    data: { publicEventId: eventId, publicMatchId: matchId, media: [bad] },
    meta: {},
  })) as RequestPublic);
  assert.deepEqual(await api.media(eventId, matchId), []);
});
test('media requires both identifiers even for empty responses', async () => {
  for (const scope of [{}, { publicMatchId: matchId }, { publicEventId: eventId }]) {
    const api = createApi((async () => ({
      data: { ...scope, media: [] },
      meta: {},
    })) as RequestPublic);
    await assert.rejects(api.media(eventId, matchId), Unavailable);
  }
});
test('published match statuses use the API status vocabulary', () => {
  for (const [code, label] of Object.entries({
    PENDING_CONFIRMATION: '待确认',
    POSTPONED: '已延期',
    CANCELLED: '已取消',
  }))
    assert.equal(status({ ...game, status: code }), label);
});

test('only content URLs from the selected event and match may be embedded', async () => {
  const publicMediaId = 'T'.repeat(43);
  const contentPath =
    '/v1/public/events/' + eventId + '/matches/' + matchId + '/media/' + publicMediaId + '/content';
  const api = createApi((async () => ({
    data: {
      publicEventId: eventId,
      publicMatchId: matchId,
      media: [{ publicMediaId, contentPath }],
    },
    meta: {},
  })) as RequestPublic);
  assert.equal(
    (await api.media(eventId, matchId))[0].src,
    'https://basketball.playhubs.cn' + contentPath,
  );
  await assert.rejects(api.media('B'.repeat(43), matchId), Unavailable);
});
test('public standings paths distinguish round robin and single elimination', async () => {
  const paths: string[] = [];
  const api = createApi((async (path: string) => {
    paths.push(path);
    return { data: { publicEventId: eventId }, meta: {} };
  }) as RequestPublic);
  await api.table({ ...event, format: undefined });
  await api.table({ ...event, format: 'SINGLE_ELIMINATION' });
  assert.deepEqual(paths, ['events/' + eventId + '/standings', 'events/' + eventId + '/knockout']);
});
