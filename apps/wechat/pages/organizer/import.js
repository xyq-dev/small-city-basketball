const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { setupPage } = require('./setup-page');
const notices = require('./schedule-notice');
const steward = require('./steward');
const fields = [
  'home',
  'away',
  'date',
  'time',
  'group',
  'court',
  'officialOrder',
  'durationMinutes',
];
const canonical = (row) => {
  const out = {
    home: String(row.home ?? '').trim(),
    away: String(row.away ?? '').trim(),
    date: String(row.date ?? '').trim(),
    time: String(row.time ?? '').trim(),
    group: String(row.group ?? '').trim(),
    court: String(row.court ?? '').trim(),
  };
  const order = Number(row.officialOrder);
  if (Number.isInteger(order) && order >= 1 && order <= 999) out.officialOrder = order;
  const dur = Number(row.durationMinutes);
  if (Number.isInteger(dur) && dur >= 20 && dur <= 1440) out.durationMinutes = dur;
  return out;
};

function related(rows, index, duration) {
  const a = rows[index];
  const earlier = rows.slice(0, index);
  return earlier.find(
    (b) =>
      b.date === a.date &&
      (a.court === b.court || [a.home, a.away].some((n) => n === b.home || n === b.away)) &&
      Math.abs(
        Date.parse(a.date + 'T' + a.time + ':00+08:00') -
          Date.parse(b.date + 'T' + b.time + ':00+08:00'),
      ) <
        duration * 60000,
  );
}
function present(rows, plan) {
  const badges = new Map(plan.teams.map((t, i) => [t.teamName, i % 6]));
  const matched = new Set();
  const list = rows.map((r, index) => {
    for (const n of [r.home, r.away]) if (badges.has(n)) matched.add(n);
    return { ...r, index, homeBadge: badges.get(r.home) ?? 0, awayBadge: badges.get(r.away) ?? 1 };
  });
  return { rows: list, teamCount: matched.size };
}
Page(
  setupPage({
    kind: 'schedule',
    entry: (q) => ({ steward: q.steward === '1' }),
    ...steward.methods,
    fields,
    data: {
      ...steward.initial,
      canImport: false,
      early: false,
      reuse: false,
      slotInput: '',
      slotCourtIndex: 0,
      noticeCity: '',
      noticePreview: null,
      noticePublished: false,
      rows: [],
      visible: [],
      conflicts: [],
      shortGapWarnings: [],
      requiresAck: false,
      mode: 'STANDARD',
      confirmShortGaps: false,
      shortGapReason: '',
      editor: null,
      expanded: false,
      pendingOnly: false,
      teamCount: 0,
      hash: '',
      durationMinutes: 90,
      durations: [20, 30, 40, 45, 60, 75, 90, 105, 120, 150, 180],
      durationIndex: 6,
      courtNames: [],
      teams: [],
      blocker: '',
      nextPage: 'schedule',
      nextLabel: '打开赛程管理',
    },
    prepare(plan) {
      if (this.data.steward) return steward.prepare(plan);
      const courtNames = plan.courts.map((c) => c.name);
      const teams = plan.teams.map((t) => t.teamName);
      if (plan.revisionId || plan.published)
        return { blocker: '本届已有赛程，请在赛程管理中调整。导入不会覆盖原有赛程。' };
      if (!['GROUP_KNOCKOUT', 'ROUND_ROBIN'].includes(plan.event.format))
        return { blocker: '表格导入支持单循环及分组淘汰的小组赛。当前赛制请在赛程管理中排赛。' };
      if (!courtNames.length)
        return { blocker: '请先在赛程管理中添加或启用比赛场地。', nextLabel: '设置场地' };
      if (plan.scheduleNotice)
        return {
          blocker: plan.canImportSchedule
            ? ''
            : '补齐球员名单、通过资格审核并冻结报名后，可沿用已公开的赛程。',
          nextPage: 'entry-review',
          nextLabel: '报名审核',
          canImport: false,
          courtNames,
          teams,
          mode: 'EXTERNAL_OFFICIAL',
          durationMinutes: plan.scheduleNotice.durationMinutes || 90,
        };
      if (plan.canPublishNotice === true && !plan.canImportSchedule)
        return {
          early: true,
          canImport: true,
          courtNames,
          teams,
          mode: 'EXTERNAL_OFFICIAL',
          noticeCity: plan.organizer?.region || '',
          durations: this.data.durations.filter((n) => n >= 30),
          durationIndex: this.data.durationIndex - 1,
        };
      if (!plan.canImportSchedule)
        return {
          blocker:
            plan.event.format === 'GROUP_KNOCKOUT'
              ? '先发布赛程需录入 32 支球队并设置积分规则。正式赛程需先审核并冻结参赛名单。'
              : '请先完成球队报名、审核并冻结本届参赛名单。',
          nextLabel:
            plan.event.format === 'GROUP_KNOCKOUT' && teams.length === 32
              ? '设置积分规则'
              : '管理报名',
          nextPage:
            plan.event.format === 'GROUP_KNOCKOUT' && teams.length === 32
              ? 'event-setup'
              : 'entry-review',
        };
      return { canImport: true, courtNames, teams };
    },
    noticeInput(e) {
      if (!this.ready() || !this.data.early) return;
      const field = e.currentTarget.dataset.field;
      if (!['slotInput', 'slotCourtIndex', 'noticeCity'].includes(field)) return;
      this.setData({
        [field]: e.detail.value,
        hash: '',
        noticePreview: null,
        conflicts: [],
        pendingOnly: false,
        shortGapWarnings: [],
        confirmShortGaps: false,
        error: '',
      });
    },
    reuseNotice() {
      if (this.data.steward) return;
      const { plan, blocker, reuse } = this.data;
      if (blocker || reuse || !plan?.scheduleNotice || !plan.canImportSchedule) return;
      return this.run(async (current) => {
        this.setData({
          reuse: true,
          canImport: true,
          filename: '沿用已公开的小组赛',
          mode: 'EXTERNAL_OFFICIAL',
        });
        await this.review(plan.scheduleNotice.rows, current);
      });
    },
    withdrawNotice() {
      if (this.data.steward) return;
      const { plan, reuse } = this.data;
      if (!plan?.scheduleNotice || reuse || plan.published) return;
      return this.run(async (current) => {
        const op = await ui.confirmOp(
          this,
          '撤下公开赛程',
          '「' + plan.event.name + '」将从公开目录撤下，原观赛链接失效。报名和球员资料不变。',
        );
        if (!op?.valid() || !current()) return;
        try {
          const { data } = await api
            .getClient()
            .request(this.base + '/organizer/schedule-notice/withdraw', 'POST', {
              publicEventId: api.publicId(plan.scheduleNotice.publicEventId),
              expectedEventVersion: plan.event.version,
            });
          if (!current()) return;
          if (data?.withdrawn !== true) throw new Error('撤下结果待核对');
          this.setData({ locked: true, notice: '赛程已撤下，请刷新后继续。' });
        } catch (error) {
          if (current()) this.setData({ locked: true, notice: '请刷新核实赛程是否已撤下。' });
          throw error;
        }
      });
    },
    filter() {
      const { rows, expanded } = this.data;
      this.setData({ visible: expanded ? rows : rows.slice(0, 5) });
    },
    tab(e) {
      if (!this.ready()) return;
      this.setData({ pendingOnly: e.currentTarget.dataset.tab === 'pending', expanded: false });
      this.filter();
    },
    edit(e) {
      if (!this.ready() || !this.data.canImport || this.data.reuse) return;
      const i = Number(e.currentTarget.dataset.index);
      const row = this.data.rows[i];
      if (!row) return;
      this.setData({ editor: { ...row }, error: '' });
    },
    select(e) {
      if (!this.data.editor || !this.ready()) return;
      const key = e.currentTarget.dataset.field;
      if (!['home', 'away', 'court'].includes(key)) return;
      const value = (key === 'court' ? this.data.courtNames : this.data.teams)[
        Number(e.detail.value)
      ];
      if (value) this.setData({ editor: { ...this.data.editor, [key]: value } });
    },
    save() {
      if (!this.data.editor) return;
      const { editor, rows } = this.data;
      const next = rows.slice();
      next[editor.index] = editor;
      return this.run((current) => this.review(next, current));
    },
    accept(e) {
      const i = Number(e.currentTarget.dataset.index);
      const suggestion = this.data.conflicts.find((c) => c.index === i)?.suggestion;
      if (!suggestion || this.data.editor || !this.data.hash || this.data.reuse) return;
      const rows = this.data.rows.slice();
      rows[i] = {
        ...rows[i],
        date: suggestion.date,
        time: suggestion.time,
        court: suggestion.court,
      };
      return this.run((current) => this.review(rows, current));
    },
    duration(e) {
      if (this.data.reuse) return;
      const durationIndex = Number(e.detail.value);
      const minutes = this.data.durations[durationIndex];
      if (!this.ready() || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440) return;
      this.setData({
        durationMinutes: minutes,
        durationIndex,
        hash: '',
        conflicts: [],
        pendingOnly: false,
      });
      if (this.data.rows.length) return this.recheck();
    },
    toggleMode(e) {
      if (!this.ready() || this.data.early || this.data.reuse) return;
      const mode =
        e.currentTarget.dataset.mode === 'EXTERNAL_OFFICIAL' ? 'EXTERNAL_OFFICIAL' : 'STANDARD';
      this.setData({
        mode,
        hash: '',
        conflicts: [],
        shortGapWarnings: [],
        confirmShortGaps: false,
        pendingOnly: false,
      });
      if (this.data.rows.length) return this.recheck();
    },
    toggleShortGapConfirm() {
      if (!this.ready()) return;
      this.setData({ confirmShortGaps: !this.data.confirmShortGaps });
    },
    shortGapReasonInput(e) {
      if (!this.ready()) return;
      this.setData({ shortGapReason: String(e.detail.value || '').slice(0, 200) });
    },
    recheck() {
      return this.run((current) => this.review(this.data.rows, current));
    },
    async review(input, current) {
      const rows = input.map(canonical);
      const { plan, durationMinutes, mode } = this.data;
      this.setData({
        ...present(rows, plan),
        noticePreview: null,
        editor: null,
        hash: '',
        conflicts: [],
        shortGapWarnings: [],
        confirmShortGaps: false,
        pendingOnly: false,
      });
      this.filter();
      const extra = this.data.early ? notices.previewFields(this.data, rows) : null;
      const { data } = await api
        .getClient()
        .request(
          this.base + (extra ? '/organizer/schedule-notice/preview' : '/organizer/preview'),
          'POST',
          { rows, durationMinutes, mode, ...extra },
          false,
          30000,
        );
      if (!current()) return;
      if (!data?.hash || !Array.isArray(data.conflicts) || data.rows?.length !== rows.length)
        throw new Error('本次预览不完整，请重新检查');
      const state = present(data.rows, plan);
      const conflicts = data.conflicts.map((c) => {
        const target = state.rows[c.index];
        const relatedRow = related(state.rows, c.index, durationMinutes);
        return { ...c, target, clashes: relatedRow ? [relatedRow, target] : [target] };
      });
      const shortGapWarnings = Array.isArray(data.shortGapWarnings) ? data.shortGapWarnings : [];
      this.setData({
        ...state,
        hash: data.hash,
        noticePreview: extra,
        conflicts,
        shortGapWarnings,
        requiresAck: shortGapWarnings.some((w) => w.requiresConfirmation),
        confirmShortGaps: false,
        pendingOnly: conflicts.length > 0,
      });
      this.filter();
    },
    commit() {
      const {
        rows,
        hash,
        conflicts,
        shortGapWarnings,
        confirmShortGaps,
        shortGapReason,
        durationMinutes,
        mode,
        plan,
        editor,
        canImport,
        early,
        noticePreview,
      } = this.data;
      if (!this.ready()) return;
      if (early && (!noticePreview || !plan.canPublishNotice)) return;
      if (
        (early || this.data.reuse) &&
        this.data.requiresAck &&
        confirmShortGaps &&
        shortGapReason.trim().length < 4
      )
        return this.setData({ error: '请填写至少 4 个字的短间隔确认说明。' });
      const needsShortGapAck =
        shortGapWarnings.some((w) => w.requiresConfirmation) && !confirmShortGaps;
      if (!hash || !canImport || conflicts.length || needsShortGapAck || editor || !rows.length)
        return;
      return this.run(async (current) => {
        const op = await ui.confirmOp(
          this,
          early ? '公开赛程并列入目录' : '确认导入赛程',
          early
            ? '「' +
                plan.event.name +
                '」的 48 场小组赛和 8 场附加赛将列入公开目录，任何人无需登录即可查看。正式记分仍需球员资格审核和名单冻结。'
            : '为「' +
                plan.event.name +
                '」创建 ' +
                rows.length +
                ' 场赛程草稿' +
                (mode === 'EXTERNAL_OFFICIAL'
                  ? '（保留正式定稿开赛时间与场序）'
                  : '，每场 ' + durationMinutes + ' 分钟') +
                '。发布前仍可核对调整。',
        );
        if (!op?.valid() || !current()) return;
        try {
          const result = await api.getClient().request(
            this.base + (early ? '/organizer/schedule-notice/publish' : '/organizer/confirm'),
            'POST',
            {
              ...(early ? { ...noticePreview, confirmPublic: true } : {}),
              rows: rows.map(canonical),
              durationMinutes,
              mode,
              ...(confirmShortGaps
                ? {
                    shortGapConfirmed: true,
                    shortGapReason: shortGapReason.trim() || '主办方已核对并确认正式定稿短间隔安排',
                  }
                : {}),
              hash,
              expectedEventVersion: plan.event.version,
            },
            false,
            30000,
          );
          if (
            early &&
            (result?.data?.matchCount !== 48 ||
              result.data.slotCount !== 8 ||
              !api.publicId(result.data.publicEventId))
          )
            throw new Error('公开赛程结果待核对');
          if (current())
            this.setData({
              done: true,
              noticePublished: early,
              notice: early
                ? '已列入公开目录。请继续补齐球员名单、审核资格并冻结，之后再发布正式赛程。'
                : '赛程草稿已创建，请在发布前检查中核对。',
              hash: '',
            });
        } catch (error) {
          if (!current()) return;
          this.setData({
            hash: '',
            locked: true,
            notice: '请刷新本届赛程，核对创建结果后再操作。',
          });
          throw error;
        }
      });
    },
  }),
);
