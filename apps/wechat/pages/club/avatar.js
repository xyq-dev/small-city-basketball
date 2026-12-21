// Use only the name already visible to this team. Never look up a roster or account ID.
function badge(name) {
  const chars = Array.from(name.trim() || '球');
  const seed = chars.reduce((hash, ch) => (hash * 31 + ch.codePointAt(0)) % 5, 0);
  const first = chars[0];
  const label = /^[a-z0-9]$/i.test(first) ? first.toUpperCase() : chars.slice(-2).join('');
  return { label, tone: seed };
}

module.exports = { badge };
