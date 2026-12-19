const { test } = require('node:test');
const assert = require('node:assert/strict');
const api = require('../utils/api');

const id = '00000000-0000-4000-8000-123456789000';
test('ROSTER03 本人档案、名单管理与含证件号的导出仅接受明确的方法与无查询路径', () => {
  const base = '/v1/orgs/' + id + '/teams/' + id + '/events/' + id;
  for (const [path, methods] of [
    ['/v1/me/roster-personal', ['GET']],
    ['/v1/me/roster-personal/forget', ['POST']],
    ['/v1/me/roster-applications/' + id + '/personal', ['GET', 'POST']],
    [base + '/roster-entries/' + id + '/return', ['POST']],
    [base + '/roster-applications/' + id + '/withdraw', ['POST']],
    [base + '/roster-candidates', ['POST']],
    [base + '/roster-words', ['POST']],
  ]) {
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
      assert.equal(api.pathAllowed(path, method), methods.includes(method), method + ' ' + path);
      assert.equal(api.pathAllowed(path + '?token=untrusted', method), false);
      assert.equal(api.pathAllowed(path + '/raw', method), false);
    }
  }
  assert.equal(api.pathAllowed('/v1/me/roster-applications/invalid/personal', 'POST'), false);
});
