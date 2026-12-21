const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const query = { orgId: id(1), teamId: id(2), eventId: id(3) };
const applicationId = id(4);
const syntheticPhoto = 'YXJjaGl2ZS1waG90bw==';
const syntheticDoc = 'UEsDBHN5bnRoZXRpYw==';
const profile = {
  applicationId,
  source: 'PROFILE',
  playerName: '合成甲',
  position: 'SF',
  kind: 'REGULAR',
  jerseyNumber: '',
  heightCm: 180,
  weightKg: 72,
  identityMasked: '****',
  version: 0,
  profileVersion: 5,
  registeredPlace: '甲',
  ancestralPlace: '乙',
  workplace: '丙',
  hometownScope: 'MAOMING',
  imageBase64: syntheticPhoto,
  status: 'DRAFT',
  hasProfile: true,
  legacyAllowed: true,
  teamName: '合成队',
  eventName: '合成赛',
  deadline: '2026-12-24',
};
const member = {
  id: id(5),
  application_id: applicationId,
  player_name: '合成甲',
  jersey_number: '0',
  position: 'SG',
  kind: 'FOREIGN',
  kind_confirmed: 'FOREIGN',
  marker: '#',
  status: 'SUBMITTED',
  has_photo: true,
  has_details: true,
  album_consent: true,
  thumbnail: syntheticPhoto,
};
const board = {
  role: 'CAPTAIN',
  capabilities: { manageTeam: true, exportWords: true },
  sheet: { status: 'DRAFT' },
  entries: [member],
  applications: [{ id: applicationId, status: 'APPROVED', display_name: '合成甲' }],
  previousPlayers: [],
  invites: [],
  teamName: '合成队',
  eventName: '合成赛',
};
const tap = (dataset) => ({ currentTarget: { dataset } });
const change = (key, value) => ({ ...tap({ key }), detail: { value } });
function setup(
  name,
  respond,
  params = name === 'profile' ? { applicationId } : query,
  options = {},
) {
  const files = new Map(),
    calls = [];
  let reset;
  const route = 'pages/roster-' + name + '/index';
  const client = {
    hasSession: options.hasSession,
    async request(url, method = 'GET', body) {
      calls.push({ url, method, body });
      if (url.includes('/registration-events') && options.events) return options.events(url);
      if (url.endsWith('/registration-events'))
        return { data: [{ event: { id: query.eventId, name: '合成赛' } }] };
      return { data: await respond(url, method, body) };
    },
    onSessionChange(fn) {
      reset = fn;
      return () => {
        reset = null;
      };
    },
  };
  const wx = createWx();
  wx.env = { USER_DATA_PATH: '/synthetic' };
  wx.getFileSystemManager = () => ({
    writeFile(o) {
      files.set(o.filePath, o.data);
      o.success();
    },
    readFile(o) {
      o.success({ data: 'dGVzdC1pbWFnZQ==' });
    },
    unlink(o) {
      files.delete(o.filePath);
      o.success?.();
    },
  });
  wx.showModal = (o) => o.success({ confirm: true });
  const h = loadPage({
    root,
    route,
    wx,
    modules: { '../../utils/api': { getClient: () => client } },
  });
  h.page.onLoad(params);
  return {
    ...h,
    files,
    calls,
    reset: () => reset?.(),
    writes: () => calls.filter((c) => c.method === 'POST'),
    html: () => buildPreview({ root, route, width: 320, height: 844, data: h.page.data }).phone,
  };
}

test('personal prefill protects payload, resets consents and handles a jersey change with no resubmitted photo or ID', async () => {
  let submitted = false;
  const h = setup('profile', (_, method) => {
    if (method === 'POST') {
      submitted = true;
      return { status: 'SUBMITTED' };
    }
    return submitted ? { ...profile, status: 'SUBMITTED', jerseyNumber: '30' } : profile;
  });
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.loaded, true, p.data.error);
  assert.equal(p.data.deadline, '12 月 24 日');
  assert.equal(p.data.legacyAllowed, false);
  assert.equal(p.data.saveProfile, false);
  assert.equal(h.files.size, 1);
  p.askSubmit();
  assert.match(p.data.error, /30/);
  p.openSheet(tap({ sheet: 'game' }));
  p.input(change('jerseyNumber', '30'));
  p.keepChanges();
  p.askSubmit();
  assert.equal(p.data.sheet, 'consent');
  p.toggleConsent(change('', ['registration', 'profile']));
  await p.submit();
  assert.equal(h.writes().length, 0);
  p.closeSheet();
  p.askSubmit();
  assert.equal(p.data.saveProfile, false);
  assert.equal(p.data.registrationConsent, false);
  p.toggleConsent(change('', ['registration', 'album']));
  await Promise.all([p.submit(), p.submit()]);
  assert.equal(h.writes().length, 1);
  const req = h.writes()[0];
  assert.equal(req.url, '/v1/me/roster-applications/' + applicationId + '/personal');
  assert.equal(req.body.imageBase64, '');
  assert.equal(req.body.identityNumber, '');
  assert.equal(req.body.profileVersion, 5);
  assert.equal(req.body.saveProfile, false);
  assert.equal(p.data.readOnly, true);
  assert.equal(JSON.stringify(h.updates).includes(syntheticPhoto), false);
  p.onUnload();
  assert.equal(h.files.size, 0);
});

