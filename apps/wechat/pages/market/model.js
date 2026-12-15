const market = require('../../utils/player-market');
const ui = require('../../utils/ui');
const positions = ['控卫', '分卫', '小前', '大前', '中锋'].map((name, i) => ({
  name,
  number: '0' + (i + 1),
  code: market.positionCodes[i + 1],
}));
const levels = ['样本不足', '草根新秀', '乡镇精英', '县市强者', '城市明星', '区域球星'];
const metric = (n, suffix = '') => (Number.isFinite(n) ? market.metric(n) + suffix : '未统计');
const label = (n) => ui.money(n).replace(/\.00$/, '');
const filters = () => ({ search: '', city: '', position: '', date: '', budget: '' });
function valueIndex(raw, viewer) {
  if (
    !raw ||
    raw.viewerUserId !== viewer ||
    !Array.isArray(raw.players) ||
    !Array.isArray(raw.pairs)
  )
    throw Error('球员数据已变化，请刷新');
  const index = new Map();
  for (const p of raw.players) {
    if (
      !p ||
      !market.validId(p.profileId) ||
      index.has(p.profileId) ||
      !Number.isSafeInteger(p.completed) ||
      p.completed < 0 ||
      !Number.isSafeInteger(p.matches) ||
      p.matches < 0 ||
      !(p.level === null || (Number.isInteger(p.level) && p.level >= 1 && p.level <= 5)) ||
      ![p.rating, p.completionRate, p.pointsPerGame, p.growthPercent, p.score].every(
        (n) => n === null || Number.isFinite(n),
      )
    )
      throw Error('球员统计暂不可用');
    index.set(p.profileId, p);
  }
  return {
    index,
    pairs: raw.pairs.filter(
      (p) =>
        p &&
        Array.isArray(p.profileIds) &&
        p.profileIds.length === 2 &&
        p.profileIds[0] !== p.profileIds[1] &&
        p.profileIds.every((id) => index.has(id)) &&
        Number.isSafeInteger(p.completed) &&
        p.completed > 0,
    ),
  };
}
function card(p, value, bps, viewer) {
  const no = market.positionCodes.indexOf(p.position);
  const travel = p.travelFen + (p.accommodationFen || 0),
    fee = Math.min(8000, market.fee(p.priceFen, bps));
  const own = p.userId === viewer;
  const level = value && value.level ? 'LV' + value.level + ' ' + levels[value.level] : '样本不足';
  return {
    id: p.id,
    name: p.displayName,
    own,
    code: p.position,
    position: market.positionOptions[no],
    number: '0' + no,
    city: p.city,
    height: p.heightCm,
    price: label(p.priceFen),
    service: ui.money(p.priceFen),
    expenses: ui.money(travel),
    fee: ui.money(fee),
    total: ui.money(p.priceFen + travel + fee),
    level,
    points: metric(value?.pointsPerGame, ' 分'),
    completed: metric(value?.completed, ' 场'),
    matches: metric(value?.matches, ' 场'),
    completionRate: metric(value?.completionRate, '%'),
    rating: metric(value?.rating, ' / 5'),
    score: metric(value?.score),
    growth: metric(value?.growthPercent, '%'),
    windows: p.availability
      .filter((w) => Date.parse(w.endAt) > Date.now())
      .map((w) => ({ start: ui.localTime(w.startAt, true), end: ui.localTime(w.endAt, true) })),
  };
}
function bundleLabel(players) {
  const roles = players
    .map((x) => x.position)
    .sort()
    .join(',');
  return (
    {
      'PG,SG': '后场双枪',
      'C,PG': '内外组合',
      'C,PF': '内线双塔',
      'C,PG,SF': '三巨头',
      'C,PF,PG,SF,SG': '完整阵容',
    }[roles] || (players.length === 1 ? '单人出价' : '组合出价')
  );
}
function present(ctx, filters, ids, sort, leaderboard, limit) {
  const { players, viewer, index, pairs, bps } = ctx;
  const chosen = ids
    .map((id) => players.find((p) => p.id === id))
    .filter((p) => p && p.userId !== viewer);
  const service = chosen.reduce((v, p) => v + p.priceFen, 0);
  const travel = chosen.reduce((v, p) => v + p.travelFen + (p.accommodationFen || 0), 0);
  const fee = Math.min(
    8000,
    chosen.reduce((v, p) => v + market.fee(p.priceFen, bps), 0),
  );
  const picks = chosen.map((p) => ({
    id: p.id,
    name: p.displayName,
    price: label(p.priceFen),
    code: p.position,
  }));
  const summary = {
    picks,
    bundle: bundleLabel(chosen),
    service: ui.money(service),
    travel: ui.money(travel),
    fee: ui.money(fee),
    total: ui.money(service + travel + fee),
  };
  let max;
  try {
    max = market.parseFen(filters.budget);
  } catch (e) {
    return { ...summary, rows: [], duos: [], hasMore: false, filterError: e.message };
  }
  const matched = market.filterPlayers(players, {
    ...filters,
    sort: ['', 'PRICE_ASC', 'PRICE_DESC'][sort],
  });
  let list = matched.players.filter((p) => max === null || p.priceFen <= max);
  const find = (id) => list.find((p) => p.id === id);
  const results =
    leaderboard === 'pairs'
      ? pairs
          .filter((pair) => pair.profileIds.every(find))
          .map((pair) => {
            const [a, b] = pair.profileIds.map(find);
            return {
              id: a.id + '-' + b.id,
              first: a.displayName,
              second: b.displayName,
              a: a.id,
              b: b.id,
              completed: pair.completed,
              combined: ui.money(a.priceFen + b.priceFen),
              own: [a, b].some((p) => p.userId === viewer),
            };
          })
          .sort((a, b) => b.completed - a.completed)
      : [];
  if (leaderboard === 'pairs') list = [];
  else if (leaderboard) {
    const key = leaderboard === 'growth' ? 'growthPercent' : 'score';
    list = list
      .filter((p) => Number.isFinite(index.get(p.id)?.[key]))
      .sort((a, b) => index.get(b.id)[key] - index.get(a.id)[key] || a.id.localeCompare(b.id));
  }
  return {
    ...summary,
    filterError: matched.error,
    rows: list.slice(0, limit).map((p, i) => ({
      ...card(p, index.get(p.id), bps, viewer),
      selected: ids.includes(p.id),
      rank: i + 1,
    })),
    duos: results.slice(0, limit),
    hasMore: Math.max(list.length, results.length) > limit,
  };
}
module.exports = { positions, filters, card, valueIndex, present, bundleLabel };
