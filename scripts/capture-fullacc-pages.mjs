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
      home: { teamName: '高州队' },
      away: { teamName: '客队' },
      eventName: events.dir.items[0].name,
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
      uiPreview: false,
      moreOpen: false,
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
  {
    name: 'roster-apply',
    route: 'pages/roster-apply/index',
    data: {
      token: '合成邀请口令',
      summary: { eventName: '城市篮球邀请赛', teamName: '合成高州队', open: true },
      displayName: '合成球员',
      applicationStatus: '',
      statusLabel: '',
      busy: false,
      done: false,
      needsLogin: false,
    },
  },
  {
    name: 'roster-workbench',
    route: 'pages/roster-workbench/index',
    fullPage: true,
    data: {
      events: [{ id: 'sheet-event', name: '城市篮球邀请赛' }],
      eventIndex: 0,
      error: '',
      notice: '',
      busy: false,
      maxUses: '12',
      hours: '168',
      rejectReason: '',
      unitName: '合成高州队',
      leaderName: '合成领队',
      coachName: '合成教练',
      liaisonName: '合成联络',
      board: {
        role: 'CAPTAIN',
        foreignPlayers: 3,
        maxForeignPlayers: 3,
        invites: [{ id: 'invite-1', use_count: 9, max_uses: 12, revoked_at: null }],
        applications: [
          { id: 'app-1', display_name: '合成球员12', status: 'PENDING', version: 1 },
          { id: 'app-2', display_name: '合成球员11', status: 'APPROVED', version: 2 },
        ],
        entries: [
          { id: 'entry-1', player_name: '合成球员1', jersey_number: '1' },
          { id: 'entry-2', player_name: '合成球员4', jersey_number: '4' },
        ],
      },
    },
  },
  {
    name: 'roster-album',
    route: 'pages/roster-album/index',
    data: {
      page: 0,
      pageCount: 1,
      error: '',
      busy: false,
      image: '',
    },
  },
  {
    name: 'fan-upload',
    route: 'pages/fan-upload/index',
    data: {
      eventId: 'figma-ui-preview',
      matchId: '',
      choosing: true,
      events: [
        { publicEventId: '', name: '请选择' },
        { publicEventId: 'figma-ui-preview', name: '城市篮球邀请赛' },
      ],
      eventIndex: 1,
      eventLabel: '城市篮球邀请赛',
      matches: [
        { publicMatchId: '', label: '请选择' },
        { publicMatchId: 'live-match', label: '高州队 VS 客队 19:30' },
      ],
      matchIndex: 1,
      matchLabel: '高州队 VS 客队 19:30',
      choiceError: '',
      files: [{ clientAssetId: 'clip-1', name: '合成进球.mp4', progress: 100 }],
      displayName: '合成投稿人',
      note: '第三节补篮',
      highlights: '42',
      promoConsent: true,
      commercialConsent: false,
      minorDepicted: false,
      identifiablePeople: false,
      categoryIndex: 0,
      categoryLabels: [
        '精彩进球',
        '突破',
        '三分',
        '扣篮',
        '防守',
        '球迷助威',
        '赛场花絮',
        '球队合照',
        '颁奖',
        '其他',
      ],
      imageLimit: '10 MB',
      videoLimit: '500 MB',
      termsPromo: '授权主办方在期限内把素材用于本赛事的宣传、集锦和回放。',
      termsCommercial: '授权主办方在期限内把素材用于标明品牌的商业广告。',
      message: '',
      busy: false,
      overall: 0,
    },
  },
];

const chrome = ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome'].find((file) =>
  fs.existsSync(file),
);

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || chrome,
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
      if (pageDef.name === 'home') {
        const board = await page.locator('button.home-focus').evaluate((node) => {
          const style = getComputedStyle(node);
          const score = node.querySelector('.home-focus__score');
          return {
            background: style.backgroundColor,
            score: score ? getComputedStyle(score).color : '',
            text: node.textContent || '',
          };
        });
        if (board.background !== 'rgb(16, 42, 69)' || board.score !== 'rgb(255, 255, 255)') {
          throw new Error('首页比分板对比度不符合深色底：' + JSON.stringify(board));
        }
      }
      if (pageDef.name === 'live') {
        const board = await page
          .locator('.watch-scoreboard')
          .first()
          .evaluate((node) => {
            const score = node.querySelector('.watch-scoreboard__score');
            return {
              background: getComputedStyle(node).backgroundColor,
              score: score && getComputedStyle(score).color,
              text: score?.textContent?.trim(),
            };
          });
        if (
          board.background !== 'rgb(16, 42, 69)' ||
          board.score !== 'rgb(255, 255, 255)' ||
          board.text !== '68 : 61'
        ) {
          throw new Error('直播比分板对比度或分数错误 ' + JSON.stringify(board));
        }
      }
      const file = path.join(outDir, `${pageDef.name}-${width}.png`);
      await page.screenshot({ path: file, fullPage: pageDef.fullPage === true });
      await page.close();
      console.log(file);
    }
  }
  const disabled = buildPreview({
    root: wechat,
    route: 'pages/home/index',
    data: { ...pages[0].data, uiPreview: true },
    width: 390,
    height: phoneHeight,
  });
  const check = await browser.newPage({ viewport: { width: 390, height: phoneHeight } });
  await check.setContent(disabled.phone, { waitUntil: 'load' });
  const disabledBoard = await check.locator('button.home-focus').evaluate((node) => {
    const style = getComputedStyle(node);
    const score = node.querySelector('.home-focus__score');
    const teams = node.querySelector('.home-focus__teamname');
    return {
      disabled: node.disabled,
      background: style.backgroundColor,
      score: score ? getComputedStyle(score).color : '',
      teams: teams ? getComputedStyle(teams).color : '',
    };
  });
  await check.close();
  if (
    !disabledBoard.disabled ||
    disabledBoard.background !== 'rgb(16, 42, 69)' ||
    disabledBoard.score !== 'rgb(255, 255, 255)' ||
    disabledBoard.teams !== 'rgb(255, 255, 255)'
  ) {
    throw new Error('预览状态比分板不可读：' + JSON.stringify(disabledBoard));
  }
  console.log('preview-disabled-scoreboard', JSON.stringify(disabledBoard));
} finally {
  await browser.close();
}
