const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');

const root = path.resolve(__dirname, '..');
const eventId = 'e'.repeat(43);
const matchId = 'm'.repeat(43);
const tap = (dataset) => ({ currentTarget: { dataset } });

function setup(name) {
  const wx = createWx();
  const { page } = loadPage({ root, route: `pages/${name}/index`, wx });
  return { wx, page };
}

test('V4 homepage score and schedule actions link only to actual public identifiers', () => {
  const { wx, page } = setup('home');
  const lastURL = () => wx.calls.filter((call) => call.type === 'navigateTo').at(-1).url;
  page.openScores();
  assert.equal(lastURL(), '/pages/watch/index?mode=live');
  page.openUpcoming();
  assert.equal(lastURL(), '/pages/watch/index');
  page.setData({
    publicEvents: [{ publicEventId: eventId }],
    featuredMatch: { eventId, publicMatchId: matchId },
  });
  page.openScores();
  assert.equal(lastURL(), `/pages/match/index?event=${eventId}&match=${matchId}`);
  page.openUpcoming();
  assert.equal(lastURL(), `/pages/event/index?event=${eventId}&tab=schedule`);
  page.openUpcomingMatch(tap({ match: matchId }));
  assert.equal(lastURL(), `/pages/match/index?event=${eventId}&match=${matchId}`);
  page.uiPreview = true;
  const previousCalls = wx.calls.length;
  page.openScores();
  page.openUpcoming();
  page.openUpcomingMatch(tap({ match: matchId }));
  assert.equal(wx.calls.length, previousCalls);
});

test('live pickers use the selected event and its real groups, with index 0 for all groups', async () => {
  const events = [{ publicEventId: eventId }, { publicEventId: 'b'.repeat(43) }];
  const { page } = loadPage({
    root,
    route: 'pages/watch/index',
    wx: createWx(),
    modules: {
      '../../utils/api': {
        getClient: () => ({}),
        publicTime: require('../utils/api').publicTime,
        allSchedule: (_, id) =>
          (id === eventId ? ['H', 'A'] : ['B']).map((groupKey) => ({
            publicMatchId: groupKey.repeat(43),
            groupKey,
            status: 'LIVE',
          })),
      },
    },
  });
  const pick = (value) => ({ detail: { value } });
  page.setData({ 'dir.items': events });
  await page.switchLiveEvent(pick(1));
  assert.equal(page.data.liveBoard.loaded, false);
  page.onLoad({ mode: 'live' });
  await page.loadLiveBoard([events[0]]);
  assert.deepEqual(page.data.liveBoard.groupOptions, ['全部小组', 'A 组', 'H 组']);
  await page.selectLiveGroup(pick('2'));
  assert.equal(page.data.liveBoard.activeGroup, 'H');
  assert.equal(page.data.liveBoard.current[0].publicMatchId, 'H'.repeat(43));
  for (const invalid of [3, -1, '1.5', '', '  ', null, 'not-an-index']) {
    await page.selectLiveGroup(pick(invalid));
    assert.equal(page.data.liveBoard.groupIndex, 2);
  }
  await page.selectLiveGroup(pick('0'));
  assert.equal(page.data.liveBoard.current.length, 2);
  await page.selectLiveGroup(pick(1));
  await page.switchLiveEvent(pick('1'));
  assert.equal(page.data.liveBoard.eventIndex, 1);
  assert.equal(page.data.liveBoard.eventId, events[1].publicEventId);
  assert.equal(page.data.liveBoard.activeGroup, '');
  assert.deepEqual(page.data.liveBoard.groupOptions, ['全部小组', 'B 组']);
  for (const invalid of [2, -1, '1.5', '', '  ', null, 'not-an-index']) {
    await page.switchLiveEvent(pick(invalid));
    assert.equal(page.data.liveBoard.eventIndex, 1);
  }
});
