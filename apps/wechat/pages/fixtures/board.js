// Only public projections are accepted. The team key is scoped to one publication,
// not a club, an account or a mutable display name.
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const results = require('../../utils/public-results');
const teamKey = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{22}$/.test(v);
const unique = (items) => [...new Set(items.filter(Boolean))];
const keyOf = (id) => 'scb.spectator.teams.v1/' + api.publicId(id);
function read(id, storage) {
  const data = storage.getStorageSync(keyOf(id));
  if (!data) return [];
  if (!Array.isArray(data) || !data.every(teamKey)) throw new Error('关注记录读取失败');
  return unique(data);
}
function change(board, key, wanted, storage) {
  if (!board.teams.some((t) => t.key === key)) throw new Error('该队未在本届公开');
  const keys = read(board.event.publicEventId, storage).filter((k) => k !== key);
  if (wanted) keys.unshift(key);
  storage.setStorageSync(keyOf(board.event.publicEventId), keys);
  return keys;
}
function day(key) {
  const [, month, date] = key.split('-');
  return {
    key,
    label: Number(month) + '月' + Number(date) + '日',
    short: Number(month) + '/' + Number(date),
    week: '周' + '日一二三四五六'[new Date(key + 'T00:00:00Z').getUTCDay()],
  };
}
function check(valid) {
  if (!valid) throw new Error('本届公开赛程已变化，请下拉刷新');
}
function stageOf(round, slot) {
  if (slot.kind === 'THIRD_PLACE') return '季军赛';
  if (slot.kind === 'CHAMPIONSHIP') return '决赛';
  if (round.slots.length === 8) return '16进8';
  return round.label || '淘汰赛第' + round.roundNo + '轮';
}
function project(id, event, matches, extra) {
  check(event.publicEventId === api.publicId(id) && extra.publicEventId === id);
  const bracket = event.format === 'SINGLE_ELIMINATION' ? extra : extra.bracket;
  if (bracket) check(bracket.publicEventId === id);
  const teams = new Map(),
    groups = new Map(),
    rounds = new Map(),
    pending = [];
  function register(t, group = '') {
    check(t && teamKey(t.teamKey) && typeof t.teamName === 'string' && t.teamName.trim());
    const prev = teams.get(t.teamKey);
    if (prev) {
      check(prev.name === t.teamName && (!group || prev.group === group));
      return prev;
    }

    const team = {
      key: t.teamKey,
      name: t.teamName,
      group,
      badge: results.mark(t),
    };
    teams.set(t.teamKey, team);
    return team;
  }
  for (const g of extra.groups || []) {
    check(g.groupKey && g.label && !groups.has(g.groupKey));
    groups.set(g.groupKey, g.label);
    for (const team of g.rows) register(team, g.label);
  }
  for (const t of extra.rows || []) register(t);
  for (const round of bracket?.rounds || []) {
    for (const slot of round.slots) {
      for (const t of [slot.home, slot.away, slot.bye]) if (t) register(t);
      const stage = stageOf(round, slot);
      if (slot.publicMatchId) {
        check(!rounds.has(slot.publicMatchId));
        rounds.set(slot.publicMatchId, stage);
      } else if (slot.status === 'WAITING') {
        const detail = results.slot(slot);
        pending.push({
          key: round.roundNo + '-' + slot.positionNo,
          stage,
          home: detail.homeLabel,
          away: detail.awayLabel,
        });
      }
    }
  }
  // Unresolved play-ins are public fixtures, but have no match page or followable teams.
  const playins = [];
  for (const slot of extra.playinSlots || []) {
    if (slot.publicMatchId) {
      rounds.set(api.publicId(slot.publicMatchId), '附加赛');
      continue;
    }
    if (!slot.startsAt) continue;
    const key = 'playin-' + slot.slotCode;
    check(
      /^P0[1-8]$/.test(slot.slotCode) &&
        !playins.some((p) => p.key === key) &&
        ui.datePart(slot.startsAt) &&
        slot.homeSourceLabel &&
        slot.awaySourceLabel,
    );
    playins.push({
      key,
      slot: true,
      home: { name: slot.homeSourceLabel },
      away: { name: slot.awaySourceLabel },
      stage: '附加赛',
      elimination: true,
      time: ui.timePart(slot.startsAt),
      date: ui.datePart(slot.startsAt),
      court: slot.courtName || event.venueName || '场地待定',
      starts: Date.parse(slot.startsAt),
      scoreText: 'VS',
      status: slot.status === 'TIE_BREAK_REQUIRED' ? '待抽签' : '待定',
    });
  }
  const ids = new Set();
  const games = matches
    .map((raw) => {
      const key = api.publicId(raw.publicMatchId);
      check(!ids.has(key) && (raw.publicEventId === undefined || raw.publicEventId === id));
      ids.add(key);
      const m = results.match(raw),
        home = register(m.home),
        away = register(m.away);
      check(home.key !== away.key && ui.datePart(m.startsAt));
      const group = groups.get(m.groupKey) || '';
      if (m.groupKey)
        check(group && home.group === group && away.group === group && !rounds.has(key));
      const stage =
        rounds.get(key) ||
        (group
          ? '小组赛'
          : event.format === 'GROUP_KNOCKOUT' || event.format === 'SINGLE_ELIMINATION'
            ? '淘汰赛'
            : '循环赛');
      const live = !m.adjudication && m.status === 'LIVE';
      const future = !m.adjudication && ['READY', 'SCHEDULED'].includes(m.status);
      const done =
        !!m.adjudication ||
        ['FINAL', 'FINISHED', 'CANCELLED', 'PENDING_CONFIRMATION'].includes(m.status);
      const hasPoints =
        m.score && [m.score.home, m.score.away].every((v) => Number.isInteger(v) && v >= 0);
      return {
        key,
        home,
        away,
        group,
        stage,
        elimination: rounds.has(key) || stage === '淘汰赛',
        time: ui.timePart(m.startsAt),
        date: ui.datePart(m.startsAt),
        court: m.courtName || event.venueName || '场地待定',
        starts: Date.parse(m.startsAt),
        live,
        future,
        done,
        score: hasPoints ? m.score : null,
        scoreText: hasPoints ? m.score.home + ' : ' + m.score.away : 'VS',
        status:
          m.status === 'PENDING_CONFIRMATION'
            ? '待确认'
            : live
              ? '比赛中'
              : !m.adjudication && ['FINAL', 'FINISHED'].includes(m.status)
                ? '已结束'
                : m.statusLabel,
        confirmed: m.resultStatus === 'CONFIRMED' && !m.adjudication,
      };
    })
    .concat(playins)
    .sort((a, b) => a.starts - b.starts || a.key.localeCompare(b.key));
  for (const key of rounds.keys()) check(ids.has(key));
  return { event, teams: [...teams.values()], games, groups: [...groups.values()], pending };
}
async function load(client, id) {
  const base = '/v1/public/events/' + api.publicId(id);
  const event = (await client.requestPublic(base)).data;
  check(event.publicEventId === id);
  const suffix =
    event.format === 'GROUP_KNOCKOUT'
      ? 'groups'
      : event.format === 'SINGLE_ELIMINATION'
        ? 'knockout'
        : 'standings';
  const [matches, extra] = await Promise.all([
    api.allSchedule(client, id, 'live'),
    client.requestPublic(base + '/' + suffix),
  ]);
  return { ...project(id, event, matches, extra.data), matches };
}
function by(items, key) {
  const map = new Map();
  for (const item of items) {
    const label = item[key];
    if (!map.has(label)) map.set(label, []);
    map.get(label).push(item);
  }
  return [...map].map(([key, items]) => ({ key, items }));
}
function filter(rows, f) {
  return rows.filter(
    (m) =>
      (!f.date || m.date === f.date) &&
      (!f.group || m.group === f.group) &&
      (!f.stage || m.stage === f.stage) &&
      (!f.team || m.home.key === f.team || m.away.key === f.team),
  );
}
function options(board) {
  const dates = unique(board.games.map((g) => g.date));
  const choices = (label, opts) => [{ label, value: '' }, ...opts];
  return [
    {
      key: 'date',
      choices: choices(
        '全部日期',
        dates.map((d) => ({ label: d + ' ' + day(d).week, value: d })),
      ),
    },
    {
      key: 'team',
      choices: choices(
        '全部球队',
        board.teams.map((t) => ({
          label: t.name + (t.group ? ' · ' + t.group : ''),
          value: t.key,
        })),
      ),
    },
    {
      key: 'group',
      choices: choices(
        '全部小组',
        board.groups.map((s) => ({ label: s, value: s })),
      ),
    },
    {
      key: 'stage',
      choices: choices(
        '比赛阶段',
        unique(board.games.map((g) => g.stage)).map((s) => ({ label: s, value: s })),
      ),
    },
  ];
}
// A shared clock header is only valid for a single court and one match per slot.
// Parallel courts or variable kickoffs retain individual times and venue names.
function overview(games) {
  const first = games.filter((g) => !g.elimination);
  const times = unique(first.map((g) => g.time)).sort();
  const single = unique(first.map((g) => g.court)).length === 1;
  const matrix =
    single &&
    times.length <= 4 &&
    new Set(first.map((g) => g.date + '-' + g.time)).size === first.length;
  const days = by(first, 'date').map((row) => {
    const slots = new Map(row.items.map((g) => [g.time, g]));
    return {
      ...day(row.key),
      cells: matrix ? times.map((t) => ({ key: t, game: slots.get(t) || null })) : [],
      items: matrix ? [] : row.items,
    };
  });
  const rounds = by(
    games.filter((g) => g.elimination),
    'stage',
  ).map((r) => ({
    label: r.key,
    items: r.items.map((m) => ({ ...m, shortDate: day(m.date).short })),
  }));
  return {
    times: matrix ? times : [],
    days,
    rounds,
    count: first.length,
    court: single ? first[0].court : '',
    label: first.some((g) => g.group) ? '小组赛' : '循环赛',
  };
}
module.exports = {
  teamKey,
  read,
  change,
  load,
  project,
  filter,
  options,
  by,
  overview,
  day,
  unique,
};
