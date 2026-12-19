const roster = require('../../utils/roster03');
const materials = require('./materials');
const api = require('../../utils/api');
const ui = require('../../utils/ui');

function payload(response) {
  if (
    !response ||
    typeof response !== 'object' ||
    !Object.prototype.hasOwnProperty.call(response, 'data')
  ) {
    const error = new Error('服务返回格式无效');
    error.code = 'INVALID_RESPONSE';
    throw error;
  }
  return response.data;
}

function albumScope(setting) {
  const auth = setting && setting.authSetting;
  return auth && typeof auth === 'object' ? auth['scope.writePhotosAlbum'] : undefined;
}

function safeId(value) {
  return /^[0-9a-f-]{36}$/i.test(String(value || '')) ? String(value) : 'unknown';
}

Page({
  ...materials.methods,
  data: {
    ...materials.empty,
    orgId: '',
    teamId: '',
    eventId: '',
    token: '',
    page: 0,
    pageCount: 0,
    image: '',
    error: '',
    notice: '',
    busy: false,
  },
  onLoad(query) {
    this._client = api.getClient();
    roster.bindSession(this, this._client, () => this.resetMaterials());
    this._generation = (this._generation || 0) + 1;
    this._closed = false;
    this.forgetFiles();
    this.setData({
      orgId: query.orgId || '',
      teamId: query.teamId || '',
      eventId: query.eventId || '',
      token: '',
      page: 0,
      pageCount: 0,
      image: '',
      error: '',
      notice: '',
      busy: false,
    });
  },
  onUnload() {
    roster.release(this);
    this._output = '';
    this._generation = (this._generation || 0) + 1;
    this._closed = true;
    this.forgetFiles();
    this.setData({ image: '', token: '', busy: false, notice: '' });
  },
  current(generation) {
    return !this._closed && generation === this._generation;
  },
  forgetFiles() {
    const paths = this._files || [];
    this._files = [];
    if (typeof wx.getFileSystemManager !== 'function') return;
    let manager;
    try {
      manager = wx.getFileSystemManager();
    } catch (error) {
      return;
    }
    for (const filePath of paths) {
      try {
        manager.unlink({ filePath, fail() {} });
      } catch (error) {}
    }
  },
  unlink(filePath) {
    this._files = (this._files || []).filter((item) => item !== filePath);
    if (!filePath || typeof wx.getFileSystemManager !== 'function') return;
    try {
      wx.getFileSystemManager().unlink({ filePath, fail() {} });
    } catch (error) {}
  },
  async render() {
    if (this.data.busy || this._closed) return;
    const generation = (this._generation || 0) + 1;
    this._generation = generation;
    this.forgetFiles();
    this.setData({
      busy: true,
      error: '',
      notice: '',
      image: '',
      token: '',
      page: 0,
      pageCount: 0,
    });
    try {
      const issued = payload(
        await api
          .getClient()
          .request(
            '/v1/orgs/' +
              this.data.orgId +
              '/teams/' +
              this.data.teamId +
              '/events/' +
              this.data.eventId +
              '/roster-album',
            'POST',
            {},
          ),
      );
      if (!this.current(generation)) return;
      const pageCount = Number(issued && issued.pageCount);
      if (!issued || typeof issued.token !== 'string' || !issued.token) {
        throw new Error('名册导出无效');
      }
      if (!Number.isInteger(pageCount) || pageCount < 1) throw new Error('名册页数无效');
      this.setData({ token: issued.token, pageCount, page: 0 });
      await this.open(0, generation);
    } catch (error) {
      if (this.current(generation)) this.setData({ error: ui.message(error) });
    } finally {
      if (this.current(generation)) this.setData({ busy: false });
    }
  },
  async open(page, generation) {
    const owned = generation === undefined;
    if (this._closed || (owned && this.data.busy)) return;
    const pageCount = Number(this.data.pageCount) || 0;
    const index = Number(page);
    if (!Number.isInteger(index) || index < 0 || pageCount < 1 || index >= pageCount) return;
    if (owned) {
      generation = (this._generation || 0) + 1;
      this._generation = generation;
      this.setData({ busy: true, error: '', notice: '' });
    }
    const token = this.data.token;
    let written = '';
    try {
      const file = payload(
        await api
          .getClient()
          .request('/v1/roster-exports/download', 'POST', { token, page: index }),
      );
      if (!this.current(generation) || this.data.token !== token) return;
      if (!file || file.page !== index || typeof file.pngBase64 !== 'string') {
        throw new Error('这一页的高清图无效');
      }
      written = await this.writePage(file.pngBase64, generation);
      if (!written || !this.current(generation) || this.data.token !== token) {
        if (written) this.unlink(written);
        return;
      }
      const previous = this.data.image;
      const nextCount = Number(file.pageCount);
      this.setData({
        page: index,
        pageCount: Number.isInteger(nextCount) && nextCount >= 1 ? nextCount : pageCount,
        image: written,
        error: '',
      });
      if (previous && previous !== written) this.unlink(previous);
    } catch (error) {
      if (written) this.unlink(written);
      if (this.current(generation)) this.setData({ error: ui.message(error) });
    } finally {
      if (owned && this.current(generation)) this.setData({ busy: false });
    }
  },
  async writePage(pngBase64, generation) {
    if (typeof pngBase64 !== 'string' || !pngBase64.startsWith('iVBORw0KGgo')) {
      throw new Error('这一页的高清图无效');
    }
    if (!wx.env || !wx.env.USER_DATA_PATH || typeof wx.getFileSystemManager !== 'function') {
      throw new Error('当前客户端无法保存高清页');
    }
    const key = await ui.uuid();
    if (!this.current(generation)) return '';
    const filePath =
      wx.env.USER_DATA_PATH +
      '/scb-roster-' +
      safeId(this.data.teamId) +
      '-' +
      safeId(this.data.eventId) +
      '-' +
      key +
      '.png';
    return new Promise((resolve, reject) => {
      wx.getFileSystemManager().writeFile({
        filePath,
        data: pngBase64,
        encoding: 'base64',
        success: () => {
          if (!this.current(generation)) {
            try {
              wx.getFileSystemManager().unlink({ filePath, fail() {} });
            } catch (error) {}
            resolve('');
            return;
          }
          this._files = this._files || [];
          this._files.push(filePath);
          resolve(filePath);
        },
        fail: () => reject(new Error('高清页没有写入，请重试。')),
      });
    });
  },
  previous() {
    if (this.data.busy || this._closed) return;
    const page = Number(this.data.page) || 0;
    if (page <= 0) return;
    return this.open(page - 1);
  },
  next() {
    if (this.data.busy || this._closed) return;
    const pageCount = Number(this.data.pageCount) || 0;
    const page = Number(this.data.page) || 0;
    if (pageCount < 1 || page + 1 >= pageCount) return;
    return this.open(page + 1);
  },
  preview() {
    if (this.data.busy || this._closed || !this.localImage(this.data.image)) return;
    wx.previewImage({
      current: this.data.image,
      urls: [this.data.image],
      showmenu: false,
      fail: () => {
        if (!this._closed) this.setData({ error: '高清预览没有打开，请重试。' });
      },
    });
  },
  localImage(filePath) {
    const root = wx.env && wx.env.USER_DATA_PATH;
    return (
      typeof filePath === 'string' &&
      !!root &&
      filePath.startsWith(root + '/scb-roster-') &&
      filePath.endsWith('.png') &&
      !filePath.includes('..') &&
      !filePath.includes('base64')
    );
  },
  save() {
    if (this.data.busy || this._closed || !this.localImage(this.data.image)) return;
    return this.saveAlbum();
  },
  async saveAlbum() {
    const generation = this._generation;
    const filePath = this.data.image;
    this.setData({ busy: true, error: '', notice: '' });
    try {
      const allowed = await this.allowAlbum(generation);
      if (!allowed || !this.current(generation) || this.data.image !== filePath) return;
      await new Promise((resolve, reject) => {
        wx.saveImageToPhotosAlbum({
          filePath,
          success: resolve,
          fail: () => reject(new Error('这一页没有保存成功，请重试。')),
        });
      });
      if (this.current(generation) && this.data.image === filePath) {
        this.setData({ notice: '已保存到系统相册。' });
      }
    } catch (error) {
      if (this.current(generation)) this.setData({ error: ui.message(error) });
    } finally {
      if (this.current(generation)) this.setData({ busy: false });
    }
  },
  allowAlbum(generation) {
    const denied = () => Promise.reject(new Error('没有获得相册权限，这一页还在预览里。'));
    return new Promise((resolve, reject) => {
      if (!this.current(generation)) return resolve(false);
      if (typeof wx.getSetting !== 'function') {
        reject(new Error('无法读取相册权限，请重试。'));
        return;
      }
      wx.getSetting({
        success: (setting) => {
          if (!this.current(generation)) return resolve(false);
          const scope = albumScope(setting);
          if (scope === true) return resolve(true);
          if (scope === false) {
            this.askAlbumSetting(generation, resolve, () =>
              reject(new Error('没有获得相册权限，这一页还在预览里。')),
            );
            return;
          }
          if (typeof wx.authorize !== 'function') {
            denied().catch(reject);
            return;
          }
          wx.authorize({
            scope: 'scope.writePhotosAlbum',
            success: () => resolve(this.current(generation)),
            fail: () => reject(new Error('没有获得相册权限，这一页还在预览里。')),
          });
        },
        fail: () => reject(new Error('无法读取相册权限，请重试。')),
      });
    });
  },
  askAlbumSetting(generation, resolve, reject) {
    wx.showModal({
      title: '需要相册权限',
      content: '保存名册需要允许写入系统相册。',
      confirmText: '去设置',
      cancelText: '取消',
      success: (modal) => {
        if (!this.current(generation) || !modal || !modal.confirm) {
          if (this.current(generation)) reject();
          else resolve(false);
          return;
        }
        if (typeof wx.openSetting !== 'function') {
          reject();
          return;
        }
        wx.openSetting({
          success: (setting) => {
            if (!this.current(generation)) return resolve(false);
            if (albumScope(setting) === true) resolve(true);
            else reject();
          },
          fail: () => (this.current(generation) ? reject() : resolve(false)),
        });
      },
      fail: () => (this.current(generation) ? reject() : resolve(false)),
    });
  },
});
