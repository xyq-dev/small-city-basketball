// Local screenshot helper for LIVEUI02. Not a WeChat runtime.
const fs = require('node:fs');
const path = require('node:path');
const { createWx, loadPage } = require('../../apps/wechat/test/helpers/native-page.cjs');
const { buildPreview } = require('../../apps/wechat/test/helpers/native-preview.cjs');

const root = path.resolve(__dirname, '../../apps/wechat');
const outDir = path.resolve(__dirname, 'liveui02-evidence');
const route = 'pages/live-studio/index';

function workspace(desired, extra = {}) {
  const channels = [
    {
      platform: 'WECHAT_CHANNELS',
      id: 'video',
      label: '小城市篮球',
      verifiedUntil: '2099-12-31T00:00:00Z',
    },
    {
      platform: 'DOUYIN',
      id: 'douyin',
      label: '小城市篮球赛事',
      verifiedUntil: extra.douyinExpired ? '2000-01-01T00:00:00Z' : '2099-12-31T00:00:00Z',
    },
  ];
  const session = desired
    ? {
        id: 'current',
        desired,
        version: 3,
        approved: true,
        maximumSeconds: 7200,
        budgetFen: 3000,
        sourceEpoch: 1,
        leaseOwned: desired === 'RUNNING',
        observed: extra.observed || (desired === 'RUNNING' ? 'LIVE' : 'IDLE'),
        startedAt: desired === 'RUNNING' ? '2026-12-21T12:00:00+08:00' : null,
        recordEnabled: false,
        recordingApproved: false,
        targets: channels.map((c, i) => ({
          channelId: c.id,
          platform: c.platform,
          label: c.label,
          epoch: 1,
          platformState: extra.verified ? 'MANUALLY_VERIFIED' : 'UNKNOWN',
          publicAccountName: c.label,
          verifiedAt: extra.verified ? '2026-12-21T12:04:00+08:00' : null,
          state:
            extra.douyinStopped && i === 1
              ? 'STOPPED'
              : desired === 'RUNNING'
                ? 'CONNECTED'
                : 'IDLE',
        })),
      }
    : null;
  return {
    match: {
      eventName: '第三届渔网杯 · A组',
      homeTeamName: extra.longName ? '石鼓镇青锋篮球俱乐部一队' : '黄坡队',
      awayTeamName: extra.longName ? '云麓文化体育中心青年联队' : '青锋队',
      courtName: '云麓文化体育中心',
      startsAt: '2026-12-21T19:30:00+08:00',
      status: 'SCHEDULED',
    },
    channels,
    sessions: session ? [session] : [],
    capabilities: { providerReady: true, canManage: true, canExecute: true, blockers: [] },
  };
}

function pageFor(desired, extra = {}) {
  const wx = createWx();
  wx.createLivePusherContext = () => ({
    start() {},
    stop() {},
    startPreview() {},
    stopPreview() {},
  });
  const h = loadPage({
    root,
    route,
    wx,
    modules: {
      [path.join(root, 'utils/api.js')]: {
        getClient: () => ({
          viewerId: () => 'actor',
          sessionRevision: () => 1,
          hasSession: () => true,
        }),
        uuid: (v) => v,
        matchStatus: () => '待开赛',
        localTime: () => '今晚 19:30',
      },
    },
  });
  h.page._alive = true;
  h.page._visible = true;
  h.page.org = 'org';
  h.page.match = 'match';
  const data = workspace(desired, extra);
  h.page.apply(data);
  h.page.onReady();
  if (!desired) h.page.selectChannels({ detail: { value: ['video', 'douyin'] } });
  if (extra.check) {
    h.page.openCheck();
    h.page.setData({ notice: '', cameraAuth: true, micAuth: true });
    h.page.refreshStudio();
  }
  if (extra.score) {
    h.page.setData({
      score: {
        ready: true,
        overlay: true,
        label: '记分台同步',
        homeName: data.match.homeTeamName,
        awayName: data.match.awayTeamName,
        homeScore: '58',
        awayScore: '54',
        periodLabel: '第3节',
        clockLabel: '6:42',
      },
      elapsed: '00:36:18',
      networkText: '3.80 Mbps · 30 fps',
      capturing: true,
      cameraAuth: true,
      micAuth: true,
    });
  }
  if (extra.landscape) h.page.setData({ landscape: true });
  if (extra.previewing) h.page.setData({ previewing: true, cameraAuth: true, micAuth: true });
  h.page.refreshStudio();
  return h.page.data;
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const shots = [
    ['01-apply-390', pageFor(null), 390, 844],
    ['01-apply-320', pageFor(null, { longName: true }), 320, 844],
    ['01-apply-430', pageFor(null, { longName: true }), 430, 844],
    ['02-prepare-390', pageFor('DRAFT', { previewing: true }), 390, 844],
    ['03-monitor-390', pageFor('RUNNING', { score: true }), 390, 844],
    [
      '04-land-verified',
      pageFor('RUNNING', { score: true, verified: true, landscape: true }),
      844,
      390,
    ],
    [
      '05-land-douyin-stop',
      pageFor('RUNNING', {
        score: true,
        verified: true,
        douyinStopped: true,
        landscape: true,
        observed: 'PARTIAL',
      }),
      844,
      390,
    ],
    ['06-check-390', pageFor(null, { check: true, douyinExpired: true }), 390, 844],
  ];
  for (const [name, data, width, height] of shots) {
    const preview = buildPreview({
      root,
      route,
      data,
      width,
      height: Math.max(height, 400),
    });
    const htmlPath = path.join(outDir, name + '.html');
    fs.writeFileSync(htmlPath, preview.phone);
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(preview.phone, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(outDir, name + '.png'), fullPage: false });
    await page.close();
  }
  await browser.close();
  process.stdout.write(outDir + '\n');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
