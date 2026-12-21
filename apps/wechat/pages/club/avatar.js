const display = require('../../utils/display-profile');

// Use only the name already visible to this team. Never look up a roster or account ID.
function badge(name) {
  const chars = Array.from(name.trim() || '球');
  const seed = chars.reduce((hash, ch) => (hash * 31 + ch.codePointAt(0)) % 5, 0);
  const first = chars[0];
  const label = /^[a-z0-9]$/i.test(first) ? first.toUpperCase() : chars.slice(-2).join('');
  return { label, tone: seed };
}

const empty = {
  avatar: '',
  avatarVersion: 0,
  photoReady: false,
  nameOnly: false,
  badge: badge(''),
};

async function readProfile() {
  // An optional profile must never block creating or applying by name alone.
  return display.profile().catch(() => null);
}
function choice(profile, name, nameOnly) {
  const avatar = profile?.version > 0 ? profile.avatar || '' : '';
  return {
    avatar,
    photoReady: false,
    avatarVersion: avatar ? profile.version : 0,
    nameOnly,
    badge: badge(name),
  };
}
function fields({ avatar, nameOnly, avatarVersion }) {
  return avatar && !nameOnly && avatarVersion > 0 ? { avatarProfileVersion: avatarVersion } : {};
}
const actions = {
  changeAvatar() {
    if (this.canAct() && this.data.avatar)
      this.setData({ nameOnly: !this.data.nameOnly, photoReady: false });
  },
  photoLoaded() {
    if (this.data.avatar && !this.data.nameOnly) this.setData({ photoReady: true });
  },
  photoFailed() {
    if (this.data.avatar)
      this.setData({ avatar: '', avatarVersion: 0, photoReady: false, nameOnly: true });
  },
};
module.exports = { empty, badge, readProfile, choice, fields, actions };
