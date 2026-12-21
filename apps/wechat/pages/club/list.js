const { page, club, ui, post, api, check, tag } = require('./shared');
const labels = {
  PENDING: '等待队长确认',
  WITHDRAWN: '已撤回',
  REJECTED: '未通过',
  APPROVED: '已加入',
  REMOVED: '已移出',
};
Page(
  page('list', {
    data: { clubs: [], applications: [] },
    async read() {
      const data = await club.list();
      return {
        clubs: data.clubs.map(tag),
        applications: data.applications
          .filter((a) => a.status !== 'APPROVED')
          .map((a) => ({ ...a, label: labels[a.status] })),
      };
    },
    create() {
      if (this.canAct()) wx.navigateTo({ url: '/pages/club/form' });
    },
    official() {
      if (this.canAct()) ui.open('teams');
    },
    player(e) {
      const clubId = e.currentTarget.dataset.id;
      if (this.canAct() && this.data.clubs.some((c) => c.id === clubId))
        ui.open('roster-profile', { clubId });
    },
    team(e) {
      if (this.canAct() && this.data.clubs.some((c) => c.id === e.currentTarget.dataset.id))
        club.open(e.currentTarget.dataset.id);
    },
    reviewItem(e) {
      const id = e.currentTarget.dataset.id;
      if (this.canAct() && this.data.clubs.some((c) => c.id === id && c.captain))
        wx.navigateTo({ url: '/pages/club/review?id=' + id });
    },
    async withdraw(e) {
      const id = e.currentTarget.dataset.id;
      const a = this.data.applications.find((x) => x.id === id && x.status === 'PENDING');
      if (
        !a ||
        !this.canAct() ||
        !(await ui.confirmOp(this, '撤回申请', '确认撤回加入「' + a.clubName + '」的申请？'))
      )
        return;
      if (!this.data.applications.some((x) => x.id === id && x.status === 'PENDING')) return;
      return this.write(
        async () => {
          const result = await post('/v1/club-applications/' + api.uuid(id) + '/withdraw', {});
          check(club.validApplication(result) && result.id === id && result.status === 'WITHDRAWN');
        },
        function () {
          return this.refresh();
        },
      );
    },
  }),
);
