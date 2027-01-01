import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, matchId, eventId } from './fixtures.mjs';
import { createApi, type RequestPublic } from '../src/lib/api';
import { gameReport, isOlder, lastScores, pollMs, asOf } from '../src/lib/live';
import { game as normalize, result } from '../src/lib/model';
test('official score may drop on correction, older versions or anchors are stale', () => {
  const before = { ...game, version: 3, clock: { ...game.clock, clockVersion: 42 } };
  const corrected = { ...before, score: { home: 49, away: 48 }, version: 4 };
  assert.equal(isOlder(before, corrected), false);
  assert.equal(isOlder(corrected, before), true);
  assert.equal(isOlder(before, { ...before, clock: { ...before.clock, clockVersion: 41 } }), true);
  assert.equal(isOlder(before, { ...before, serverTime: '2020-01-01T00:00:00Z' }), true);
  assert.match(result({ ...corrected, resultStatus: 'REQUIRES_RECONFIRMATION' }), /重新确认/);
});
test('clock stop stays live, scheduled and final games poll less often', () => {
  assert.equal(pollMs(game), 2000);
  assert.equal(pollMs({ ...game, status: 'PENDING_CONFIRMATION' }), 5000);
  assert.equal(pollMs({ ...game, status: 'SCHEDULED', serverTime: game.startsAt }), 5000);
  assert.equal(pollMs({ ...game, status: 'FINAL' }), 30000);
  assert.equal(asOf({ ...game, serverTime: '2027-01-01T16:00:03Z' }, 0), '00:00:03');
});
test('official recent plays must reconcile with current scores and each other', () => {
  const plays = [
    { period: 3, side: 'HOME', value: 2, home: 52, away: 48 },
    { period: 3, side: 'AWAY', value: 1, home: 50, away: 48 },
  ];
  const snapshot = { ...game, solo: { mode: 'SYNC', plays } };
  assert.deepEqual(
    lastScores(snapshot).map((p) => p.team),
    [game.home.teamName, game.away.teamName],
  );
  assert.deepEqual(lastScores({ ...snapshot, score: { home: 49, away: 48 } }), []);
  assert.deepEqual(lastScores({ ...snapshot, status: 'FINAL' }), []);
  plays[1].home = 49;
  assert.deepEqual(lastScores(snapshot), []);
});
test('published manual supplement never replaces official totals or adjudication', () => {
  const report = { title: '赛后记录', body: '补录', homeScore: 80, awayScore: 72 };
  const manual = { ...game, status: 'SCHEDULED', score: null, solo: { mode: 'MANUAL', report } };
  assert.equal(gameReport(manual)?.manualScore, '80 : 72');
  assert.equal(manual.score, null);
  assert.equal(gameReport({ ...manual, score: game.score }), undefined);
  assert.equal(gameReport({ ...manual, status: 'LIVE' }), undefined);
  assert.equal(gameReport({ ...manual, adjudication: { kind: 'FORFEIT' } }), undefined);
  const cancelled = normalize({ ...game, status: 'CANCELLED' }, eventId);
  assert.equal(cancelled.score, null);
  assert.equal(cancelled.clock, null);
});
test('only the scoped single-game read opts into public plays', async () => {
  const paths: string[] = [];
  const api = createApi((async (path: string) => {
    paths.push(path);
    return { data: game, meta: {} };
  }) as RequestPublic);
  await api.match(eventId, matchId);
  assert.deepEqual(paths, ['events/' + eventId + '/matches/' + matchId + '?solo=1']);
});
