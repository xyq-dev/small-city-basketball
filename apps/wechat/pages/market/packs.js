const ui = require('../../utils/ui');
const api = require('../../utils/api');
const market = require('../../utils/player-market');
const path = '/v1/player-bookings/market/packs';
function project(raw, ctx) {
  if (raw?.viewerUserId !== ctx.viewer || !Array.isArray(raw.packs))
    throw Error('套餐登录身份已变化，请重新读取');
  const result = [];
  for (const v of raw.packs) {
    if (
      !market.validId(v?.id) ||
      !Number.isSafeInteger(v.version) ||
      !['OPEN', 'ACTIVE'].includes(v.status) ||
      !Array.isArray(v.members) ||
      v.members.length < 2 ||
      v.members.length > 5 ||
      new Set(v.members.map((m) => m.profileId)).size !== v.members.length
    )
      continue;
    const members = v.members.map((m) => {
      const p = ctx.players.find((player) => player.id === m.profileId);
      if (
        !p ||
        p.version !== m.profileVersion ||
        typeof m.approved !== 'boolean' ||
        !Number.isSafeInteger(m.serviceFen) ||
        m.serviceFen < 1 ||
        m.serviceFen > p.priceFen
      )
        return null;
      return {
        ...m,
        name: p.displayName,
        position: p.position,
        own: p.userId === ctx.viewer,
        price: ui.money(m.serviceFen),
      };
    });
    // The catalog is bounded. Members must be able to withdraw consent
    // even when another member is no longer in the visible 200 profiles.
    if (members.includes(null)) {
      if (
        v.members.some((m) =>
          ctx.players.some((p) => p.userId === ctx.viewer && p.id === m.profileId),
        )
      ) {
        result.push({
          id: v.id,
          version: v.version,
          member: true,
          canAccept: false,
          active: false,
          incomplete: true,
          total: '尾号 ' + v.id.slice(-6),
          members: members.filter(Boolean),
        });
      }
      continue;
    }
    const me = members.find((m) => m.own),
      active = v.status === 'ACTIVE';
    if (active !== members.every((m) => m.approved) || (!me && !active)) continue;
    result.push({
      id: v.id,
      version: v.version,
      members,
      canAccept: !!me && !me.approved,
      member: !!me,
      active,
      total: ui.money(members.reduce((s, m) => s + m.serviceFen, 0)),
    });
  }
  return result;
}
async function loadPacks(ctx) {
  return project((await api.getClient().request(path)).data, ctx);
}
const state = () => ({ packs: [], packDraft: [], packError: '', packBusy: false, canPack: false });
const actions = {
  async packages() {
    if (!this.ready() || this.data.packBusy) return;
    this.setData({ packsMode: true, summaryOpen: false });
    await this.load();
  },
  exitPackages() {
    if (!this.ready() || this.data.packBusy) return;
    this.setData({
      ...state(),
      packsMode: false,
      canPack: this._ctx.players.some((p) => p.userId === this._viewer),
    });
    this.render();
  },
  createPack() {
    if (!this.ready() || this.data.packBusy) return;
    const me = this._ctx.players.find((p) => p.userId === this._viewer);
    const others = this._selected.map((id) => this._ctx.players.find((p) => p.id === id));
    if (!me || others.length < 1 || others.length > 4 || others.some((p) => !p)) return;
    const packDraft = [me, ...others].map((p) => ({
      profileId: p.id,
      name: p.displayName,
      profileVersion: p.version,
      price: ui.money(p.priceFen),
      amount: (p.priceFen / 100).toFixed(2),
    }));
    this.setData({ packsMode: true, packDraft, packError: '', summaryOpen: false });
  },
  packAmount(e) {
    if (!this.ready() || this.data.packBusy) return;
    const index = this.data.packDraft.findIndex((m) => m.profileId === e.currentTarget.dataset.id);
    if (index >= 0)
      this.setData({ ['packDraft[' + index + '].amount']: e.detail.value, packError: '' });
  },
  invitePack(e) {
    if (!this.ready() || this.data.packBusy) return;
    const pack = this.data.packs.find((p) => p.id === e.currentTarget.dataset.id);
    if (!pack?.active || pack.member) return;
    ui.open('market-board', {
      tab: 'offer',
      ids: pack.members.map((m) => m.profileId).join(','),
      rates: pack.members.map((m) => m.serviceFen).join(','),
    });
  },
  async packCommand(e) {
    if (!this.ready() || this.data.packBusy || !this.data.packsMode) return;
    const { action, id } = e.currentTarget.dataset;
    const context = this._ctx;
    this.setData({ packBusy: true, packError: '' });
    try {
      let payload, summary;
      if (action === 'CREATE') {
        const members = this.data.packDraft.map((m) => {
          const p = context.players.find((p) => p.id === m.profileId);
          const serviceFen = market.parseFen(m.amount);
          if (!p || !serviceFen || serviceFen > p.priceFen)
            throw Error('请填写大于零且不超过各自挂牌价的金额');
          return { profileId: m.profileId, profileVersion: m.profileVersion, serviceFen };
        });
        if (members.length < 2 || members.length > 5) throw Error('请选择 1 至 4 名搭档');
        payload = { action, members };
        summary =
          '你的服务费为 ' +
          ui.money(members[0].serviceFen) +
          '。全员同意后，姓名和各自套餐价将在市场展示，仍须逐场确认。';
      } else {
        const pack = this.data.packs.find((p) => p.id === id);
        if (
          !pack?.member ||
          !['ACCEPT', 'CANCEL'].includes(action) ||
          (action === 'ACCEPT' && !pack.canAccept)
        )
          return;
        payload = { action, packId: id, expectedVersion: pack.version };
        summary =
          action === 'CANCEL'
            ? '撤销后套餐下架，已发邀约和预约不变。'
            : '本人服务费为 ' +
              pack.members.find((m) => m.own).price +
              '。同意公开成员及各自套餐价，仍须逐场确认。';
      }
      const token = await ui.confirmFor(
        this,
        action === 'CANCEL' ? '撤销整个套餐' : '确认搭档报价',
        summary,
      );
      if (!token || !this.ready() || this._ctx !== context) return;
      const key = JSON.stringify([this._viewer, payload]);
      const commandId =
        this._packPending?.key === key ? this._packPending.commandId : await ui.uuid();
      if (!ui.held(this, token) || !this.ready() || this._ctx !== context) return;
      this._packPending = { key, commandId };
      const response = await api.getClient().request(path, 'POST', { ...payload, commandId });
      if (!ui.held(this, token) || !this.ready() || this._ctx !== context) return;
      if (!market.validId(response?.data?.packId)) throw Error('未取得回执，请刷新或重试');
      this._packPending = null;
      this._selected = [];
      this.setData({ packBusy: false });
      await this.load();
    } catch (error) {
      if (this.ready() && this._ctx === context) this.setData({ packError: ui.message(error) });
    } finally {
      if (this.ready() && this._ctx === context) this.setData({ packBusy: false });
    }
  },
};
module.exports = { state, actions, loadPacks, project };
