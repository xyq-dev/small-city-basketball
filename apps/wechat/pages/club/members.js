const { page, ui, api, check, club, post, path, tag } = require('./shared');
const display = require('../../utils/display-profile');
const { badge } = require('./avatar');

function thumbnail(src) {
  return typeof src === 'string' &&
    src.length <= 10947 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(src)
    ? src
    : '';
}
const initial = { members: [], avatarSharing: null, preview: null, managing: false };
Page(
  page('members', {
    data: initial,
    async read() {
      const { data } = await api.getClient().request(path(this._id) + '/members');
      const { club: team, members, avatarSharing } = data || {};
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
          typeof avatarSharing?.enabled === 'boolean' &&
          Number.isSafeInteger(avatarSharing.revision) &&
          avatarSharing.revision >= 0 &&
          (team.role === 'CAPTAIN'
            ? avatarSharing.membershipId === null
            : !!avatarSharing.membershipId &&
              api.uuid(avatarSharing.membershipId) === avatarSharing.membershipId),
      );
      return {
        ...initial,
        club: tag(team),
        avatarSharing,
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
        this.setData({ managing: !this.data.managing, preview: null });
    },
    async chooseSharing(e) {
      const self = this.data.members[e.currentTarget.dataset.index];
      if (!this.canAct() || !self?.isSelf || this.data.managing) return;
      if (this.data.preview) return this.cancelSharing();
      if (this.data.avatarSharing.enabled) return this.setData({ preview: { useName: true } });
      return this.write(
        () => display.profile(),
        function (profile) {
          if (!this._visible) return;
          this.setData({ managing: false, preview: profile });
        },
      );
    },
    cancelSharing() {
      if (this.canAct()) this.setData({ preview: null });
    },
    previewError() {
      if (this.data.preview?.avatar)
        this.setData({ preview: null, error: '无法显示头像，请重新选择' });
    },
    editProfile() {
      if (this.canAct()) ui.open('display-profile');
    },
    async saveSharing() {
      if (!this.canAct()) return;
      const { avatarSharing: share, preview } = this.data;
      const visible = !share.enabled;
      if (!preview || (visible && (!preview.avatar || !preview.version))) return;
      return this.write(
        async () => {
          const changed = await post(path(this._id) + '/member-avatar', {
            visible,
            membershipId: share.membershipId,
            expectedRevision: share.revision,
            profileVersion: visible ? preview.version : null,
          });
          check(
            changed?.enabled === visible &&
              changed.membershipId === share.membershipId &&
              changed.revision === share.revision + 1,
          );
        },
        function () {
          this.setData({ preview: null });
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
