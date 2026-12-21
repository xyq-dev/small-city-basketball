const { page, post, club, tag, ui, api, check } = require('./shared');
// Reopen a single invitation after login. Do not write its token to storage, page
// data, a return URL, or logs. A fresh scan always replaces the pending handoff.
let pending;
Page(
  page('join', {
    data: { avatar: '', memberName: '', application: null, expired: false },
    init(q) {
      const prev = pending;
      pending = null;
      this._ticket = club.token(
        q.scene === undefined && prev && prev.until > Date.now() ? prev.token : q.scene,
      );
    },
    beforeLogin() {
      pending = { token: this._ticket, until: Date.now() + 10 * 60 * 1000 };
    },
    async read() {
      const item = await post('/v1/club-invitations/resolve', { token: this._ticket });
      check(
        club.summary(item) &&
          (item.role === null || club.role(item.role)) &&
          (item.application === null ||
            (club.validApplication(item.application) && item.application.clubId === item.id)),
      );
      const profile =
        !item.application && !item.role
          ? await require('../../utils/display-profile')
              .profile()
              .catch(() => null)
          : null;
      const shown = profile?.nickname || '';
      const memberName =
        item.application?.memberName ||
        (!shown.includes('@') && shown !== '篮球爱好者'
          ? Array.from(shown).slice(0, 16).join('')
          : '');
      return {
        club: tag(item),
        avatar: profile?.avatar || '',
        memberName,
        application: item.application,
        expired: false,
      };
    },
    input(e) {
      this.setData({ memberName: e.detail.value });
    },
    apply() {
      const memberName = this.data.memberName.trim();
      if (
        !this.canAct() ||
        this.data.club.role ||
        this.data.expired ||
        this.data.application?.status === 'PENDING'
      )
        return;
      if (!memberName || Array.from(memberName).length > 16)
        return this.setData({ error: '请填写 1–16 个字的队内称呼' });
      return this.write(
        async (current) => {
          const clientRequestId = await this.command(memberName);
          if (!current()) return;
          const result = await post('/v1/club-invitations/apply', {
            token: this._ticket,
            memberName,
            clientRequestId,
          });
          check(club.validApplication(result) && result.clubId === this.data.club.id);
          return result;
        },
        function (result) {
          this._action = null;
          this.setData({ application: result });
        },
      );
    },
    async withdraw() {
      const a = this.data.application;
      if (
        !this.canAct() ||
        a?.status !== 'PENDING' ||
        !(await ui.confirmOp(this, '撤回申请', '撤回后，队长将无法通过此次申请。'))
      )
        return;
      if (this.data.application?.id !== a.id) return;
      return this.write(
        async () => {
          const result = await post('/v1/club-applications/' + api.uuid(a.id) + '/withdraw', {});
          check(
            club.validApplication(result) && result.status === 'WITHDRAWN' && result.id === a.id,
          );
          return result;
        },
        function (result) {
          this._action = null;
          this.setData({ application: result, notice: '已撤回入队申请' });
        },
      );
    },
    player() {
      if (this.canAct() && this.data.club.role)
        ui.open('roster-profile', { clubId: this.data.club.id });
    },
    team() {
      if (this.canAct() && this.data.club.role) club.open(this.data.club.id);
    },
  }),
);
