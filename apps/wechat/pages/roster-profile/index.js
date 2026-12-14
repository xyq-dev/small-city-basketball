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

Page({
  data: {
    applicationId: '',
    entryId: '',
    playerName: '',
    jerseyNumber: '',
    positions: ['PG', 'SG', 'SF', 'PF', 'C'],
    positionIndex: 0,
    heightCm: '',
    weightKg: '',
    kinds: [
      { value: 'REGULAR', label: '普通球员' },
      { value: 'FOREIGN', label: '外援球员' },
    ],
    kindIndex: 0,
    preview: '',
    file: '',
    error: '',
    notice: '',
    busy: false,
    albumConsent: false,
    consentSaved: false,
  },
  onLoad(query) {
    this.setData({
      applicationId: query.applicationId || '',
      albumConsent: false,
      consentSaved: false,
    });
  },
  async onShow() {
    if (!this.data.applicationId) return;
    try {
      const own = payload(
        await api.getClient().request('/v1/me/roster-applications/' + this.data.applicationId),
      );
      const consent = own.albumConsent === true;
      this.setData({
        albumConsent: consent,
        consentSaved: consent,
        entryId: own.entryId || this.data.entryId,
      });
    } catch (error) {
      this.setData({ error: ui.message(error) });
    }
  },
  toggleConsent(e) {
    const values = (e.detail && e.detail.value) || [];
    this.setData({ albumConsent: values.indexOf('album') >= 0, consentSaved: false });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value });
  },
  pickPosition(e) {
    this.setData({ positionIndex: Number(e.detail.value) || 0 });
  },
  pickKind(e) {
    this.setData({ kindIndex: Number(e.detail.value) || 0 });
  },
  choose() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (result) => {
        const file = result.tempFiles && result.tempFiles[0];
        if (file)
          this.setData({
            preview: file.tempFilePath,
            file: file.tempFilePath,
            notice: '预览框为 3:4，上传时按此比例裁切。',
          });
      },
    });
  },
  body() {
    return {
      applicationId: this.data.applicationId,
      playerName: this.data.playerName,
      jerseyNumber: this.data.jerseyNumber,
      position: this.data.positions[this.data.positionIndex],
      heightCm: this.data.heightCm === '' ? null : Number(this.data.heightCm),
      weightKg: this.data.weightKg === '' ? null : Number(this.data.weightKg),
      kind: this.data.kinds[this.data.kindIndex].value,
      albumConsent: this.data.albumConsent === true,
    };
  },
  async save() {
    this.setData({ busy: true, error: '' });
    try {
      const saved = payload(
        await api.getClient().request('/v1/me/roster-profile', 'POST', this.body()),
      );
      this.setData({
        busy: false,
        entryId: saved.id,
        consentSaved: this.data.albumConsent === true,
        notice: this.data.albumConsent
          ? '资料已保存。已同意把头像用于本届相册。'
          : '资料已保存。未勾选相册授权时，头像不会进入名册。',
      });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  upload() {
    const fs = wx.getFileSystemManager();
    fs.readFile({
      filePath: this.data.file,
      encoding: 'base64',
      success: async (file) => {
        this.setData({ busy: true, error: '' });
        try {
          await api
            .getClient()
            .request('/v1/me/roster-entries/' + this.data.entryId + '/avatar', 'POST', {
              imageBase64: file.data,
            });
          this.setData({ busy: false, notice: '头像已上传。未同意相册使用的头像不会出现在名册。' });
        } catch (error) {
          this.setData({ busy: false, error: ui.message(error) });
        }
      },
      fail: () => this.setData({ error: '没有读到所选图片，请重新选择。' }),
    });
  },
  async submit() {
    this.setData({ busy: true, error: '' });
    try {
      await api
        .getClient()
        .request('/v1/me/roster-entries/' + this.data.entryId + '/submit', 'POST', {});
      this.setData({ busy: false, notice: '已提交。领队核定外援后，由另一名主办方审核锁定。' });
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
});
