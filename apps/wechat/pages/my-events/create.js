const api = require('../../utils/api');
const ui = require('../../utils/ui');
const events = require('../../utils/events');
const templates = require('../../utils/event-templates');
const prefill = require('../../utils/event-prefill');
const drafts = require('./drafts');
const { privatePage, organizing } = require('./private-page');

const formats = ['单循环', '单淘汰', '小组循环 + 淘汰赛', '双循环'];
const advancementModes = [
  { value: 'DIRECT_TOP2', label: '小组前二直接晋级' },
  { value: 'GROUP_PLAYIN_TOP16', label: '小组赛 + 附加淘汰赛（十六强）' },
];
const regulation = { rulesOpen: false, rulesText: '', method: '' };
function settings(source = {}) {
  const day = ui.today();
  const advancementIndex =
    source.advancementMode === 'GROUP_PLAYIN_TOP16' || source.advancementIndex === 1 ? 1 : 0;
  return {
    region: typeof source.region === 'string' ? source.region.slice(0, 20) : '',
    cover: source.cover === 'live' ? 'live' : 'court',
    playersPerSide: source.playersPerSide === 3 ? 3 : 5,
    teamCount:
      Number.isInteger(source.teamCount) && source.teamCount >= 2 && source.teamCount <= 32
        ? source.teamCount
        : 32,
    formatIndex:
      Number.isInteger(source.formatIndex) && formats[source.formatIndex] ? source.formatIndex : 2,
    advancementIndex,
    advancementMode: advancementModes[advancementIndex].value,
    startDate: /^\d{4}-\d{2}-\d{2}$/.test(source.startDate) ? source.startDate : day,
    endDate: /^\d{4}-\d{2}-\d{2}$/.test(source.endDate) ? source.endDate : day,
  };
}

const personal = { id: '', name: '个人办赛' };
const noTemplate = {
  templateChoices: [],
  templateIndex: 0,
  readingTemplates: false,
  templateHint: '',
};

