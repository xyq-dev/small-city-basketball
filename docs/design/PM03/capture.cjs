// Synthetic PM03 reference values using the native market model.
const model = require('../../../apps/wechat/pages/market/model.js');
const id = (v) => '12000000-0000-4000-8000-' + String(v).padStart(12, '0');
const source = [
  ['林星远', 'SG', 183, 30000, 18.6, 12],
  ['陈泽宇', 'C', 196, 25000, 14.2, 9],
  ['许向阳', 'SF', 188, 28000, 16.8, 15],
  ['梁子谦', 'PG', 176, 20000, 9.3, 8],
  ['郑明浩', 'PF', 191, 26000, null, 0],
  ['吴宇川', 'C', 198, 35000, 17.3, 6],
];
const players = source.map(([displayName, position, heightCm, priceFen], i) => ({
  displayName,
  position,
  heightCm,
  priceFen,
  id: id(i),
  userId: id(i + 10),
  version: 1,
  status: 'APPROVED',
  city: '高州',
  travelFen: 0,
  accommodationFen: 0,
  availability: [],
}));
const index = new Map(source.map((p, i) => [id(i), { pointsPerGame: p[4], completed: p[5] }]));
const filters = { ...model.filters(), city: '高州' };
const market = model.present(
  { players, index, pairs: [], bps: 1000, viewer: id(90) },
  filters,
  [id(0), id(1)],
  0,
  '',
  15,
);
const directory = {
  route: 'pages/market/index',
  data: { loading: false, feeRate: '10%', filters, ...market },
};
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { buildPreview } = require('../../../apps/wechat/test/helpers/native-preview.cjs');
const { loadPage } = require('../../../apps/wechat/test/helpers/native-page.cjs');
const desk = require('../../../apps/wechat/pages/player-center/desk');
const root = path.resolve(__dirname, '../../../apps/wechat');
const route = 'pages/player-center/index';
const profile = {
  ...players[0],
  displayName: '林一航',
  bio: '',
  availability: [{ startAt: '2026-12-27T10:00:00Z', endAt: '2026-12-27T14:00:00Z' }],
};
const { page } = loadPage({ root, route });
page._profile = profile;
page._feeBps = 1000;
page.setData({
  authorized: true,
  profile: {
    ...page.decorateProfile(profile),
    nextSlot: desk.range(profile.availability[0].startAt, profile.availability[0].endAt),
  },
  feeText: '10%',
  summary: { acceptedCount: 2, service: '¥580.00', disputedCount: 0, appearances: [] },
  invited: [
    {
      id: id(21),
      teamName: '石鼓镇黄坡队',
      venue: '石鼓文化体育中心',
      price: '¥280.00',
      amount: '280.00',
      when: '12月27日　19:30 – 21:30',
      canBid: true,
      canAgree: true,
      purpose: '自由约球',
    },
    {
      id: id(22),
      teamName: '金塘飞鹰队',
      venue: '金塘镇篮球场',
      price: '¥300.00',
      amount: '300.00',
      when: '12月29日　19:30 – 21:30',
      canBid: true,
      canAgree: true,
      purpose: '自由约球',
    },
  ],
});
const center = { route, data: { ...page.data } };
page.counter({ currentTarget: { dataset: { id: id(21) } } });
const counter = { route, data: { ...page.data } };
page.edit({ currentTarget: { dataset: { section: 'FEES' } } });
const pricing = {
  route,
  data: { ...page.data, ...desk.schedule(page.data.form.availability, '2026-12-27') },
};
const account = {
  route: 'pages/account/index',
  data: { user: { id: id(10), displayName: '林一航' }, loading: false, busy: false },
};
async function offers() {
  const route = 'pages/market-board/index',
    viewerUserId = id(90);
  const client = {
    viewerId: () => viewerUserId,
    sessionRevision: () => 1,
    onSessionChange: () => () => {},
    async request(url) {
      if (url === '/v1/auth/session')
        return { data: { user: { id: viewerUserId }, organizations: [], teamContexts: [] } };
      assert.equal(url, '/v1/player-bookings/market');
      return { data: { viewerUserId, deals: [], settingsVersion: 1, feeBps: 1000 } };
    },
  };
  const { page } = loadPage({
    root,
    route,
    modules: {
      [path.join(root, 'utils/api.js')]: { uuid: (v) => v, getClient: () => client },
      [path.join(root, 'utils/booking.js')]: {
        workspace: async () => ({
          viewerUserId,
          players,
          teams: [{ name: '石鼓镇黄坡队', id: id(37), orgId: id(39) }],
          settings: { version: 1, feeBps: 1000 },
        }),
      },
    },
  });
  page.onLoad({ tab: 'offer', ids: [id(0), id(1)].join(',') });
  await page.onShow();
  page.change({
    currentTarget: { dataset: { field: 'value', index: 0 } },
    detail: { value: '280.00' },
  });
  assert.equal(page.data.estimate.totalFen, 58300);
  page.setData({ 'form.day': '2026-12-27' });
  return { route, data: page.data };
}
async function capture() {
  const dir = path.resolve(process.argv[2] || path.join(__dirname, 'native'));
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
    args: ['--no-sandbox'],
  });
  try {
    const offer = await offers();
    for (const width of [390, 320, 430]) {
      const height = 844;
      const tab = await browser.newPage({ viewport: { width, height } });
      for (const [name, fixture] of Object.entries({
        center,
        pricing,
        directory,
        account,
        counter,
        offer,
      })) {
        const result = buildPreview({ root, ...fixture, width, height });
        await tab.setContent(result.phone);
        await tab.evaluate(() => document.fonts.ready);
        const layout = await tab.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          smallInputs: Array.from(
            document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]),textarea'),
          )
            .filter((b) => b.offsetWidth && parseFloat(getComputedStyle(b).fontSize) < 16)
            .map((b) => b.className),
          outside: Array.from(document.querySelectorAll('button,input,.pc-court'))
            .filter((b) => {
              const r = b.getBoundingClientRect();
              return r.width && (r.left < -1 || r.right > innerWidth + 1);
            })
            .map((b) => b.className),
        }));
        assert.deepEqual(
          layout,
          { overflow: 0, smallInputs: [], outside: [] },
          name + ' ' + width + ' ' + JSON.stringify(layout),
        );
        await tab.screenshot({
          type: 'jpeg',
          quality: 90,
          path: path.join(dir, name + '-' + width + '.jpg'),
        });
      }
      await tab.close();
    }
  } finally {
    await browser.close();
  }
}
capture().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
