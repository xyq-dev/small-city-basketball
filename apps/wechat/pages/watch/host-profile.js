// A public organizer profile is a link to a homepage, not proof of an active stream.
function profileFor(match) {
  if (!match || match.status !== 'LIVE' || match.adjudication) return null;
  return publicProfile(match.channelProfile);
}

function publicProfile(profile) {
  const { name, finderUserName } = profile || {};
  if (
    typeof name !== 'string' ||
    name !== name.trim() ||
    !/^[\p{Script=Han}A-Za-z0-9 _·-]{1,40}$/u.test(name) ||
    !/[\p{Script=Han}A-Za-z0-9]/u.test(name) ||
    typeof finderUserName !== 'string' ||
    !/^sph[A-Za-z0-9]{5,64}$/.test(finderUserName)
  )
    return null;
  return { name, finderUserName };
}

const validPoints = (n) => Number.isSafeInteger(n) && n >= 0;

// Project the same scoring revision as the main score. Never derive a quarter
// by subtracting totals: an official correction may affect any earlier period.
function hostScore(match, snapshot) {
  const { periodScores, regulationPeriods, score } = match;
  const current = snapshot?.clock.period;
  const scored = validPoints(score?.home) && validPoints(score?.away);
  const display = {
    total: scored ? score.home + ' – ' + score.away : 'VS',
    home: scored ? score.home : '—',
    away: scored ? score.away : '—',
    columns: [],
  };
  if (
    !scored ||
    !current ||
    !Number.isInteger(regulationPeriods) ||
    regulationPeriods < 1 ||
    regulationPeriods > 8 ||
    !Array.isArray(periodScores) ||
    periodScores.length !== current ||
    periodScores.some(
      (p, i) => p?.period !== i + 1 || !validPoints(p.home) || !validPoints(p.away),
    ) ||
    ['home', 'away'].some((side) => periodScores.reduce((n, p) => n + p[side], 0) !== score[side])
  )
    return display;
  const labels = ['一', '二', '三', '四', '五', '六', '七', '八'];
  for (let period = 1; period <= Math.max(current, regulationPeriods); period++) {
    const stats = periodScores[period - 1];
    display.columns.push({
      period,
      active: period === current,
      title:
        period > regulationPeriods
          ? '加时' + (period - regulationPeriods)
          : labels[period - 1] + '节',
      home: stats?.home ?? '—',
      away: stats?.away ?? '—',
    });
  }
  return display;
}

const methods = {
  openHostProfile(e) {
    const { event, match, profileId } = e.currentTarget.dataset;
    const current = () => {
      const { liveBoard, liveOnly, uiPreview, liveError, channelMatch, filtersOpen } = this.data;
      if (
        !liveOnly ||
        uiPreview ||
        liveError ||
        channelMatch ||
        filtersOpen ||
        this._dirHidden ||
        !this._alive ||
        this._liveEvent?.publicEventId !== event ||
        liveBoard.eventId !== event
      )
        return null;
      return liveBoard.current.find((r) => r.eventId === event && r.publicMatchId === match)
        ?.channelProfile;
    };
    const profile = current();
    if (!profile) return;
    // Keep the native user gesture. A stale read must require another tap;
    // never auto-open a possibly different account after an async refresh.
    const age = Date.now() - this._boardReceivedAt;
    if (!Number.isFinite(age) || age < 0 || age >= 10000) {
      wx.showToast({ title: '请刷新后再试', icon: 'none' });
      if (!this._liveBusy) return this.refreshLiveBoard('');
      return;
    }
    const { name, finderUserName } = profile;
    // setData and native rendering are asynchronous. Reject a tap from an old
    // button if the scoreboard already contains a different organizer ID.
    if (profileId !== finderUserName) return;
    const fail = (err) => {
      if (/cancel/i.test(err?.errMsg || '') || current()?.finderUserName !== finderUserName) return;
      wx.showModal({
        title: '暂时无法打开视频号',
        content: '请在微信视频号搜索「' + name + '」，进入主页查看是否开播。',
        showCancel: false,
      });
    };
    if (typeof wx.openChannelsUserProfile !== 'function') return fail();
    try {
      this._hostFocus = match;
      wx.openChannelsUserProfile({ finderUserName, fail });
    } catch {
      fail();
    }
  },
  onShareAppMessage(e) {
    const imageUrl = '/assets/livewx/cover.jpg';
    const { event, match } = e?.target?.dataset || {};
    const row = this.data.liveBoard.current?.find(
      (r) => r.publicMatchId === match && r.eventId === event,
    );
    if (
      !row?.channelProfile ||
      this.data.uiPreview ||
      this.data.liveError ||
      this._dirHidden ||
      this._liveEvent?.publicEventId !== event
    )
      return {
        title: '小城市篮球',
        path: '/pages/watch/index' + (this.data.liveOnly ? '?mode=live' : ''),
        imageUrl,
      };
    return {
      title: row.eventName + ' · ' + row.label,
      path: '/pages/watch/index?mode=live&event=' + row.eventId + '&match=' + row.publicMatchId,
      imageUrl,
    };
  },
};

module.exports = { publicProfile, profileFor, hostScore, methods };
