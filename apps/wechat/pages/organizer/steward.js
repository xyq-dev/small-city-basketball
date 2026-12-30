const api = require('../../utils/api');
const ui = require('../../utils/ui');
const { normalizeCity } = require('../../utils/directory');
const { pick, readFile } = require('./setup-page');
const template = require('./steward-template');

const unverified = { proof: null, gapAccepted: false, suggestSetup: false };
const initial = {
  steward: false,
  step: 1,
  sheet: null,
  matches: [],
  city: '',
  dateRange: '',
  yearAccepted: false,
  showYears: false,
  showWarnings: false,
  showAll: false,
  editing: null,
  publishedId: '',
  ...unverified,
};

function prepare(plan) {
  if (plan.revisionId || plan.published)
    return { blocker: '已有正式赛程或草稿，请在赛程管理中查看。' };
  if (plan.scheduleNotice)
    return { done: true, publishedId: api.publicId(plan.scheduleNotice.publicEventId) };
  const setup = { nextPage: 'event-setup', nextLabel: '查看赛事设置' };
  if (plan.event.format !== 'GROUP_KNOCKOUT')
    return { ...setup, blocker: '本模板适用于 32 队分组淘汰赛。' };
  if (!plan.canImportTeams && !plan.canPublishNotice)
    return { ...setup, blocker: '请确认本届赛事的管理权限、报名状态和积分规则。' };
  const courtNames = plan.courts.map((c) => c.name);
  if (!courtNames.length) return { blocker: '请先启用比赛场地。', nextLabel: '设置场地' };
  const region = plan.organizer?.region || '';
  return { courtNames, city: normalizeCity(region) || '' };
}

function games(sheet) {
  return [...sheet.rows, ...sheet.slots].map((r) => ({
    officialOrder: r.officialOrder,
    date: r.date,
    day: Number(r.date.slice(5, 7)) + '月' + Number(r.date.slice(8)) + '日',
    time: r.time,
    court: r.court,
    label: r.slotCode || r.group + '组',
    home: r.home || r.homeGroupKey + '组第' + r.homeGroupRank + '名',
    away: r.away || r.awayGroupKey + '组第' + r.awayGroupRank + '名',
  }));
}

function sheetView(sheet) {
  if (
    !['AI', 'RULES'].includes(sheet?.method) ||
    !Array.isArray(sheet.rows) ||
    sheet.rows.length !== 48 ||
    !Array.isArray(sheet.slots) ||
    sheet.slots.length !== 8 ||
    !Array.isArray(sheet.corrections) ||
    sheet.teamCount !== 32 ||
    sheet.groupCount !== 8 ||
    [...sheet.rows, ...sheet.slots].some((m, i) => m?.officialOrder !== i + 1)
  )
    throw new Error('赛程识别不完整，请检查 32 支球队、48 场小组赛和 8 场附加赛。');
  const matches = games(sheet);
  const dates = matches.map((m) => m.date.replace(/-/g, '.')).sort();
  return {
    sheet,
    matches,
    step: 2,
    showAll: false,
    editing: null,
    dateRange: dates[0] + ' – ' + dates[dates.length - 1],
    ...unverified,
  };
}

function requestBody(state) {
  const city = normalizeCity(state.city);
  if (city === undefined) throw new Error('请填写 20 字以内的目录地区，或留空。');
  return {
    expectedEventVersion: state.plan.event.version,
    rows: state.sheet.rows,
    slots: state.sheet.slots,
    city: city || '',
    durationMinutes: 90,
  };
}

function stewardRequest(page, action, body) {
  return api
    .getClient()
    .request(page.base + '/organizer/steward/' + action, 'POST', body, false, 45000);
}

