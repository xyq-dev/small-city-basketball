const { page, detail, club, check, post, path, initials } = require('./shared');
const avatar = require('./avatar');
const tones = ['navy', 'green', 'red'];
Page(
  page('form', {
    data: {
      ...avatar.empty,
      name: '',
      shortName: '球队',
      region: '',
      tone: 'navy',
      length: 0,
      expanded: false,
      editing: false,
    },
    ...avatar.actions,
    keepOnShow: true,
    async read() {
      if (!this._id) {
        const profile = await avatar.readProfile();
        return avatar.choice(profile, profile?.nickname || '篮球爱好者', this.data.nameOnly);
      }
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
      if (this.data.avatar && !this.data.nameOnly && !this.data.photoReady) return;
      const { name, region, tone } = this.data;
      if (!name.trim() || Array.from(name.trim()).length > 20)
        return this.setData({ error: '请填写 1–20 个字的队名' });
      const body = { name: name.trim(), region: region.trim(), tone };
      // Keep one request ID if a response is lost and only the avatar selection changes.
      const key = JSON.stringify(body);
      if (!this._id) Object.assign(body, avatar.fields(this.data));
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
