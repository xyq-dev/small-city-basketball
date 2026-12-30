const api = require('../../utils/api');
const ui = require('../../utils/ui');
const recovery = require('../../utils/recruitment-recovery');
const { setupPage } = require('./setup-page');

function canonical(row) {
  const n = row.playerCount;
  const group = String(row.group || '')
    .trim()
    .toUpperCase()
    .replace(/组$/, '');
  return {
    teamName: String(row.teamName || '').trim(),
    teamId: row.teamId?.trim() || null,
    leaderUserId: row.leaderUserId?.trim() || null,
    ...(group ? { group } : {}),
    ...(n !== '' && n != null ? { playerCount: Number(n) } : {}),
  };
}
function decorate(rows, issues = []) {
  return rows.map((row, index) => ({
    ...row,
    index,
    badge: index % 6,
    issue: issues
      .filter((i) => i.row === index + 1)
      .map((i) => i.message)
      .join('；'),
  }));
}
Page(
  setupPage({
    kind: 'teams',
    fields: ['teamName', 'group', 'playerCount', 'teamId', 'leaderUserId'],
    data: {
      canImport: false,
      rows: [],
      visible: [],
      editor: null,
      preview: null,
      keyword: '',
      groups: [],
      groupIndex: 0,
      expanded: false,
      filtered: 0,
      issueCount: 0,
      pending: false,
    },
    prepare(plan) {
      const permitted = plan.canImportTeams === true && plan.event.status === 'REGISTRATION_OPEN';
      const pending = permitted && !!recovery.read(this._actor);
      return {
        canImport: permitted && !pending,
        pending,
        existing: decorate(plan.teams),
      };
    },
    filter() {
      const { rows, groups, groupIndex, keyword, expanded } = this.data;
      const matches = rows.filter(
        (r) =>
          (!groupIndex || r.group === groups[groupIndex]) &&
          r.teamName.toLowerCase().includes(keyword.trim().toLowerCase()),
      );
      this.setData({ visible: expanded ? matches : matches.slice(0, 5), filtered: matches.length });
    },
    search(e) {
      if (!this.ready()) return;
      this.setData({ keyword: e.detail.value, expanded: false });
      this.filter();
    },
    group(e) {
      if (!this.ready()) return;
      this.setData({ groupIndex: Number(e.detail.value), expanded: false });
      this.filter();
    },
    edit(e) {
      if (!this.ready() || !this.data.canImport) return;
      const i = Number(e.currentTarget.dataset.index);
      if (i === -1 && this.data.rows.length >= 32)
        return this.setData({ error: '每批最多32支球队' });
      if (i !== -1 && !this.data.rows[i]) return;
      this.setData({
        editor:
          i === -1
            ? { index: -1, teamName: '', group: '', playerCount: '' }
            : { ...this.data.rows[i] },
        error: '',
      });
    },
    save(e) {
      if (!this.ready() || !this.data.canImport || !this.data.editor) return;
      const { editor, rows } = this.data;
      const next = rows.slice();
      if (e.currentTarget.dataset.remove === 'yes') next.splice(editor.index, 1);
      else {
        if (!editor.teamName.trim()) return this.setData({ error: '请填写球队名称' });
        next[editor.index === -1 ? rows.length : editor.index] = editor;
      }
      return this.run((current) => this.review(next, current));
    },
    recheck() {
      if (!this.data.canImport || this.data.editor || !this.data.rows.length) return;
      return this.run((current) => this.review(this.data.rows, current));
    },
    async review(input, current) {
      const rows = input.map(canonical);
      const groups = [
        '全部小组',
        ...new Set(
          rows
            .map((r) => r.group)
            .filter(Boolean)
            .sort(),
        ),
      ];
      this.setData({
        editor: null,
        rows: decorate(rows),
        preview: null,
        issueCount: 0,
        keyword: '',
        groupIndex: 0,
        groups,
      });
      this.filter();
      if (!rows.length) return this.setData({ filename: '', method: '' });
      const clientRequestId = await ui.uuid();
      if (!current()) return;
      const expectedEventVersion = this.data.plan.event.version;
      const { data } = await api.getClient().request(this.base + '/team-import/previews', 'POST', {
        expectedEventVersion,
        clientRequestId,
        rows,
      });
      if (!current()) return;
      const p = data.preview;
      if (
        !p ||
        p.eventVersion !== expectedEventVersion ||
        !Array.isArray(p.issues) ||
        !Array.isArray(p.rows) ||
        p.rows.length !== rows.length
      )
        throw new Error('名单预览已变化，请刷新');
      this.setData({
        preview: {
          id: p.id,
          eventVersion: p.eventVersion,
          previewHash: p.previewHash,
          canCommit: p.canCommit === true && !p.issues.length,
        },
        rows: decorate(rows, p.issues),
        issueCount: new Set(p.issues.map((i) => i.row)).size,
        expanded: this.data.expanded || p.issues.some((i) => i.row > 5),
      });
      this.filter();
    },
    commit() {
      const p = this.data.preview;
      if (!p?.canCommit || !this.data.canImport || this.data.editor) return;
      return this.run(async (current) => {
        const op = await ui.confirmOp(
          this,
          '确认导入球队',
          '向「' +
            this.data.plan.event.name +
            '」导入 ' +
            this.data.rows.length +
            ' 支球队并创建报名草稿。正式记分前须补齐并审核球员名单。',
        );
        if (!op?.valid() || !current()) return;
        const original = {
          kind: 'COMMIT',
          path: this.base + '/team-import/commit',
          body: {
            clientRequestId: await ui.uuid(),
            expectedEventVersion: p.eventVersion,
            previewId: p.id,
            previewHash: p.previewHash,
          },
        };
        if (!op.valid() || !current()) return;
        const actor = this._actor;
        recovery.save(actor, original);
        try {
          await api.getClient().request(original.path, 'POST', original.body);
          recovery.clear(actor, original);
          if (current())
            this.setData({
              done: true,
              notice:
                this.data.plan.event.format === 'GROUP_KNOCKOUT' &&
                this.data.existing.length + this.data.rows.length === 32
                  ? '球队已导入为报名草稿。32 队分组赛可先发布赛程，球员名单稍后补齐。'
                  : '球队已导入为报名草稿，请在报名管理中补齐资料。',
              canImport: false,
              preview: null,
            });
        } catch (error) {
          if (!recovery.unknown(error)) recovery.clear(actor, original);
          if (current())
            this.setData({
              preview: null,
              pending: recovery.unknown(error),
              canImport: !recovery.unknown(error),
            });
          throw error;
        }
      });
    },
  }),
);
