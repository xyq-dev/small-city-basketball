const api = require('../../utils/api');
const ui = require('../../utils/ui');

function readFile(file) {
  const filename = file?.name;
  if (
    typeof filename !== 'string' ||
    filename.length > 160 ||
    !filename.match(/\.(csv|xlsx)$/i) ||
    !file.path ||
    !(file.size > 0 && file.size <= 524288)
  )
    throw new Error('请选择 512 KB 以内的 Excel (.xlsx) 或 CSV 文件');
  return new Promise((resolve, reject) =>
    wx.getFileSystemManager().readFile({
      filePath: file.path,
      encoding: 'base64',
      success({ data }) {
        if (typeof data !== 'string' || !data.length || data.length > 699052)
          reject(new Error('文件过大或内容为空'));
        else resolve({ filename, base64: data });
      },
      fail: () => reject(new Error('无法读取文件，请重新选择')),
    }),
  );
}
function pick() {
  if (typeof wx.chooseMessageFile !== 'function' || typeof wx.getFileSystemManager !== 'function')
    throw new Error('当前微信无法读取表格，请更新客户端后重试');
  return new Promise((resolve, reject) =>
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['xlsx', 'csv'],
      success: (r) => resolve(r.tempFiles?.[0]),
      fail: (e) =>
        /cancel/i.test(e.errMsg)
          ? resolve(null)
          : reject(new Error('无法从微信选择文件，请确认微信权限')),
    }),
  );
}
function scopeError() {
  throw new Error('数据与本届赛事不符，请返回工作台重新进入');
}
function setupPage(options) {
  const defaults = {
    loading: true,
    locked: false,
    error: '',
    busy: false,
    notice: '',
    plan: null,
    existing: [],
    checks: [],
    filename: '',
    method: '',
    done: false,
    ...options.data,
  };
  return {
    ...options,
    data: { ...defaults },
    onLoad(q = {}) {
      this._actor = null;
      this._choosing = false;
      this.base = '';
      this._entry = options.entry ? options.entry(q) : {};
      this.setData({ ...defaults, ...this._entry });
      try {
        this.orgId = api.uuid(q.orgId);
        this.eventId = api.uuid(q.eventId);
        this.base = '/v1/orgs/' + this.orgId + '/events/' + this.eventId;
        this.previewOnLoad = q.preview === '1';
      } catch {
        this.setData({ loading: false, error: '入口无效，请从赛事工作台重新进入' });
      }
    },
    onShow() {
      this._visible = true;
      if (!this.base || this.data.busy || this._choosing) return;
      return this.load();
    },
    onHide() {
      this._visible = false;
      this._confirmOp = (this._confirmOp || 0) + 1;
    },
    onUnload() {
      ui.close(this);
      this._visible = false;
      this._actor = null;
    },
    onSessionReset() {
      this._actor = null;
      this.setData({
        ...defaults,
        ...this._entry,
        loading: false,
        error: '登录状态已变化，请返回工作台',
      });
    },
    current(token) {
      return this._actor && ui.live(this, token) && api.getClient().viewerId() === this._actor;
    },
    ready() {
      return (
        this._visible &&
        this.current(this._token) &&
        !!this.data.plan &&
        !this.data.busy &&
        !this.data.locked &&
        !this.data.done
      );
    },
    async readPlan() {
      const { data } = await api.getClient().request(this.base + '/organizer');
      const event = data?.event;
      if (
        event?.id !== this.eventId ||
        (event.orgId && event.orgId !== this.orgId) ||
        (event.organizationId && event.organizationId !== this.orgId) ||
        (data.orgId && data.orgId !== this.orgId) ||
        !Number.isSafeInteger(event.version) ||
        !Array.isArray(data.teams) ||
        !Array.isArray(data.checks) ||
        !Array.isArray(data.courts)
      )
        scopeError();
      return data;
    },
    async load() {
      if (!this.base || this.data.busy || !this._visible) return;
      this.setData({ ...defaults, ...this._entry });
      const token = (this._token = ui.begin(this));
      const client = api.getClient();
      if (!client.hasSession() || !client.viewerId()) return this.onSessionReset();
      this._actor = client.viewerId();
      try {
        const plan = await this.readPlan();
        if (!this.current(token)) return;
        const state = await options.prepare.call(this, plan, token);
        if (this.current(token)) this.setData({ plan, ...state, loading: false });
      } catch (error) {
        if (this.current(token))
          this.setData({ ...defaults, ...this._entry, loading: false, error: ui.message(error) });
      }
    },
    async run(fn) {
      if (!this.ready()) return;
      const token = this._token;
      const current = () => this.current(token);
      this.setData({ busy: true, notice: '', error: '' });
      try {
        await fn(current);
      } catch (error) {
        if (!current()) return;
        if (error.status === 403 && this.data.steward) {
          this.onSessionReset();
          return this.setData({ error: '当前身份无权操作本届赛程，请联系主办方。' });
        }
        if (error.status === 401 || error.status === 403 || error.code === 'SESSION_CHANGED')
          return this.onSessionReset();
        this.setData({ error: ui.message(error) });
      } finally {
        if (current()) this.setData({ busy: false });
      }
    },
    choose() {
      if (!options.kind || !this.data.canImport || this.data.editor) return;
      return this.run(async (current) => {
        this._choosing = true;
        try {
          const file = await pick();
          if (!file || !current()) return;
          const input = await readFile(file);
          if (!current()) return;
          const { data } = await api
            .getClient()
            .request(
              this.base + '/organizer/parse',
              'POST',
              { kind: options.kind, ...input },
              false,
              45000,
            );
          if (!current()) return;
          if (!Array.isArray(data?.rows) || !data.rows.length)
            throw new Error('表格中没有可识别的数据');
          this.setData({
            filename: input.filename,
            method: data.method === 'AI' ? 'AI 识别完成' : '解析成功',
            expanded: false,
          });
          await this.review(data.rows, current);
        } finally {
          this._choosing = false;
        }
      });
    },
    change(e) {
      if (!this.ready() || !this.data.editor) return;
      const key = e.currentTarget.dataset.field;
      if (options.fields?.includes(key))
        this.setData({ editor: { ...this.data.editor, [key]: e.detail.value } });
    },
    dismiss() {
      if (this.ready()) this.setData({ editor: null, error: '' });
    },
    expand() {
      if (!this.ready()) return;
      this.setData({ expanded: !this.data.expanded });
      this.filter();
    },
    go(e) {
      const key = e.currentTarget.dataset.page;
      if (
        !this._visible ||
        !this.current(this._token) ||
        this.data.busy ||
        !this.data.plan ||
        ![
          'event-setup',
          'entry-review',
          'recruitment',
          'schedule',
          'organizer-teams',
          'organizer-import',
          'organizer-check',
          'organizer-day',
        ].includes(key)
      )
        return;
      ui.open(key, { orgId: this.orgId, eventId: this.eventId });
    },
    back() {
      if (this.data.busy) return;
      wx.navigateBack({ delta: 1, fail: () => ui.open('my-events') });
    },
  };
}
module.exports = { setupPage, scopeError, pick, readFile };
