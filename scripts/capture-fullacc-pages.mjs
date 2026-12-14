// Static WXML previews of the four dock pages at 320, 390 and 430 CSS pixels.
// These are not WeChat DevTools compiles and not device captures.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const { buildPreview } = require('../apps/wechat/test/helpers/native-preview.cjs');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wechat = path.join(root, 'apps/wechat');
const outDir = path.join(root, 'docs/evidence/FULLACC01');
const fixtureDir = path.join(root, 'tests/mini-program/fixtures');
const widths = [320, 390, 430];
const phoneHeight = 844;
const contentHeight = phoneHeight - 96 - 78;

function fixture(name) {
  return JSON.parse(fs.readFileSync(path.join(fixtureDir, name), 'utf8')).data;
}

const events = fixture('c18-watch-directory.json');
events.moreOpen = false;
events.directoryEmpty = false;
events.liveOnly = false;

const live = structuredClone(events);
live.liveOnly = true;
live.dir.group = 'LIVE';
live.liveBoard = {
  loaded: true,
  current: [
    {
      eventId: events.dir.items[0].publicEventId,
      publicMatchId: 'live-match',
      label: '高州队 VS 客队',
      startLabel: '19:30',
      scoreLabel: '68 : 61',
      status: 'LIVE',
    },
  ],
  preview: [
    {
      eventId: events.dir.items[0].publicEventId,
      publicMatchId: 'soon-match',
      label: '合成甲 VS 合成乙',
      startLabel: '21:00',
      scoreLabel: '',
      status: 'SCHEDULED',
    },
  ],
  replays: [
    {
      eventId: events.dir.items[0].publicEventId,
      publicMatchId: 'done-match',
      publicMediaId: 'replay-1',
      title: '合成回放',
      label: '合成丙 VS 合成丁',
    },
  ],
};

const pages = [
  {
    name: 'home',
    route: 'pages/home/index',
    data: {
      uiPreview: true,
      citySelection: {
        mode: 'CITY',
        label: '高州',
        source: 'Figma UI 预览',
        guide: false,
        warning: '',
      },
      publicEvents: [
        {
          publicEventId: 'figma-ui-preview',
          name: '城市篮球邀请赛',
          displayCity: '广东 · 高州',
          venueName: '高州',
          dateLabel: '11.08—11.22',
          statusLabel: '报名中',
        },
      ],
      publicLoading: false,
      publicLoaded: true,
      publicError: '',
      featuredMatch: {
        statusLabel: '进行中',
        home: { teamName: '高州队' },
        away: { teamName: '客队' },
        score: { home: 68, away: 61 },
        startLabel: '今晚 19:30',
        watchLabel: '看比分',
      },
      upcomingMatches: [
        { publicMatchId: 'next', startLabel: '明日 19:30', home: '合成甲', away: '合成乙' },
      ],
      highlights: [
        {
          publicMediaId: 'clip',
          eventId: 'figma-ui-preview',
          publicMatchId: 'done',
          title: '合成进球',
          label: '高州队 VS 客队',
        },
      ],
      highlightsLoaded: true,
      scheduleLoading: false,
      scheduleError: '',
      contentHeight,
    },
  },
  { name: 'events', route: 'pages/watch/index', data: events },
  { name: 'live', route: 'pages/watch/index', data: live },
  {
    name: 'account',
    route: 'pages/account/index',
    data: { ...fixture('c19-account-participant.json'), contentHeight },
  },
];

const chrome = ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome'].find((file) =>
  fs.existsSync(file),
);

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: chrome,
  args: ['--no-sandbox'],
});
try {
  for (const pageDef of pages) {
    for (const width of widths) {
      const preview = buildPreview({
        root: wechat,
        route: pageDef.route,
        data: pageDef.data,
        width,
        height: phoneHeight,
      });
      const page = await browser.newPage({
        viewport: { width, height: phoneHeight },
        deviceScaleFactor: 1,
      });
      await page.setContent(preview.phone, { waitUntil: 'load' });
      const file = path.join(outDir, `${pageDef.name}-${width}.png`);
      await page.screenshot({ path: file, fullPage: false });
      await page.close();
      console.log(file);
    }
  }
} finally {
  await browser.close();
}
