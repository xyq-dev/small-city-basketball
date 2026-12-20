const { page, detail, club, check, post, ui, api } = require('./shared');
Page(
  page('review', {
    data: { pending: [] },
    async read() {
      const { club, applications } = await detail(this._id, true);
      return {
        club,
        pending: applications
          .filter((a) => a.status === 'PENDING')
          .map((a) => ({
            ...a,
            initial: Array.from(a.memberName)[0] || '球',
            created: ui.localTime(a.createdAt, true),
          })),
      };
    },
    async decide(e) {
      if (!this.canAct() || !this.data.club.captain) return;
      const { id, decision } = e.currentTarget.dataset;
      const applicant = this.data.pending.find((a) => a.id === id);
      if (!applicant || !['APPROVE', 'REJECT'].includes(decision)) return;
      if (
        decision === 'REJECT' &&
        !(await ui.confirmOp(
          this,
          '拒绝入队申请',
          '确认拒绝「' + applicant.memberName + '」加入球队？',
        ))
      )
        return;
      if (!this.data.pending.some((a) => a.id === applicant.id)) return;
      return this.write(
        async () => {
          const result = await post('/v1/club-applications/' + api.uuid(id) + '/review', {
            decision,
          });
          check(
            club.validApplication(result) &&
              result.id === id &&
              result.clubId === this._id &&
              result.status === (decision === 'APPROVE' ? 'APPROVED' : 'REJECTED'),
          );
        },
        function () {
          this.setData({
            pending: this.data.pending.filter((a) => a.id !== id),
            notice:
              decision === 'APPROVE'
                ? '已同意' + applicant.memberName + '加入球队'
                : '已拒绝入队申请',
          });
        },
      );
    },
    members() {
      if (this.canAct()) wx.redirectTo({ url: '/pages/club/members?id=' + this._id });
    },
  }),
);
