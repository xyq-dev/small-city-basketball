const api = require('../../utils/api');
const { publicProfile } = require('./host-profile');

const initial = { ceremony: null, ceremonyNames: [], ceremonyError: false, ceremonyLoading: false };
const unknown = '暂时无法确认开播状态，可到视频号主页查看';
const visible = (p) => p._alive && !p._dirHidden && p.data.liveOnly && !p.data.uiPreview;
const fresh = (at, ttl) => Number.isFinite(at) && Date.now() >= at && Date.now() - at < ttl;
const active = (p, item) =>
  visible(p) && p._ceremony === item && item.until > Date.now() && fresh(p._ceremonyAt, 10000);

function rows(data) {
  if (!Array.isArray(data)) throw new Error('开幕式列表无效');
  const result = [];
  for (const raw of data) {
    const profile = publicProfile(raw);
    if (
      !profile ||
      typeof raw.expiresAt !== 'string' ||
      typeof raw.eventName !== 'string' ||
      !raw.eventName.trim()
    )
      continue;
    const until = Date.parse(raw.expiresAt);
    if (!(until > Date.now())) continue;
    let id;
    try {
      id = api.publicId(raw.publicEventId);
    } catch {
      continue;
    }
    if (!result.some((r) => r.id === id))
      result.push({ ...profile, id, eventName: raw.eventName, until });
  }
  return result;
}

// Room identifiers stay off the render bridge, share paths and storage.
function render(p) {
  const item = p._ceremony;
  p.setData({
    ceremony: item && {
      key: item.key,
      eventName: item.eventName,
      name: item.name,
      live: !!item.room,
      note: item.note,
      index: p._ceremonies.findIndex((r) => r.id === item.id),
    },
    ceremonyNames: p._ceremonies.map((r) => r.eventName),
    ceremonyLoading: false,
    ceremonyError: false,
  });
}

// Prefetch only the selected ceremony. Navigation must stay inside a later user tap.
function check(p, item) {
  item.checked = Date.now();
  const request = (item.pending = {});
  function finish(info) {
    if (!active(p, item) || item.pending !== request) return;
    item.pending = null;
    const valid = (value) => typeof value === 'string' && !!value && value.trim() === value;
    if (info?.status === 2 && valid(info.feedId) && valid(info.nonceId)) {
      item.room = { feedId: info.feedId, nonceId: info.nonceId };
      item.roomAt = Date.now();
      item.note = '';
    } else {
      item.room = null;
      item.note = info?.status === 3 ? '视频号当前未直播，可到主页查看' : unknown;
    }
    render(p);
  }
  if (typeof wx.getChannelsLiveInfo !== 'function' || typeof wx.openChannelsLive !== 'function')
    return finish();
  try {
    wx.getChannelsLiveInfo({
      finderUserName: item.finderUserName,
      success: finish,
      fail: () => finish(),
    });
  } catch {
    finish();
  }
}

function select(p, list, id = p._ceremony?.id) {
  p._ceremonies = list;
  const next = list.find((r) => r.id === id) || list[0];
  const old = p._ceremony;
  if (!next) p._ceremony = null;
  else if (!old || Object.keys(next).some((key) => next[key] !== old[key])) {
    p._ceremonyKey = (p._ceremonyKey || 0) + 1;
    p._ceremony = { ...next, key: p._ceremonyKey, note: '正在确认视频号直播状态' };
  }
  render(p);
  if (p._ceremony && !fresh(p._ceremony.checked, 15000)) check(p, p._ceremony);
}

function clear(p, error) {
  p._ceremony = null;
  p._ceremonies = [];
  if (p._alive && p.data.liveOnly) p.setData({ ...initial, ceremonyError: error });
}

function reset(p) {
  p._ceremonyRead = null;
  p._ceremonyAt = null;
  clear(p, false);
}

// Share the watch page's visible-only timer. Keep polling even without a match.
function tick(p) {
  if (!visible(p)) return;
  const list = p._ceremonies || [];
  if (list.length && !fresh(p._ceremonyAt, 10000)) clear(p, true);
  else if (list.some((r) => r.until <= Date.now()))
    select(
      p,
      list.filter((r) => r.until > Date.now()),
    );
  const item = p._ceremony;
  if (item?.pending && !fresh(item.checked, 8000)) {
    item.pending = null;
    item.room = null;
    item.note = unknown;
    render(p);
  }
  if (!fresh(p._ceremonyAt, item || p.data.ceremonyError ? 6000 : 20000)) p.refreshCeremonies();
}

const methods = {
  async refreshCeremonies() {
    if (!visible(this) || this._ceremonyRead) return;
    const request = (this._ceremonyRead = {});
    const at = Date.now();
    if (this._ceremonyAt == null) this.setData({ ceremonyLoading: true });
    try {
      const { data } = await api.getClient().requestPublic('/v1/public/ceremonies');
      if (this._ceremonyRead !== request || !visible(this)) return;
      this._ceremonyAt = at;
      if (!fresh(at, 10000)) return clear(this, true);
      select(this, rows(data));
    } catch {
      if (this._ceremonyRead !== request || !visible(this)) return;
      this._ceremonyAt = at;
      clear(this, true);
    } finally {
      if (this._ceremonyRead === request) this._ceremonyRead = null;
    }
  },
  switchCeremony(e) {
    const item = this._ceremony;
    if (!item || !active(this, item) || this.data.filtersOpen || this.data.channelMatch) return;
    const next = this._ceremonies[e.detail?.value];
    if (next && next.until > Date.now()) select(this, this._ceremonies, next.id);
  },
  ceremonyAction(e) {
    const { key, action } = e.currentTarget.dataset;
    const item = this._ceremony;
    if (
      !item ||
      item.key !== key ||
      !visible(this) ||
      this.data.filtersOpen ||
      this.data.channelMatch
    )
      return;
    if (!active(this, item)) {
      clear(this, false);
      wx.showToast({ title: '正在更新开幕式入口', icon: 'none' });
      return this.refreshCeremonies();
    }
    const { finderUserName, name, room } = item;
    const fail = (error) => {
      if (!active(this, item) || /cancel/i.test(error?.errMsg || '')) return;
      if (action === 'live') {
        if (item.room !== room) return;
        item.room = null;
        item.note = '直播间暂时无法打开，请到视频号主页查看';
        render(this);
      } else {
        wx.showModal({
          title: '请在微信视频号搜索',
          content: '搜索「' + name + '」，进入主页查看直播。',
          showCancel: false,
        });
      }
    };
    try {
      if (action === 'copy') return wx.setClipboardData({ data: name, fail });
      if (action === 'profile') return wx.openChannelsUserProfile({ finderUserName, fail });
      if (action !== 'live' || !item.room) return;
      if (!fresh(item.roomAt, 24000)) {
        item.room = null;
        item.note = '正在确认视频号直播状态，请稍后再点';
        render(this);
        if (!item.pending) check(this, item);
        return;
      }
      wx.openChannelsLive({ finderUserName, ...item.room, fail });
    } catch {
      fail();
    }
  },
};

module.exports = { initial, methods, reset, tick };
