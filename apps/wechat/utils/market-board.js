// PM01: keep negotiation prices in fen. The server's PREVIEW is the only input to BOOK.
const api = require('./api');
const ui = require('./ui');
const { id } = require('./booking-form');
const path = '/v1/player-bookings/market';
const positions = ['PG', 'SG', 'SF', 'PF', 'C'];
const labels = {
  OPEN: '招募中',
  CANCELLED: '已撤销',
  EXPIRED: '已截止',
  BOOKED: '已转预约',
  INVITED: '待球员回复',
  OFFERED: '待领队回复',
  ACCEPTED: '已谈妥',
  DECLINED: '已退出',
};
const stamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const fen = (n) => Number.isSafeInteger(n) && n >= 0;
const fees = ['serviceFen', 'travelFen', 'accommodationFen', 'platformFeeFen', 'totalFen'];
const validFee = (q) =>
  fees.every((key) => fen(q[key])) &&
  q.totalFen === q.serviceFen + q.travelFen + q.accommodationFen + q.platformFeeFen;
const isPrice = (n) => fen(n) && n > 0 && n <= 10000000;
const validVersion = (n) => Number.isSafeInteger(n) && n > 0;
function check(ok) {
  if (!ok) throw new Error('市场数据有变化，请重新读取后核对');
}
function yuan(value, max = 10000000) {
  const raw = String(value).trim();
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw)) return null;
  const [full, part = ''] = raw.split('.');
  const n = Number(full) * 100 + Number(part.padEnd(2, '0'));
  return n > 0 && n <= max ? n : null;
}
function posLabel(p) {
  return positions.indexOf(p) + 1 + '号 ' + ui.position(p);
}
function seats(values) {
  return positions.map((code, i) => ({
    code,
    number: i + 1,
    name: ui.position(code),
    count: values.filter((p) => p === code).length,
  }));
}
function priceSummary(players, feeBps) {
  let serviceFen = 0,
    travelFen = 0,
    accommodationFen = 0,
    platformFeeFen = 0;
  for (const p of players) {
    if (!isPrice(p.serviceFen)) return null;
    serviceFen += p.serviceFen;
    travelFen += p.travelFen;
    accommodationFen += p.accommodationFen;
    platformFeeFen = Math.min(8000, platformFeeFen + Math.round((p.serviceFen * feeBps) / 10000));
  }
  return displayFees({
    serviceFen,
    travelFen,
    accommodationFen,
    platformFeeFen,
    totalFen: serviceFen + travelFen + accommodationFen + platformFeeFen,
  });
}
function displayFees(q) {
  return {
    ...q,
    service: ui.money(q.serviceFen),
    extras: ui.money(q.travelFen + q.accommodationFen),
    fee: ui.money(q.platformFeeFen),
    total: ui.money(q.totalFen),
  };
}
function enrich(d, profile) {
  check(
    d &&
      id(d.id) &&
      validVersion(d.version) &&
      ['PUBLIC', 'DIRECT'].includes(d.mode) &&
      ['OPEN', 'CANCELLED', 'EXPIRED', 'BOOKED'].includes(d.status) &&
      typeof d.owner === 'boolean' &&
      typeof d.requireAll === 'boolean' &&
      [d.title, d.venue, d.teamName].every((x) => typeof x === 'string' && x.trim()) &&
      stamp(d.reportAt) &&
      stamp(d.startAt) &&
      stamp(d.endAt) &&
      Array.isArray(d.positions) &&
      d.positions.length >= 1 &&
      d.positions.length <= 5 &&
      d.positions.every((x) => positions.includes(x)) &&
      Array.isArray(d.acceptedPositions) &&
      d.acceptedPositions.every((x) => positions.includes(x)) &&
      (d.mode === 'DIRECT' && !d.owner
        ? d.budgetFen === null
        : fen(d.budgetFen) && d.budgetFen > 0) &&
      fen(d.bidCount) &&
      validFee(d) &&
      (d.orderId === null || id(d.orderId)) &&
      Array.isArray(d.bids),
  );
  const left = d.positions.slice();
  for (const p of d.acceptedPositions) {
    check(left.includes(p));
    left.splice(left.indexOf(p), 1);
  }
  const own = profile && profile.status === 'APPROVED' ? profile : null;
  const open = d.status === 'OPEN';
  const bids = d.bids.map((b) => {
    check(
      b &&
        id(b.profileId) &&
        typeof b.displayName === 'string' &&
        positions.includes(b.position) &&
        ['INVITED', 'OFFERED', 'ACCEPTED', 'DECLINED'].includes(b.status) &&
        typeof b.mine === 'boolean' &&
        (d.owner || (b.mine && profile && b.profileId === profile.id)) &&
        isPrice(b.serviceFen) &&
        fen(b.travelFen) &&
        fen(b.accommodationFen),
    );
    return {
      ...b,
      name: b.displayName,
      price: ui.money(b.serviceFen),
      extras: ui.money(b.travelFen + b.accommodationFen),
      role: posLabel(b.position),
      state: labels[b.status],
      canAgree:
        open &&
        ((d.owner && b.status === 'OFFERED' && left.includes(b.position)) ||
          (!d.owner && b.mine && b.status === 'INVITED' && !!own)),
      canDecline: open && b.status !== 'DECLINED',
      declineText:
        b.status === 'ACCEPTED'
          ? '撤回确认'
          : d.owner
            ? b.status === 'INVITED'
              ? '取消邀请'
              : '拒绝报价'
            : b.status === 'INVITED'
              ? '拒绝邀请'
              : '撤回报价',
    };
  });
  check(new Set(bids.map((b) => b.profileId)).size === bids.length);
  const mine = bids.find((b) => b.mine);
  check(d.mode === 'PUBLIC' || d.owner || !!mine);
  const positionsText = seats(d.positions)
    .filter((p) => p.count)
    .map((p) => p.name + (p.count > 1 ? ' ×' + p.count : ''))
    .join('、');
  return {
    ...displayFees(d),
    bids,
    open,
    mine: !!mine,
    public: d.mode === 'PUBLIC',
    budget: d.budgetFen === null ? '仅领队可见' : ui.money(d.budgetFen),
    purpose: d.purpose === 'EVENT' ? 'EVENT' : 'FREE',
    purposeText: d.purpose === 'EVENT' ? '赛事邀请' : '自由约球',
    positionsText,
    when:
      ui.localTime(d.startAt, true) +
      ' – ' +
      (ui.datePart(d.startAt) === ui.datePart(d.endAt)
        ? ui.timePart(d.endAt)
        : ui.localTime(d.endAt, true)),
    report: ui.localTime(d.reportAt, true),
    state: !open
      ? labels[d.status]
      : mine
        ? mine.state
        : d.mode === 'DIRECT'
          ? '议价中'
          : labels[d.status],
    canBid:
      open &&
      !d.owner &&
      !!own &&
      ((!mine && d.mode === 'PUBLIC' && left.includes(own.position)) ||
        (!!mine && mine.status === 'INVITED')),
    canPreview:
      open && d.owner && d.acceptedPositions.length > 0 && (!d.requireAll || !left.length),
    left,
    needed:
      !mine &&
      open &&
      !d.owner &&
      (own ? '当前没有与你位置匹配的空位' : '请先通过成年球员资料审核，再来报价'),
  };
}
async function read(actor, workspace) {
  const v = (await api.getClient().request(path)).data;
  check(
    v &&
      v.viewerUserId === actor &&
      workspace.viewerUserId === actor &&
      api.getClient().viewerId() === actor &&
      (!workspace.ownProfile || workspace.ownProfile.userId === actor) &&
      validVersion(v.settingsVersion) &&
      v.settingsVersion === workspace.settings.version &&
      fen(v.feeBps) &&
      v.feeBps <= 10000 &&
      v.feeBps === workspace.settings.feeBps &&
      Array.isArray(v.deals),
  );
  return v.deals.map((d) => enrich(d, workspace.ownProfile));
}
async function command(input) {
  const result = (await api.getClient().request(path + '/commands', 'POST', input)).data;
  check(
    result &&
      id(result.dealId) &&
      (!input.dealId || result.dealId === input.dealId) &&
      (input.action === 'BOOK' ? id(result.orderId) : result.orderId === null),
  );
  return result;
}
function review(preview, deal) {
  const accepted = deal.bids.filter((b) => b.status === 'ACCEPTED');
  check(
    preview &&
      typeof preview.enabled === 'boolean' &&
      (!preview.enabled ||
        (typeof preview.terms === 'string' &&
          preview.terms.trim() &&
          typeof preview.merchantName === 'string' &&
          preview.merchantName.trim())) &&
      accepted.length > 0 &&
      Array.isArray(preview.quotes) &&
      accepted.length === preview.quotes.length,
  );
  const ids = {},
    rows = [];
  const summary = {
    serviceFen: 0,
    travelFen: 0,
    accommodationFen: 0,
    platformFeeFen: 0,
    totalFen: 0,
  };
  for (const q of preview.quotes) {
    const b = accepted.find((b) => b.profileId === q.profileId);
    check(
      b &&
        !ids[q.profileId] &&
        typeof q.termsId === 'string' &&
        /^[a-f0-9]{64}$/.test(q.termsId) &&
        validFee(q) &&
        q.serviceFen === b.serviceFen &&
        q.travelFen === b.travelFen &&
        q.accommodationFen === b.accommodationFen,
    );
    ids[q.profileId] = q.termsId;
    for (const key of fees) summary[key] += q[key];
    rows.push({ ...displayFees(q), name: b.name, role: b.role });
  }
  check(summary.totalFen <= deal.budgetFen && summary.platformFeeFen <= 8000);
  const raw = preview.eligibility;
  let eligibility = null;
  if (raw) {
    check(
      typeof raw.canBook === 'boolean' &&
        typeof raw.blockReason === 'string' &&
        Array.isArray(raw.players) &&
        raw.players.every(
          (item) =>
            item &&
            id(item.profileId) &&
            typeof item.message === 'string' &&
            typeof item.next === 'string' &&
            typeof item.bookable === 'boolean',
        ),
    );
    eligibility = {
      canBook: raw.canBook,
      blockReason: raw.blockReason,
      lineupNote: typeof raw.lineupNote === 'string' ? raw.lineupNote : '',
      checkId: typeof raw.checkId === 'string' && id(raw.checkId) ? raw.checkId : '',
      players: raw.players.map((item) => ({
        profileId: item.profileId,
        message: item.message,
        next: item.next,
        bookable: item.bookable,
      })),
    };
  }
  if (deal.purpose === 'EVENT') check(eligibility);
  return {
    enabled: preview.enabled,
    merchantName: preview.merchantName || '',
    terms: preview.terms || '',
    rows,
    ids,
    eligibility,
    ...displayFees(summary),
  };
}
function buildCreate(data, workspace) {
  const { form, teamIndex, direct, people, wanted } = data;
  const team = workspace.teams[teamIndex];
  if (!team) throw new Error('请选择有权管理的球队');
  const title = form.title.trim(),
    venue = form.venue.trim();
  if (!title || !venue) throw new Error('请填好比赛名称和球场地址');
  const reportAt = ui.chinaStamp(form.day, form.report),
    startAt = ui.chinaStamp(form.day, form.start),
    endAt = ui.chinaStamp(form.day, form.end);
  if (
    Date.parse(reportAt) <= Date.now() ||
    reportAt > startAt ||
    startAt >= endAt ||
    Date.parse(endAt) - Date.parse(reportAt) > 43200000
  )
    throw new Error('报到须在未来且不晚于开赛，结束须晚于开赛，总时长不超过12小时');
  const budgetFen = yuan(form.budget, 200000000);
  if (!budgetFen) throw new Error('请填写有效的含费总预算，最多两位小数');
  const positions = direct ? people.map((p) => p.position) : wanted;
  if (!positions.length || positions.length > 5) throw new Error('请选择1至5个球员席位');
  const offers = direct
    ? people.map((p) => {
        const live = workspace.players.find(
          (v) => v.id === p.id && v.status === 'APPROVED' && v.userId !== workspace.viewerUserId,
        );
        check(live && live.version === p.version && live.position === p.position);
        const serviceFen = data.listed ? live.priceFen : yuan(p.value);
        if (!serviceFen) throw new Error('请逐人填写0.01到100000元的服务费');
        return { profileId: p.id, profileVersion: p.version, serviceFen };
      })
    : [];
  if (
    direct &&
    priceSummary(
      people.map((p, i) => ({ ...p, serviceFen: offers[i].serviceFen })),
      workspace.settings.feeBps,
    ).totalFen > budgetFen
  )
    throw new Error('含费合计超出总预算，请调整出价或预算');
  if (!data.eligibility) throw new Error('请先核对参赛资格与报名规则');
  const purpose = form.purpose === 'EVENT' ? 'EVENT' : 'FREE';
  if (purpose === 'EVENT' && !id(form.eventId)) throw new Error('请选择本届赛事');
  if (purpose === 'EVENT' && form.matchId && !id(form.matchId)) throw new Error('请选择正式比赛');
  if (purpose === 'FREE' && (form.eventId || form.matchId))
    throw new Error('自由约球不绑定赛事或正式比赛');
  return {
    action: 'CREATE',
    mode: direct ? 'DIRECT' : 'PUBLIC',
    purpose,
    eventId: purpose === 'EVENT' ? form.eventId : null,
    matchId: purpose === 'EVENT' && form.matchId ? form.matchId : null,
    orgId: team.orgId,
    teamId: team.id,
    title,
    venue,
    reportAt,
    startAt,
    endAt,
    positions,
    budgetFen,
    requireAll: positions.length === 1 || form.requireAll,
    offers,
    settingsVersion: workspace.settings.version,
    eligibilityConfirmed: true,
  };
}
module.exports = {
  id,
  positions,
  posLabel,
  seats,
  priceSummary,
  yuan,
  read,
  command,
  review,
  buildCreate,
  enrich,
};
