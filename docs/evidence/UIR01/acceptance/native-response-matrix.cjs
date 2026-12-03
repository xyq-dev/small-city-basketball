const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');
const file = path.resolve(__dirname, '../../../../apps/wechat/test/x12-local-services.test.cjs');
const source = fs.readFileSync(file, 'utf8');
const fixture = new Module(file, module);
fixture.filename = file;
fixture.paths = Module._nodeModulePaths(path.dirname(file));
fixture._compile(
  source.slice(0, source.indexOf('\ntest(')) +
    '\nmodule.exports={harness,envelope,booking,tap,ticks,U,V,B};',
  file,
);
const { harness, envelope, booking, tap, ticks, U, V, B } = fixture.exports;
const prepare = async (h) => {
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.startCancel();
  h.page.cancelInput(tap({}, '临时安排变化需要取消'));
  h.page.cancelConsent(tap({}, ['cancel']));
};
const post = (h) => h.calls.filter((c) => c.method === 'POST');

(async () => {
  const scenarios = [
    ['missing result fields', () => envelope({}), true],
    [
      'invalid resource UUID',
      () => envelope({ resourceType: 'BOOKING', resourceId: 'not-a-uuid', version: 2 }),
      true,
    ],
    [
      'invalid version',
      () => envelope({ resourceType: 'BOOKING', resourceId: B, version: 0 }),
      true,
    ],
    [
      'unexpected response field',
      () => envelope({ resourceType: 'BOOKING', resourceId: B, version: 2, unrecognized: true }),
      true,
    ],
    [
      'HTTP408',
      () => {
        throw { status: 408, message: 'timeout' };
      },
      true,
    ],
    [
      'HTTP503',
      () => {
        throw { status: 503, message: 'unavailable' };
      },
      true,
    ],
    [
      'HTTP403',
      () => {
        throw { status: 403, message: 'denied' };
      },
      false,
    ],
    [
      'HTTP409',
      () => {
        throw { status: 409, message: 'stale' };
      },
      false,
    ],
  ];
  const results = [];
  for (const [name, response, uncertain] of scenarios) {
    let sent = false;
    const h = harness('local-bookings', {
      request: ({ url }) => {
        if (url.endsWith('/commands')) {
          sent = true;
          return response();
        }
        if (url.includes('/receipts/'))
          return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
        return envelope({
          items: [booking(sent && uncertain ? { status: 'CANCELLED', version: 2 } : {})],
          limit: 200,
        });
      },
    });
    await prepare(h);
    await h.page.command(tap({ type: 'CANCEL' }));
    const pending = !!h.page.data.pending;
    const commandId = post(h)[0]?.body.commandId;
    let resolved = false;
    if (pending) {
      await h.page.command(tap({ type: 'CANCEL' }));
      assert.equal(post(h).length, 1);
      assert.equal(h.page.data.pending.body.commandId, commandId);
      await h.page.recover();
      assert.equal(post(h).length, 1);
      assert.equal(h.page.data.pending, null);
      assert.equal(h.page.data.selected.status, 'CANCELLED');
      resolved = true;
    }
    results.push({
      name,
      expectedPending: uncertain,
      actualPending: pending,
      pass: pending === uncertain,
      resolved,
    });
  }
  console.log(
    JSON.stringify(
      { cases: results.length, passed: results.filter((r) => r.pass).length, results },
      null,
      2,
    ),
  );
  if (results.some((r) => !r.pass)) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
