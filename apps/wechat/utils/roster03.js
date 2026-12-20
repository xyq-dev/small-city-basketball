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
  page._output = '';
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
// The same locked roster and opt-in checks gate both the workbench shortcut and the document viewer.
function canExportWord(board, people) {
  return (
    board.sheet?.status === 'LOCKED' &&
    board.capabilities?.exportWords === true &&
    people.length > 0 &&
    board.role !== 'PLAYER' &&
    !(board.applications || []).some((a) => a.status === 'PENDING') &&
    people.every((p) => p.ready && p.confirmed && !p.legacy)
  );
}
function forgetWord(page) {
  const previous = page._output;
  page._output = '';
  if (previous) {
    discard(previous);
    page._rosterFiles = page._rosterFiles.filter((path) => path !== previous);
  }
}
async function generateWord(page, client, prefix, format) {
  if (page._closed || !page.data.ready || page.data.busy) return;
  if (!['registration', 'album', 'bundle'].includes(format)) return;
  const rev = page._rosterRevision;
  forgetWord(page);
  page.setData({ busy: true, outcome: '', notice: '', error: '' });
  try {
    const document = payload(
      await client.request(prefix + '/roster-words', 'POST', { format }, false, 60000),
    );
    if (rev !== page._rosterRevision) return;
    if (typeof document.base64 !== 'string' || !document.base64.startsWith('UEsDB'))
      throw new Error('未收到有效的报名材料，请重新生成。');
    const file = await writeLocal(page, document.base64, format === 'bundle' ? 'zip' : 'docx');
    if (!file || rev !== page._rosterRevision) return;
    page._output = file;
    page.setData({
      outcome: format,
      busy: false,
      notice:
        format === 'bundle'
          ? '两份 Word 已打包，离开此页后清除临时文件。'
          : 'Word 已生成，请打开后核对保存。',
    });
  } catch (err) {
    if (rev === page._rosterRevision) page.setData({ error: ui.message(err), busy: false });
  }
}
function useWord(page) {
  if (page._closed || page.data.busy || !page._output || !page.data.outcome || !page.data.ready)
    return;
  const rev = page._rosterRevision;
  const bundle = page.data.outcome === 'bundle';
  const fail = () => {
    if (rev === page._rosterRevision)
      page.setData({
        error: bundle
          ? '未发送文件，可以单独生成 Word 后打开保存。'
          : '未能打开 Word，请确认客户端支持查看文档。',
      });
  };
  page.setData({ error: '' });
  try {
    if (bundle) {
      if (typeof wx.shareFileMessage !== 'function') return fail();
      wx.shareFileMessage({
        filePath: page._output,
        fileName: '球队报名表和运动员相册.zip',
        fail,
      });
    } else {
      wx.openDocument({ filePath: page._output, fileType: 'docx', showMenu: true, fail });
    }
  } catch (_) {
    fail();
  }
}
module.exports = {
  canExportWord,
  forgetWord,
  generateWord,
  useWord,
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
