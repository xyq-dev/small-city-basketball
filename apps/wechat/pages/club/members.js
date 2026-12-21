const { page, ui, api, check, club, post, path, tag } = require('./shared');
const { badge } = require('./avatar');

function thumbnail(src) {
  return typeof src === 'string' &&
    src.length <= 10947 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(src)
    ? src
    : '';
}
const initial = { members: [], profileSharing: null, optionsOpen: false, managing: false };
Page(
  page('members', {
    data: initial,
    async read() {
      const { data } = await api.getClient().request(path(this._id) + '/roster-members');
      const { club: team, members, profileSharing } = data || {};
      check(
        club.validClub(team) &&
          team.id === this._id &&
          Array.isArray(members) &&
          members.length === team.memberCount &&
          members[0]?.role === 'CAPTAIN' &&
          members.every(
            (m) =>
              m &&
              typeof m.memberName === 'string' &&
              m.memberName.trim() &&
              club.role(m.role) &&
              typeof m.isSelf === 'boolean',
          ) &&
          members.filter((m) => m.isSelf).length === 1 &&
          members.find((m) => m.isSelf).role === team.role &&
          typeof profileSharing?.enabled === 'boolean' &&
          typeof profileSharing.hasProfile === 'boolean' &&
          Number.isSafeInteger(profileSharing.profileVersion) &&
          profileSharing.profileVersion >=
            (profileSharing.hasProfile || profileSharing.enabled ? 1 : 0) &&
          api.uuid(profileSharing.membershipId) === profileSharing.membershipId &&
          (team.role === 'CAPTAIN'
            ? profileSharing.membershipId === team.id
            : profileSharing.membershipId !== team.id),
      );
      return {
        ...initial,
        club: tag(team),
        profileSharing,
        members: members.map((m, index) => ({
          index,
          memberName: m.memberName,
          role: m.role,
          isSelf: m.isSelf,
          membershipId: team.role === 'CAPTAIN' ? m.membershipId : null,
          avatar: thumbnail(m.avatar),
          badge: badge(m.memberName),
        })),
      };
    },
    renderState({ members, ...state }) {
      // Bound each native bridge update, even when every member has an 8 KiB thumbnail.
      this.setData({ ...state, members: members.slice(0, 40) });
      for (let offset = 40; offset < members.length; offset += 40) {
        const patch = {};
        members.slice(offset, offset + 40).forEach((row, i) => {
          patch['members[' + (offset + i) + ']'] = row;
        });
        this.setData(patch);
      }
    },
    avatarError(e) {
      const i = Number(e.currentTarget.dataset.index);
      if (Number.isSafeInteger(i) && this.data.members[i]?.avatar)
        this.setData({ ['members[' + i + '].avatar']: '' });
    },
    manage() {
      if (this.canAct() && this.data.club.captain)
        this.setData({ managing: !this.data.managing, optionsOpen: false });
    },
    chooseSharing(e) {
      if (
        !this.canAct() ||
        this.data.managing ||
        !this.data.members[e.currentTarget.dataset.index]?.isSelf ||
        !this.data.profileSharing.enabled
      )
        return;
      this.setData({ optionsOpen: !this.data.optionsOpen });
    },
    async saveSharing(e) {
      if (
        !this.canAct() ||
        this.data.managing ||
        !this.data.members[e.currentTarget.dataset.index]?.isSelf
      )
        return;
      const share = this.data.profileSharing;
      if (share.enabled && !this.data.optionsOpen) return;
      if (!share.enabled && !share.hasProfile)
        return ui.open('roster-profile', { clubId: this._id });
      const visible = !share.enabled;
      return this.write(
        async () => {
          const changed = await post('/v1/me/roster-personal/team-display', {
            visible,
            clubId: this._id,
            membershipId: share.membershipId,
            profileVersion: share.profileVersion,
          });
          check(
            changed?.enabled === visible && changed.profileVersion === share.profileVersion + 1,
          );
        },
        function () {
          this.setData({ optionsOpen: false, members: [] });
          return this.refresh();
        },
      );
    },
    events() {
      if (this.canAct() && this.data.club.captain)
        wx.navigateTo({ url: '/pages/club/events?id=' + this._id });
    },
    async remove(e) {
      if (!this.canAct() || !this.data.club.captain || !this.data.managing) return;
      const id = e.currentTarget.dataset.id;
      const member = this.data.members.find(
        (m) => id && m.membershipId === id && m.role === 'MEMBER' && !m.isSelf,
      );
      if (
        !member ||
        !(await ui.confirmOp(
          this,
          '移出队员',
          '确认将「' + member.memberName + '」移出球队？已经提交的赛事名单不会改变。',
        ))
      )
        return;
      if (
        !this.canAct() ||
        !this.data.managing ||
        !this.data.members.some((m) => m.membershipId === id)
      )
        return;
      return this.write(
        async () => {
          const result = await post(path(this._id) + '/members/' + api.uuid(id) + '/remove', {});
          check(
            club.validApplication(result) &&
              result.id === id &&
              result.clubId === this._id &&
              result.status === 'REMOVED',
          );
        },
        function () {
          return this.refresh();
        },
      );
    },
  }),
);
