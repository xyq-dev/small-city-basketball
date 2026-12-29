const { test } = require('node:test');
const assert = require('node:assert/strict');
const board = require('../pages/fixtures/board');
const id = 'A'.repeat(43),
  other = 'B'.repeat(43);
const A = { teamKey: 'a'.repeat(22), teamName: '同名队' },
  B = { teamKey: 'b'.repeat(22), teamName: '同名队' };
const event = { publicEventId: id, format: 'GROUP_KNOCKOUT' };
const match = {
  publicMatchId: 'c'.repeat(43),
  home: A,
  away: B,
  status: 'SCHEDULED',
  startsAt: '2027-01-01T16:10:00Z',
  groupKey: 'A',
  courtName: '场地1',
};
const extra = { publicEventId: id, groups: [{ groupKey: 'A', label: 'A组', rows: [A, B] }] };
const fake = () => {
  const m = new Map();
  return { getStorageSync: (k) => m.get(k), setStorageSync: (k, v) => m.set(k, v) };
};
test('WATCHWX01 team preferences are local, per-publication and use keys even with duplicate labels', () => {
  const b = board.project(id, event, [match], extra),
    storage = fake();
  board.change(b, A.teamKey, true, storage);
  board.change(b, A.teamKey, true, storage);
  board.change(b, B.teamKey, true, storage);
  assert.deepEqual(board.read(id, storage), [B.teamKey, A.teamKey]);
  assert.deepEqual(board.read(other, storage), []);
  assert.throws(() => board.change(b, 'Z'.repeat(22), true, storage));
  board.change(b, A.teamKey, false, storage);
  assert.deepEqual(board.read(id, storage), [B.teamKey]);
  assert.throws(() =>
    board.change(b, A.teamKey, true, {
      ...storage,
      setStorageSync() {
        throw Error('full');
      },
    }),
  );
});
test('WATCHWX01 requires same event standings, bracket, match and resolved identities', () => {
  for (const bad of [
    { ...extra, publicEventId: other },
    { ...extra, bracket: { publicEventId: other } },
  ])
    assert.throws(() => board.project(id, event, [match], bad));
  for (const bad of [
    { ...match, publicEventId: other },
    { ...match, home: B },
    { ...match, groupKey: 'B' },
    { ...match, away: { teamKey: '?', teamName: '无效' } },
  ])
    assert.throws(() => board.project(id, event, [bad], extra));
  assert.throws(() => board.project(id, event, [match, match], extra));
});
test('WATCHWX01 live pagination retains later knockout rematch outside group and uses local China time', async () => {
  const rematch = {
    ...match,
    groupKey: undefined,
    publicMatchId: other,
    startsAt: '2027-01-03T12:00:00Z',
  };
  const data = {
    ...extra,
    bracket: {
      publicEventId: id,
      rounds: [{ label: '决赛', slots: [{ kind: 'CHAMPIONSHIP', publicMatchId: other }] }],
    },
  };
  const b = await board.load(
    {
      requestPublic: async (p) => ({ data: p.endsWith('groups') ? data : event }),
      request(p, method, body, anon) {
        assert.equal(anon, true);
        assert.equal(method, 'GET');
        assert.ok(p.includes('/' + id + '/schedule?limit=50&view=live'));
        return p.endsWith('cursor=next')
          ? { data: [rematch], meta: { nextCursor: null } }
          : { data: [match], meta: { nextCursor: 'next' } };
      },
    },
    id,
  );
  assert.equal(b.games[0].date, '2027-01-02');
  assert.equal(b.games[0].time, '00:10');
  assert.equal(
    board.filter(b.games, { team: B.teamKey, group: 'A组', date: '2027-01-02', stage: '小组赛' })
      .length,
    1,
  );
  assert.equal(board.filter(b.games, { team: A.teamKey, group: 'A组', stage: '决赛' }).length, 0);
  assert.equal(board.overview(b.games).rounds[0].label, '决赛');
});
test('WATCHWX01 simultaneous slots and administrative results stay distinct; no invented scores', () => {
  const row = {
    ...match,
    courtName: '二场',
    publicMatchId: other,
    score: { home: 3, away: 0 },
    adjudication: { kind: 'CANCELLED' },
  };
  const b = board.project(id, event, [match, row], extra),
    v = board.overview(b.games);
  assert.equal(v.times.length, 0);
  assert.equal(v.days[0].items.length, 2);
  const game = b.games.find((g) => g.key === other);
  assert.equal(game.score, null);
  assert.equal(game.future, false);
  const single = board.overview([game]);
  assert.equal(single.days[0].cells[0].game.key, other);
});
