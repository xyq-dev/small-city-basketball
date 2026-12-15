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

test('live section selection is confined to live mode and the three real sections', () => {
  const { wx, page } = setup('watch');
  const scrolls = [];
  wx.pageScrollTo = (options) => scrolls.push(options.selector);
  page.scrollLiveSection(tap({ section: 'replays' }));
  assert.equal(page.data.liveSection, 'current');
  assert.deepEqual(scrolls, []);
  page.setData({ liveOnly: true });
  for (const section of ['preview', 'replays', 'current']) {
    page.scrollLiveSection(tap({ section }));
    assert.equal(page.data.liveSection, section);
    assert.equal(scrolls.at(-1), '#watch-live-' + section);
  }
  page.scrollLiveSection(tap({ section: 'invalid' }));
  assert.equal(scrolls.length, 3);
  assert.equal(page.data.liveSection, 'current');
});
