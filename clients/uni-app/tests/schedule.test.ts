import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendar, selectFixtures } from '../src/lib/schedule';
import { focus, dayOf, stage, timeOf, type Game, type Playin } from '../src/lib/model';
import { game, fixtures, teams } from './fixtures.mjs';

function draw(): Playin[] {
  return Array.from({ length: 8 }, (_, i) => ({
    slotCode: 'P' + (i + 1),
    officialOrder: 49 + i,
    homeSourceLabel: 'A组第2名',
    awaySourceLabel: 'B组第3名',
    startsAt: new Date(Date.UTC(2027, 1, 3 + i, 11)).toISOString(),
    courtName: '主场',
    publicMatchId: null,
    home: null,
    away: null,
    winner: null,
    status: 'WAITING_GROUPS',
  }));
}
test('48 matches and 8 provisional places stay distinct until publication, including a split read', () => {
  const matches: Game[] = Array.from({ length: 48 }, (_, i) => ({
    ...game,
    officialOrder: i + 1,
    publicMatchId: String(i).padStart(43, '0'),
    startsAt: new Date(Date.UTC(2027, 0, 1 + Math.floor(i / 2), 11)).toISOString(),
  }));
  const slots = draw();
  const full = calendar(matches, slots);
  assert.equal(full.length, 56);
  assert.equal(full[48].game, undefined);
  assert.equal(full[48].slot?.officialOrder, 49);
  assert.equal(selectFixtures(full, '', '待开赛', '附加赛', new Set()).length, 8);
  matches.push({ ...game, officialOrder: 49, startsAt: slots[0].startsAt });
  assert.equal(calendar(matches, slots).length, 56);
  slots[0].publicMatchId = game.publicMatchId;
  delete matches[48].officialOrder;
  const updated = calendar(matches, slots);
  assert.equal(updated.length, 56);
  assert.equal(selectFixtures(updated, '', '全部', '附加赛', new Set()).length, 8);
  assert.equal(
    selectFixtures(updated, '', '全部', '第49场', new Set())[0].game?.publicMatchId,
    game.publicMatchId,
  );
});
test('date, official time, team, following, game stage and status filters', () => {
  const double = ['11:30', '12:25'].map((time, i) => ({
    ...game,
    officialOrder: 15 + i,
    groupKey: 'A',
    publicMatchId: String(i).repeat(43),
    startsAt: '2027-01-10T' + time + ':00Z',
  }));
  const matches = calendar([...double].reverse());
  assert.deepEqual(matches.map(timeOf), ['19:30', '20:25']);
  assert.equal(stage(matches[0].game!), '第15场 · A组');
  for (const word of ['a组', teams[0].teamName, '主场'])
    assert.equal(selectFixtures(matches, '2027-01-10', '进行中', word, new Set()).length, 2);
  assert.equal(selectFixtures(matches, '2027-01-11', '进行中', '', new Set()).length, 0);
  assert.equal(
    selectFixtures(matches, '', '关注', '第16场', new Set([teams[0].teamKey]))[0].key,
    double[1].publicMatchId,
  );
  assert.equal(selectFixtures(matches, '', '关注', '', new Set()).length, 0);
  const rows = calendar(fixtures().rows);
  assert.equal(selectFixtures(rows, '', '已完赛', '', new Set()).length, 4);
  assert.equal(selectFixtures(rows, dayOf(game), '进行中', '', new Set()).length, 1);
});
test('waiting for a delayed tip-off keeps the current scheduled match in focus', () => {
  const first = { ...game, status: 'SCHEDULED', score: null };
  const second = { ...first, publicMatchId: 'B'.repeat(43), startsAt: first.endsAt };
  const pick = focus([first, second], Date.parse(first.startsAt) + 5000);
  assert.equal(pick.first, first);
  assert.equal(pick.next, second);
});
