const api = require('../../utils/api');
const ui = require('../../utils/ui');

Page({
  data: {
    orgId: '',
    teamId: '',
    eventId: '',
    token: '',
    page: 0,
    pageCount: 0,
    image: '',
    error: '',
    busy: false,
    png: '',
  },
  onLoad(query) {
    this.setData({
      orgId: query.orgId || '',
      teamId: query.teamId || '',
      eventId: query.eventId || '',
    });
  },
  async render() {
    this.setData({ busy: true, error: '' });
    try {
      const issued = await api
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
        );
      this.setData({ token: issued.token, pageCount: issued.pageCount, page: 0, busy: false });
      this.open(0);
    } catch (error) {
      this.setData({ busy: false, error: ui.message(error) });
    }
  },
  async open(page) {
    try {
      const file = await api
        .getClient()
        .request('/v1/roster-exports/download', 'POST', { token: this.data.token, page });
      this.setData({
        page: file.page,
        pageCount: file.pageCount,
        png: file.pngBase64,
        image: 'data:image/png;base64,' + file.pngBase64,
      });
    } catch (error) {
      this.setData({ error: ui.message(error) });
    }
  },
  previous() {
    if (this.data.page > 0) this.open(this.data.page - 1);
  },
  next() {
    this.open(this.data.page + 1);
  },
  save() {
    const path = wx.env.USER_DATA_PATH + '/roster-page-' + (this.data.page + 1) + '.png';
    wx.getFileSystemManager().writeFile({
      filePath: path,
      data: this.data.png,
      encoding: 'base64',
      success: () => wx.previewImage({ urls: [path] }),
      fail: () => this.setData({ error: '这一页没有保存成功，请重试。' }),
    });
  },
});
