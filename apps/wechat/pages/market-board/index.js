const ui = require('../../utils/ui');
const api = require('../../utils/api');
const booking = require('../../utils/booking');
const market = require('../../utils/market-board');
const base = '/pages/market-board/index';
const tabs = ['jobs', 'inbox', 'publish', 'offer'];
const headings = { jobs: '找比赛', inbox: '报价与邀约', publish: '发布招募', offer: '向球员出价' };
const empty = () => ({
  loading: false,
  busy: false,
  ready: false,
  loginRequired: false,
  error: '',
  notice: '',
  rows: [],
  teamIndex: 0,
  teams: [],
  own: null,
  eligibility: false,
  charge: false,
  review: null,
  selected: null,
  receipt: '',
  amount: '',
  poster: false,
  filter: '',
  wanted: [],
  seats: [],
  form: {},
  people: [],
  estimate: null,
  budgetEdited: false,
  events: [],
  matches: [],
  eventIndex: 0,
  matchIndex: 0,
  feeRate: '',
  direct: false,
  listed: false,
});
function top() {
  if (typeof wx.pageScrollTo === 'function') wx.pageScrollTo({ scrollTop: 0, duration: 0 });
}
Page({
  data: { ...empty(), heading: '找比赛', tab: 'jobs', today: '', positions: [] },
  onLoad(q = {}) {
    let ids = [];
    try {
      ids = decodeURIComponent(q.ids || '').split(',');
    } catch {
      ids = [];
    }
    this._ids =
      ids.length <= 5 && ids.every(market.id) && new Set(ids).size === ids.length ? ids : [];
    const tab = tabs.includes(q.tab) ? q.tab : 'jobs';
    this._target = (tab === 'jobs' || tab === 'inbox') && market.id(q.deal) ? q.deal : '';
    this._listed = q.listed === '1';
    this._rates = null;
    if (q.rates !== undefined) {
      try {
        const parts = decodeURIComponent(q.rates).split(',');
        this._rates =
          parts.every((x) => /^[1-9]\d{0,7}$/.test(x)) && parts.length === this._ids.length
            ? parts.map(Number)
            : [];
      } catch {
        this._rates = [];
      }
    }
    this.setData({ tab, heading: headings[tab], positions: market.seats([]), today: ui.today() });
  },
  onShow() {
    this._visible = true;
    return this.load();
  },
  onHide() {
    this._visible = false;
    ui.close(this);
    this.clearPrivate();
  },
  onUnload() {
    this.onHide();
    this._retry = null;
  },
  resetRoute() {
    this._retry = null;
    this._ids = [];
    this._rates = null;
    this._listed = false;
    this._target = '';
    this._account = null;
    this.setData({ tab: 'jobs', heading: headings.jobs });
  },
  onSessionReset() {
    this.resetRoute();
    this.clearPrivate();
    this.setData({ loginRequired: true });
  },
  clearPrivate() {
    this._ws = null;
    this._deals = [];
    this._token = null;
    this.setData(empty());
  },
  async onPullDownRefresh() {
    try {
      await this.load();
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  returnPath() {
    const { tab } = this.data;
    return (
      base +
      '?tab=' +
      tab +
      (tab === 'offer' ? '&ids=' + this._ids.join(',') + (this._listed ? '&listed=1' : '') : '') +
      (tab === 'offer' && this._rates ? '&rates=' + this._rates.join(',') : '') +
      (this._target ? '&deal=' + this._target : '')
    );
  },
  login() {
    ui.login(this.returnPath());
  },
  async load() {
    if (!this._visible || this.data.busy || this.data.loading) return;
    // A hidden page is unsubscribed. Clear the previous actor's return path
    // before an expired session can forward it through login.
    if (this._account && this._account !== api.getClient().viewerId()) this.resetRoute();
    this.clearPrivate();
    this.setData({ loading: true });
    let token;
    try {
      const session = await ui.session(this, this.returnPath());
      if (!session || !this._visible) {
        if (this._visible && this.data.loginRequired && this._account) this.resetRoute();
        return;
      }
      if (this._account && this._account !== session.user.id) this.resetRoute();
      this._account = session.user.id;
      token = ui.begin(this);
      const ws = await booking.workspace();
      if (!ui.live(this, token)) return;
      if (ws.viewerUserId !== session.user.id) throw new Error('登录身份变化，请刷新核对');
      const deals = await market.read(session.user.id, ws);
      if (!ui.live(this, token)) return;
      if (this._retry && this._retry.actor !== session.user.id) this._retry = null;
      this._token = token;
      this._ws = ws;
      this._deals = deals;
      const p = ws.ownProfile;
      this.setData({
        loading: false,
        ready: true,
        teams: ws.teams.map((t) => t.name),
        own:
          p && p.status === 'APPROVED'
            ? {
                role: market.posLabel(p.position),
                price: ui.money(p.priceFen),
                extras: ui.money(p.travelFen + p.accommodationFen),
              }
            : null,
        feeRate: ws.settings.feeBps / 100 + '%',
      });
      this.display(this.data.tab, this._target);
    } catch (e) {
      if (ui.live(this, token)) this.setData({ error: ui.message(e) });
    } finally {
      if (ui.live(this, token)) this.setData({ loading: false });
    }
  },
  active() {
    return !!(
      this._visible &&
      this._ws &&
      ui.live(this, this._token) &&
      this._ws.viewerUserId === api.getClient().viewerId()
    );
  },
  editable() {
    return this.active() && !this.data.busy && !this.data.loading;
  },
  display(tab, id) {
    if (!this.editable() || !tabs.includes(tab)) return;
    const selected = id && this._deals.find((d) => d.id === id);
    this._target = selected ? selected.id : '';
    const direct = tab === 'offer',
      ws = this._ws;
    const own = ws.ownProfile;
    this.setData({
      tab,
      direct,
      form: {},
      people: [],
      wanted: [],
      estimate: null,
      budgetEdited: false,
      teamIndex: 0,
      seats: [],
      listed: direct && this._listed,
      heading: selected ? (selected.public ? '招募详情' : '邀约详情') : headings[tab],
      selected: selected || null,
      poster: false,
      eligibility: false,
      charge: false,
      review: null,
      error: '',
      notice: id && !selected ? '此邀约已截止或不可见，请查看最新列表。' : '',
      amount: own ? (own.priceFen / 100).toFixed(2) : '',
      filter: '',
      rows: [],
    });
    if (!selected && (tab === 'offer' || tab === 'publish')) {
      const people = direct
        ? this._ids.map((pid) =>
            ws.players.find(
              (p) => p.id === pid && p.status === 'APPROVED' && p.userId !== ws.viewerUserId,
            ),
          )
        : [];
      if (direct && (!people.length || people.some((p) => !p))) {
        this.setData({ people: [], error: '所选球员已变化或不可约，请返回市场重新选择。' });
        return;
      }
      const rates = direct && this._rates;
      if (
        rates &&
        (this._listed ||
          rates.length !== people.length ||
          rates.some((v, i) => v > people[i].priceFen))
      ) {
        this.setData({ people: [], error: '组合报价无效或已超出当前挂牌价，请返回市场重新选择。' });
        return;
      }
      const form = {
        title: '',
        venue: '',
        day: ui.today(),
        report: '19:00',
        start: '19:30',
        end: '21:00',
        budget: '',
        requireAll: true,
        purpose: 'FREE',
        eventId: '',
        matchId: '',
      };
      const estimate = direct
        ? market.priceSummary(
            people.map((p, i) => ({ ...p, serviceFen: rates ? rates[i] : p.priceFen })),
            ws.settings.feeBps,
          )
        : null;
      if (estimate) form.budget = (estimate.totalFen / 100).toFixed(2);
      this.setData({
        heading: this.data.listed ? '原价邀约' : people.length > 1 ? '组合出价' : headings[tab],
        form,
        teamIndex: 0,
        estimate,
        wanted: [],
        seats: market.seats([]),
        people: people.map((p, i) => ({
          id: p.id,
          version: p.version,
          position: p.position,
          role: market.posLabel(p.position),
          name: p.displayName,
          original: ui.money(p.priceFen),
          travelFen: p.travelFen,
          accommodationFen: p.accommodationFen,
          extras: ui.money(p.travelFen + p.accommodationFen),
          value: ((rates ? rates[i] : p.priceFen) / 100).toFixed(2),
        })),
      });
    } else if (!selected) this.list('');
    top();
  },
  changeTab(e) {
    this.display(e.currentTarget.dataset.tab);
  },
  list(filter) {
    if (!this.editable()) return;
    const jobs = this.data.tab === 'jobs';
    const rows = this._deals
      .filter(
        (d) =>
          (jobs ? d.public && d.open : d.mine || d.owner) && (!filter || d.left.includes(filter)),
      )
      .map((d) => ({
        id: d.id,
        teamName: d.teamName,
        title: d.title,
        venue: d.venue,
        when: d.when,
        positionsText: d.positionsText,
        state: d.state,
        budget: d.budget,
        hideBudget: d.budgetFen === null,
        owner: d.owner,
        bidCount: d.bidCount,
        count: d.positions.length,
        agreed: d.acceptedPositions.length,
      }));
    this.setData({ rows, filter });
  },
  filterBy(e) {
    const code = e.currentTarget.dataset.code;
    this.list(code === this.data.filter ? '' : code);
  },
  detail(e) {
    this.display(this.data.tab, e.currentTarget.dataset.id);
  },
  back() {
    if (!this.editable()) return;
    if (this.data.poster || this.data.review) {
      this.setData({ poster: false, review: null, charge: false, eligibility: false, error: '' });
      top();
      return;
    }
    this.display(this.data.tab);
  },
  shareCard() {
    if (
      this.editable() &&
      this.data.selected &&
      this.data.selected.public &&
      this.data.selected.open
    ) {
      this.setData({ poster: true });
      top();
    }
  },
  onShareAppMessage() {
    const d = this.data.selected;
    if (
      this.active() &&
      this.data.poster &&
      d &&
      d.open &&
      d.public &&
      Date.parse(d.reportAt) > Date.now()
    )
      return {
        title: d.teamName + '招募' + d.positionsText + ' · 总预算' + d.budget,
        path: base + '?tab=jobs&deal=' + d.id,
      };
    // Never let native default screenshots expose private bids or an invitation.
    return {
      title: '小城市篮球 · 找比赛',
      path: base + '?tab=jobs',
      imageUrl: '/assets/icon-v4/player.png',
    };
  },
  goPlayer() {
    if (this.editable()) ui.open('player-center');
  },
  goOrder() {
    if (!this.editable()) return;
    const d = this.data.selected;
    if (this.data.receipt) ui.open('booking-detail', { id: this.data.receipt, view: 'sent' });
    else if (d && d.orderId)
      ui.open('booking-detail', { id: d.orderId, view: d.owner ? 'sent' : 'received' });
  },
  goProgress() {
    const id = this.data.receipt ? '' : this.data.selected && this.data.selected.id;
    if (this.data.selected && this.data.selected.id)
      ui.open('market-progress', { deal: this.data.selected.id });
    else if (id) ui.open('market-progress', { deal: id });
  },
  async purpose(e) {
    if (!this.editable()) return;
    const purpose = e.currentTarget.dataset.purpose === 'EVENT' ? 'EVENT' : 'FREE';
    this.setData({
      'form.purpose': purpose,
      'form.eventId': '',
      'form.matchId': '',
      events: [],
      matches: [],
      eventIndex: 0,
      matchIndex: 0,
      eligibility: false,
    });
    if (purpose === 'EVENT') await this.loadEvents();
  },
  async loadEvents() {
    const team = this._ws && this._ws.teams[this.data.teamIndex];
    if (!team || !this.editable()) return;
    try {
      const result = (
        await api
          .getClient()
          .request('/v1/player-bookings/market/events?orgId=' + team.orgId + '&teamId=' + team.id)
      ).data;
      const events = Array.isArray(result && result.events)
        ? result.events.filter((item) => item && market.id(item.id) && item.name)
        : [];
      this.setData({
        events,
        eventIndex: 0,
        'form.eventId': events[0] ? events[0].id : '',
        matches: [],
        'form.matchId': '',
      });
      if (events[0]) await this.loadMatches(events[0].id);
    } catch (e) {
      this.fail(e);
    }
  },
  async loadMatches(eventId) {
    const team = this._ws && this._ws.teams[this.data.teamIndex];
    if (!team || !market.id(eventId) || !this.editable()) return;
    const result = (
      await api
        .getClient()
        .request(
          '/v1/player-bookings/market/matches?orgId=' +
            team.orgId +
            '&teamId=' +
            team.id +
            '&eventId=' +
            eventId,
        )
    ).data;
    const matches = Array.isArray(result && result.matches) ? result.matches : [];
    const first = matches[0];
    const patch = { matches, matchIndex: 0, 'form.matchId': first && first.id ? first.id : '' };
    if (first && first.startAt && first.endAt && first.venue) {
      patch['form.day'] = ui.datePart(first.startAt);
      patch['form.start'] = ui.timePart(first.startAt);
      patch['form.end'] = ui.timePart(first.endAt);
      patch['form.venue'] = first.venue;
    }
    this.setData(patch);
  },
  arrange() {
    if (!this.editable() || !this.data.direct || !this.data.estimate) return;
    if (typeof wx.pageScrollTo === 'function')
      wx.pageScrollTo({ selector: '#match-setup', duration: 200 });
  },
  change(e) {
    if (!this.editable()) return;
    const { field, index } = e.currentTarget.dataset;
    const value = e.detail.value;
    if (field === 'amount') {
      this.setData({ amount: value });
      return;
    }
    if (field === 'team' && this._ws.teams[Number(value)]) {
      this.setData({
        teamIndex: Number(value),
        eligibility: false,
        'form.eventId': '',
        'form.matchId': '',
      });
      if (this.data.form.purpose === 'EVENT') this.loadEvents();
      return;
    }
    if (field === 'event' && this.data.events[Number(value)]) {
      const event = this.data.events[Number(value)];
      this.setData({
        eventIndex: Number(value),
        'form.eventId': event.id,
        'form.matchId': '',
        eligibility: false,
      });
      this.loadMatches(event.id);
      return;
    }
    if (field === 'match' && this.data.matches[Number(value)]) {
      const match = this.data.matches[Number(value)];
      this.setData({
        matchIndex: Number(value),
        'form.matchId': match.id,
        'form.venue': match.venue || this.data.form.venue,
        'form.day': match.startAt ? ui.datePart(match.startAt) : this.data.form.day,
        'form.start': match.startAt ? ui.timePart(match.startAt) : this.data.form.start,
        'form.end': match.endAt ? ui.timePart(match.endAt) : this.data.form.end,
        eligibility: false,
      });
      return;
    }
    if (field === 'value' && !this.data.listed && this.data.people[index]) {
      const people = this.data.people.map((p, i) => (i === Number(index) ? { ...p, value } : p));
      const estimate = market.priceSummary(
        people.map((p) => ({ ...p, serviceFen: market.yuan(p.value) })),
        this._ws.settings.feeBps,
      );
      this.setData({
        ['people[' + Number(index) + '].value']: value,
        estimate,
        // Once the leader sets an explicit cap, an edit must never raise it.
        ...(!this.data.budgetEdited
          ? { 'form.budget': estimate ? (estimate.totalFen / 100).toFixed(2) : '' }
          : {}),
        eligibility: false,
      });
      return;
    }
    if (['title', 'venue', 'day', 'report', 'start', 'end', 'budget', 'requireAll'].includes(field))
      this.setData({
        ['form.' + field]: value,
        budgetEdited: this.data.budgetEdited || field === 'budget',
        eligibility: false,
      });
  },
  seat(e) {
    if (!this.editable() || this.data.direct) return;
    const { code, op } = e.currentTarget.dataset;
    if (!market.positions.includes(code)) return;
    const wanted = this.data.wanted.slice();
    if (op === 'add' && wanted.length < 5) wanted.push(code);
    else if (op === 'remove' && wanted.includes(code)) wanted.splice(wanted.indexOf(code), 1);
    else return;
    this.setData({ wanted, seats: market.seats(wanted), eligibility: false });
  },
  check(e) {
    if (!this.editable()) return;
    const field = e.currentTarget.dataset.field;
    if (['eligibility', 'charge'].includes(field))
      this.setData({ [field]: e.detail.value.includes('yes') });
  },
  create() {
    if (!this.editable() || !['offer', 'publish'].includes(this.data.tab)) return;
    try {
      const input = market.buildCreate(this.data, this._ws);
      const label = this.data.direct ? '发送出价' : '公开招募';
      return this.submit(
        input,
        label,
        input.title +
          ' · ' +
          input.positions.length +
          '人\n' +
          ui.localTime(input.startAt, true) +
          ' · ' +
          input.venue +
          '\n含费总预算 ' +
          ui.money(input.budgetFen) +
          (this.data.direct ? '' : '\n球队、场地、时间、位置和预算将对市场用户可见。'),
      );
    } catch (e) {
      this.fail(e);
    }
  },
  fail(e) {
    this.setData({ error: ui.message(e) });
    wx.showToast({ title: ui.message(e), icon: 'none' });
  },
  act(e) {
    const d = this.data.selected;
    if (!this.editable() || !d || !d.open) return;
    const { action, id } = e.currentTarget.dataset;
    const input = { action, dealId: d.id, expectedVersion: d.version };
    const bid = d.bids.find((b) => b.profileId === id);
    if (action === 'PREVIEW' && d.canPreview) return this.submit(input);
    if (action === 'BOOK' && d.canPreview && this.data.review) {
      const r = this.data.review;
      if (!this.data.eligibility || (r.enabled && !this.data.charge))
        return this.fail(new Error('请先逐项确认参赛资格和收费条款'));
      if (
        d.purpose === 'EVENT' &&
        !(r.eligibility && r.eligibility.canBook && r.eligibility.checkId)
      )
        return this.fail(
          new Error((r.eligibility && r.eligibility.blockReason) || '名单尚未核对通过，不能转预约'),
        );
      return this.submit(
        {
          ...input,
          eligibilityConfirmed: true,
          settingsVersion: this._ws.settings.version,
          acceptedTermsIds: r.ids,
          ...(r.enabled ? { chargeConsent: true } : {}),
          ...(d.purpose === 'EVENT'
            ? { eligibilityCheckId: r.eligibility && r.eligibility.checkId }
            : {}),
        },
        '确认转预约',
        d.title +
          ' · ' +
          r.rows.length +
          '人 · ' +
          r.total +
          '\n转预约后仍需逐人接单，本次不会直接付款。',
      );
    }
    if (action === 'CANCEL' && d.owner)
      return this.submit(input, '撤销邀约', d.title + '\n撤销后将终止本次所有协商。');
    if (action === 'BID' && d.canBid) {
      const serviceFen = market.yuan(this.data.amount);
      if (!serviceFen) return this.fail(new Error('请输入0.01到100000元的服务费，最多两位小数'));
      return this.submit(
        { ...input, serviceFen, profileVersion: this._ws.ownProfile.version },
        d.mine ? '提交还价' : '报名并报价',
        d.title +
          '\n本场服务费 ' +
          ui.money(serviceFen) +
          '，交通食宿 ' +
          this.data.own.extras +
          '。报价后等待领队确认。',
      );
    }
    if (bid && ((action === 'ACCEPT' && bid.canAgree) || (action === 'DECLINE' && bid.canDecline)))
      return this.submit(
        { ...input, profileId: id },
        action === 'ACCEPT' ? '同意出价' : bid.declineText,
        bid.name + ' · ' + bid.price + '\n交通食宿 ' + bid.extras + '。意向确认不占档、不付款。',
      );
  },
  async submit(input, title, content) {
    if (!this.editable()) return;
    const token = this._token;
    const current = () => this.active() && token === this._token;
    this.setData({ busy: true, error: '', notice: '' });
    const actor = this._ws.viewerUserId,
      hash = JSON.stringify(input);
    try {
      const op = title ? await ui.confirmOp(this, title, content) : null;
      if ((title && !op) || !current()) return;
      const commandId =
        this._retry && this._retry.actor === actor && this._retry.hash === hash
          ? this._retry.commandId
          : await ui.uuid();
      if (!current() || (op && !op.valid())) return;
      if (title) this._retry = { actor, hash, commandId };
      const result = await market.command({ ...input, commandId });
      if (!current()) return;
      if (input.action === 'PREVIEW') {
        const review = market.review(result.preview, this.data.selected);
        this.setData({ review, charge: false, eligibility: false });
        top();
        return;
      }
      this._retry = null;
      this._target = result.dealId;
      if (input.action === 'BOOK') {
        // The market feed can be truncated. Navigate from the committed receipt
        // and retain a retry button if WeChat cannot push the detail page.
        this.setData({
          ...empty(),
          ready: true,
          tab: 'inbox',
          heading: '已转预约',
          receipt: result.orderId,
        });
        top();
        this.goOrder();
        return;
      }
      this.setData({ tab: 'inbox', heading: headings.inbox, busy: false });
      wx.showToast({ title: '已提交', icon: 'success' });
      await this.load();
    } catch (e) {
      if (current()) {
        this.setData({ charge: false, eligibility: false, review: null });
        this.fail(e);
      }
    } finally {
      if (current()) this.setData({ busy: false });
    }
  },
});
