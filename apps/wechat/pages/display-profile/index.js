const api = require('../../utils/api');
const ui = require('../../utils/ui');
const display = require('../../utils/display-profile');

const initial = {
  nickname: '',
  avatar: '',
  fallbackName: '篮球爱好者',
  loaded: false,
  busy: false,
  loading: false,
  loginRequired: false,
  error: '',
  conflict: false,
  avatarChanged: false,
};

Page({
  data: { ...initial },
  onShow() {
    if (!this.data.loaded && !this.data.busy) return this.load();
  },
  onUnload() {
    ui.close(this);
    this.owner = null;
  },
  onSessionReset() {
    this.owner = null;
    this.setData({ ...initial, loginRequired: true });
  },
  login() {
    ui.login('/pages/display-profile/index');
  },
  async load() {
    if (this._closed || this.data.busy) return;
    const token = ui.begin(this);
    this.owner = null;
    this.setData({ ...initial, loading: true });
    const session = await ui.session(this, '/pages/display-profile/index');
    if (!session || !ui.live(this, token)) return;
    try {
      const profile = await display.profile();
      if (!ui.live(this, token) || api.getClient().viewerId() !== session.user.id) return;
      this.version = profile.version;
      this.owner = ui.guard(this);
      this.setData({
        loaded: true,
        nickname: profile.nickname || '',
        avatar: profile.avatar || '',
        fallbackName: session.user.displayName?.trim() || '篮球爱好者',
      });
    } catch (error) {
      if (ui.live(this, token)) this.setData({ error: ui.message(error) });
    } finally {
      if (ui.live(this, token)) this.setData({ loading: false });
    }
  },
  editable() {
    return ui.held(this, this.owner) && this.data.loaded && !this.data.busy && !this.data.conflict;
  },
  async chooseAvatar(event) {
    if (!this.editable() || !event.detail?.avatarUrl) return;
    const owner = this.owner;
    this.setData({ busy: true, error: '' });
    try {
      const avatar = await display.avatarData(event.detail.avatarUrl);
      if (ui.held(this, owner)) this.setData({ avatar, avatarChanged: true });
    } catch {
      if (ui.held(this, owner))
        this.setData({ error: '无法读取这张头像，请换一张 256 KB 以内的 JPG 或 PNG 图片。' });
    } finally {
      if (ui.held(this, owner)) this.setData({ busy: false });
    }
  },
  clearAvatar() {
    if (this.editable()) this.setData({ avatar: '', avatarChanged: true, error: '' });
  },
  nicknameReview(event) {
    if (event.detail?.pass === false && this.editable())
      this.setData({ nickname: '', error: '请换一个昵称。' });
  },
  input(event) {
    if (this.editable() && typeof event.detail?.value === 'string')
      this.setData({ nickname: event.detail.value });
  },
  async save(event) {
    if (!this.editable()) return;
    const nickname = (event.detail.value.nickname || '').trim();
    if (Array.from(nickname).length > 16) {
      this.setData({ error: '昵称最多 16 个字。' });
      return;
    }
    const body = { nickname: nickname || null, version: this.version };
    if (this.data.avatarChanged) body.avatar = this.data.avatar || null;
    const token = ui.hold(this);
    this.setData({ busy: true, error: '' });
    try {
      const saved = await display.profile(body);
      if (!ui.held(this, token)) return;
      this.version = saved.version;
      this.setData({
        nickname: saved.nickname || '',
        avatar: saved.avatar || '',
        avatarChanged: false,
      });
      this.back();
    } catch (error) {
      if (ui.held(this, token)) {
        const conflict = error.status === 409;
        this.setData({
          conflict,
          error: conflict ? '资料已在其他设备更新，请重新读取后再编辑。' : ui.message(error),
        });
      }
    } finally {
      if (ui.held(this, token)) this.setData({ busy: false });
    }
  },
  back() {
    wx.navigateBack({ fail: () => wx.redirectTo({ url: '/pages/account/index' }) });
  },
});