async function verify(page, current) {
  page.setData(unverified);
  let data;
  try {
    ({ data } = await stewardRequest(page, 'preview', requestBody(page.data)));
  } catch (error) {
    if (current() && error.code === 'NOTICE_NOT_OPEN') page.setData({ suggestSetup: true });
    throw error;
  }
  if (!current()) return;
  if (
    !Array.isArray(data?.conflicts) ||
    !Array.isArray(data.shortGapWarnings) ||
    (!data.conflicts.length &&
      (typeof data.hash !== 'string' ||
        !data.hash ||
        !Number.isInteger(data.newTeamCount) ||
        data.newTeamCount < 0 ||
        !Number.isInteger(data.reusedTeamCount) ||
        data.reusedTeamCount < 0 ||
        data.newTeamCount + data.reusedTeamCount !== 32))
  )
    throw new Error('检查结果不完整，请重新检查。');
  const gamesByOrder = page.data.matches;
  const gaps = data.shortGapWarnings
    .filter((w) => w.requiresConfirmation)
    .map((w) => {
      const first = gamesByOrder[w.officialOrder - 1];
      const next = gamesByOrder[w.nextOfficialOrder - 1];
      if (!first || !next) throw new Error('请核对短间隔场次。');
      return {
        first,
        next,
        minutes: w.gapMinutes,
        key: first.officialOrder + '-' + next.officialOrder,
      };
    });
  page.setData({
    proof: {
      hash: data.hash || '',
      conflicts: data.conflicts,
      newTeams: data.newTeamCount,
      reusedTeams: data.reusedTeamCount,
      gaps,
      otherWarnings: data.shortGapWarnings.filter((w) => !w.requiresConfirmation),
    },
  });
}

function editable(page) {
  return page.data.steward && !page.data.blocker && page.ready();
}
function accepted(state) {
  return (
    !!state.proof?.hash &&
    !state.proof.conflicts.length &&
    (!state.sheet.corrections.length || state.yearAccepted) &&
    (!state.proof.gaps.length || state.gapAccepted) &&
    !state.editing
  );
}
function top() {
  if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
}