test('replacement photo and ID are submitted only with explicit permissions, no secrets in setData', async () => {
  const h = setup('profile', (_, method) =>
    method === 'POST' ? { status: 'SUBMITTED', profileSaved: true } : profile,
  );
  const p = h.page;
  await p.onShow();
  p.openSheet(tap({ sheet: 'person' }));
  const fakeId = '00000000000000000X';
  p.input(change('identityNumber', fakeId));
  p.keepChanges();
  assert.ok(!JSON.stringify(h.updates).includes(fakeId));
  h.wx.chooseMedia = (o) => o.fail({ errno: 112 });
  p.choose();
  assert.match(p.data.error, /隐私指引/);
  h.wx.chooseMedia = (o) =>
    o.success({ tempFiles: [{ tempFilePath: '/synthetic/portrait.jpg', size: 3000000 }] });
  p.choose();
  assert.match(p.data.error, /2 MB/);
  h.wx.chooseMedia = (o) =>
    o.success({ tempFiles: [{ tempFilePath: '/synthetic/portrait.jpg', size: 1600 }] });
  p.choose();
  p.setData({ kindIndex: 1, jerseyNumber: '0' });
  p.askSubmit();
  p.toggleConsent(change('', ['registration', 'album', 'profile']));
  await p.submit();
  const { body } = h.writes()[0];
  assert.equal(body.identityNumber, fakeId);
  assert.equal(body.kind, 'FOREIGN');
  assert.equal(body.imageBase64, 'dGVzdC1pbWFnZQ==');
  assert.equal(body.saveProfile, true);
  assert.equal(JSON.stringify(h.updates).includes(body.imageBase64), false);
});

