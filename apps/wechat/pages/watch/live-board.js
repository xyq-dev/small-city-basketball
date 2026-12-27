const api = require('../../utils/api');
const { profileFor, hostScore } = require('./host-profile');

// Only the public schedule is a source of spectator access. Never use an
// organizer's relay credentials, an external URL or an arbitrary deep link.
const platforms = {
  WECHAT_CHANNELS: { name: '微信视频号', icon: '/assets/live/wechat-channels.png' },
  DOUYIN: { name: '抖音', icon: '/assets/live/douyin.png' },
};

function live(match) {
  return (
    match && !match.adjudication && (match.status === 'LIVE' || match.status === 'IN_PROGRESS')
  );
}

function channels(match) {
  if (!live(match) || match.status !== 'LIVE' || !Array.isArray(match.liveChannels)) return [];
  const seen = new Set();
  const result = [];
  for (const item of match.liveChannels) {
    if (!item || !['WECHAT_CHANNELS', 'DOUYIN'].includes(item.platform)) continue;
    const { platform, publicAccountName, verifiedAt } = item;
    if (
      typeof publicAccountName !== 'string' ||
      publicAccountName !== publicAccountName.trim() ||
      !/^[\p{Script=Han}A-Za-z0-9 _·-]{1,40}$/u.test(publicAccountName) ||
      !/[\p{Script=Han}A-Za-z0-9]/u.test(publicAccountName) ||
      typeof verifiedAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T/.test(verifiedAt) ||
      !Number.isFinite(Date.parse(verifiedAt))
    )
      continue;
    const account = publicAccountName;
    const key = platform + ':' + account;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ key, ...platforms[platform], account, verifiedAt });
  }
  return result;
}

function scoreOf(score) {
  return score && [score.home, score.away].every((n) => Number.isSafeInteger(n) && n >= 0)
    ? score.home + ' : ' + score.away
    : '';
}

// Match times, including the switch from 今天 to 明天, use the same UTC+8
// calendar as api.publicTime regardless of the spectator's device time zone.
function matchDay(time, now, date) {
  const day = (ms) => Math.floor((ms + 8 * 3600000) / 86400000);
  const offset = day(time) - day(now);
  return offset === 0 ? '今天' : offset === 1 ? '明天' : date;
}

function clockLabel(snapshot, receivedAt) {
  return api.clockText(snapshot, receivedAt).padStart(5, '0');
}

function clockFor(match) {
  const { clock, serverTime } = match;
  if (
    !live(match) ||
    !clock ||
    !Number.isSafeInteger(clock.period) ||
    clock.period < 1 ||
    !Number.isSafeInteger(clock.remainingMs) ||
    clock.remainingMs < 0 ||
    typeof clock.running !== 'boolean' ||
    (clock.running &&
      (!Number.isFinite(Date.parse(serverTime)) ||
        !Number.isFinite(Date.parse(clock.anchorServerTime))))
  )
    return null;
  return { clock, serverTime };
}

function dateKey(starts) {
  return Number.isFinite(starts) ? new Date(starts + 8 * 3600000).toISOString().slice(0, 10) : '';
}

// Keep IDs and full names in the directory. Shorten cup titles only when
// the compact label still identifies a single event in this picker.
function eventCaption(name, items = []) {
  if (typeof name !== 'string') return '';
  const compact = (value) => {
    const cup = value.match(/^(.+?杯)[”」』]?(?:篮球赛|篮球比赛|篮球联赛)?(?:[（(]模拟[）)])?$/u);
    if (!cup) return value;
    return cup[1].replace(/第[一二三四五六七八九十百零〇两0-9]+届/u, '').replace(/[“「『]/gu, '');
  };
  const label = compact(name);
  if (label === name) return name;
  const ambiguous = items.some(
    (item) => typeof item?.name === 'string' && item.name !== name && compact(item.name) === label,
  );
  return ambiguous ? name : label;
}

