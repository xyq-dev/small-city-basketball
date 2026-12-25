// A local receipt records a successful write, never a server subscription.
// No calendar read, account identity, names, locations or contact details are stored.
const storageKey = 'scb.watch.calendar.v1';

function receipts() {
  try {
    const rows = wx.getStorageSync(storageKey);
    if (Array.isArray(rows))
      return rows.filter(
        (r) => r && typeof r.key === 'string' && Number.isFinite(r.starts) && r.starts > Date.now(),
      );
  } catch {}
  return [];
}

function key(row) {
  return row.eventId + '/' + row.publicMatchId;
}

function decorate(view, saved = receipts()) {
  for (const row of view.preview) {
    const last = saved.find((entry) => entry.key === key(row));
    row.reserved = !!last && last.starts === row.starts;
    row.rescheduled = !!last && !row.reserved;
  }
  return view;
}

function request(method, options) {
  return new Promise((resolve, reject) => {
    wx[method]({ ...options, success: resolve, fail: reject });
  });
}

function failNote(err) {
  if (/cancel/i.test(err?.errMsg || '')) return '已取消，未添加提醒。';
  if (Number(err?.errno) === 112) return '当前版本尚未开放日历权限，请稍后再试。';
  if (/denied|permission|auth deny/i.test(err?.errMsg || ''))
    return '未添加提醒。请在微信小程序设置及系统设置中允许添加日历。';
  return '日历添加失败，请检查日历权限后重试。';
}

const methods = {
  async reserve(e) {
    if (!this.data.liveOnly || this.data.uiPreview || this._reserving || this._dirHidden) return;
    const { event, match } = e.currentTarget.dataset;
    const find = () =>
      this.data.liveBoard.preview.find((r) => r.eventId === event && r.publicMatchId === match);
    const row = find();
    if (
      !row ||
      row.overdue ||
      !Number.isFinite(row.starts) ||
      row.starts <= Date.now() ||
      this.data.liveError
    )
      return;
    if (typeof wx.addPhoneCalendar !== 'function') {
      this.setData({ remindNote: '当前设备不支持加入日历，请手动记录本场比赛时间。' });
      return;
    }
    this._reserving = true;
    this.setData({ reserving: match, remindNote: '' });
    const active = () => this._alive !== false && !this._dirHidden && find()?.starts === row.starts;
    const offset = row.starts - Date.now() > 600000 ? 600 : 0;
    const when = offset ? '开赛前 10 分钟' : '开赛时';
    try {
      const choice = await request('showModal', {
        title: row.reserved ? '本场已加入手机日历' : '预约本场比赛',
        content: row.reserved
          ? '请在手机日历中修改或删除提醒。若已手动删除，可清除本机预约标记，此操作不会删除日历事件。'
          : (row.rescheduled ? '比赛时间已变，请先手动删除旧日程。' : '') +
            row.label +
            ' · ' +
            row.startLabel +
            '（北京时间）。加入手机日历，' +
            when +
            '提醒。赛程变更后需重新预约。',
        confirmText: row.reserved ? '清除标记' : '加入日历',
        cancelText: row.reserved ? '保留' : '取消',
      });
      if (!choice.confirm || !active()) return;
      if (!row.reserved) {
        if (this.data.liveError || row.starts <= Date.now()) {
          this.setData({ remindNote: '赛程已更新，请重新核对比赛。' });
          return;
        }
        await request('addPhoneCalendar', {
          title: row.label,
          description: row.eventName + ' · 请在小程序确认最新赛程',
          startTime: Math.floor(row.starts / 1000),
          ...(Number.isFinite(row.ends) && row.ends > row.starts
            ? { endTime: Math.floor(row.ends / 1000) }
            : {}),
          location: row.venue || '',
          alarm: true,
          alarmOffset: row.starts - Date.now() > offset * 1000 ? offset : 0,
        });
      }
      const saved = receipts().filter((r) => r.key !== key(row));
      if (!row.reserved) saved.unshift({ key: key(row), starts: row.starts });
      let note = row.reserved
        ? '已清除标记，日历事件请在手机日历中管理。'
        : '已加入手机日历。赛程变更后请重新预约。';
      try {
        wx.setStorageSync(storageKey, saved.slice(0, 200));
      } catch {
        note = row.reserved ? '本机标记清除失败。' : '日历已添加，本机标记保存失败，请勿重复添加。';
        if (row.reserved) {
          if (active()) this.setData({ remindNote: note });
          return;
        }
      }
      if (active()) {
        const view = decorate(
          { preview: this.data.liveBoard.preview.map((r) => ({ ...r })) },
          saved,
        );
        this.setData({ 'liveBoard.preview': view.preview, remindNote: note });
      }
    } catch (err) {
      if (active()) this.setData({ remindNote: failNote(err) });
    } finally {
      this._reserving = false;
      if (this._alive !== false) this.setData({ reserving: '' });
    }
  },
};
module.exports = { decorate, methods };
