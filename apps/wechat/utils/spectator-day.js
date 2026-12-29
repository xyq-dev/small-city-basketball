const api = require('./api');
const results = require('./public-results');
const calendar = require('../pages/watch/reservations');

// Entries opened from a share or another town must stay in the same public event.
function scoped(row, event, match) {
  if (
    !row ||
    (row.publicEventId != null && row.publicEventId !== event) ||
    (match && row.publicMatchId != null && row.publicMatchId !== match)
  )
    throw Object.assign(new Error('公开比赛不匹配'), { status: 404 });
  return row;
}

function dayKey(ms) {
  return Number.isFinite(ms) ? new Date(ms + 28800000).toISOString().slice(0, 10) : '';
}

function dates(rows, now = Date.now()) {
  const today = dayKey(now);
  const keys = [...new Set(rows.map((m) => m.dayKey).filter(Boolean))].sort();
  return keys.map((key) => {
    const ms = Date.parse(key + 'T00:00:00Z');
    const diff = (ms - Date.parse(today + 'T00:00:00Z')) / 86400000;
    return {
      key,
      label: new Date(ms).getUTCMonth() + 1 + '/' + new Date(ms).getUTCDate(),
      weekday:
        ['昨天', '今天', '明天'][diff + 1] || '周' + '日一二三四五六'[new Date(ms).getUTCDay()],
    };
  });
}

function row(m, event) {
  const item = results.match(scoped(m, event));
  const startLabel = api.publicTime(item.startsAt);
  return {
    ...item,
    dayKey: dayKey(Date.parse(item.startsAt)),
    startLabel,
    tipoff: startLabel.split(' ')[1] || '待定',
    stage: item.groupKey ? item.groupKey + '组' : item.roundNo ? '第' + item.roundNo + '轮' : '',
    live: !item.adjudication && item.status === 'LIVE',
    shortStatus: item.adjudication
      ? item.statusLabel
      : { LIVE: '进行中', FINAL: '已结束', FINISHED: '已结束', SCHEDULED: '待开赛', READY: '赛前' }[
          item.status
        ] || item.statusLabel,
  };
}

function calendarRows(eventId, eventName, matches, venueName) {
  const preview = [];
  for (const m of matches) {
    if (
      !m ||
      !/^[a-zA-Z0-9_-]{43}$/.test(m.publicMatchId || '') ||
      (m.publicEventId && m.publicEventId !== eventId) ||
      m.adjudication ||
      !['SCHEDULED', 'READY'].includes(m.status)
    )
      continue;
    const starts = Date.parse(m.startsAt);
    if (!Number.isFinite(starts) || starts <= Date.now()) continue;
    const ends = Date.parse(m.endsAt);
    preview.push({
      eventId,
      eventName,
      publicMatchId: m.publicMatchId,
      label: (m.home?.teamName || '主队') + ' VS ' + (m.away?.teamName || '客队'),
      startLabel: api.publicTime(m.startsAt),
      starts,
      ends: Number.isFinite(ends) ? ends : null,
      venue: m.courtName || venueName || '',
    });
  }
  return calendar.decorate({ preview }).preview;
}

function reminder(slot) {
  if (!slot) return '';
  return slot.reserved ? '已预约' : slot.rescheduled ? '改期' : '提醒';
}

// Delegate both consent and storage to the live page. The getters re-check
// current rows after the dialog (revocation, a changed day or a new tip-off).
async function reserve(page, e, getRows) {
  if (page._reserving || page.hidden || page.closed || page.data.stale) return;
  const adapter = {
    get data() {
      return {
        liveOnly: true,
        liveError: page.data.stale || page.data.unavailable,
        liveBoard: { preview: getRows() },
      };
    },
    get _alive() {
      return !page.closed;
    },
    get _dirHidden() {
      return !!page.hidden;
    },
    setData(patch) {
      // Consumers rebuild their day from the shared receipt store on completion.
      const values = { ...patch };
      delete values['liveBoard.preview'];
      if (!page.closed) page.setData(values);
    },
  };
  page._reserving = true;
  try {
    await calendar.methods.reserve.call(adapter, e);
  } finally {
    page._reserving = false;
  }
}

function fixtures(event, view = '') {
  wx.navigateTo({
    url: '/pages/fixtures/index?event=' + api.publicId(event) + (view ? '&view=' + view : ''),
  });
}

function live(event, match) {
  wx.navigateTo({
    url:
      '/pages/watch/index?mode=live&event=' + api.publicId(event) + '&match=' + api.publicId(match),
  });
}

module.exports = { scoped, dayKey, dates, row, reminder, calendarRows, reserve, fixtures, live };
