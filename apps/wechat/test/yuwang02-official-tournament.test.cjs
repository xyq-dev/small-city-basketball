const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../utils/api');

const orgId = '00000000-0000-4000-8000-000000000001';
const eventId = '00000000-0000-4000-8000-000000000002';
const entryId = '00000000-0000-4000-8000-000000000003';
const base = `/v1/orgs/${orgId}/events/${eventId}/organizer`;

test('YUWANG02 WeChat API allowlist admits new organizer workbench endpoints with strict method checks', () => {
  assert.equal(api.pathAllowed(base + '/freeze-readiness', 'GET'), true);
  assert.equal(api.pathAllowed(base + '/freeze-readiness', 'POST'), false);
  assert.equal(api.pathAllowed(base + '/playin-slots', 'GET'), true);
  assert.equal(api.pathAllowed(base + '/playin-slots', 'PUT'), true);
  assert.equal(api.pathAllowed(base + '/playin-slots/resolve', 'POST'), true);
  assert.equal(api.pathAllowed(base + '/playin-slots/resolve', 'GET'), false);
  assert.equal(api.pathAllowed(base + '/rosters/preview', 'POST'), true);
  assert.equal(api.pathAllowed(base + '/rosters/commit', 'POST'), true);
  assert.equal(api.pathAllowed(base + '/entries/batch-review', 'POST'), true);
  assert.equal(api.pathAllowed(base + `/entries/${entryId}/roster`, 'PUT'), true);
  assert.equal(api.pathAllowed(base + `/entries/${entryId}/roster`, 'DELETE'), false);
});
