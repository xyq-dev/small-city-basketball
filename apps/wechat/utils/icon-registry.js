// WXICON04 — original 64×64 duotone vectors approved in Figma. Local
// 192×192 RGBA PNG derivatives are used for native image compatibility.
// Both native icon components use this finite registry; unrelated utilities
// retain their existing outline/transparent glyphs rather than misleading tiles.
const originals = [
  'home',
  'event',
  'live',
  'account',
  'calendar',
  'ranking',
  'player',
  'teams',
  'registration',
  'booking',
  'order',
  'join',
  'upload',
  'replay',
  'follow',
  'reminder',
];
const aliases = {
  schedule: 'calendar',
  standings: 'ranking',
  receipt: 'order',
  transaction: 'order',
  bell: 'reminder',
  media: 'replay',
  user: 'account',
  users: 'teams',
  trophy: 'ranking',
};
const duotoneIcons = Object.fromEntries(
  originals.map((name) => [name, '/assets/icon-v4/' + name + '.png']),
);
for (const [alias, name] of Object.entries(aliases)) duotoneIcons[alias] = duotoneIcons[name];

const vectorNames = [
  'bracket',
  'calendar-change',
  'camera',
  'court-location',
  'court',
  'dispatch',
  'governance',
  'guardian',
  'insurance',
  'jersey',
  'ledger',
  'local',
  'logout',
  'matching',
  'message',
  'poster',
  'recruitment',
  'referee',
  'refund',
  'scoreboard',
  'search',
  'season',
  'settings',
  'share',
  'shield',
  'sponsor',
  'stats',
  'team-archive',
  'training',
  'whistle',
  'workbench',
  'chevron-left',
  'chevron-left-inverse',
  'chevron-down-white',
  'bell-on-navy',
];
const vectorIcons = Object.fromEntries(vectorNames.map((name) => [name, name]));
Object.assign(vectorIcons, { privacy: 'shield', setting: 'settings' });
const activeVectorIcons = { local: 'local-active' };

const pngNames = [
  'arrow-right',
  'basketball',
  'calendar',
  'chart',
  'chat',
  'check',
  'chevron-down',
  'chevron-left',
  'chevron-right',
  'chevron-up',
  'clock',
  'court',
  'home',
  'info',
  'more',
  'pin',
  'play',
  'plus',
  'pos-c',
  'pos-pf',
  'pos-pg',
  'pos-sf',
  'pos-sg',
  'search',
  'shield',
  'trophy',
  'user',
  'users',
];
const pngIcons = Object.fromEntries(pngNames.map((name) => [name, name]));
Object.assign(pngIcons, { grid: 'more', help: 'info', privacy: 'shield' });
const pngTones = Object.fromEntries(
  ['navy', 'orange', 'gray', 'white', 'green'].map((name) => [name, name]),
);

// Prefix lookup keys so a dynamic name cannot accidentally address inherited
// object members like constructor or toString in a native WXML expression.
const prefixed = (prefix, map) =>
  Object.fromEntries(Object.entries(map).map(([key, value]) => [prefix + key, value]));
module.exports = {
  duotoneIcons: prefixed('icon-', duotoneIcons),
  vectorIcons: prefixed('icon-', vectorIcons),
  activeVectorIcons: prefixed('icon-', activeVectorIcons),
  pngIcons: prefixed('icon-', pngIcons),
  pngTones: prefixed('tone-', pngTones),
};
