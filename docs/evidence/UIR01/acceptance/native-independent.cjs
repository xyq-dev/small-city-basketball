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
const out = [];
(async () => {
  {
    const h = harness('local-bookings', {
      request: () => envelope({ items: [booking()], limit: 200 }),
    });
    await prepare(h);
    h.wx.setStorageSync = () => {
      throw Error('storage full');
    };
    await h.page.command(tap({ type: 'CANCEL' }));
    assert.equal(post(h).length, 0);
    assert.match(h.page.data.error, /无法保存/);
    out.push('storage failure prevents POST');
  }
  {
    let n = 0;
    const h = harness('local-bookings', {
      request: ({ url }) => {
        if (url.endsWith('/commands')) {
          n++;
          if (n === 1) throw { status: 503, message: 'upstream lost' };
          return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
        }
        if (url.includes('/receipts/')) throw { status: 404, message: 'absent' };
        return envelope({
          items: [booking(n === 2 ? { version: 2, status: 'CANCELLED' } : {})],
          limit: 200,
        });
      },
    });
    await prepare(h);
    await h.page.command(tap({ type: 'CANCEL' }));
    const original = JSON.parse(JSON.stringify(h.page.data.pending));
    await h.page.recover();
    assert.equal(h.page.data.pending.body.commandId, original.body.commandId);
    assert.equal(post(h).length, 1);
    await h.page.retry();
    assert.equal(post(h).length, 2);
    assert.deepEqual(
      JSON.parse(JSON.stringify(post(h)[1].body)),
      JSON.parse(JSON.stringify(post(h)[0].body)),
    );
    assert.equal(h.page.data.selected.status, 'CANCELLED');
    out.push('404 receipt preserves exact original command and body on explicit retry');
  }
  for (const change of ['hide', 'selection', 'edit']) {
    const B2 = '30000000-0000-4000-8000-000000000002';
    const h = harness('local-bookings', {
      request: () => envelope({ items: [booking(), booking({ id: B2 })], limit: 200 }),
    });
    await prepare(h);
    let answer;
    h.wx.showModal = (o) => {
      answer = o.success;
    };
    const inFlight = h.page.command(tap({ type: 'CANCEL' }));
    await ticks();
    assert.equal(typeof answer, 'function');
    if (change === 'hide') {
      h.page.onHide();
      h.page.onShow();
      await h.flush();
    } else if (change === 'selection') h.page.select(tap({ id: B2 }));
    else h.page.cancelInput(tap({}, '短'));
    answer({ confirm: true });
    await inFlight;
    assert.equal(post(h).length, 0);
    out.push('late confirmation invalidated by ' + change);
  }
  {
    let cancelled = false;
    const h = harness('local-bookings', {
      request: ({ url }) => {
        if (url.endsWith('/commands')) {
          cancelled = true;
          return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
        }
        if (cancelled) throw { status: 503, message: 'detail temporarily offline' };
        return envelope({ items: [booking()], limit: 200 });
      },
    });
    await prepare(h);
    await h.page.command(tap({ type: 'CANCEL' }));
    assert.equal(post(h).length, 1);
    assert.equal(h.page.data.pending, null);
    assert.equal(h.page.data.selected, null);
    assert.match(h.page.data.error, /offline/);
    assert.equal(h.page.data.cancelOpen, false);
    out.push(
      'confirmed cancellation followed by read error does not show stale booking or reopen action',
    );
  }
  {
    let resolveReceipt;
    const h = harness('local-bookings', {
      request: ({ url }) => {
        if (url.endsWith('/commands')) throw { status: 408, message: 'timeout' };
        if (url.includes('/receipts/'))
          return new Promise((r) => {
            resolveReceipt = r;
          });
        return envelope({ items: [booking()], limit: 200 });
      },
    });
    await prepare(h);
    await h.page.command(tap({ type: 'CANCEL' }));
    const original = JSON.parse(JSON.stringify(h.page.data.pending));
    const recover = h.page.recover();
    await ticks();
    h.switchUser(V);
    resolveReceipt(envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 }));
    await recover;
    const ls = h.requireLocal('utils/local-services.js');
    assert.equal(ls.readPending(h.wx, U).record.body.commandId, original.body.commandId);
    assert.equal(h.page.data.pending, null);
    assert.equal(h.page.data.message, '');
    assert.equal(h.page.data.selected, null);
    out.push(
      'receipt arriving after account switch cannot clear old actor record or show stale success',
    );
  }
  console.log(
    JSON.stringify(
      {
        source: 'current checkout; see ACCEPTANCE.md for reviewed source and limitations',
        passed: out.length,
        cases: out,
      },
      null,
      2,
    ),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
