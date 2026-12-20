// Display identity is separate from registration documents. No client-side profile cache.
const api = require('./api');
const path = '/v1/me/display-profile';
const limit = 256 * 1024;

function image(value) {
  return (
    typeof value === 'string' &&
    value.length <= 24 + Math.ceil(limit / 3) * 4 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value)
  );
}

async function profile(body) {
  const { data } = await api.getClient().request(path, body ? 'POST' : 'GET', body);
  if (
    !data ||
    !Number.isSafeInteger(data.version) ||
    data.version < 0 ||
    !(
      data.nickname === null ||
      (typeof data.nickname === 'string' && Array.from(data.nickname).length <= 16)
    ) ||
    !(data.avatar === null || image(data.avatar))
  ) {
    throw new Error('展示资料不完整，请重新读取');
  }
  return { nickname: data.nickname, avatar: data.avatar, version: data.version };
}

// The temporary path is received only from the native chooseAvatar event.
// Compress before reading large selections, never write temporary bytes to storage.
async function avatarData(filePath) {
  if (typeof filePath !== 'string' || !filePath || !wx.getFileSystemManager)
    throw new Error('无法读取头像');
  const fs = wx.getFileSystemManager();
  const info = await new Promise((resolve, reject) =>
    fs.stat({
      path: filePath,
      success: (result) => resolve(result.stats),
      fail: reject,
    }),
  );
  if (info.size > limit && wx.compressImage) {
    filePath = await new Promise((resolve, reject) =>
      wx.compressImage({
        src: filePath,
        quality: 80,
        compressedWidth: 512,
        success: (result) => resolve(result.tempFilePath),
        fail: reject,
      }),
    );
  } else if (info.size > limit) throw new Error('头像过大');
  const bytes = await new Promise((resolve, reject) =>
    fs.readFile({
      filePath,
      encoding: 'base64',
      success: (result) => resolve(result.data),
      fail: reject,
    }),
  );
  const length = (bytes.length * 3) / 4 - (bytes.endsWith('==') ? 2 : bytes.endsWith('=') ? 1 : 0);
  const mime = bytes.startsWith('/9j/') ? 'jpeg' : bytes.startsWith('iVBORw0KGgo') ? 'png' : '';
  if (!mime || length > limit) throw new Error('头像格式或大小不合适');
  return 'data:image/' + mime + ';base64,' + bytes;
}
module.exports = { profile, avatarData };