function board(event, matches, group, publicTime, filters = {}, receivedAt = Date.now()) {
  matches = matches.filter(
    (row) =>
      row && typeof row.publicMatchId === 'string' && /^[A-Za-z0-9_-]{43}$/.test(row.publicMatchId),
  );
  const groups = [
    ...new Set(
      matches
        .map((m) => m.groupKey)
        .filter((key) => typeof key === 'string' && /^[A-Z]$/.test(key)),
    ),
  ].sort();
  const activeGroup = groups.includes(group) ? group : '';
  const current = [],
    preview = [],
    finished = [];
  const now = Date.now();
  const teams = new Map();
  const dates = new Set();
  const clocks = new Map();
  for (const match of matches) {
    if (match.adjudication) continue;
    for (const side of [match.home, match.away]) {
      if (side && side.teamKey && side.teamName) teams.set(side.teamKey, side.teamName);
    }
    const date = dateKey(Date.parse(match.startsAt));
    if (date) dates.add(date);
  }
  const dateOptions = ['全部日期', ...[...dates].sort()];
  const teamOptions = ['全部球队', ...teams.values()];
  const teamKeys = ['', ...teams.keys()];
  const dateIndex = Math.max(0, dateOptions.indexOf(filters.date));
  const teamIndex = Math.max(0, teamKeys.indexOf(filters.team));
  for (const match of matches) {
    if ((activeGroup && match.groupKey !== activeGroup) || match.adjudication) continue;
    const starts = Date.parse(match.startsAt);
    if (dateIndex && dateKey(starts) !== dateOptions[dateIndex]) continue;
    if (teamIndex && ![match.home?.teamKey, match.away?.teamKey].includes(teamKeys[teamIndex]))
      continue;
    let destination;
    if (live(match)) destination = current;
    else if (['SCHEDULED', 'READY'].includes(match.status) && Number.isFinite(starts))
      destination = preview;
    else if (['FINAL', 'FINISHED'].includes(match.status) && match.hasPublicVideo !== false)
      destination = finished;
    else continue;
    const home = { teamName: match.home?.teamName || '主队' };
    const away = { teamName: match.away?.teamName || '客队' };
    const groupLabel = groups.includes(match.groupKey) ? match.groupKey + ' 组' : '';
    const startLabel = publicTime(match.startsAt);
    const [date, timeLabel] = startLabel.split(' ');
    const venue = match.courtName || event.venueName || '';
    const ends = Date.parse(match.endsAt);
    const snapshot = clockFor(match);
    if (snapshot?.clock.running) clocks.set(match.publicMatchId, snapshot);
    const channelProfile = profileFor(match);
    destination.push({
      ...(channelProfile
        ? {
            channelProfile,
            hostScore: hostScore(match, snapshot),
            roundLabel:
              groupLabel ||
              (Number.isSafeInteger(match.roundNo) && match.roundNo > 0
                ? '第' + match.roundNo + '轮'
                : ''),
          }
        : {}),
      eventId: event.publicEventId,
      eventName: event.name || '公开赛程',
      stageLabel: groupLabel ? '小组赛 · ' + groupLabel : venue,
      metaLabel: [groupLabel, venue].filter(Boolean).join(' · '),
      venue,
      publicMatchId: match.publicMatchId,
      label: home.teamName + ' VS ' + away.teamName,
      startLabel,
      timeLabel: timeLabel || '',
      dayLabel: matchDay(starts, now, date),
      starts: Number.isFinite(starts) ? starts : null,
      ends: Number.isFinite(ends) ? ends : null,
      overdue: destination === preview && starts <= now,
      home,
      away,
      status: match.status,
      scoreLabel: scoreOf(match.score),
      periodLabel: !snapshot
        ? ''
        : Number.isSafeInteger(match.regulationPeriods) &&
            match.regulationPeriods > 0 &&
            snapshot.clock.period > match.regulationPeriods
          ? '加时' + (snapshot.clock.period - match.regulationPeriods)
          : '第' + snapshot.clock.period + '节',
      clockLabel: snapshot ? clockLabel(snapshot, receivedAt) : '',
      platformLabel: [...new Set(channels(match).map((channel) => channel.name))].join(' · '),
    });
  }
  current.sort(
    (a, b) =>
      Number(b.publicMatchId === filters.focus) - Number(a.publicMatchId === filters.focus) ||
      Number(!!b.channelProfile) - Number(!!a.channelProfile) ||
      Number(!!b.platformLabel) - Number(!!a.platformLabel),
  );
  // An overdue fixture is still waiting for a tipoff. Do not bury the next
  // game under an entire backlog of older, unstarted fixtures.
  preview.sort((a, b) => Math.abs(a.starts - now) - Math.abs(b.starts - now));
  finished.sort((a, b) => b.starts - a.starts);
  return {
    view: {
      loaded: true,
      eventId: event.publicEventId,
      eventName: event.name || '',
      groups,
      groupOptions: ['全部小组', ...groups.map((key) => key + ' 组')],
      groupIndex: groups.indexOf(activeGroup) + 1,
      activeGroup,
      dateOptions,
      dateIndex,
      teamOptions,
      teamKeys,
      teamIndex,
      filterLabel: [dateIndex && dateOptions[dateIndex], teamIndex && teamOptions[teamIndex]]
        .filter(Boolean)
        .join(' · '),
      teamCount: teams.size,
      current: current.slice(0, 16),
      hasHost: current.slice(0, 16).some((m) => !!m.channelProfile),
      preview,
      replays: [],
    },
    finished,
    clocks,
  };
}

// The directory has no stream signal. Probe a bounded set of running events
// in pairs only at initial selection, then poll just the selected event.
// Scheduled/archived seasons remain individually selectable in the picker.
async function chooseEvent(items, current, read) {
  const running = items.filter((e) => !e.group || e.group === 'live').slice(0, 6);
  const upcoming = items.find((e) => e.group === 'upcoming');
  const history = items.find((e) => e.group === 'finished');
  let choice;
  async function inspect(event) {
    try {
      const matches = await read(event.publicEventId);
      const rank = matches.some((match) => channels(match).length || profileFor(match))
        ? 4
        : matches.some(live)
          ? 3
          : matches.some((m) => m && !m.adjudication && ['SCHEDULED', 'READY'].includes(m.status))
            ? 2
            : matches.some(
                  (m) =>
                    m &&
                    !m.adjudication &&
                    ['FINAL', 'FINISHED'].includes(m.status) &&
                    m.hasPublicVideo !== false,
                )
              ? 1
              : 0;
      return { event, matches, rank, receivedAt: Date.now() };
    } catch {
      return null;
    }
  }
  for (let i = 0; i < running.length && current(); i += 2) {
    const reads = await Promise.all(running.slice(i, i + 2).map(inspect));
    for (const result of reads) {
      if (result && (!choice || result.rank > choice.rank)) choice = result;
    }
    if (choice?.rank === 4) break;
  }
  for (const event of [upcoming, history]) {
    if (!current() || choice?.rank >= 2 || (event === history && choice?.rank)) break;
    if (!event) continue;
    const result = await inspect(event);
    if (result && (!choice || result.rank > choice.rank)) choice = result;
  }
  return choice;
}

module.exports = { eventCaption, board, channels, live, clockLabel, chooseEvent, profileFor };
