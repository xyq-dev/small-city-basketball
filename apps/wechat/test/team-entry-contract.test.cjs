const { test } = require('node:test');
const assert = require('node:assert/strict');
const api = require('../utils/api');
const ui = require('../utils/ui');
const id = '77777777-7777-4777-8777-777777777777';
test('club operations only accept the intended method and path, never URL invite tokens', () => {
  for (const path of [
    '/v1/clubs',
    '/v1/club-invitations/qrcode',
    '/v1/club-invitations/apply',
    '/v1/club-invitations/resolve',
    '/v1/clubs/' + id + '/invite',
    '/v1/clubs/' + id + '/settings',
    '/v1/clubs/' + id + '/link',
    '/v1/clubs/' + id + '/members/' + id + '/remove',
    '/v1/club-applications/' + id + '/review',
    '/v1/club-applications/' + id + '/withdraw',
  ]) {
    assert.ok(api.pathAllowed(path, 'POST'), path);
    assert.ok(!api.pathAllowed(path, 'GET'));
    assert.ok(!api.pathAllowed(path + '?token=fixture', 'POST'));
  }
  for (const path of ['/v1/me/display-profile', '/v1/me/clubs', '/v1/clubs/' + id]) {
    assert.ok(api.pathAllowed(path, 'GET'));
    assert.ok(!api.pathAllowed(path, 'DELETE'));
  }
  assert.ok(!api.pathAllowed('/v1/clubs/bad', 'GET'));
  assert.ok(api.pathAllowed('/v1/me/display-profile', 'POST'));
});
test('login returns to the requested team without persisting an invite in returnTo', () => {
  for (const path of [
    '/pages/club/join',
    '/pages/club/form',
    '/pages/club/detail?id=' + id,
    '/pages/display-profile/index',
  ])
    assert.equal(ui.safeReturn(path), path);
  for (const path of [
    '/pages/club/join?scene=fixture',
    '/pages/club/detail?id=' + id + '&token=fixture',
    '/pages/club/form?id=bad',
    '/pages/club/unknown',
    '/pages/display-profile/index?user=other',
  ])
    assert.equal(ui.safeReturn(path), '');
});