Page(
  privatePage({
    returnTo: 'my-events',
    data: {
      ...noTemplate,
      ...regulation,
      ...settings(),
      formats,
      advancementModes,
      actorOptions: [personal],
      actorIndex: 0,
      mode: 'manual',
      editing: false,
      version: 0,
      name: '',
      venueName: '',
      message: '',
      busy: false,
    },
    onLoad(q = {}) {
      this._draftId = q.draftId;
      this._orgId = q.orgId;
      this._template = q.mode === 'template';
    },
    snapshot() {
      const {
        actorOptions,
        actorIndex,
        name,
        venueName,
        version,
        mode,
        templateChoices,
        templateIndex,
      } = this.data;
      return {
        name,
        venueName,
        version,
        mode,
        settings: settings(this.data),
        orgId: actorOptions[actorIndex].id,
        template: templateChoices[templateIndex],
      };
    },
    read(session, current, previous) {
      const draft = this._draftId === undefined ? null : drafts.get(session.user.id, this._draftId);
      if (this._draftId !== undefined && !draft)
        throw new Error('本机未找到当前账号的草稿，请返回赛事列表');
      const actorOptions = [personal, ...events.organizations(session).filter(organizing)];
      const requested = previous?.orgId ?? this._orgId;
      const requestedIndex = actorOptions.findIndex((org) => org.id === requested);
      if (requested && requestedIndex < 0)
        throw new Error('当前账号没有该机构的办赛权限，请返回赛事列表');
      const useTemplate = previous ? previous.mode === 'template' : this._template;
      const mode = useTemplate && actorOptions.length > 1 ? 'template' : 'manual';
      const actorIndex = requestedIndex > 0 ? requestedIndex : mode === 'template' ? 1 : 0;
      const version = draft?.version || 0;
      // Resume unsaved local edits only when both owner and revision still match.
      const source = previous?.version === version ? previous : draft;
      return {
        actorOptions,
        actorIndex,
        mode,
        editing: !!draft,
        version,
        ...settings(source?.settings || {}),
        name: source?.name || '',
        venueName: source?.venueName || '',
        message:
          useTemplate && mode === 'manual' ? '当前账号暂无可办赛机构，可先保存个人草稿。' : '',
      };
    },
    async chooseMode(e) {
      if (!this.canAct() || this.data.busy) return;
      const mode = e.currentTarget.dataset.mode;
      if (mode === 'manual') {
        this._templatesRequest = (this._templatesRequest || 0) + 1;
        this.setData({ mode, ...noTemplate, message: '' });
      } else if (mode === 'template' && this.data.actorOptions.length > 1) {
        this.setData({ mode, actorIndex: this.data.actorIndex || 1, message: '' });
        return this.loadTemplates();
      }
    },
    changeActor(e) {
      const actorIndex = Number(e.detail.value);
      if (
        !this.canAct() ||
        this.data.busy ||
        !Number.isInteger(actorIndex) ||
        !this.data.actorOptions[actorIndex]
      )
        return;
      const mode = actorIndex ? this.data.mode : 'manual';
      this.setData({ actorIndex, mode, ...noTemplate, ...regulation, message: '' });
      if (mode === 'template') return this.loadTemplates();
    },
    async loadTemplates(preferred) {
      if (!this.canAct() || this.data.mode !== 'template' || !this.data.actorIndex) return;
      const orgId = this.data.actorOptions[this.data.actorIndex].id;
      const seq = (this._templatesRequest = (this._templatesRequest || 0) + 1);
      const token = this._token;
      const current = () =>
        seq === this._templatesRequest &&
        token === this._token &&
        this.canAct() &&
        this.data.mode === 'template' &&
        this.data.actorOptions[this.data.actorIndex].id === orgId;
      this.setData({ ...noTemplate, readingTemplates: true });
      try {
        const response = await api.getClient().request('/v1/orgs/' + orgId + '/event-templates');
        if (!current()) return;
        const catalog = templates.catalog(response.data);
        const templateChoices = catalog.canInstantiate
          ? catalog.rows
              .filter((r) => r.key && !r.preset)
              .map(({ label, key, versionId }) => ({ label, key, versionId }))
          : [];
        // A suspended page can outlive an archived or edited rule template.
        // Never silently substitute a different template or version.
        const templateIndex = preferred
          ? templateChoices.findIndex(
              (r) => r.key === preferred.key && r.versionId === preferred.versionId,
            )
          : 0;
        const outdated = templateIndex < 0 && templateChoices.length > 0;
        if (outdated) templateChoices.unshift({ key: '', label: '请选择模板' });
        this.setData({
          templateChoices,
          readingTemplates: false,
          templateIndex: Math.max(0, templateIndex),
          templateHint: !catalog.canInstantiate
            ? '当前身份不能使用机构模板。'
            : !templateChoices.length
              ? '该机构暂无可用模板，请手动创建或切换机构。'
              : outdated
                ? '原模板已更新或停用，请重新选择。'
                : catalog.truncated
                  ? '仅显示部分模板，请核对版本。'
                  : '',
        });
      } catch (error) {
        if (!current()) return;
        if (error.status === 401 || error.code === 'SESSION_CHANGED') return this.onSessionReset();
        this.setData({ ...noTemplate, templateHint: '模板读取失败，点「沿用上届规则」重试。' });
      }
    },
    changeTemplate(e) {
      const templateIndex = Number(e.detail.value);
      if (
        this.canAct() &&
        !this.data.busy &&
        Number.isInteger(templateIndex) &&
        this.data.templateChoices[templateIndex]
      )
        this.setData({
          templateIndex,
          templateHint: this.data.templateChoices[0].key ? this.data.templateHint : '',
        });
    },
    input(e) {
      const field = e.currentTarget.dataset.field;
      if (
        this.canAct() &&
        !this.data.busy &&
        ['name', 'venueName', 'region', 'rulesText'].includes(field) &&
        typeof e.detail.value === 'string'
      )
        this.setData({
          [field]: e.detail.value,
          message: '',
          ...(field === 'rulesText' ? { method: '' } : {}),
        });
    },
    choice(e) {
      if (!this.canAct() || this.data.busy) return;
      const { field, step } = e.currentTarget.dataset;
      if (field === 'cover')
        this.setData({ cover: this.data.cover === 'court' ? 'live' : 'court' });
      if (field === 'playersPerSide') this.setData({ playersPerSide: Number(step) === 3 ? 3 : 5 });
      if (field === 'teamCount')
        this.setData({ teamCount: Math.min(32, Math.max(2, this.data.teamCount + Number(step))) });
      if (field === 'formatIndex' && formats[Number(e.detail.value)])
        this.setData({ formatIndex: Number(e.detail.value) });
      if (field === 'advancementIndex' && advancementModes[Number(e.detail.value)]) {
        const idx = Number(e.detail.value);
        this.setData({ advancementIndex: idx, advancementMode: advancementModes[idx].value });
      }
      if (field === 'startDate' || field === 'endDate') {
        const date = e.detail.value;
        this.setData({
          [field]: date,
          ...(field === 'startDate' && date > this.data.endDate ? { endDate: date } : {}),
          message: '',
        });
      }
    },
    toggleRules() {
      if (this.canAct() && !this.data.busy && this.data.actorIndex)
        this.setData({ rulesOpen: !this.data.rulesOpen });
    },
    async recognize() {
      if (!this.canAct() || this.data.busy || !this.data.actorIndex) return;
      const text = this.data.rulesText.trim();
      if (!text || text.length > 5000)
        return this.setData({ message: '请粘贴不超过5000字的赛事规程' });
      const orgId = this.data.actorOptions[this.data.actorIndex].id;
      const token = this._token;
      this.setData({ busy: true, message: '' });
      try {
        const { data: fields } = await api
          .getClient()
          .request(
            '/v1/orgs/' + api.uuid(orgId) + '/organizer/regulations',
            'POST',
            { text },
            false,
            45000,
          );
        if (!this.canAct() || this._token !== token) return;
        const values = {};
        for (const field of [
          'name',
          'region',
          'venueName',
          'startDate',
          'endDate',
          'teamCount',
          'playersPerSide',
        ]) {
          if (fields[field] != null && fields[field] !== '') values[field] = fields[field];
        }
        if (!Object.keys(values).length)
          throw new Error('没有识别出赛事资料，请检查原文或手动填写');
        const next = settings({ ...this.data, ...values });
        if (next.endDate < next.startDate && !values.endDate) next.endDate = next.startDate;
        this.setData({
          ...values,
          ...next,
          method: fields.method === 'AI' ? 'AI' : '规则',
          rulesOpen: false,
          busy: false,
        });
      } catch (error) {
        if (this.canAct() && this._token === token)
          this.setData({ busy: false, message: ui.message(error) });
      }
    },
    submit(e) {
      if (!this.canAct() || this.data.busy) return;
      const { actorOptions, actorIndex, mode, templateChoices, templateIndex, editing, version } =
        this.data;
      const org = actorOptions[actorIndex];
      const saveOnly = e?.currentTarget?.dataset?.action === 'save';
      const options = settings(this.data);
      if (options.endDate < options.startDate)
        return this.setData({ message: '结束日期不能早于开赛日期' });
      const name = this.data.name.trim();
      const venueName = this.data.venueName.trim();
      if (!name || name.length > 80 || venueName.length > 100)
        return this.setData({ message: '请填写 1–80 个字的赛事名称，场地不超过 100 个字。' });
      this.setData({ busy: true, message: '' });
      try {
        if (!saveOnly && org.id && organizing(org)) {
          const selected = mode === 'template' ? templateChoices[templateIndex] : null;
          if (mode === 'template' && !selected?.versionId)
            throw new Error('请选择有效的机构规则模板');
          prefill.open({
            orgId: org.id,
            settings: options,
            name,
            venueName,
            ...(selected
              ? { templateId: selected.key, templateVersionId: selected.versionId }
              : {}),
          });
          this.setData({ busy: false });
        } else if (saveOnly || (!org.id && mode === 'manual')) {
          drafts.save(this._viewer, {
            settings: options,
            name,
            venueName,
            ...(editing ? { id: this._draftId, version } : {}),
          });
          wx.showToast({ title: '草稿已保存', icon: 'success' });
          this.back();
        }
      } catch (error) {
        this.setData({ busy: false, message: ui.message(error) });
      }
    },
    async remove() {
      if (!this.canAct() || this.data.busy || !this.data.editing) return;
      const { version } = this.data;
      this.setData({ busy: true });
      const op = await ui.confirmOp(
        this,
        '删除个人草稿',
        '只会删除本机的这份个人草稿，删除后不可恢复。',
      );
      if (!this.canAct()) return;
      if (!op?.valid() || this.data.version !== version) return this.setData({ busy: false });
      try {
        drafts.remove(this._viewer, this._draftId, version);
        this.back();
      } catch (error) {
        this.setData({ busy: false, message: ui.message(error) });
      }
    },
    afterRead(previous) {
      if (this.data.mode === 'template') return this.loadTemplates(previous?.template);
    },
  }),
);
