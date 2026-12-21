const { page, detail, ui } = require('./shared');
Page(
  page('detail', {
    init(q) {
      this._created = q.created === '1';
    },
    async read() {
      const { club } = await detail(this._id);
      const notice = this._created && club.captain ? '球队创建成功，你已成为队长' : '';
      this._created = false;
      return { club, notice };
    },
    go(e) {
      if (!this.canAct()) return;
      const target = e.currentTarget.dataset.page;
      if (
        target === 'members' ||
        (this.data.club.captain && ['form', 'invite', 'review', 'events'].includes(target))
      )
        wx.navigateTo({ url: '/pages/club/' + target + '?id=' + this._id });
    },
    player() {
      if (this.canAct()) ui.open('roster-profile', { clubId: this._id });
    },
  }),
);
