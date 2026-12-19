const ui = require('./ui');

const positionLabels = { PG: '控球后卫', SG: '得分后卫', SF: '小前锋', PF: '大前锋', C: '中锋' };
function payload(response) {
  if (!response || !response.data || typeof response.data !== 'object') {
    throw new Error('服务返回格式无效，请重新读取');
  }
  return response.data;
}

function dateText(date) {
  const match = String(date || '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return match ? Number(match[1]) + ' 月 ' + Number(match[2]) + ' 日' : '';
}

// Each page owns a separate group of unique temporary files. Never send the file
// contents through setData or accept file names provided by the request or URL.
function discard(path) {
  if (!path) return;
  try {
    wx.getFileSystemManager().unlink({ filePath: path, fail() {} });
  } catch (_) {}
}
function dispose(page) {
  page._rosterRevision = (page._rosterRevision || 0) + 1;
  for (const path of page._rosterFiles || []) discard(path);
  page._rosterFiles = [];
}
function bindSession(page, client, reset) {
  if (page._rosterDisconnect) page._rosterDisconnect();
  dispose(page);
  if (client.onSessionChange) {
    page._rosterDisconnect = client.onSessionChange(() => {
      dispose(page);
      reset();
    });
  }
}
function release(page) {
  if (page._rosterDisconnect) page._rosterDisconnect();
  page._rosterDisconnect = null;
  dispose(page);
}
async function writeLocal(page, contents, extension) {
  const revision = page._rosterRevision;
  if (!wx.env || !wx.env.USER_DATA_PATH || typeof wx.getFileSystemManager !== 'function')
    throw new Error('请更新微信后重试。');
  if (!contents || typeof contents !== 'string' || !['jpg', 'docx', 'zip'].includes(extension))
    throw new Error('文件内容无效，请重新读取。');
  const id = await ui.uuid();
  if (page._rosterRevision !== revision) return '';
  const path = wx.env.USER_DATA_PATH + '/scb-materials-' + id + '.' + extension;
  await new Promise((resolve, reject) =>
    wx.getFileSystemManager().writeFile({
      filePath: path,
      data: contents,
      encoding: 'base64',
      success: resolve,
      fail: () => reject(new Error('文件保存失败，请检查可用空间后重试。')),
    }),
  );
  if (page._rosterRevision !== revision) {
    discard(path);
    return '';
  }
  page._rosterFiles.push(path);
  return path;
}

const eligible = (item) =>
  ['SUBMITTED', 'LOCKED'].includes(item.status) &&
  item.has_details &&
  item.has_photo &&
  item.album_consent;
function entryInfo(item) {
  const ready = Boolean(eligible(item));
  const position = positionLabels[item.position] || '';
  const jersey = String(item.jersey_number ?? '');
  const foreign = (item.kind_confirmed || item.kind) === 'FOREIGN';
  const name = item.player_name || '待确认';
  return {
    id: item.id,
    name,
    initial: name.slice(0, 1),
    jersey,
    position,
    shortPosition: position.includes('后卫')
      ? '后卫'
      : position.includes('前锋')
        ? '前锋'
        : position,
    foreign,
    marker: foreign ? item.marker || '' : '',
    ready,
    confirmed: !!item.kind_confirmed,
    height: item.height_cm || '',
    weight: item.weight_kg || '',
    label:
      item.status === 'RETURNED' ? '请本人重新确认' : ready ? '已确认' : '待本人确认资料和照片',
    photo: '',
  };
}

async function loadPhotos(page, entries, people, key) {
  const revision = page._rosterRevision;
  const photos = Object.create(null);
  for (const item of entries) {
    if (page._rosterRevision !== revision) return;
    if (!item.thumbnail || !eligible(item)) continue;
    try {
      photos[item.id] = await writeLocal(page, item.thumbnail, 'jpg');
    } catch (_) {
      // A thumbnail failure must not block a valid registration or export.
    }
  }
  if (page._rosterRevision === revision) {
    page.setData({
      [key]: people.map((person) => ({ ...person, photo: photos[person.id] || '' })),
    });
  }
}
module.exports = {
  payload,
  positionLabels,
  dateText,
  bindSession,
  release,
  dispose,
  writeLocal,
  entryInfo,
  loadPhotos,
};
