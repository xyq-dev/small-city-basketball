const test = require('node:test');
const assert = require('node:assert/strict');
const { dockScroll } = require('../utils/dock-scroll');
test('dock updates once per crossing and accepts page or scroll-view events', () => {
  const changes = [];
  const p = {
    data: {},
    setData(v) {
      this.data = v;
      changes.push(v.dockCompact);
    },
  };
  for (const scrollTop of [0, 64, 65, 75, 62, 40, 21, NaN])
    dockScroll.call(p, { detail: { scrollTop } });
  for (const scrollTop of [20, 0, 30, 70]) dockScroll.call(p, { scrollTop });
  assert.deepEqual(changes, [true, false, true]);
});