test('session changes discard pending prefill and reject later updates', async () => {
  let finish;
  const h = setup(
    'profile',
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const read = h.page.onShow();
  h.reset();
  finish(profile);
  await read;
  assert.equal(h.page.data.playerName, '');
  assert.equal(h.files.size, 0);
  assert.equal(h.page.data.loaded, false);
});
test('profile deletion works without an active team application and only sends the version', async () => {
  let forgotten = false;
  const h = setup(
    'profile',
    (_, method) => {
      if (method === 'POST') {
        forgotten = true;
        return { forgotten };
      }
      return { hasProfile: !forgotten, profileVersion: 5 };
    },
    {},
  );
  await h.page.onShow();
  await h.page.forget();
  assert.equal(h.writes()[0].url, '/v1/me/roster-personal/forget');
  assert.equal(JSON.stringify(h.writes()[0].body), '{"profileVersion":5}');
  assert.equal(h.page.data.hasProfile, false);
});
test('only a missing service key or old editable entry offers ordinary roster, never a guardian rejection', async () => {
  for (const code of ['PARTICIPANT_DATA_UNAVAILABLE', 'ROSTER_GUARDIAN_REQUIRED']) {
    const h = setup('profile', (url, method) => {
      if (url.endsWith('/personal')) throw Object.assign(new Error('暂不可用'), { code });
      if (method === 'GET') return { id: applicationId, status: 'APPROVED' };
      if (url.endsWith('/submit')) return { status: 'SUBMITTED' };
      return { id: id(8) };
    });
    const p = h.page;
    await p.onShow();
    assert.equal(p.data.legacyAllowed, code === 'PARTICIPANT_DATA_UNAVAILABLE');
    if (!p.data.legacyAllowed) continue;
    p.openSheet(tap({ sheet: 'legacy' }));
    p.inputLegacy(change('playerName', '合成乙'));
    p.inputLegacy(change('jerseyNumber', '00'));
    await p.submitLegacy();
    assert.equal(h.writes().length, 2);
    assert.equal(Object.hasOwn(h.writes()[0].body, 'identityNumber'), false);
    assert.equal(h.writes()[1].url, '/v1/me/roster-entries/' + id(8) + '/submit');
  }
  const old = setup('profile', () => ({ ...profile, entryId: id(8), status: 'RETURNED' }));
  await old.page.onShow();
  assert.equal(old.page.data.legacyAllowed, true);
});
test('workbench separates current applicants from prior candidates and removes only unsubmitted active players', async () => {
  const prior = { entryId: id(10), displayName: '上届候选', selected: true };
  const a = { id: id(11), display_name: '乙', status: 'APPROVED' };
  const h = setup('workbench', (_, method) =>
    method === 'POST'
      ? {}
      : { ...board, applications: [...board.applications, a], previousPlayers: [prior] },
  );
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.total, 3, p.data.error);
  assert.equal(p.data.done, 1);
  assert.equal(p.data.people[2].marker, '#');
  assert.equal(JSON.stringify(h.updates).includes(syntheticPhoto), false);
  p.show(tap({ panel: 'invite', index: 1 }));
  await p.withdraw();
  assert.equal(h.writes().length, 0);
  p.show(tap({ panel: 'invite', index: 0 }));
  await p.withdraw();
  assert.ok(h.writes()[0].url.endsWith('/roster-applications/' + a.id + '/withdraw'));
  p.show(tap({ panel: 'member', index: 2 }));
  await p.returnMember();
  assert.ok(h.writes()[1].url.endsWith('/roster-entries/' + member.id + '/return'));
  p.show(tap({ panel: 'candidates' }));
  p.changeCandidates(change('', []));
  await p.saveCandidates();
  assert.equal(h.writes()[2].body.entryIds.length, 0);
});
test('two jersey colors and both phones travel only with the new sheet', async () => {
  const fields = {
    unitName: '合成',
    leaderName: '领队',
    leaderPhone: '号码甲',
    liaisonPhone: '号码乙',
    coachName: '教练',
    liaisonName: '联系人',
    light: '白色',
    dark: '藏青色',
    deadline: '2026-12-24',
  };
  for (const legacy of [false, true]) {
    const h = setup('workbench', (_, method) =>
      method === 'POST'
        ? {}
        : {
            ...board,
            legacyAllowed: legacy,
            entries: legacy ? [{ ...member, has_details: false }] : [member],
          },
    );
    const p = h.page;
    await p.onShow();
    p.setData({ fields });
    await p.saveSheet();
    const body = h.writes()[0].body;
    assert.equal(body.leaderPhone, legacy ? undefined : fields.leaderPhone);
    assert.equal(body.jerseyColors, legacy ? undefined : '白色 / 藏青色');
    assert.equal(body.deadline, legacy ? undefined : fields.deadline);
  }
});
test('incomplete, unlocked or unauthorized sheets cannot generate Word files', async () => {
  for (const b of [
    board,
    { ...board, sheet: { status: 'LOCKED' }, capabilities: { manageTeam: true } },
    { ...board, sheet: { status: 'LOCKED' }, entries: [{ ...member, album_consent: false }] },
  ]) {
    const h = setup('album', () => b);
    const p = h.page;
    await p.onShow();
    assert.equal(p.data.loaded, true, p.data.error);
    assert.equal(p.data.ready, false);
    p.selectDialog(tap({ dialog: 'words' }));
    await p.generate(tap({ format: 'bundle' }));
    assert.equal(h.writes().length, 0);
  }
  const h = setup('album', () => ({ role: 'PLAYER' }));
  await h.page.onShow();
  assert.doesNotMatch(h.html(), /生成高清名册|生成两份 Word/);
});
test('locked authorized captain chooses sending a ZIP or opening separate documents, with session cleanup', async () => {
  const h = setup('album', (_, method) =>
    method === 'POST'
      ? { base64: syntheticDoc, fileName: '../invalid.docx' }
      : { ...board, sheet: { status: 'LOCKED' } },
  );
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.ready, true, p.data.error);
  p.selectDialog(tap({ dialog: 'words' }));
  let shared, opened;
  h.wx.shareFileMessage = (o) => {
    shared = o;
  };
  h.wx.openDocument = (o) => {
    opened = o;
  };
  await p.generate(tap({ format: 'bundle' }));
  assert.equal(shared, undefined);
  p.useFile();
  assert.match(shared.filePath, /^\/synthetic\/scb-materials-[\da-f-]+\.zip$/);
  for (const format of ['registration', 'album']) {
    await p.generate(tap({ format }));
    p.useFile();
    assert.equal(opened.fileType, 'docx');
    assert.ok(opened.showMenu);
    assert.match(opened.filePath, /\.docx$/);
    assert.equal(h.files.size, 2);
  }
  assert.ok(h.writes().every((r) => r.url.endsWith('/roster-words')));
  assert.ok(!JSON.stringify(h.updates).includes(syntheticDoc));
  h.reset();
  assert.equal(h.files.size, 0);
  assert.equal(p.data.ready, false);
});

