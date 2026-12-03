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
  const wrong = '30000000-0000-4000-8000-000000000099';
  const output = [];
  for (const mode of ['write', 'receipt']) {
    const h = harness('local-bookings', {
      request: ({ url }) => {
        if (url.endsWith('/commands')) {
          if (mode === 'receipt') throw { status: 408, message: 'timeout' };
          return envelope({ resourceType: 'BOOKING', resourceId: wrong, version: 2 });
        }
        if (url.includes('/receipts/'))
          return envelope({ resourceType: 'BOOKING', resourceId: wrong, version: 2 });
        return envelope({ items: [booking()], limit: 200 });
      },
    });
    await prepare(h);
    await h.page.command(tap({ type: 'CANCEL' }));
    const id = post(h)[0].body.commandId;
    if (mode === 'receipt') await h.page.recover();
    const after = {
      mode,
      pending: h.page.data.pending,
      message: h.page.data.message,
      error: h.page.data.error,
      selectedId: h.page.data.selected?.id,
      selectedStatus: h.page.data.selected?.status,
    };
    h.page.select(tap({ id: B }));
    h.page.startCancel();
    h.page.cancelInput(tap({}, '再次核对取消预约'));
    h.page.cancelConsent(tap({}, ['cancel']));
    await h.page.command(tap({ type: 'CANCEL' }));
    assert.ok(h.page.data.pending);
    assert.equal(post(h).length, 1);
    assert.equal(h.page.data.pending.body.commandId, id);
    output.push({
      ...after,
      postCount: post(h).length,
      originalId: id,
      lastId: post(h).at(-1).body.commandId,
    });
  }
  console.log(JSON.stringify(output, null, 2));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
