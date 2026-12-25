const api = require('../../utils/api');
const ui = require('../../utils/ui');
const market = require('../../utils/market-board');
const { chinaParts } = require('../../utils/player-center');

const states = {
  ACCEPTED: '已接单',
  ARRIVED: '已到场',
  COMPLETED: '已完成',
  DISPUTED: '争议中',
  REQUESTED: '待接单',
};
function day(date) {
  return Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日';
}
function range(startAt, endAt) {
  if (!startAt || !endAt) return '赛程待定';
  const start = chinaParts(startAt),
    end = chinaParts(endAt);
  return (
    day(start.date) +
    '　' +
    start.time +
    ' – ' +
    (end.date === start.date ? '' : day(end.date) + ' ') +
    end.time
  );
}
function schedule(windows, today) {
  const chosen =
    windows.length === 1 && windows[0].startDate === windows[0].endDate ? windows[0].startDate : '';
  const dates = Array.from({ length: 3 }, (_, i) =>
    new Date(Date.parse(today + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10),
  );
  if (chosen && !dates.includes(chosen)) dates[2] = chosen;
  return {
    quickAllowed: !!chosen || !windows.length,
    dates: dates.sort().map((date) => ({
      date,
      selected: date === chosen,
      label: day(date),
      week: '周' + '日一二三四五六'[new Date(date + 'T00:00:00Z').getUTCDay()],
    })),
  };
}
function slot(a, teamName) {
  return {
    id: a.id,
    orderId: a.orderId,
    teamName,
    price: ui.money(a.serviceFen),
    when: range(a.startAt, a.endAt),
    venue: a.venue,
    state: states[a.status],
    disputed: a.status === 'DISPUTED',
  };
}
function requests(orders, actor) {
  const out = [];
  for (const o of orders)
    for (const a of o.appearances) {
      if (a.playerUserId === actor && a.status === 'REQUESTED') out.push(slot(a, o.teamName));
    }
  return out;
}
function invitations(deals, profile) {
  const invited = [],
    negotiating = [];
  for (const d of deals) {
    if (!d.open || d.owner || !d.mine) continue;
    const b = d.bids.find((b) => b.mine && b.profileId === profile.id);
    if (!b || b.status === 'DECLINED') continue;
    const row = {
      id: d.id,
      teamName: d.teamName,
      venue: d.venue,
      when: range(d.startAt, d.endAt),
      purpose: d.purposeText,
      price: b.price,
      extras: b.extras,
      version: d.version,
      state: b.status === 'ACCEPTED' ? '已谈妥，等转预约' : b.state,
      canAgree: b.canAgree,
      canBid: d.canBid,
      amount: (b.serviceFen / 100).toFixed(2),
    };
    (b.status === 'INVITED' ? invited : negotiating).push(row);
  }
  return { invited, negotiating };
}
const value = (n) => Number.isSafeInteger(n) && n >= 0;
async function monthly(actor) {
  const v = (await api.getClient().request('/v1/player-bookings/me/monthly-summary')).data;
  if (
    !v ||
    v.viewerUserId !== actor ||
    api.getClient().viewerId() !== actor ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(v.month) ||
    ![v.acceptedCount, v.disputedCount, v.serviceFen].every(value) ||
    !Array.isArray(v.appearances) ||
    v.appearances.length > 100 ||
    typeof v.hasMore !== 'boolean'
  )
    throw new Error('本月汇总无效');
  const seen = new Set();
  let total = 0,
    count = 0;
  const appearances = v.appearances.map((a) => {
    if (
      !market.id(a.id) ||
      !market.id(a.orderId) ||
      seen.has(a.id) ||
      !value(a.serviceFen) ||
      !['ACCEPTED', 'ARRIVED', 'COMPLETED', 'DISPUTED'].includes(a.status) ||
      typeof a.venue !== 'string' ||
      typeof a.teamName !== 'string' ||
      chinaParts(a.startAt).date.slice(0, 7) !== v.month ||
      !(Date.parse(a.endAt) > Date.parse(a.startAt))
    )
      throw new Error('出场记录无效');
    seen.add(a.id);
    if (a.status !== 'DISPUTED') {
      total += a.serviceFen;
      count++;
    }
    return slot(a, a.teamName);
  });
  if (
    v.hasMore
      ? appearances.length !== 100 ||
        v.acceptedCount + v.disputedCount <= appearances.length ||
        v.acceptedCount < count ||
        v.disputedCount < appearances.length - count ||
        v.serviceFen < total
      : v.acceptedCount !== count ||
        v.disputedCount !== appearances.length - count ||
        v.serviceFen !== total
  )
    throw new Error('本月汇总与明细不符');
  return {
    month: v.month,
    acceptedCount: v.acceptedCount,
    disputedCount: v.disputedCount,
    service: ui.money(v.serviceFen),
    hasMore: v.hasMore,
    appearances,
  };
}
module.exports = { requests, invitations, monthly, schedule, range };