test('authorized workbench invitation, personal consents and the existing PNG palette render in their new panels', async () => {
  const noThumbnail = { ...board, entries: [{ ...member, thumbnail: '' }] };
  const wb = setup('workbench', () => noThumbnail);
  await wb.page.onShow();
  wb.page.show(tap({ panel: 'invite' }));
  assert.match(wb.html(), /生成本届邀请/);
  const player = setup('profile', () => ({ ...profile, jerseyNumber: '31' }));
  await player.page.onShow();
  player.page.setData({ preview: '/assets/approved-ui/icon-basketball-orange.png' });
  player.page.askSubmit();
  assert.match(player.html(), /保存个人资料和照片到本人档案/);
  assert.match(player.html(), /确认提交/);
  const album = setup('album', () => ({ ...noThumbnail, sheet: { status: 'LOCKED' } }));
  await album.page.onShow();
  album.page.selectDialog(tap({ dialog: 'png' }));
  assert.match(album.html(), /生成高清名册/);
  assert.match(album.html(), /★ 表示外聘球员/);
  assert.match(album.html(), /保存当前页/);
});

test('未登录档案无需发起私有读取，登录后返回本人本届资料，退出即清空', async () => {
  let signedIn = false;
  const h = setup('profile', () => profile, { applicationId }, { hasSession: () => signedIn });
  await h.page.onShow();
  assert.equal(h.calls.length, 0);
  assert.match(h.html(), /登录后确认本届报名资料/);
  assert.doesNotMatch(h.html(), /登录身份已变化/);
  h.page.login();
  const nav = h.wx.calls.find((c) => c.type === 'navigateTo');
  assert.equal(
    decodeURIComponent(nav.url),
    '/pages/account/index?returnTo=/pages/roster-profile/index?applicationId=' + applicationId,
  );
  signedIn = true;
  await h.page.onShow();
  assert.equal(h.page.data.playerName, profile.playerName);
  signedIn = false;
  h.reset();
  assert.equal(h.page.data.loginRequired, true);
  assert.equal(h.page.data.playerName, '');
  assert.equal(h.files.size, 0);
});

const season = (id, name = '合成赛事') => ({ event: { id, name, status: 'REGISTRATION_OPEN' } });
test('工作台按传入赛事跨页精确定位，换届后保留手选，列表移除后不落到第一届', async () => {
  const second = id(30),
    first = id(29);
  let removed = false;
  const h = setup(
    'workbench',
    () => board,
    { ...query, eventId: second },
    {
      events: (url) =>
        url.includes('cursor=')
          ? { data: [season(second)], meta: { nextCursor: null } }
          : {
              data: removed ? [season(second)] : [season(first)],
              meta: { nextCursor: removed ? null : 'next_page' },
            },
    },
  );
  await h.page.onShow();
  assert.equal(h.page.eventId(), second);
  assert.equal(
    h.calls[2].url,
    '/v1/orgs/' + query.orgId + '/teams/' + query.teamId + '/events/' + second + '/roster',
  );
  h.page.openAlbum();
  assert.match(
    h.wx.calls.find((c) => c.type === 'navigateTo').url,
    new RegExp('eventId=' + second + '$'),
  );
  await h.page.changeEvent(change('', '0'));
  await h.page.onShow();
  assert.equal(h.page.eventId(), first);
  removed = true;
  await h.page.onShow();
  await h.page.onShow();
  assert.match(h.page.data.error, /本届赛事已不可用/);
  assert.equal(h.page.eventId(), '');
  assert.equal(h.page.data.board, null);
  assert.equal(h.files.size, 0);
  assert.equal(h.calls.filter((c) => c.url.includes(second + '/roster')).length, 1);
  await h.page.issue();
  assert.equal(h.writes().length, 0);
});

