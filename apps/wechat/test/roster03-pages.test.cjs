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
function setup(name, respond, params = name === 'profile' ? { applicationId } : query) {
  const files = new Map(),
    calls = [];
  let reset;
  const route = 'pages/roster-' + name + '/index';
  const client = {
    async request(url, method = 'GET', body) {
      calls.push({ url, method, body });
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
