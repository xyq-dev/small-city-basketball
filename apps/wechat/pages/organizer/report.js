const api = require('../../utils/api');
const ui = require('../../utils/ui');
const clean = {
  game: null,
  editing: false,
  preview: false,
  saving: false,
  error: '',
  blocked: false,
  headline: '',
  copy: '',
  loading: false,
};
Page({
  data: { ...clean },
  onLoad(q) {
    try {
      const orgId = api.uuid(q.orgId),
        eventId = api.uuid(q.eventId),
        matchId = api.uuid(q.matchId);
      this.scope = { orgId, eventId, matchId };
      this.path = '/v1/orgs/' + orgId + '/events/' + eventId + '/organizer/reports/' + matchId;
    } catch {
      this.setData({ error: '场次入口无效，请从比赛日重新进入。' });
    }
  },
  onShow() {
    return this.load();
  },
  onHide() {
    ui.close(this);
    this.setData({ ...clean });
  },
  onUnload() {
    ui.close(this);
  },
  goBack() {
    if (this.data.preview || this.data.editing) {
      this.setData({ preview: false, editing: false });
      return;
    }
    wx.navigateBack({ delta: 1, fail: () => ui.open('my-events') });
  },
  async load() {
    if (!this.scope || this.data.saving) return;
    const token = ui.begin(this);
    this.setData({ ...clean, loading: true });
    try {
      const client = api.getClient();
      if (!client.hasSession()) throw new Error('请先登录主办方账号');
      const { data: g } = await client.request(this.path, 'GET', undefined, false, 30000);
      if (!ui.live(this, token)) return;
      if (g.eventId !== this.scope.eventId || g.matchId !== this.scope.matchId || !g.posterBase64)
        throw new Error('请重新核对比赛与海报');
      const { posterBase64, ...game } = g;
      game.poster = 'data:image/png;base64,' + posterBase64;
      game.time = api.publicTime(g.startsAt);
      game.periods = g.periods.map((p) => ({
        ...p,
        label:
          p.period > g.regulation
            ? '加' + (p.period - g.regulation)
            : ('一二三四五六七八'[p.period - 1] || p.period) + '节',
      }));
      this.setData({ game, loading: false });
    } catch (e) {
      if (ui.live(this, token)) this.setData({ loading: false, error: ui.message(e) });
    }
  },
  records() {
    if (this.data.game) ui.open('scorer', { ...this.scope, readOnly: '1' });
  },
  edit() {
    const g = this.data.game;
    if (g && !g.published && !this.data.saving)
      this.setData({ editing: true, preview: false, headline: g.title, copy: g.body });
  },
  input(e) {
    if (this.data.editing)
      this.setData({
        [e.currentTarget.dataset.key === 'headline' ? 'headline' : 'copy']: e.detail.value,
      });
  },
  togglePreview() {
    if (this.data.preview) this.goBack();
    else this.preview();
  },
  preview() {
    if (this.data.game && !this.data.saving) {
      this.setData({ preview: true });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    }
  },
  async write(e) {
    const { game: g, saving, blocked, preview, editing, copy, headline } = this.data;
    const action = e.currentTarget.dataset.key;
    if (
      !g ||
      saving ||
      blocked ||
      !['SAVE', 'PUBLISH', 'UNPUBLISH', 'REGENERATE'].includes(action) ||
      g.published !== (action === 'UNPUBLISH')
    )
      return;
    const payload = { action, confirmationId: g.confirmationId, expectedVersion: g.version };
    if (action === 'SAVE') {
      if (!editing || !copy.trim() || !headline.trim())
        return wx.showToast({ title: '请填写标题和正文', icon: 'none' });
      Object.assign(payload, { title: headline.trim(), body: copy.trim() });
    } else {
      if (action === 'PUBLISH' && !preview) return;
      const op = await ui.confirmOp(
        this,
        ...{
          PUBLISH: [
            '确认审核并发布？',
            '比分、战报和海报均已核对。在本届公开观赛开启时，观众可在比赛详情查看。',
          ],
          UNPUBLISH: ['撤回战报和海报？', '比赛详情将隐藏本版战报和海报，正式比分保留。'],
          REGENERATE: ['重新生成战报？', '将根据已确认的赛果替换当前草稿，比分不会改变。'],
        }[action],
      );
      if (!op || !op.valid() || this.data.saving || this.data.game !== g) return;
      if (action === 'PUBLISH') payload.reviewed = true;
    }
    const token = ui.begin(this);
    this.setData({ saving: true, error: '' });
    try {
      await api.getClient().request(this.path, 'POST', payload, false, 30000);
      if (!ui.live(this, token)) return;
      this.setData({ saving: false });
      return this.load();
    } catch (err) {
      if (!ui.live(this, token)) return;
      if (err.status === 401 || err.status === 403 || err.status === 404)
        return this.setData({ ...clean, error: '赛事权限已变化，请重新读取' });
      this.setData({ saving: false, error: ui.message(err), blocked: err.status !== 422 });
    }
  },
});
