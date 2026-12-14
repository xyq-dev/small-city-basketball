const api = require('../../utils/api');
const ui = require('../../utils/ui');
const STATUS = {
  uploading: '上传中',
  pending_review: '待审核',
  accepted: '已入库',
  needs_changes: '需修改',
  adopted: '已采用',
  rejected: '已拒绝',
  withdrawn: '已撤回',
};
function consentLabel(consent) {
  if (!consent) return '未授权';
  if (consent.status === 'withdrawn') return '已撤回';
  if (consent.status === 'expired' || Date.parse(consent.expiresAt) <= Date.now()) return '已到期';
  return consent.status === 'active' ? '有效' : consent.status;
}

Page({
  data: { items: [], loading: false, error: '', loginRequired: false },
  onShow() {
    this.load();
  },
  login() {
    ui.login('/pages/fan-submissions/index');
  },
  async load() {
    const client = api.getClient();
    if (!client.hasSession()) {
      this.setData({ loginRequired: true, loading: false, items: [], error: '' });
      return;
    }
    this.setData({ loading: true, error: '', loginRequired: false });
    try {
      const result = await client.request('/v1/fan-media/mine');
      const rows = (result.data && result.data.items) || result.items || [];
      this.setData({
        loading: false,
        items: rows.map((item) => ({
          ...item,
          statusLabel: STATUS[item.status] || item.status,
          kindLabel: item.kind === 'video' ? '视频' : '照片',
          promoLabel: consentLabel(item.promo),
          commercialLabel: consentLabel(item.commercial),
          promoActive: item.promo && item.promo.status === 'active',
          commercialActive: item.commercial && item.commercial.status === 'active',
          canWithdraw: !['withdrawn', 'rejected', 'uploading'].includes(item.status),
        })),
      });
    } catch (error) {
      this.setData({
        loading: false,
        loginRequired: error && error.code === 'UNAUTHENTICATED',
        error:
          error && error.code === 'UNAUTHENTICATED' ? '' : (error && error.message) || '网络异常',
      });
    }
  },
  replace(e) {
    const item = this.data.items.find((row) => row.id === e.currentTarget.dataset.id);
    if (!item || !item.publicEventId) return;
    ui.open('fan-upload', {
      event: item.publicEventId,
      ...(item.publicMatchId ? { match: item.publicMatchId } : {}),
    });
  },
  async withdraw(e) {
    const id = e.currentTarget.dataset.id;
    const purpose = e.currentTarget.dataset.purpose;
    try {
      await api.getClient().request('/v1/fan-media/assets/' + id + '/commands', 'POST', {
        command: 'withdraw',
        purpose,
        reason: purpose === 'submission' ? '投稿人撤回投稿' : '投稿人撤回授权',
      });
      this.load();
    } catch (error) {
      this.setData({ error: (error && error.message) || '撤回没有完成' });
    }
  },
});
