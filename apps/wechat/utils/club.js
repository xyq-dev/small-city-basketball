// Everyday clubs are independent of organization teams and of competition registration.
const api = require('./api');
const tokenPattern = /^[A-Za-z0-9_-]{22}$/;
const idPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const role = (s) => s === 'CAPTAIN' || s === 'MEMBER';
const text = (s) => typeof s === 'string' && !!s.trim();
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const validId = (s) => typeof s === 'string' && idPattern.test(s);

const initials = (name) =>
  Array.from(name.trim().replace(/篮球队$|代表队$|队$/, '') || name.trim())
    .slice(-2)
    .join('') || '球队';

function check(ok) {
  if (!ok) throw new Error('球队资料不完整，请重新读取');
}
function summary(c) {
  return (
    c &&
    validId(c.id) &&
    text(c.name) &&
    typeof c.region === 'string' &&
    ['navy', 'green', 'red'].includes(c.tone) &&
    text(c.captainName) &&
    count(c.memberCount)
  );
}
function validClub(c) {
  return (
    summary(c) &&
    role(c.role) &&
    count(c.pendingCount) &&
    count(c.version) &&
    (c.official === null ||
      (validId(c.official?.teamId) && validId(c.official?.orgId) && text(c.official?.teamName)))
  );
}
function validApplication(a) {
  return (
    a &&
    validId(a.id) &&
    validId(a.clubId) &&
    text(a.clubName) &&
    text(a.memberName) &&
    ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'REMOVED'].includes(a.status) &&
    Number.isFinite(Date.parse(a.createdAt))
  );
}
async function list() {
  const { data } = await api.getClient().request('/v1/me/clubs');
  check(
    Array.isArray(data?.clubs) &&
      data.clubs.every(validClub) &&
      Array.isArray(data.applications) &&
      data.applications.every(validApplication),
  );
  return data;
}
function open(id) {
  wx.navigateTo({ url: '/pages/club/detail?id=' + api.uuid(id) });
}
function token(s) {
  if (typeof s !== 'string' || !tokenPattern.test(s)) throw new Error('队码无效，请向队长索取新码');
  return s;
}
function scan() {
  const problem = (title) => wx.showToast({ title, icon: 'none' });
  if (typeof wx.scanCode !== 'function') return problem('请更新微信，或打开队长的分享卡片');
  const before = api.getClient().sessionRevision();
  wx.scanCode({
    success(result) {
      if (before !== api.getClient().sessionRevision()) return;
      // Only accept the in-app route returned by WeChat for our own mini program.
      const match = /^\/?pages\/club\/join\?scene=([A-Za-z0-9_-]{22})$/.exec(result.path || '');
      if (!match) return problem('请扫描队长分享的球队小程序码');
      wx.navigateTo({
        url: '/pages/club/join?scene=' + match[1],
        fail: () => problem('未能打开，请返回后重新扫码'),
      });
    },
    fail(error) {
      if (!/cancel/i.test(error.errMsg || '')) problem('扫码未完成，也可打开队长的分享卡片');
    },
  });
}
module.exports = {
  initials,
  scan,
  open,
  list,
  token,
  role,
  summary,
  check,
  validClub,
  validApplication,
};
