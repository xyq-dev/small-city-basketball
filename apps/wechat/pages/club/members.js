const { page, detail, ui, api, check, club, post, path } = require('./shared');
Page(
  page('members', {
    data: { members: [] },
    async read() {
      const { club, members } = await detail(this._id);
      return {
        club,
        members: members.map((m, i) => ({
          ...m,
          index: i,
          initial: Array.from(m.memberName)[0] || '球',
        })),
      };
    },
    events() {
      if (this.canAct() && this.data.club.captain)
        wx.navigateTo({ url: '/pages/club/events?id=' + this._id });
    },
    async remove(e) {
      if (!this.canAct() || !this.data.club.captain) return;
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
      if (!this.data.members.some((m) => m.membershipId === id)) return;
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
