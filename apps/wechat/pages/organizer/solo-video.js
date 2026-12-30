// Import a recording only after the operator returns from Channels. No camera,
// microphone, streaming permission, public upload or third-party URL is involved.
const api = require('../../utils/api');
const ui = require('../../utils/ui');
const PART = 4 * 1024 * 1024;
function remove(path) {
  if (!path) return;
  try {
    wx.getFileSystemManager().unlink({ filePath: path, fail() {} });
  } catch {
    /* WeChat also reclaims its own temporary files. */
  }
}
function select() {
  if (!wx.chooseMedia || !wx.getFileSystemManager || !wx.arrayBufferToBase64)
    throw new Error('请更新微信后从相册导入录像。');
  return new Promise((resolve, reject) =>
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      sourceType: ['album'],
      sizeType: ['original'],
      success: (result) => resolve(result.tempFiles?.[0]),
      fail: (e) =>
        /cancel/i.test(e.errMsg || '')
          ? resolve(null)
          : reject(new Error('未能读取相册，请检查相册与隐私授权。')),
    }),
  );
}
function read(filePath, position, length) {
  return new Promise((resolve, reject) =>
    wx.getFileSystemManager().readFile({
      filePath,
      position,
      length,
      success: ({ data }) => {
        if (data?.byteLength !== length)
          return reject(new Error('读取的分片不完整，请取消并重新导入。'));
        resolve(data);
      },
      fail: () => reject(new Error('录像已无法读取，请取消并重新导入。')),
    }),
  );
}
async function request(path, body) {
  const { data } = await api.getClient().request(path + '/video', 'POST', body, false, 120000);
  if (body.action !== 'CANCEL') {
    api.uuid(data?.id);
    if (body.id && body.id !== data.id) throw new Error('录像已更新，请重新核对。');
  }
  return data;
}
module.exports = {
  disposeClip() {
    if (this.data.film) {
      remove(this.data.film);
      this.setData({ film: '' });
    }
  },
  percentage(v) {
    return v?.size ? Math.floor((v.received * 100) / v.size) : 0;
  },
  showUpload(v) {
    this.setData({ 'game.video': v, progress: this.percentage(v) });
  },
  async importClip() {
    const { busy, game: g, stale } = this.data,
      token = this.token;
    if (
      !g?.mode ||
      busy ||
      stale ||
      !this.current(token) ||
      ['UPLOADING', 'PROCESSING'].includes(g.video?.status)
    )
      return;
    if (
      !(await ui.confirmFor(
        this,
        '导入比赛录像？',
        '我有权上传此录像并生成集锦。集锦仅供主办方查看。' +
          (g.video?.status === 'READY' ? '重新导入会替换原集锦。' : '上传时请保持本页打开。'),
      ))
    )
      return;
    if (!this.current(token) || this.data.busy || this.data.game.video?.id !== g.video?.id) return;
    this.stopPoll();
    this.setData({ busy: 'PICK', note: '' });
    try {
      this.picking = token;
      const file = await select();
      // Some phones fire onShow just after the native picker callback.
      if (this.hidden && this.picking === token)
        await new Promise((resolve) => {
          this.pickerReturned = resolve;
        });
      if (!this.current(token) || !file) return;
      this.picking = null;
      const { size, tempFilePath, duration } = file;
      if (
        !Number.isSafeInteger(size) ||
        size <= 0 ||
        size > 4 * 1024 ** 3 ||
        !tempFilePath ||
        (duration !== undefined && (!(duration >= 1) || duration > 14400))
      )
        throw new Error('请选择 1 秒至 4 小时、4 GB 以内的 MP4 或 MOV。');
      this.setData({ busy: 'UPLOAD' });
      let video = await request(this.path, {
        action: 'START',
        size,
        ...(g.video?.status === 'READY' ? { replaceId: g.video.id } : {}),
      });
      if (!this.current(token)) return;
      this.disposeClip();
      this.showUpload(video);
      if (video.status !== 'UPLOADING' || video.received !== 0 || video.size !== size)
        throw new Error('上传进度不一致，请重新核对。');
      while (video.received < size) {
        const offset = video.received,
          length = Math.min(PART, size - offset);
        const data = await read(tempFilePath, offset, length);
        if (!this.current(token)) return;
        video = await request(this.path, {
          action: 'CHUNK',
          id: video.id,
          offset,
          base64: wx.arrayBufferToBase64(data),
        });
        if (!this.current(token)) return;
        if (video.received !== offset + length || video.size !== size)
          throw new Error('分片进度异常，请重新核对。');
        this.showUpload(video);
      }
      const processing = await request(this.path, { action: 'FINISH', id: video.id });
      if (this.current(token)) this.showUpload(processing);
    } catch (e) {
      if (this.current(token)) this.errorFor(e);
    } finally {
      if (this.picking === token) this.picking = null;
      if (this.current(token)) {
        this.setData({ busy: '' });
        this.poll();
      }
    }
  },
  async cancelClip() {
    const v = this.data.game?.video,
      token = this.token;
    if (!v || v.status !== 'UPLOADING' || this.data.busy) return;
    if (
      !(await ui.confirmFor(
        this,
        '清除未完成的上传？',
        '此操作只清除本场未完成的录像上传，之后可重新导入。',
      ))
    )
      return;
    if (!this.current(token) || this.data.busy || this.data.game?.video?.id !== v.id) return;
    this.stopPoll();
    this.setData({ busy: 'CANCEL' });
    try {
      const current = await request(this.path, { action: 'CANCEL', id: v.id });
      if (this.current(token)) this.showUpload(current);
    } catch (e) {
      if (this.current(token)) this.errorFor(e);
    } finally {
      if (this.current(token)) {
        this.setData({ busy: '' });
        this.poll();
      }
    }
  },
  async previewClip() {
    const { game: g, busy, stale } = this.data,
      token = this.token;
    if (stale || busy || g?.video?.status !== 'READY') return;
    this.stopPoll();
    this.setData({ busy: 'PREVIEW' });
    try {
      const path = this.path + '/video/' + api.uuid(g.video.id);
      const { tempFilePath } = await api.getClient().downloadLiveMedia(path);
      if (!this.current(token)) return remove(tempFilePath);
      this.disposeClip();
      this.setData({ film: tempFilePath });
    } catch (e) {
      if (this.current(token)) this.errorFor(e);
    } finally {
      if (this.current(token)) {
        this.setData({ busy: '' });
        this.poll();
      }
    }
  },
  saveClip() {
    const token = this.token,
      filePath = this.data.film;
    if (
      !filePath ||
      this.data.busy ||
      this.data.stale ||
      this.data.game?.video?.status !== 'READY' ||
      !this.current(token)
    )
      return;
    if (!wx.saveVideoToPhotosAlbum)
      return this.setData({ note: '当前微信不支持保存视频，请升级后再试。' });
    wx.saveVideoToPhotosAlbum({
      filePath,
      success: () => {
        if (this.current(token)) wx.showToast({ title: '已存入相册', icon: 'success' });
      },
      fail: () => {
        if (this.current(token)) this.setData({ note: '未保存集锦，请核对相册访问权限。' });
      },
    });
  },
};
