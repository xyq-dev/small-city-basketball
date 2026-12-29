const api = require('../../utils/api');

// These are device-local notes, never server-side events or authority to publish.
function storageKey(actor) {
  if (api.getClient().viewerId() !== api.uuid(actor)) throw new Error('登录身份已变化，请重新进入');
  return 'scb-private-events-v1:' + actor;
}
function valid(row) {
  return (
    row &&
    typeof row.id === 'string' &&
    /^d-[a-z0-9]+-[a-z0-9]+$/.test(row.id) &&
    typeof row.name === 'string' &&
    row.name.trim() &&
    row.name.length <= 80 &&
    typeof row.venueName === 'string' &&
    row.venueName.length <= 100 &&
    Number.isSafeInteger(row.version) &&
    row.version > 0 &&
    typeof row.updatedAt === 'string' &&
    Number.isFinite(Date.parse(row.updatedAt))
  );
}
function list(actor) {
  const data = wx.getStorageSync(storageKey(actor));
  if (data === '' || data === undefined) return [];
  if (
    !data ||
    data.owner !== actor ||
    !Array.isArray(data.rows) ||
    !data.rows.every(valid) ||
    new Set(data.rows.map((row) => row.id)).size !== data.rows.length
  )
    throw new Error('本机草稿格式异常，未覆盖原记录');
  return data.rows;
}
function get(actor, id) {
  return list(actor).find((row) => row.id === id) || null;
}
function without(rows, id, version) {
  if (!rows.some((row) => row.id === id && row.version === version))
    throw new Error('草稿已变更或不存在，请重新打开');
  return rows.filter((row) => row.id !== id);
}
function write(actor, rows) {
  const key = storageKey(actor);
  try {
    wx.setStorageSync(key, { owner: actor, rows });
  } catch {
    throw new Error('无法保存本机草稿，请检查可用空间');
  }
}
function save(actor, input) {
  let rows = list(actor),
    id = input.id;
  if (id) rows = without(rows, id, input.version);
  else {
    const prefix = 'd-' + Date.now().toString(36) + '-';
    let n = 0;
    do {
      id = prefix + (n++).toString(36);
    } while (rows.some((row) => row.id === id));
  }
  const row = {
    id,
    name: input.name.trim(),
    ...(input.settings ? { settings: input.settings } : {}),
    venueName: (input.venueName || '').trim(),
    updatedAt: new Date().toISOString(),
    version: input.id ? input.version + 1 : 1,
  };
  if (!valid(row)) throw new Error('请填写赛事名称（最多80字）及可选场地（最多100字）');
  write(actor, [row, ...rows]);
  return row;
}
function remove(actor, id, version) {
  write(actor, without(list(actor), id, version));
}
module.exports = { list, get, save, remove };