test('空白、取消、撤回、无权赛事和错误分页均不读取其他名单，省略赛事时兼容原入口', async () => {
  const picked = season(query.eventId);
  for (const [eventId, item, nextCursor] of [
    ['', picked, null],
    [id(66), picked, null],
    [query.eventId, { event: { ...picked.event, status: 'CANCELLED' } }, null],
    [query.eventId, { ...picked, entry: { status: 'WITHDRAWN' } }, null],
    [id(66), picked, 'repeat'],
  ]) {
    const h = setup(
      'workbench',
      () => board,
      { ...query, eventId },
      { events: () => ({ data: [season(id(70)), item], meta: { nextCursor } }) },
    );
    await h.page.onShow();
    assert.equal(h.page.data.board, null);
    assert.match(h.page.data.error, /不可用|分页异常/);
    assert.ok(h.calls.every((c) => c.url.includes('registration-events')));
    assert.equal(h.page.data.busy, false);
  }
  const legacy = setup('workbench', () => board, { orgId: query.orgId, teamId: query.teamId });
  await legacy.page.onShow();
  assert.equal(legacy.page.eventId(), query.eventId);
});

test('待办依球队资料、申请、球员核定和名单核对逐步推进，提交后不再显示编辑任务', async () => {
  const sheet = {
    status: 'DRAFT',
    unit_name: '合成',
    leader_name: '领队',
    leader_phone: '甲',
    coach_name: '教练',
    liaison_name: '联系人',
    liaison_phone: '乙',
    jersey_colors: '白 / 蓝',
  };
  let snapshot = { ...board, entries: [{ ...member, thumbnail: '' }] };
  const h = setup('workbench', () => snapshot);
  for (const [delta, panel] of [
    [{}, 'fields'],
    [{ sheet, applications: [{ id: id(7), status: 'PENDING' }] }, 'applications'],
    [{ applications: [], entries: [] }, 'invite'],
    [
      {
        applications: board.applications,
        entries: [{ ...member, kind_confirmed: null, thumbnail: '' }],
      },
      'member',
    ],
    [{ entries: [{ ...member, thumbnail: '' }] }, 'audit'],
    [{ sheet: { ...sheet, status: 'SUBMITTED' } }, undefined],
  ]) {
    snapshot = { ...snapshot, ...delta };
    await h.page.onShow();
    assert.equal(h.page.data.nextStep?.panel, panel);
    if (panel) assert.ok(h.html().includes(h.page.data.nextStep.action));
  }
  assert.match(h.html(), /暂停修改/);
  assert.match(h.html(), /办理或查看本届参赛报名/);
  assert.doesNotMatch(h.html(), /报名已送达/);
  h.page.openRegistration();
  assert.equal(h.writes().length, 0);
});

test('工作台只能由具备导出权的已锁定完整名单一键生成，显式分享，关闭清理', async () => {
  const locked = { ...board, entries: [{ ...member, thumbnail: '' }], sheet: { status: 'LOCKED' } };
  let snapshot = board;
  const h = setup('workbench', (_, method) =>
    method === 'POST' ? { base64: syntheticDoc } : snapshot,
  );
  let shared;
  h.wx.shareFileMessage = (o) => {
    shared = o;
  };
  for (const state of [
    board,
    { ...locked, capabilities: { manageTeam: true, exportWords: false } },
    { ...locked, entries: [{ ...member, album_consent: false }] },
    { ...locked, legacyAllowed: true, entries: [{ ...member, has_details: false }] },
  ]) {
    snapshot = state;
    await h.page.onShow();
    await h.page.bundle();
    assert.equal(h.writes().length, 0);
  }
  snapshot = locked;
  await h.page.onShow();
  assert.match(h.html(), /一键生成两份 Word/);
  await Promise.all([h.page.bundle(), h.page.bundle()]);
  assert.equal(h.writes().length, 1);
  assert.equal(h.writes()[0].body.format, 'bundle');
  assert.equal(shared, undefined);
  assert.equal(h.files.size, 1);
  assert.doesNotMatch(JSON.stringify(h.updates), new RegExp(syntheticDoc));
  h.page.shareBundle();
  assert.match(shared.filePath, /\.zip$/);
  h.page.closePanel();
  assert.equal(h.files.size, 0);
  assert.equal(h.page.data.outcome, '');
});

