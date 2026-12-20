const roster = require('../../utils/roster03');
const ui = require('../../utils/ui');
const empty = {
  team: '',
  event: '',
  summary: '',
  stage: '',
  ready: false,
  people: [],
  sampleRows: [],
  previewPage: 1,
  previewCount: 1,
  loaded: false,
  dialog: '',
  outcome: '',
  reason: '',
  canExport: false,
};

function pending(index) {
  return { id: 'slot-' + index, ready: false, name: '', jersey: '', position: '', marker: '' };
}
function materials(board) {
  if (!board.capabilities?.manageTeam && !['CAPTAIN', 'ORGANIZER', 'COACH'].includes(board.role))
    throw new Error('此页仅供本队管理人员查看。');
  const entries = board.entries || [];
  const people = entries.map((item) => {
    const person = roster.entryInfo(item);
    return person.ready
      ? { ...person, masked: item.identity_masked || '已隐藏', age: item.age || '—' }
      : pending(item.id);
  });
  const done = people.filter((p) => p.ready).length;
  const applications = (board.applications || []).filter(
    (a) => a.status === 'APPROVED' && !entries.some((e) => e.application_id === a.id),
  );
  const previous = (board.previousPlayers || []).filter((p) => p.selected);
  const total = people.length + applications.length + previous.length;
  while (people.length < total) people.push(pending(people.length));
  const sampleRows = [];
  for (let i = 0; i < 12; i++) sampleRows.push(people[i] || pending(i));
  const locked = board.sheet?.status === 'LOCKED';
  const canExport = board.capabilities?.exportWords === true;
  const ready = roster.canExportWord(board, people);
  return {
    team: board.teamName || '本届球队',
    event: board.eventName || '本届赛事',
    summary: done + ' 人已确认',
    stage: locked
      ? '已锁定'
      : board.sheet?.status === 'SUBMITTED'
        ? '待审核'
        : total > done
          ? '草稿 · 缺 ' + (total - done) + ' 人'
          : '草稿',
    reason: !canExport
      ? '仅本队授权领队可导出 Word'
      : !locked
        ? '名单锁定后即可导出，预览已隐藏完整证件号'
        : !ready
          ? '本届制表资料不全，可查看原版高清相册'
          : '仅供本届报名，请妥善保管含证件号的文件',
    ready,
    people,
    sampleRows,
    previewCount: Math.max(1, Math.ceil(total / 12)),
    loaded: true,
    canExport,
  };
}

module.exports = {
  empty,
  methods: {
    resetMaterials() {
      this._generation++;
      this.forgetFiles();
      this._output = '';
      this.setData({
        ...empty,
        token: '',
        image: '',
        notice: '',
        pageCount: 0,
        busy: false,
        error: '登录身份已变化，请重新读取。',
      });
    },
    prefix() {
      return (
        '/v1/orgs/' +
        this.data.orgId +
        '/teams/' +
        this.data.teamId +
        '/events/' +
        this.data.eventId
      );
    },
    async onShow() {
      if (!this.data.loaded && !this.data.busy && !this._closed) await this.readMaterials();
    },
    async readMaterials() {
      if (this._closed || this.data.busy) return;
      roster.dispose(this);
      const rev = this._rosterRevision;
      this._output = '';
      this.setData({ ...empty, busy: true, error: '', notice: '' });
      try {
        const board = roster.payload(await this._client.request(this.prefix() + '/roster'));
        if (rev !== this._rosterRevision) return;
        const view = materials(board);
        this.setData({ ...view, busy: false });
        await roster.loadPhotos(this, board.entries || [], view.people, 'people');
      } catch (e) {
        if (rev === this._rosterRevision) this.setData({ busy: false, error: ui.message(e) });
      }
    },
    selectDialog(e) {
      if (this.data.busy) return;
      this.setData({ dialog: e.currentTarget.dataset.dialog || '', notice: '', error: '' });
    },
    flipPreview(e) {
      if (this.data.busy || !['registration', 'album'].includes(this.data.dialog)) return;
      const next = this.data.previewPage + Number(e.currentTarget.dataset.step);
      if (Number.isInteger(next) && next >= 1 && next <= this.data.previewCount)
        this.setData({ previewPage: next });
    },
    bundle() {
      if (this._closed || this.data.busy || !this.data.ready) return;
      this.setData({ dialog: 'words', error: '' });
      if (this.data.outcome === 'bundle' && this._output) return;
      return roster.generateWord(this, this._client, this.prefix(), 'bundle');
    },
    async generate(e) {
      if (this._closed || !this.data.ready || this.data.busy || this.data.dialog !== 'words')
        return;
      const format = e.currentTarget.dataset.format;
      return roster.generateWord(this, this._client, this.prefix(), format);
    },
    useFile() {
      return roster.useWord(this);
    },
  },
};
