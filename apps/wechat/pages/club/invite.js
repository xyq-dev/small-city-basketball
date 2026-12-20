const { page, detail, path, post, club, ui, check } = require('./shared');
function environment() {
  const version = wx.getAccountInfoSync?.().miniProgram?.envVersion;
  if (!['release', 'trial', 'develop'].includes(version)) throw new Error('无法确认版本');
  return version;
}
Page(
  page('invite', {
    data: { image: '', qrLoading: false, issued: false, expires: '', previous: '', codeError: '' },
    keepOnShow: true,
    async read() {
      const { club: c } = await detail(this._id, true);
      this._credential = null;
      return {
        club: c,
        previous: c.activeInviteUntil ? ui.localTime(c.activeInviteUntil, true) : '',
        issued: false,
        image: '',
        qrLoading: false,
        codeError: '',
      };
    },
    async issue() {
      if (!this.canAct() || !this.data.club.captain) return;
      if (
        (this._credential || this.data.previous) &&
        !(await ui.confirmOp(
          this,
          '更换队码',
          '上一次的队码和分享卡片将立即失效。已提交的入队申请不受影响。',
        ))
      )
        return;
      return this.write(
        async () => {
          this._credential = null;
          this.setData({ issued: false, image: '', qrLoading: false, codeError: '' });
          const value = await post(path(this._id) + '/invite', { version: this.data.club.version });
          check(
            Number.isSafeInteger(value?.version) && Number.isFinite(Date.parse(value.expiresAt)),
          );
          return {
            token: club.token(value.token),
            version: value.version,
            expiresAt: value.expiresAt,
          };
        },
        function (result) {
          this._credential = result;
          this.setData({
            issued: true,
            expires: ui.localTime(result.expiresAt, true),
            club: { ...this.data.club, version: result.version },
          });
          return this.qrcode();
        },
      );
    },
    async qrcode() {
      const invite = this._credential;
      if (!invite || this._closed || this.data.busy || this.data.qrLoading) return;
      const guard = ui.guard(this);
      const current = () => ui.held(this, guard) && this._credential === invite;
      this.setData({ qrLoading: true, codeError: '', image: '' });
      try {
        const result = await post('/v1/club-invitations/qrcode', {
          token: invite.token,
          envVersion: environment(),
        });
        if (!current()) return;
        check(
          typeof result?.image === 'string' &&
            result.image.length <= 900000 &&
            /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(result.image),
        );
        this.setData({ image: result.image });
      } catch {
        if (current()) this.codeFailed();
      } finally {
        if (current()) this.setData({ qrLoading: false });
      }
    },
    codeFailed() {
      if (this._credential)
        this.setData({ image: '', codeError: '小程序码暂时无法显示，可先发邀请卡片给队友。' });
    },
    onShareAppMessage() {
      const invite = this._credential;
      if (
        !this._closed &&
        this.data.club?.captain &&
        invite &&
        Date.parse(invite.expiresAt) > Date.now()
      ) {
        return {
          title: '邀请你加入' + this.data.club.name,
          path: '/pages/club/join?scene=' + invite.token,
          imageUrl: '/assets/approved-ui/icon-basketball-orange.png',
        };
      }
      return { title: '小城市篮球', path: '/pages/home/index' };
    },
  }),
);