test('表格按每页 12 人翻页，双表预览同页，生成不自动分享，换账号丢弃迟到文件', async () => {
  let resolve;
  const entries = Array.from({ length: 25 }, (_, i) => ({
    ...member,
    id: id(i + 30),
    player_name: '示例' + String(i + 1).padStart(2, '0'),
    thumbnail: '',
  }));
  const h = setup('album', (_, method) =>
    method === 'POST'
      ? new Promise((done) => {
          resolve = done;
        })
      : { ...board, entries, sheet: { status: 'LOCKED' } },
  );
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.previewCount, 3);
  p.selectDialog(tap({ dialog: 'registration' }));
  p.flipPreview(tap({ step: 1 }));
  assert.equal(p.data.previewPage, 2);
  assert.match(h.html(), /示例13/);
  assert.doesNotMatch(h.html(), /示例25/);
  p.selectDialog(tap({ dialog: 'album' }));
  p.flipPreview(tap({ step: 1 }));
  p.flipPreview(tap({ step: 1 }));
  assert.equal(p.data.previewPage, 3);
  assert.match(h.html(), /示例25/);
  assert.doesNotMatch(h.html(), /示例13/);
  const exportResult = p.bundle();
  assert.equal(h.writes().length, 1);
  h.reset();
  resolve({ base64: syntheticDoc });
  await exportResult;
  assert.equal(h.files.size, 0);
  assert.equal(p.data.outcome, '');
});

test('主办方审核先读本届授权，锁定需二次确认，同一名单不能再次锁定或退回', async () => {
  const denied = setup('review', () => board);
  await denied.page.onShow();
  await denied.page.lock();
  await denied.page.saveLimit();
  assert.equal(denied.writes().length, 0);
  assert.match(denied.page.data.error, /仅本届主办方/);
  const eventBoard = {
    ...board,
    role: 'ORGANIZER',
    capabilities: { reviewEvent: true, manageTeam: true },
    sheet: { status: 'SUBMITTED', unit_name: '合成队' },
    maxForeignPlayers: 2,
  };
  const h = setup('review', (_, method) => (method === 'POST' ? { status: 'LOCKED' } : eventBoard));
  await h.page.onShow();
  assert.equal(h.page.data.summary.total, 1);
  assert.equal(h.page.data.limit, '2');
  assert.match(h.html(), /审核并锁定名单/);
  assert.ok(!JSON.stringify(h.updates).includes(syntheticPhoto));
  h.wx.showModal = (o) => o.success({ confirm: false });
  await h.page.lock();
  assert.equal(h.writes().length, 0);
  h.wx.showModal = (o) => o.success({ confirm: true });
  await Promise.all([h.page.lock(), h.page.lock()]);
  await h.page.sendBack();
  assert.equal(h.writes().length, 1);
  assert.ok(h.writes()[0].url.endsWith('/events/' + query.eventId + '/roster-sheet/lock'));
  assert.equal(h.page.data.summary.status, 'LOCKED');
  assert.doesNotMatch(h.html(), /审核并锁定名单/);
});
test('主办方退回和限额操作校验输入，确认期间切换账户不能继续发起审核', async () => {
  const eventBoard = {
    ...board,
    role: 'ORGANIZER',
    capabilities: { reviewEvent: true },
    sheet: { status: 'SUBMITTED' },
  };
  const h = setup('review', (url, method, body) =>
    method === 'GET'
      ? eventBoard
      : url.endsWith('roster-rule')
        ? { eventId: query.eventId, maxForeignPlayers: body.maxForeignPlayers }
        : { status: 'RETURNED' },
  );
  const p = h.page;
  await p.onShow();
  await p.sendBack();
  await p.saveLimit();
  assert.equal(h.writes().length, 0);
  p.input(change('limit', '3'));
  await p.saveLimit();
  assert.equal(h.writes()[0].body.maxForeignPlayers, 3);
  p.input(change('reason', '请核对照片'));
  await p.sendBack();
  assert.equal(h.writes()[1].body.reason, '请核对照片');
  assert.equal(p.data.summary.status, 'RETURNED');
  await p.onShow();
  h.wx.showModal = (o) => {
    h.reset();
    o.success({ confirm: true });
  };
  await p.lock();
  assert.equal(h.writes().length, 2);
  assert.equal(p.data.summary, null);
});

