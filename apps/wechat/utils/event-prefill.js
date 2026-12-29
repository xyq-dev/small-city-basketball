const api = require('./api');
// A single in-memory handoff between the two subpackages. No private text in URLs.
let pending,
  sequence = 0;
function clear() {
  if (pending) {
    pending.unsubscribe();
    clearTimeout(pending.timer);
    pending = null;
  }
}
function open({ orgId, name, venueName, templateId, templateVersionId, settings }) {
  const client = api.getClient(),
    actor = api.uuid(client.viewerId());
  api.uuid(orgId);
  if (templateId || templateVersionId) {
    api.uuid(templateId);
    api.uuid(templateVersionId);
  }
  clear();
  const token = Date.now().toString(36) + '-' + (++sequence).toString(36);
  pending = {
    actor,
    orgId,
    token,
    revision: client.sessionRevision(),
    expires: Date.now() + 60000,
    fields: { name, venueName, templateId, templateVersionId, settings },
    unsubscribe: client.onSessionChange(clear),
    timer: setTimeout(clear, 60000),
  };
  wx.navigateTo({
    url: '/pages/event-setup/index?orgId=' + orgId + '&prefill=' + token,
    fail() {
      if (pending && pending.token === token) clear();
      wx.showToast({ title: '页面打开失败，请返回重试', icon: 'none' });
    },
  });
}
function take(token, orgId) {
  const client = api.getClient(),
    item = pending;
  if (
    !item ||
    item.token !== token ||
    item.orgId !== orgId ||
    client.viewerId() !== item.actor ||
    client.sessionRevision() !== item.revision ||
    Date.now() >= item.expires
  )
    throw new Error('创建入口已失效，请返回重新选择');
  clear();
  return item.fields;
}
module.exports = { open, take };
