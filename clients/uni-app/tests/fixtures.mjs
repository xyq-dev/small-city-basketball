// Synthetic public DTOs. This directory is outside the uni-app source tree.
export const eventId = 'E'.repeat(43),
  matchId = 'M'.repeat(43);
export const event = {
  publicEventId: eventId,
  name: '石鼓镇第三届渔网杯',
  venueName: '石鼓文化体育中心',
  format: 'GROUP_KNOCKOUT',
  status: 'RUNNING',
  startDate: '2026-12-27',
  endDate: '2027-01-04',
};
const team = (name, i) => ({ teamName: name, teamKey: 'a'.repeat(21) + String(i) });
export const teams = [
  '祥山队',
  '良文队',
  '黄坡队',
  '西塘队',
  '石鼓队',
  '沙坡队',
  '甘竹队',
  '塘陂队',
].map(team);
const now = '2026-12-29T11:30:00.000Z';
export const game = {
  publicEventId: eventId,
  eventName: event.name,
  publicMatchId: matchId,
  roundNo: 2,
  home: teams[0],
  away: teams[1],
  courtName: '石鼓文化体育中心 · 主场',
  startsAt: '2026-12-29T11:00:00.000Z',
  endsAt: '2026-12-29T12:20:00.000Z',
  status: 'LIVE',
  resultStatus: 'UNCONFIRMED',
  score: { home: 52, away: 48 },
  rules: { regulationPeriods: 4 },
  clock: { period: 3, remainingMs: 388000, running: false, anchorServerTime: now },
  periods: [
    [21, 18],
    [18, 20],
    [13, 10],
  ].map(([a, b], i) => ({ period: i + 1, home: { score: a }, away: { score: b } })),
  totals: { home: { fouls: 8, timeouts: 2 }, away: { fouls: 9, timeouts: 1 } },
  serverTime: now,
};
export function fixtures() {
  const rows = [];
  for (let i = 0; i < 8; i++) {
    const date = [27, 28, 29, 29, 29, 29, 30, 31][i],
      time = [10, 10, 8, 9, 11, 13, 10, 10][i];
    const startsAt = new Date(Date.UTC(2026, 11, date, time, i === 5 ? 30 : 0)).toISOString();
    const row = {
      ...game,
      startsAt,
      groupKey: 'ABABCDEF'[i],
      home: teams[((i - 1 + 4) % 4) * 2],
      away: teams[((i - 1 + 4) % 4) * 2 + 1],
      publicMatchId: String(i).repeat(43),
      status: i < 4 ? 'FINAL' : 'SCHEDULED',
      score: i < 4 ? { home: 78, away: 72 } : null,
      resultStatus: i < 4 ? 'CONFIRMED' : 'UNCONFIRMED',
      hasPublicVideo: i === 3,
      clock: null,
      periods: null,
      totals: null,
    };
    rows.push(
      i === 4
        ? {
            ...game,
            groupKey: 'C',
            liveChannels: [
              { platform: 'WECHAT_CHANNELS', publicAccountName: '测试观赛频道', verifiedAt: now },
            ],
          }
        : row,
    );
  }
  rows[5].home = teams[6];
  rows[5].away = teams[7];
  // The list and detail DTOs intentionally expose regulation periods differently.
  const schedule = rows.map(({ rules, periods, ...row }) =>
    row.status === 'LIVE'
      ? {
          ...row,
          regulationPeriods: rules.regulationPeriods,
          periodScores: periods.map((p) => ({
            period: p.period,
            home: p.home.score,
            away: p.away.score,
          })),
        }
      : row,
  );
  const bye = { teamName: '轮空测试队', teamKey: 'z'.repeat(22) };
  const knockout = {
    publicEventId: eventId,
    rounds: [
      {
        roundNo: 1,
        label: '首轮',
        slots: [
          {
            positionNo: 1,
            status: 'BYE',
            home: null,
            away: null,
            bye,
            winner: bye,
            publicMatchId: null,
          },
          {
            positionNo: 2,
            status: 'WAITING',
            home: teams[0],
            away: teams[1],
            bye: null,
            winner: null,
            publicMatchId: null,
          },
        ],
      },
    ],
  };
  const groups = {
    publicEventId: eventId,
    groups: ['A', 'B', 'C', 'D'].map((k, i) => ({
      groupKey: k,
      label: k + '组',
      rows: teams.slice(i * 2, i * 2 + 2).map((t, n) => ({
        ...t,
        rank: n + 1,
        wins: 1 - n,
        draws: 0,
        losses: n,
        leaguePoints: 2 - n,
      })),
    })),
    bracket: {
      publicEventId: eventId,
      rounds: [
        {
          label: '半决赛',
          roundNo: 1,
          slots: [{ positionNo: 1, home: teams[0], away: teams[1], status: 'WAITING' }],
        },
      ],
    },
  };
  const entrants = [
    ...teams,
    ...Array.from({ length: 24 }, (_, i) => ({
      teamName: '测试队' + (i + 9),
      teamKey: String(i + 9).padStart(22, '0'),
    })),
  ];
  const playins = {
    publicEventId: eventId,
    groups: Array.from('ABCDEFGH', (groupKey, i) => ({
      groupKey,
      label: groupKey + '组',
      rows: entrants.slice(4 * i, 4 * i + 4),
    })),
    bracket: null,
    playinSlots: Array.from('ABCDEFGH', (g, i) => ({
      slotCode: 'P' + (i + 1),
      homeSourceLabel: g + '组第二',
      awaySourceLabel: 'BCDEFGHA'[i] + '组第三',
      courtName: '主场',
      startsAt: rows[3].startsAt,
      ...(i === 0
        ? {
            status: 'FINAL',
            publicMatchId: rows[3].publicMatchId,
            home: rows[3].home,
            away: rows[3].away,
            winner: rows[3].home,
          }
        : { status: 'WAITING_GROUPS', publicMatchId: null, home: null, away: null, winner: null }),
    })),
    roundOf16: { ready: false, qualifiedTeams: [{ team: rows[3].home, sourceLabel: 'P1 胜方' }] },
  };
  const base = '/v1/public/events/' + eventId;
  const state = {
    mode: 'ok',
    requests: [],
    rows,
    respond(url) {
      const { pathname: path, searchParams: q } = new URL(url, 'https://test.invalid');
      state.requests.push(path + q);
      if (state.mode === 'offline') return { code: 503 };
      if (state.mode === 'gone') return { code: 404 };
      let data;
      if (path === '/v1/public/directory') {
        data =
          q.get('status') === 'LIVE' && state.mode !== 'empty'
            ? [
                event,
                {
                  ...event,
                  publicEventId: 'A'.repeat(43),
                  name: '高州市镇街篮球赛',
                  venueName: '石鼓赛区',
                },
                {
                  ...event,
                  publicEventId: 'B'.repeat(43),
                  name: '石鼓镇新春篮球赛',
                  status: 'SCHEDULED',
                },
              ]
            : [];
      } else if (path === '/v1/public/regions')
        data = {
          catalogVersion: 'cn-admin-2025-r1',
          regions: [
            {
              id: '00000000-0000-0000-0000-000000000001',
              level: 'COUNTY',
              parentId: null,
              name: '高州市',
            },
          ],
        };
      else if (path === base)
        data = state.mode === 'bye' ? { ...event, format: 'SINGLE_ELIMINATION' } : event;
      else if (path === base + '/groups') data = state.mode === 'playins' ? playins : groups;
      else if (path === base + '/knockout') data = knockout;
      else if (path === base + '/schedule') data = state.mode === 'bye' ? [] : schedule;
      else if (path.startsWith(base + '/matches/')) {
        const m = rows.find((m) => path.split('/')[6] === m.publicMatchId);
        if (m)
          data = path.endsWith('/media')
            ? { publicEventId: eventId, publicMatchId: m.publicMatchId, media: [] }
            : m.publicMatchId === matchId
              ? game
              : m;
      }
      return data
        ? { code: 200, body: { data, meta: { requestId: 'synthetic', nextCursor: null } } }
        : { code: 404 };
    },
  };
  return state;
}