test('ROSTER04 先建档后报名，多支球队的球衣和类型独立，保存须本人确认', async () => {
  const clubs = [
    { id: id(6), name: '示例甲队', membershipId: id(7), kind: 'REGULAR', jerseyNumber: '31' },
    { id: id(8), name: '示例乙队', membershipId: id(9), kind: 'FOREIGN', jerseyNumber: '0' },
  ];
  let version = 5;
  const h = setup(
    'profile',
    (url, method) => {
      assert.equal(url, '/v1/me/roster-personal/card');
      if (method === 'POST') return { profileSaved: true, profileVersion: ++version };
      return {
        ...profile,
        applicationId: undefined,
        ageAsOf: '2026-12-21',
        profileVersion: version,
        clubs,
      };
    },
    { clubId: id(8) },
  );
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.teamName, '示例乙队');
  assert.equal(p.data.jerseyNumber, '0');
  assert.equal(p.data.kindIndex, 1);
  p.setData({ preview: '/assets/approved-ui/icon-basketball-orange.png' });
  assert.match(h.html(), /保存球员档案/);
  p.changeClub(change('', 0));
  assert.equal(p.data.jerseyNumber, '31');
  assert.equal(p.data.kindIndex, 0);
  p.changeClub(change('', 1));
  p.setData({ jerseyNumber: '30' });
  p.askSubmit();
  assert.match(p.data.error, /29/);
  p.setData({ jerseyNumber: '0' });
  p.askSubmit();
  assert.match(h.html(), /确认保存档案/);
  assert.match(h.html(), /保存并在本队展示/);
  assert.match(h.html(), /仅保存，不在本队展示/);
  assert.doesNotMatch(h.html(), /交给本队授权领队/);
  await p.submit();
  assert.equal(h.writes().length, 0);
  p.toggleConsent(change('', ['profile']));
  const shareEvent = { currentTarget: { dataset: { scope: 'team' } } };
  await Promise.all([p.submit(shareEvent), p.submit(shareEvent)]);
  assert.equal(h.writes().length, 1);
  const body = h.writes()[0].body;
  assert.equal(body.club.showInTeam, true);
  assert.equal(body.club.membershipId, id(9));
  assert.equal(body.club.clubId, id(8));
  assert.equal(body.club.jerseyNumber, '0');
  assert.equal(body.club.kind, 'FOREIGN');
  assert.equal(body.profileConsent, true);
  for (const key of [
    'registrationConsent',
    'albumConsent',
    'remarks',
    'jerseyNumber',
    'kind',
    'applicationId',
  ])
    assert.ok(!(key in body));
  assert.equal(body.identityNumber, '');
  assert.equal(body.imageBase64, '');
  assert.equal(p.data.profileVersion, 6);
  assert.match(p.data.notice, /档案已保存/);
  assert.ok(!JSON.stringify(h.updates).includes(syntheticPhoto));
  h.reset();
  assert.equal(h.files.size, 0);
  assert.equal(p.data.clubs.length, 0);
});

test('ROSTER04 无球队可先填通用档案，拒绝失效球队，年龄随证件生日变化', async () => {
  const h = setup(
    'profile',
    (_, method) =>
      method === 'POST'
        ? { profileSaved: true, profileVersion: 6 }
        : { ...profile, clubs: [], ageAsOf: '2026-12-21' },
    {},
  );
  const p = h.page;
  await p.onShow();
  p.openSheet(tap({ sheet: 'person' }));
  const synthetic = '99000020001222123X';
  p.input(change('identityNumber', synthetic));
  p.keepChanges();
  assert.equal(p.data.age, 25);
  assert.ok(!JSON.stringify(h.updates).includes(synthetic));
  p.askSubmit();
  p.toggleConsent(change('', ['profile']));
  await p.submit();
  assert.equal(h.writes().length, 1);
  assert.ok(!('club' in h.writes()[0].body));
  const stale = setup('profile', () => ({ ...profile, clubs: [] }), { clubId: id(33) });
  await stale.page.onShow();
  assert.match(stale.page.data.error, /球队/);
  assert.equal(stale.page.data.loaded, false);
  assert.equal(stale.files.size, 0);
});

test('ROSTER04 截止后可读不能修改，也不能走旧名册', async () => {
  const h = setup('profile', () => ({
    ...profile,
    deadline: '2026-12-22',
    deadlinePassed: true,
    entryId: id(9),
  }));
  await h.page.onShow();
  assert.equal(h.page.data.readOnly, true);
  h.page.setData({ preview: '/assets/approved-ui/icon-basketball-orange.png' });
  assert.match(h.html(), /已截止/);
  assert.doesNotMatch(h.html(), /继续填写普通名册/);
  h.page.openSheet(tap({ sheet: 'person' }));
  assert.equal(h.page.data.sheet, '');
  await h.page.submit();
  await h.page.save(true);
  assert.equal(h.writes().length, 0);
});

