const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');

function organizing(org) {
  return org.role === 'ORG_OWNER' || org.role === 'ORG_ADMIN';
}

// Always re-read the session on return. Page data, draft ownership and navigation
// must stay bound to the same actor even if two refreshes finish out of order.
function privatePage(options) {
  const initial = { loading: true, ready: false, loginRequired: false, error: '', ...options.data };
  return {
    ...options,
    data: { ...initial },
    onShow() {
      this._visible = true;
      return this.refresh();
    },
    onHide() {
      this._visible = false;
      this._load++;
      this._confirmOp = (this._confirmOp || 0) + 1;
    },
    onUnload() {
      this._visible = false;
      this._viewer = null;
      options.clear?.call(this);
      ui.close(this);
    },
    onSessionReset() {
      this._load++;
      this._viewer = null;
      options.clear?.call(this);
      this.setData({ ...initial, loading: false, loginRequired: true });
    },
    async refresh() {
      if (!this._visible || this._closed) return;
      const client = api.getClient();
      const generation = (this._load = (this._load || 0) + 1);
      const active = () => !this._closed && this._visible && generation === this._load;
      const previous = this.canAct() ? options.snapshot?.call(this) : null;
      const previousActor = this._viewer;
      this._viewer = null;
      options.clear?.call(this);
      this.setData({ ...initial, ...(previous?.tab ? { tab: previous.tab } : {}) });
      if (!client.hasSession()) return this.onSessionReset();
      try {
        const session = await events.session(client);
        if (!active()) return;
        if (
          session.passwordChangeRequired ||
          session.user.id !== client.viewerId() ||
          !client.hasSession()
        )
          return this.onSessionReset();
        this._viewer = session.user.id;
        this._token = ui.begin(this);
        const current = () => active() && this.currentActor();
        const state = await options.read.call(
          this,
          session,
          current,
          previousActor === this._viewer ? previous : null,
        );
        if (!current()) return;
        this.setData({ ...state, loading: false, ready: true });
        return options.afterRead?.call(this, previous);
      } catch (error) {
        if (!active()) return;
        if (error.status === 401 || error.code === 'SESSION_CHANGED' || !client.hasSession())
          return this.onSessionReset();
        this.setData({ loading: false, error: ui.message(error) });
      }
    },
    currentActor() {
      const client = api.getClient();
      return (
        this._visible &&
        !!this._viewer &&
        ui.live(this, this._token) &&
        this._viewer === client.viewerId() &&
        client.hasSession()
      );
    },
    canAct() {
      return this.data.ready && !this.data.loading && this.currentActor();
    },
    login() {
      ui.login('/pages/my-events/index');
    },
    back() {
      wx.navigateBack({ delta: 1, fail: () => ui.open(options.returnTo) });
    },
  };
}

module.exports = { privatePage, organizing };
