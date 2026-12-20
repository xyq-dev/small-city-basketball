const club = require('./club');
const api = require('./api');

// This shortcut never infers org-team privileges from club membership.
function clubEntry(event) {
  if (
    this.uiPreview ||
    this.closed ||
    this._closed ||
    this.data.busy ||
    this.commandBusy ||
    this.data.uncertain ||
    this.data.newName
  )
    return;
  const action = event.currentTarget.dataset.action;
  if (action === 'scan') return club.scan();
  if (action === 'create') return wx.navigateTo({ url: '/pages/club/form' });
  if (action === 'list') return wx.navigateTo({ url: '/pages/club/list' });
  const primary = this.data.firstClub;
  if (!primary || !this.data.user || api.getClient().viewerId() !== this.data.user.id) return;
  if (action === 'detail') club.open(primary.id);
  if (action === 'review' && primary.role === 'CAPTAIN' && primary.pendingCount)
    wx.navigateTo({ url: '/pages/club/review?id=' + api.uuid(primary.id) });
}
module.exports = { clubEntry };