const methods = {
  sTemplate() {
    if (!editable(this) || this.data.step !== 1) return;
    return this.run(async (current) => {
      if (!wx.env?.USER_DATA_PATH || !wx.getFileSystemManager || !wx.openDocument)
        throw new Error('当前微信不支持打开模板，请更新客户端。');
      const filePath = wx.env.USER_DATA_PATH + '/赛事管家赛程模板.xlsx';
      await new Promise((resolve, reject) =>
        wx.getFileSystemManager().writeFile({
          filePath,
          data: template,
          encoding: 'base64',
          success: resolve,
          fail: () => reject(new Error('模板保存失败，请检查可用空间。')),
        }),
      );
      if (!current() || !this._visible) return;
      await new Promise((resolve, reject) =>
        wx.openDocument({
          filePath,
          fileType: 'xlsx',
          showMenu: true,
          success: resolve,
          fail: () => reject(new Error('模板无法打开，请稍后重试。')),
        }),
      );
    });
  },
  sChoose() {
    if (!editable(this) || this.data.step === 3) return;
    return this.run(async (current) => {
      this._choosing = true;
      try {
        const file = await pick();
        if (!file || !current()) return;
        this.setData({ ...initial, steward: true, city: this.data.city, filename: '', method: '' });
        top();
        const input = await readFile(file);
        if (!current()) return;
        const { data } = await stewardRequest(this, 'parse', input);
        if (!current()) return;
        this.setData({
          ...sheetView(data),
          filename: input.filename,
          method: data.method === 'AI' ? 'AI 辅助识别完成' : '规则识别完成',
        });
        await verify(this, current);
      } finally {
        this._choosing = false;
      }
    });
  },
  sCheck() {
    if (!editable(this) || this.data.step !== 2 || this.data.editing) return;
    top();
    return this.run((current) => verify(this, current));
  },
  sWarnings() {
    if (editable(this) && this.data.step === 2)
      this.setData({ showWarnings: !this.data.showWarnings });
  },
  sToggleYear() {
    if (editable(this) && this.data.step === 2) this.setData({ showYears: !this.data.showYears });
  },
  sConfirmYear() {
    if (editable(this) && this.data.step === 2 && this.data.sheet.corrections.length)
      this.setData({ yearAccepted: !this.data.yearAccepted });
  },
  sConfirmGap() {
    if (editable(this) && this.data.step === 2 && this.data.proof?.gaps.length)
      this.setData({ gapAccepted: !this.data.gapAccepted });
  },
  sCity(e) {
    if (!editable(this) || this.data.step !== 2) return;
    if (this.data.city !== e.detail.value)
      this.setData({ city: e.detail.value, ...unverified, error: '' });
  },
  sAll() {
    if (editable(this) && this.data.sheet) this.setData({ showAll: !this.data.showAll });
  },
  sEdit(e) {
    if (!editable(this) || this.data.step !== 2) return;
    const match = this.data.matches[Number(e.currentTarget.dataset.order) - 1];
    if (match) this.setData({ editing: { ...match }, error: '' });
  },
  sEditField(e) {
    if (!editable(this) || !this.data.editing) return;
    const { field } = e.currentTarget.dataset;
    if (!['date', 'time', 'court'].includes(field)) return;
    const value = field === 'court' ? this.data.courtNames[e.detail.value] : e.detail.value;
    if (value) this.setData({ editing: { ...this.data.editing, [field]: value } });
  },
  sDismiss() {
    if (editable(this)) this.setData({ editing: null });
  },
  sApply() {
    const { editing, sheet } = this.data;
    if (!editable(this) || !editing || this.data.step !== 2) return;
    const { date, time, court, officialOrder } = editing;
    const update = (m) => (m.officialOrder === officialOrder ? { ...m, date, time, court } : m);
    // A manual date overrides the proposed date. Never retain consent for an edited proposal.
    const corrections = sheet.corrections.filter(
      (c) => c.officialOrder !== officialOrder || c.to === date,
    );
    this.setData({
      ...sheetView({
        ...sheet,
        rows: sheet.rows.map(update),
        slots: sheet.slots.map(update),
        corrections,
      }),
      yearAccepted: false,
      showYears: false,
    });
    return this.sCheck();
  },
  sNext() {
    if (!editable(this) || this.data.step !== 2 || !accepted(this.data)) return;
    this.setData({ step: 3, showAll: false, error: '' });
    top();
  },
  sBack() {
    if (this.data.busy) return;
    if (this.data.editing) return this.sDismiss();
    if (this.data.step === 3 && editable(this)) {
      this.setData({ step: 2, showAll: false });
      return top();
    }
    this.back();
  },
  sPublish() {
    const { plan, proof, step, gapAccepted } = this.data;
    if (!editable(this) || step !== 3 || !accepted(this.data)) return;
    return this.run(async (current) => {
      const op = await ui.confirmOp(
        this,
        '公开赛程并列入目录',
        '「' +
          plan.event.name +
          '」将新增 ' +
          proof.newTeams +
          ' 支、复用 ' +
          proof.reusedTeams +
          ' 支球队，公开 56 场赛程。群众无需登录即可查看。球员资格仍需审核。',
      );
      if (!op?.valid() || !current() || !this._visible) return;
      try {
        const { data } = await stewardRequest(this, 'publish', {
          ...requestBody(this.data),
          hash: proof.hash,
          confirmPublic: true,
          shortGapConfirmed: gapAccepted,
          shortGapReason: gapAccepted
            ? '主办方已核对并保留原定时间，前场超时后场顺延，不同时开赛'
            : '',
        });
        if (!current()) return;
        if (
          data?.matchCount !== 48 ||
          data?.slotCount !== 8 ||
          data.eventVersion !== plan.event.version + 1
        )
          throw new Error('公开赛程结果待核对。');
        this.setData({
          ...initial,
          steward: true,
          done: true,
          publishedId: api.publicId(data.publicEventId),
          filename: '',
          method: '',
        });
        top();
      } catch (error) {
        // The transaction may have completed before a network timeout. Never resubmit it here.
        if (!current()) return;
        this.setData({ ...unverified, locked: true });
        top();
        throw error;
      }
    });
  },
  sOpenPublic() {
    if (
      this._visible &&
      this.current(this._token) &&
      this.data.done &&
      this.data.steward &&
      !this.data.busy
    )
      ui.open('event', { event: api.publicId(this.data.publishedId) });
  },
};

module.exports = { initial, prepare, methods };
