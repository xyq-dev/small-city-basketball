const ui = require('../../utils/ui');
const { normalizeCity } = require('../../utils/directory');

// The official bracket is supplied by the organizer. Never invent opponents or start times.
function parseSlots(raw, courts, selected) {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .filter((v) => v.trim());
  if (lines.length !== 8) throw new Error('请粘贴 P01 至 P08 共 8 行附加赛安排');
  const seeds = new Set();
  return lines.map((line, i) => {
    const code = 'P0' + (i + 1);
    const [slotCode, date, time, home, away, ...venue] = line.trim().split(/[\s,，]+/);
    if (slotCode !== code || !/^[A-H][23]$/.test(home) || !/^[A-H][23]$/.test(away))
      throw new Error(
        '请核对第 ' + (i + 1) + ' 行，按顺序填写 ' + code + '、日期、时间与两个组别名次',
      );
    ui.chinaStamp(date, time);
    if (home[0] === away[0] || home[1] === away[1] || seeds.has(home) || seeds.has(away))
      throw new Error(code + ' 需为不同组的第 2 和第 3 名，且同一名次不能重复');
    seeds.add(home);
    seeds.add(away);
    const court = venue.length ? venue.join(' ') : courts[selected];
    if (!court || !courts.includes(court)) throw new Error(code + ' 请使用已启用的场地名称');
    return {
      slotCode,
      officialOrder: 49 + i,
      date,
      time,
      court,
      homeGroupKey: home[0],
      homeGroupRank: Number(home[1]),
      awayGroupKey: away[0],
      awayGroupRank: Number(away[1]),
    };
  });
}

function previewFields(state, rows) {
  const { slotInput, courtNames, slotCourtIndex, noticeCity, plan } = state;
  const orders = new Set(rows.map((r) => r.officialOrder));
  if (rows.length !== 48 || rows.some((_, i) => !orders.has(i + 1)))
    throw new Error('请仅导入 48 场小组赛，场序为 1 至 48 且不重复');
  const city = normalizeCity(noticeCity);
  if (city === undefined) throw new Error('请填写 20 字以内的地区名称或留空');
  return {
    slots: parseSlots(slotInput, courtNames, slotCourtIndex),
    expectedEventVersion: plan.event.version,
    ...(city ? { city } : {}),
  };
}

function audience(notice) {
  return [
    ...notice.rows.map((r) => ({
      key: 'group-' + r.officialOrder,
      home: r.home,
      away: r.away,
      court: r.court,
      time: r.date + ' ' + r.time,
    })),
    ...notice.slots.map((s) => ({
      key: s.slotCode,
      home: s.homeGroupKey + '组第' + s.homeGroupRank + '名',
      away: s.awayGroupKey + '组第' + s.awayGroupRank + '名',
      court: s.courtName,
      time: ui.localTime(s.startsAt, true),
    })),
  ];
}

module.exports = { previewFields, audience };
