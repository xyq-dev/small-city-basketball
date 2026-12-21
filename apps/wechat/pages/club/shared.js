const api = require('../../utils/api');
const ui = require('../../utils/ui');
const club = require('../../utils/club');
const { check, initials } = club;
const path = (id) => '/v1/clubs/' + api.uuid(id);
const post = async (url, body) => (await api.getClient().request(url, 'POST', body)).data;
const tag = (c) => ({ ...c, shortName: initials(c.name), captain: c.role === 'CAPTAIN' });
async function detail(id, captain = false) {
  const { data } = await api.getClient().request(path(id));
  check(
    club.validClub(data?.club) &&
      data.club.id === id &&
      Array.isArray(data.members) &&
      data.members.every(
        (m) =>
          m &&
          typeof m.memberName === 'string' &&
          club.role(m.role) &&
          typeof m.isSelf === 'boolean',
      ) &&
      Array.isArray(data.applications) &&
      data.applications.every((a) => club.validApplication(a) && a.clubId === id),
  );
  if (captain && data.club.role !== 'CAPTAIN') throw new Error('只有队长可以管理这支球队');
  return { ...data, club: tag(data.club) };
}
const base = {
  loading: true,
  ready: false,
  error: '',
  notice: '',
  loginRequired: false,
  busy: false,
  club: null,
};
function page(key, options) {
  const initial = { ...base, ...options.data };
  return {
    ...options,
    data: { ...initial },
    onLoad(q = {}) {
      this._url = '/pages/club/' + key;
      try {
        if (key !== 'list' && key !== 'join' && (key !== 'form' || q.id !== undefined)) {
          this._id = api.uuid(q.id);
          this._url += '?id=' + this._id;
        }
        options.init?.call(this, q);
      } catch (e) {
        this._invalid = ui.message(e);
      }
    },
    onSessionReset() {
      this._viewer = null;
      this._action = null;
      this._credential = null;
      this._contexts = [];
      this.setData({ ...initial, loading: false, loginRequired: true, error: '' });
    },
    onShow() {
      this._visible = true;
      if (this.data.busy || (this.data.ready && options.keepOnShow)) return;
      return this.refresh();
    },
    onHide() {
      this._visible = false;
    },
    onUnload() {
      this._visible = false;
      this._credential = null;
      this._ticket = null;
      ui.close(this);
    },
    async refresh() {
      if (this._closed || this.data.busy) return;
      if (this._invalid)
        return this.setData({ loading: false, error: this._invalid, expired: key === 'join' });
      this.setData({ loading: true, error: '', notice: '', ready: false, loginRequired: false });
      const session = await ui.session(this, this._url);
      if (this._closed || !session) return;
      this._viewer = session.user.id;
      const t = ui.begin(this);
      try {
        const state = await options.read.call(this, session);
        if (!ui.live(this, t)) return;
        const update = { ...state, ready: true, loading: false, loginRequired: false, error: '' };
        if (options.renderState) options.renderState.call(this, update);
        else this.setData(update);
      } catch (e) {
        if (ui.live(this, t))
          this.setData({
            loading: false,
            ready: false,
            error: ui.message(e),
            expired: e.code === 'CLUB_INVITE_INVALID',
          });
      }
    },
    login() {
      if (this._closed) return;
      if (options.beforeLogin) options.beforeLogin.call(this);
      // Replace the guest page so a back navigation cannot resurrect a stale invitation.
      wx.redirectTo({
        url: '/pages/account/index?returnTo=' + encodeURIComponent(ui.safeReturn(this._url)),
      });
    },
    canAct() {
      return (
        this._visible &&
        !this._closed &&
        this._viewer &&
        this.data.ready &&
        !this.data.busy &&
        !this.data.loading
      );
    },
    async write(run, done) {
      if (!this.canAct()) return;
      const t = ui.hold(this);
      this.setData({ busy: true, error: '', notice: '' });
      const current = () => ui.held(this, t);
      try {
        const result = await run(current);
        if (!current()) return;
        this.setData({ busy: false });
        return done.call(this, result);
      } catch (e) {
        if (current())
          this.setData({
            busy: false,
            error: ui.message(e),
            expired: e.code === 'CLUB_INVITE_INVALID',
          });
      }
    },
    async command(key) {
      if (this._action?.key === key) return this._action.id;
      const t = ui.guard(this);
      const id = await ui.uuid();
      if (!ui.held(this, t)) throw new Error('登录身份已变化');
      this._action = { key, id };
      return id;
    },
    invite() {
      if (this.canAct() && this.data.club?.captain)
        wx.navigateTo({ url: '/pages/club/invite?id=' + this._id });
    },
    review() {
      if (this.canAct() && this.data.club?.captain)
        wx.navigateTo({ url: '/pages/club/review?id=' + this._id });
    },
    scan() {
      club.scan();
    },
    myTeams() {
      wx.redirectTo({ url: '/pages/club/list' });
    },
    account() {
      wx.reLaunch({ url: '/pages/account/index' });
    },
  };
}
module.exports = { page, api, ui, club, detail, path, post, check, tag, initials };
