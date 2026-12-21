const { page, detail, club, check, post, path, initials } = require('./shared');
const tones = ['navy', 'green', 'red'];
Page(
  page('form', {
    data: {
      name: '',
      shortName: '球队',
      region: '',
      tone: 'navy',
      length: 0,
      expanded: false,
      editing: false,
    },
    keepOnShow: true,
    async read() {
      if (!this._id) return {};
      const { club: c } = await detail(this._id, true);
      return {
        editing: true,
        expanded: true,
        club: c,
        name: c.name,
        length: Array.from(c.name).length,
        shortName: c.shortName,
        region: c.region,
        tone: c.tone,
      };
    },
    nameInput(e) {
      const name = e.detail.value;
      this.setData({ name, shortName: initials(name), length: Array.from(name).length });
    },
    clear() {
      if (!this.data.busy) this.nameInput({ detail: { value: '' } });
    },
    toggle() {
      this.setData({ expanded: !this.data.expanded });
    },
    regionInput(e) {
      this.setData({ region: e.detail.value });
    },
    pick(e) {
      const tone = e.currentTarget.dataset.tone;
      if (tones.includes(tone)) this.setData({ tone });
    },
    save() {
      const { name, region, tone } = this.data;
      if (!name.trim() || Array.from(name.trim()).length > 20)
        return this.setData({ error: '请填写 1–20 个字的队名' });
      const body = { name: name.trim(), region: region.trim(), tone };
      const key = JSON.stringify(body);
      return this.write(
        async (current) => {
          if (this._id) body.version = this.data.club.version;
          else body.clientRequestId = await this.command(key);
          if (!current()) return;
          const result = await post(this._id ? path(this._id) + '/settings' : '/v1/clubs', body);
          check(club.validClub(result) && (!this._id || result.id === this._id));
          return result;
        },
        function (result) {
          if (!this._visible) return;
          if (this._id) wx.navigateBack({ fail: () => this.myTeams() });
          else
            wx.redirectTo({
              url: '/pages/club/detail?id=' + result.id + '&created=1',
              fail: () => this.myTeams(),
            });
        },
      );
    },
  }),
);
