const { test } = require('node:test');
const assert = require('node:assert/strict');
const api = require('../utils/api');

const id = '00000000-0000-4000-8000-123456789000';
test('ROSTER03 本人档案、名单管理与含证件号的导出仅接受明确的方法与无查询路径', () => {
  const base = '/v1/orgs/' + id + '/teams/' + id + '/events/' + id;
  for (const [path, methods] of [
    ['/v1/me/roster-personal', ['GET']],
    ['/v1/me/roster-personal/card', ['GET', 'POST']],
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

test('ROSTER04 登录回跳仅带一个球队或赛事申请标识', () => {
  const ui = require('../utils/ui');
  const page = ui.routes['roster-profile'];
  for (const key of ['clubId', 'applicationId']) {
    const path = page + '?' + key + '=' + id;
    assert.equal(ui.safeReturn(path), path);
    assert.equal(ui.safeReturn(path + '&userId=' + id), '');
  }
  assert.equal(ui.safeReturn(page + '?identityNumber=anything'), '');
});
