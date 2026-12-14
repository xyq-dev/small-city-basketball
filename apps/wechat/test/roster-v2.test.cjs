const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../utils/api');

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('season roster routes are explicit and do not accept a token in the query', () => {
  const org = '/v1/orgs/' + id(1);
  const event = org + '/teams/' + id(2) + '/events/' + id(3);
  const allowed = [
    [org + '/events/' + id(3) + '/roster-rule', 'POST'],
    [event + '/roster', 'GET'],
    [event + '/roster-invites', 'POST'],
    [event + '/roster-invites/' + id(4) + '/revoke', 'POST'],
    [event + '/roster-sheet', 'POST'],
    [event + '/roster-sheet/lock', 'POST'],
    [event + '/roster-album', 'POST'],
    ['/v1/roster-invites/resolve', 'POST'],
    ['/v1/roster-applications', 'POST'],
    ['/v1/me/roster-profile', 'POST'],
    ['/v1/me/roster-entries/' + id(5) + '/avatar', 'POST'],
    ['/v1/roster-exports/download', 'POST'],
  ];
  for (const [route, method] of allowed) {
    assert.equal(api.pathAllowed(route, method), true, route);
    assert.equal(api.pathAllowed(route + '?token=secret', method), false, route);
  }
  assert.equal(api.pathAllowed('/v1/team-joins', 'POST'), true);
});

test('the four main pages keep a score action without a fake live control', () => {
  const home = fs.readFileSync(path.join(__dirname, '../pages/home/index.wxml'), 'utf8');
  const watch = fs.readFileSync(path.join(__dirname, '../pages/watch/index.wxml'), 'utf8');
  assert.match(home, /看比分/);
  assert.match(home, /让热爱，有主场/);
  assert.match(home, /搜索赛事、球队、球场/);
  assert.match(watch, /查看赛程与现场比分/);
  assert.match(watch, /看比分/);
  assert.doesNotMatch(home, /看直播/);
});

test('roster pages exist for the workbench, application, profile, album and review', () => {
  for (const page of ['workbench', 'apply', 'profile', 'album', 'review']) {
    for (const ext of ['js', 'json', 'wxml', 'wxss']) {
      assert.equal(
        fs.existsSync(path.join(__dirname, '../pages/roster-' + page, 'index.' + ext)),
        true,
        page + ' ' + ext,
      );
    }
  }
  const teams = fs.readFileSync(path.join(__dirname, '../pages/teams/index.wxml'), 'utf8');
  assert.match(teams, /本届工作台/);
});