test('ROSTER04 领队不能延长本届截止日，截止后仍能清理未报名人员', async () => {
  const h = setup('workbench', () => ({
    ...board,
    entries: [],
    deadline: '2026-12-22',
    deadlineLimit: '2026-12-22',
    deadlinePassed: true,
  }));
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.fields.deadline, '2026-12-22');
  assert.doesNotMatch(h.html(), /提醒确认|邀请队员填报/);
  assert.match(h.html(), /处理未报/);
  p.show(tap({ panel: 'invite', index: 0 }));
  assert.match(h.html(), /移出本届/);
  assert.doesNotMatch(h.html(), /生成本届邀请/);
  p.show(tap({ panel: 'fields' }));
  p.setData({ 'fields.deadline': '2026-12-23' });
  await p.saveSheet();
  assert.match(p.data.error, /2026-12-22/);
  assert.equal(h.writes().length, 0);
});

test('ROSTER04 首次入队填报不携带昵称、旧号码、相册或报名许可', async () => {
  const club = { id: id(7), membershipId: id(8), name: '合成队' };
  let saved = false;
  const h = setup(
    'profile',
    (_, method) => {
      if (method === 'POST') {
        saved = true;
        return { profileSaved: true, profileVersion: 1 };
      }
      return saved
        ? {
            ...profile,
            profileVersion: 1,
            clubs: [{ ...club, jerseyNumber: '30', kind: 'REGULAR' }],
          }
        : { hasProfile: false, profileVersion: 0, ageAsOf: '2026-12-21', clubs: [club] };
    },
    { clubId: club.id },
  );
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.playerName, '');
  assert.equal(p.data.jerseyNumber, '');
  assert.match(h.html(), /近期一寸/);
  p.openSheet(tap({ sheet: 'person' }));
  const fields = {
    playerName: '新球员',
    identityNumber: '99000020001222123X',
    registeredPlace: '示例户籍',
    ancestralPlace: '示例祖籍',
    workplace: '示例工作单位',
    scopeIndex: 1,
  };
  for (const [key, value] of Object.entries(fields)) p.input(change(key, value));
  p.keepChanges();
  assert.equal(p.data.age, 25);
  p.openSheet(tap({ sheet: 'game' }));
  for (const [key, value] of Object.entries({
    jerseyNumber: '30',
    heightCm: '182',
    weightKg: '82',
    positionIndex: 2,
    kindIndex: 0,
  }))
    p.input(change(key, value));
  p.keepChanges();
  p.askSubmit();
  assert.match(p.data.error, /大头照/);
  h.wx.chooseMedia = (o) =>
    o.success({ tempFiles: [{ tempFilePath: '/synthetic/new.jpg', size: 1200 }] });
  p.choose();
  p.askSubmit();
  p.toggleConsent(change('', ['profile']));
  await p.submit();
  assert.equal(h.writes().length, 1);
  const body = h.writes()[0].body;
  assert.equal(body.playerName, '新球员');
  assert.equal(body.club.showInTeam, false);
  assert.equal(body.heightCm, 182);
  assert.equal(body.weightKg, 82);
  assert.equal(body.position, 'SF');
  assert.equal(body.club.jerseyNumber, '30');
  assert.equal(body.identityNumber, fields.identityNumber);
  assert.equal(body.hometownScope, 'MAOMING');
  assert.equal(body.albumConsent, undefined);
  assert.equal(body.registrationConsent, undefined);
  assert.ok(!JSON.stringify(h.updates).includes(fields.identityNumber));
});

test('ROSTER04 邀请跨过截止日后刷新不再提示补填', async () => {
  for (const initial of [null, '2026-12-22']) {
    let closed = false;
    const h = setup(
      'apply',
      () => ({
        teamName: '甲队',
        eventName: '示例赛',
        deadline: closed ? '2026-12-22' : initial,
        deadlinePassed: closed,
        open: !closed,
        application: { id: applicationId, status: 'APPROVED' },
      }),
      { token: 'synthetic-token' },
    );
    await h.page.onShow();
    assert.match(h.html(), /可以填写本人资料/);
    closed = true;
    await h.page.refresh();
    assert.match(h.html(), /本届已截止/);
    assert.doesNotMatch(h.html(), /可以填写本人资料|通过后才能填写资料/);
    assert.match(h.html(), /查看本届资料/);
  }
});

test('ROSTER04 截止后只允许领队清理缺少完整材料的旧名册', async () => {
  for (const legacy of [false, true]) {
    const h = setup('workbench', (_, m) =>
      m === 'POST'
        ? {}
        : {
            ...board,
            deadlinePassed: true,
            entries: [{ ...member, has_details: !legacy, thumbnail: '' }],
          },
    );
    await h.page.onShow();
    h.page.show(tap({ panel: 'member', index: 0 }));
    assert.equal(h.html().includes('退回旧名册资料'), legacy);
    await h.page.returnMember();
    assert.equal(h.writes().length, legacy ? 1 : 0);
  }
});
