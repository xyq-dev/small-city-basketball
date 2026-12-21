const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const root = path.resolve(__dirname, '..');
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const team = {
  orgId: id(4),
  teamId: id(5),
  teamName: '合成参赛队',
  organizationName: '合成主办方',
};
const session = {
  user: { id: id(1), displayName: '篮球爱好者' },
  organizations: [],
  teamContexts: [],
};
const captain = {
  id: id(2),
  name: '石鼓镇黄坡队',
  region: '',
  tone: 'navy',
  role: 'CAPTAIN',
  captainName: '合成甲',
  memberCount: 1,
  pendingCount: 0,
  version: 3,
  official: null,
  activeInviteUntil: null,
};
const detail = {
  club: captain,
  members: [{ memberName: '合成甲', role: 'CAPTAIN', isSelf: true, membershipId: null }],
  applications: [],
};
const application = {
  id: id(3),
  clubId: id(2),
  clubName: captain.name,
  memberName: '合成乙',
  status: 'PENDING',
  createdAt: '2026-12-20T00:00:00Z',
};
const clubPath = '/v1/clubs/' + captain.id;
const membersPath = clubPath + '/members';
const avatarPath = clubPath + '/member-avatar';
const directory = {
  club: captain,
  members: detail.members,
  avatarSharing: { enabled: false, revision: 0, membershipId: null },
};
const applyPath = '/v1/club-invitations/apply';
const resolvePath = '/v1/club-invitations/resolve';
const applicationPath = '/v1/club-applications/' + application.id;
const scene = 'X'.repeat(22);
const expiresAt = '2099-01-01T00:00:00Z';
const resolved = { ...captain, role: null, application: null, expiresAt };
const query = { id: captain.id };
const tap = (dataset) => ({ currentTarget: { dataset } });
const input = (value) => ({ detail: { value } });
const ok = (data, meta = {}) => ({
  statusCode: 200,
  data: { data, meta: { requestId: 'test', ...meta } },
});
const error = (statusCode, code, message) => ({ statusCode, data: { error: { code, message } } });
const posted = (h, key) =>
  h.wx.calls.filter((c) => c.type === 'request' && c.method === 'POST' && c.url.endsWith(key));
const nav = (h) =>
  h.wx.calls.filter((c) => ['redirectTo', 'navigateTo', 'reLaunch'].includes(c.type)).at(-1)?.url;
function harness(key, responses = {}, modalAnswers = []) {
  const wx = createWx({
    modalAnswers,
    request(opts) {
      const p = opts.url.replace(/^https:\/\/[^/]+/, '');
      let res = responses[p];
      if (res === undefined && p === '/v1/auth/session') res = ok(session);
      if (res === undefined && p === clubPath) res = ok(detail);
      if (res === undefined) throw new Error('Unexpected path ' + p);
      return typeof res === 'function' ? res(opts) : res;
    },
  });
  return loadPage({ root, route: 'pages/club/' + key, wx });
}
async function show(h, q = {}) {
  h.page.onLoad(q);
  await h.page.onShow();
  await h.flush();
  return h.page;
}

test('club: one field creates a club, double taps coalesce and a retry reuses the UUID', async () => {
  let attempt = 0;
  const h = harness('form', {
    '/v1/clubs': () => (++attempt === 1 ? error(503, 'BUSY', '请重试') : ok(captain)),
  });
  const p = await show(h);
  await p.save();
  assert.match(p.data.error, /队名/);
  p.nameInput(input(' 石鼓镇黄坡队 '));
  assert.equal(p.data.shortName, '黄坡');
  await Promise.all([p.save(), p.save()]);
  assert.equal(attempt, 1);
  assert.equal(p.data.busy, false);
  await p.save();
  const [a, b] = posted(h, '/v1/clubs');
  assert.equal(a.data.name, captain.name);
  assert.equal(a.data.region, '');
  assert.equal(a.data.tone, 'navy');
  assert.match(a.data.clientRequestId, /^[0-9a-f-]{14}4[0-9a-f-]{21}$/);
  assert.equal(a.data.clientRequestId, b.data.clientRequestId);
  assert.equal(nav(h), '/pages/club/detail?id=' + captain.id + '&created=1');
});
const profilePath = '/v1/me/display-profile';
const profile = { version: 7, nickname: '合成乙', avatar: 'data:image/jpeg;base64,/9j/AA==' };
for (const key of ['form', 'join']) {
  const creating = key === 'form';
  const path = creating ? '/v1/clubs' : applyPath;
  const submit = (p) => (creating ? p.save() : p.apply());
  async function open(responses = {}) {
    const h = harness(key, {
      [profilePath]: ok(profile),
      [resolvePath]: ok(resolved),
      [path]: ok(creating ? captain : application),
      ...responses,
    });
    const p = await show(h, creating ? {} : { scene });
    if (creating) p.nameInput(input(captain.name));
    return h;
  }

  test(
    'club: ' + key + ' submits only the visible avatar version with the original action',
    async () => {
      const h = await open();
      const p = h.page;
      assert.equal(p.data.avatar, profile.avatar);
      await submit(p);
      assert.equal(posted(h, path).length, 0);
      p.photoLoaded();
      await Promise.all([submit(p), submit(p)]);
      const requests = posted(h, path);
      assert.equal(requests.length, 1);
      assert.equal(requests[0].data.avatarProfileVersion, 7);
      assert.ok(!JSON.stringify(requests[0].data).includes('data:image'));
      assert.equal(posted(h, avatarPath).length, 0);
      assert.equal(
        h.wx.calls.some((c) => c.type === 'showModal'),
        false,
      );
    },
  );

  test(
    'club: ' + key + ' remembers opting out across refresh, without sending any photo',
    async () => {
      const h = await open();
      const p = h.page;
      p.changeAvatar();
      p.onHide();
      await p.onShow();
      assert.equal(p.data.nameOnly, true);
      if (!creating) {
        p.input(input('小树'));
        assert.equal(p.data.badge.label, '小树');
      }
      await submit(p);
      assert.ok(!('avatarProfileVersion' in posted(h, path)[0].data));
    },
  );

  test('club: ' + key + ' falls back to a name when the photo cannot render', async () => {
    const h = await open();
    h.page.photoFailed();
    await submit(h.page);
    assert.ok(!('avatarProfileVersion' in posted(h, path)[0].data));
  });

  test('club: ' + key + ' can switch to a name after the profile changes', async () => {
    const h = await open({ [path]: error(409, 'AVATAR_PROFILE_CHANGED', '请重新读取') });
    const p = h.page;
    p.photoLoaded();
    await submit(p);
    p.changeAvatar();
    await submit(p);
    const [a, b] = posted(h, path);
    assert.equal(a.data.clientRequestId, b.data.clientRequestId);
    assert.equal(a.data.avatarProfileVersion, 7);
    assert.ok(!('avatarProfileVersion' in b.data));
  });
}

test('club: lost create response does not create a second team when switching avatars', async () => {
  const h = harness('form', {
    [profilePath]: ok(profile),
    '/v1/clubs': () => error(504, 'TIMEOUT', '请求超时'),
  });
  const p = await show(h);
  p.nameInput(input(captain.name));
  p.photoLoaded();
  await p.save();
  p.changeAvatar();
  await p.save();
  const [first, second] = posted(h, '/v1/clubs');
  assert.equal(first.data.clientRequestId, second.data.clientRequestId);
  assert.ok(!('avatarProfileVersion' in second.data));
});

test('club: withdrawing from the pending page restores the avatar choice for reapplication', async () => {
  const h = harness(
    'join',
    {
      [resolvePath]: ok({ ...resolved, application }),
      [profilePath]: ok(profile),
      [applicationPath + '/withdraw']: ok({ ...application, status: 'WITHDRAWN' }),
      [applyPath]: ok(application),
    },
    [true],
  );
  const p = await show(h, { scene });
  assert.equal(p.data.avatar, '');
  await p.withdraw();
  assert.equal(p.data.avatar, profile.avatar);
  p.photoLoaded();
  await p.apply();
  assert.equal(posted(h, applyPath)[0].data.avatarProfileVersion, 7);
  assert.equal(p.data.avatar, '');
});

test('club: a new application after removal can choose a photo, pending applications do not load it', async () => {
  for (const status of ['REMOVED', 'REJECTED', 'WITHDRAWN', 'PENDING']) {
    const h = harness('join', {
      [resolvePath]: ok({ ...resolved, application: { ...application, status } }),
      [profilePath]: ok(profile),
      [applyPath]: ok(application),
    });
    const p = await show(h, { scene });
    p.photoLoaded();
    await p.apply();
    if (status === 'PENDING') {
      assert.equal(
        h.wx.calls.some((c) => c.url?.endsWith(profilePath)),
        false,
      );
      assert.equal(posted(h, applyPath).length, 0);
    } else assert.equal(posted(h, applyPath)[0].data.avatarProfileVersion, 7);
  }
});

test('club: editing uses version control and never creates a second club', async () => {
  const h = harness('form', {
    [clubPath + '/settings']: ok({ ...captain, tone: 'green', version: 4 }),
  });
  const p = await show(h, query);
  assert.equal(p.data.editing, true);
  p.pick(tap({ tone: 'green' }));
  p.regionInput(input('石鼓镇'));
  p.onHide();
  await p.onShow();
  await p.save();
  const row = posted(h, clubPath + '/settings')[0];
  assert.deepEqual(
    { ...row.data },
    { name: captain.name, region: '石鼓镇', tone: 'green', version: 3 },
  );
  assert.equal(posted(h, '/v1/clubs').length, 0);
  assert.equal(h.wx.calls.at(-1).type, 'navigateBack');
});
test('club: session changes invalidate a pending write and discard personal state', async () => {
  let release;
  const reply = new Promise((resolve) => {
    release = resolve;
  });
  let next = session;
  const h = harness('form', { '/v1/auth/session': () => ok(next), '/v1/clubs': () => reply });
  const p = await show(h);
  p.nameInput(input(captain.name));
  const saving = p.save();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(posted(h, '/v1/clubs').length, 1);
  next = { ...session, user: { id: id(9) } };
  await h.requireLocal('utils/api.js').getClient().request('/v1/auth/session');
  release(ok(captain));
  await saving;
  assert.equal(p.data.name, '');
  assert.equal(p.data.ready, false);
  assert.equal(nav(h), undefined);
});
test('club: only the captain sees management and can request invitations', async () => {
  const guest = { ...detail, club: { ...captain, role: 'MEMBER' } };
  const h = harness('detail', { [clubPath]: ok(guest) });
  const p = await show(h, { ...query, created: '1' });
  assert.equal(p.data.notice, '');
  assert.equal(p.data.club.captain, false);
  p.go(tap({ page: 'events' }));
  p.go(tap({ page: 'invite' }));
  p.go(tap({ page: 'review' }));
  assert.equal(nav(h), undefined);
  p.go(tap({ page: 'members' }));
  assert.equal(nav(h), '/pages/club/members?id=' + captain.id);
  for (const key of ['events', 'invite', 'review', 'form']) {
    const denied = await show(harness(key, { [clubPath]: ok(guest) }), query);
    assert.equal(denied.data.ready, false);
    assert.match(denied.data.error, /队长/);
  }
});
test('club: issue, share, retry QR without rotating, and confirm replacement', async () => {
  const invitePath = clubPath + '/invite',
    qr = '/v1/club-invitations/qrcode';
  let version = 3,
    qrCalls = 0;
  const h = harness(
    'invite',
    {
      [invitePath]: () =>
        ok({ token: version === 3 ? scene : 'Y'.repeat(22), expiresAt, version: ++version }),
      [qr]: () =>
        ++qrCalls === 1 ? error(503, 'BUSY', '失败') : ok({ image: 'data:image/png;base64,QUJD' }),
    },
    [false, true],
  );
  h.wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'trial' } });
  const p = await show(h, query);
  assert.equal(posted(h, invitePath).length, 0);
  assert.equal(p.onShareAppMessage().path, '/pages/home/index');
  await p.issue();
  assert.match(p.data.codeError, /邀请卡片/);
  assert.equal(p.onShareAppMessage().path, '/pages/club/join?scene=' + scene);
  assert.equal(JSON.stringify(p.data).includes(scene), false);
  assert.equal(h.wx.storage.size, 0);
  await p.qrcode();
  assert.equal(p.data.image, 'data:image/png;base64,QUJD');
  assert.deepEqual({ ...posted(h, qr)[1].data }, { token: scene, envVersion: 'trial' });
  await p.issue();
  assert.equal(posted(h, invitePath).length, 1);
  await p.issue();
  assert.equal(posted(h, invitePath)[1].data.version, 4);
  assert.equal(p.onShareAppMessage().path, '/pages/club/join?scene=' + 'Y'.repeat(22));
  h.unload();
  assert.equal(p.onShareAppMessage().path, '/pages/home/index');
});
test('club: only WeChat mini-program scan paths are accepted', async () => {
  const h = harness('list', { '/v1/me/clubs': ok({ clubs: [], applications: [] }) });
  const p = await show(h);
  let scanner;
  h.wx.scanCode = (options) => {
    scanner = options;
  };
  p.scan();
  const valid = 'pages/club/join?scene=' + scene;
  for (const path of [
    'https://example.com/' + valid,
    valid + '&role=CAPTAIN',
    'pages/club/form?scene=' + scene,
    'pages/club/join?scene=bad',
  ]) {
    scanner.success({ path, result: valid });
  }
  assert.equal(nav(h), undefined);
  scanner.success({ path: valid });
  assert.equal(nav(h), '/' + valid);
});

test('club: invitation survives login once in memory, never as a return path or cached field', async () => {
  let loggedIn = false;
  const h = harness('join', {
    '/v1/auth/session': () => (loggedIn ? ok(session) : error(401, 'LOGIN', '未登录')),
    [resolvePath]: ok(resolved),
    '/v1/me/display-profile': ok({ nickname: '合成乙', avatar: null, version: 1 }),
  });
  const p = await show(h, { scene });
  assert.equal(p.data.loginRequired, true);
  assert.equal(posted(h, resolvePath).length, 0);
  p.login();
  assert.equal(nav(h), '/pages/account/index?returnTo=' + encodeURIComponent('/pages/club/join'));
  assert.equal(JSON.stringify(h.updates).includes(scene), false);
  assert.equal(h.wx.storage.size, 0);
  h.unload();
  loggedIn = true;
  // New page instance from the same module, as in a login redirect within this process.
  const second = {
    ...h.definition,
    data: structuredClone(h.definition.data),
    setData(value) {
      Object.assign(this.data, value);
    },
  };
  second.onLoad({});
  await second.onShow();
  assert.equal(second.data.ready, true);
  assert.equal(second.data.memberName, '合成乙');
  assert.equal(posted(h, resolvePath)[0].data.token, scene);
  assert.equal(JSON.stringify(second.data).includes(scene), false);
  assert.equal(h.requireLocal('utils/ui.js').safeReturn('/pages/club/join?scene=' + scene), '');
  const third = {
    ...h.definition,
    data: structuredClone(h.definition.data),
    setData: second.setData,
  };
  third.onLoad({});
  await third.onShow();
  assert.equal(third.data.expired, true);
  assert.equal(posted(h, resolvePath).length, 1);
});
test('club: submit a customized display name, retry once, then withdraw', async () => {
  let attempts = 0;
  const h = harness(
    'join',
    {
      [resolvePath]: ok(resolved),
      '/v1/me/display-profile': error(503, 'UNAVAILABLE', '稍后重试'),
      [applyPath]: () => (++attempts === 1 ? error(503, 'BUSY', '请重试') : ok(application)),
      [applicationPath + '/withdraw']: ok({ ...application, status: 'WITHDRAWN' }),
    },
    [true],
  );
  const p = await show(h, { scene });
  assert.equal(p.data.memberName, '');
  p.input(input(application.memberName));
  await p.apply();
  await p.apply();
  await p.apply();
  const requests = posted(h, applyPath);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].data.clientRequestId, requests[1].data.clientRequestId);
  assert.deepEqual(Object.keys(requests[0].data).sort(), [
    'clientRequestId',
    'memberName',
    'token',
  ]);
  assert.equal(p.data.application.status, 'PENDING');
  await p.withdraw();
  assert.equal(p.data.application.status, 'WITHDRAWN');
  assert.equal(posted(h, applicationPath + '/withdraw').length, 1);
});
test('club: invalid, expired and already joined invitations never submit another application', async () => {
  const invalid = harness('join');
  await show(invalid, { scene: scene + '&bad=1' });
  assert.equal(invalid.page.data.expired, true);
  assert.equal(invalid.wx.calls.filter((c) => c.type === 'request').length, 0);
  const expired = harness('join', { [resolvePath]: error(404, 'CLUB_INVITE_INVALID', '已失效') });
  await show(expired, { scene });
  assert.equal(expired.page.data.expired, true);
  const h = harness('join', {
    [resolvePath]: ok({
      ...resolved,
      role: 'MEMBER',
      application: { ...application, status: 'APPROVED' },
    }),
  });
  const p = await show(h, { scene });
  await p.apply();
  assert.equal(posted(h, applyPath).length, 0);
  p.team();
  assert.equal(nav(h), '/pages/club/detail?id=' + captain.id);
});
test('club: application list supports review navigation, withdrawal and refresh', async () => {
  let waiting = true;
  const h = harness(
    'list',
    {
      '/v1/me/clubs': () =>
        ok({
          clubs: [{ ...captain, pendingCount: 1 }],
          applications: waiting ? [application] : [],
        }),
      [applicationPath + '/withdraw']: () => {
        waiting = false;
        return ok({ ...application, status: 'WITHDRAWN' });
      },
    },
    [true],
  );
  const p = await show(h);
  assert.equal(p.data.applications[0].label, '等待队长确认');
  p.reviewItem(tap({ id: captain.id }));
  assert.equal(nav(h), '/pages/club/review?id=' + captain.id);
  await p.withdraw(tap({ id: application.id }));
  assert.equal(p.data.applications.length, 0);
  p.create();
  assert.equal(nav(h), '/pages/club/form');
});
test('club: approve or reject only an existing application, confirm rejection', async () => {
  for (const decision of ['APPROVE', 'REJECT']) {
    const h = harness(
      'review',
      {
        [clubPath]: ok({ ...detail, applications: [application] }),
        [applicationPath + '/review']: ok({
          ...application,
          status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        }),
      },
      [false, true],
    );
    const p = await show(h, query);
    await p.decide(tap({ decision, id: id(8) }));
    if (decision === 'REJECT') await p.decide(tap({ decision, id: application.id }));
    assert.equal(posted(h, applicationPath + '/review').length, 0);
    await p.decide(tap({ decision, id: application.id }));
    assert.equal(posted(h, applicationPath + '/review')[0].data.decision, decision);
    assert.equal(p.data.pending.length, 0);
  }
});
test('club: remove a member by membership ID, never a player or user identifier', async () => {
  const removal = clubPath + '/members/' + application.id + '/remove';
  let removed = false;
  const member = {
    membershipId: application.id,
    memberName: application.memberName,
    role: 'MEMBER',
    isSelf: false,
  };
  const h = harness(
    'members',
    {
      [membersPath]: () =>
        ok(
          removed
            ? directory
            : {
                ...directory,
                club: { ...captain, memberCount: 2 },
                members: [...detail.members, member],
              },
        ),
      [removal]: () => {
        removed = true;
        return ok({ ...application, status: 'REMOVED' });
      },
    },
    [true],
  );
  const p = await show(h, query);
  await p.remove(tap({ id: application.id }));
  assert.equal(removed, false);
  p.manage();
  await p.remove(tap({ id: session.user.id }));
  assert.equal(removed, false);
  await p.remove(tap({ id: application.id }));
  assert.equal(removed, true);
  assert.equal(p.data.members.length, 1);
});
test('club: no team grant means no link, no registration and no roster', async () => {
  const p = await show(harness('events'), query);
  assert.equal(p.data.contexts.length, 0);
  await p.associate(tap({ id: team.teamId }));
  assert.equal(p.data.linked, null);
  assert.equal(p.data.items.length, 0);
});
test('club: authorized link opens the selected event with the official team ID', async () => {
  const url = '/v1/orgs/' + team.orgId + '/teams/' + team.teamId + '/registration-events?limit=100';
  const event = {
    id: id(6),
    status: 'REGISTRATION_OPEN',
    name: '合成赛',
    version: 1,
    startDate: '2026-12-20',
    endDate: '2026-12-25',
  };
  const result = { event, rules: null, entry: null, capabilities: { canCreateEntry: true } };
  let linked = false;
  const newClub = { ...captain, official: team, version: 4 };
  const h = harness(
    'events',
    {
      '/v1/auth/session': ok({ ...session, teamContexts: [team] }),
      [clubPath]: () => ok(linked ? { ...detail, club: newClub } : detail),
      [clubPath + '/link']: () => {
        linked = true;
        return ok(newClub);
      },
      [url]: ok([result], { nextCursor: 'next' }),
      [url + '&cursor=next']: ok([result, { ...result, event: { ...event, id: id(7) } }]),
    },
    [true],
  );
  const p = await show(h, query);
  await p.associate(tap({ id: id(9) }));
  assert.equal(linked, false);
  await p.associate(tap({ id: team.teamId }));
  assert.deepEqual(
    { ...posted(h, clubPath + '/link')[0].data },
    { orgId: team.orgId, teamId: team.teamId, version: 3 },
  );
  assert.equal(p.data.items.length, 1);
  assert.equal(p.data.items[0].status, '报名开放');
  await p.more();
  assert.equal(p.data.items.length, 2);
  p.open(tap({ id: id(8) }));
  assert.equal(nav(h), undefined);
  p.registration(tap({ id: id(8) }));
  assert.equal(nav(h), undefined);
  p.registration(tap({ id: id(7) }));
  assert.equal(
    nav(h),
    '/pages/registration-events/index?orgId=' +
      team.orgId +
      '&teamId=' +
      team.teamId +
      '&eventId=' +
      id(7),
  );
  p.open(tap({ id: id(7) }));
  assert.equal(
    nav(h),
    '/pages/roster-workbench/index?orgId=' +
      team.orgId +
      '&teamId=' +
      team.teamId +
      '&eventId=' +
      id(7),
  );
});

test('ROSTER04 球队成员从入队成功页、列表或详情进入指定球队档案，待审成员不跳转', async () => {
  const destination = '/pages/roster-profile/index?clubId=' + captain.id;
  const h = harness('detail');
  const page = await show(h, query);
  page.player();
  assert.equal(nav(h), destination);
  const list = harness('list', { '/v1/me/clubs': ok({ clubs: [captain], applications: [] }) });
  const p = await show(list);
  p.player(tap({ id: id(8) }));
  assert.equal(nav(list), undefined);
  p.player(tap({ id: captain.id }));
  assert.equal(nav(list), destination);
  for (const role of [null, 'MEMBER']) {
    const join = harness('join', {
      [resolvePath]: ok({ ...resolved, role, application: role ? null : application }),
    });
    const j = await show(join, { scene });
    assert.equal(j.data.ready, true, j.data.error);
    j.player();
    assert.equal(nav(join), role ? destination : undefined);
  }
});

test('club: only the confirmed display avatar is shared and can be withdrawn without another profile read', async () => {
  let share = directory.avatarSharing;
  const avatar = 'data:image/jpeg;base64,/9j/AA==';
  const h = harness('members', {
    [membersPath]: () =>
      ok({
        ...directory,
        avatarSharing: share,
        members: [{ ...directory.members[0], avatar: share.enabled ? avatar : null }],
      }),
    '/v1/me/display-profile': ok({ version: 3, nickname: '队长', avatar }),
    [avatarPath]: (opts) => {
      share = { ...share, enabled: opts.data.visible, revision: share.revision + 1 };
      return ok(share);
    },
  });
  const p = await show(h, query);
  assert.equal(p.data.members[0].avatar, '');
  await p.saveSharing();
  await p.chooseSharing(tap({ index: 0 }));
  assert.equal(p.data.preview.avatar, avatar);
  p.cancelSharing();
  await p.saveSharing();
  assert.equal(posted(h, avatarPath).length, 0);
  await p.chooseSharing(tap({ index: 0 }));
  await Promise.all([p.saveSharing(), p.saveSharing()]);
  assert.equal(p.data.members[0].avatar, avatar);
  assert.equal(p.data.preview, null);
  await p.chooseSharing(tap({ index: 0 }));
  assert.equal(posted(h, avatarPath).length, 1);
  await p.saveSharing();
  assert.equal(p.data.members[0].avatar, '');
  assert.deepEqual(
    posted(h, avatarPath).map((c) => ({ ...c.data })),
    [
      { visible: true, expectedRevision: 0, profileVersion: 3, membershipId: null },
      { visible: false, expectedRevision: 1, profileVersion: null, membershipId: null },
    ],
  );
  assert.equal(
    h.wx.calls.filter((c) => c.type === 'request' && c.url.endsWith('/v1/me/display-profile'))
      .length,
    2,
  );
  assert.equal(
    h.wx.calls.some((c) => c.type === 'request' && c.url.includes('roster-personal')),
    false,
  );
});
test('club: a teammate can only share for their current membership and invalid images use the placeholder', async () => {
  const avatar = 'data:image/jpeg;base64,/9j/AA==';
  const h = harness('members', {
    [membersPath]: ok({
      club: { ...captain, role: 'MEMBER', memberCount: 2 },
      members: [
        { ...directory.members[0], isSelf: false, avatar },
        {
          memberName: '合成乙',
          isSelf: true,
          role: 'MEMBER',
          avatar: 'https://example.invalid/photo',
        },
      ],
      avatarSharing: { enabled: false, revision: 4, membershipId: application.id },
    }),
    '/v1/me/display-profile': ok({ version: 2, nickname: null, avatar }),
    [avatarPath]: error(409, 'CLUB_AVATAR_CHANGED', '请重新读取'),
  });
  const p = await show(h, query);
  assert.equal(p.data.members[0].avatar, avatar);
  assert.equal(p.data.members[1].avatar, '');
  p.avatarError(tap({ index: 0 }));
  assert.equal(p.data.members[0].avatar, '');
  p.manage();
  assert.equal(p.data.managing, false);
  await p.chooseSharing(tap({ index: 0 }));
  assert.equal(p.data.preview, null);
  await p.chooseSharing(tap({ index: 1 }));
  await p.saveSharing();
  assert.deepEqual(
    { ...posted(h, avatarPath)[0].data },
    { visible: true, membershipId: application.id, profileVersion: 2, expectedRevision: 4 },
  );
  assert.equal(p.data.avatarSharing.enabled, false);
  assert.match(p.data.error, /重新读取/);
});
test('club: missing avatar leads to the profile editor, no automatic consent', async () => {
  const h = harness('members', {
    [membersPath]: ok(directory),
    '/v1/me/display-profile': ok({ version: 0, avatar: null, nickname: null }),
  });
  const p = await show(h, query);
  await p.chooseSharing(tap({ index: 0 }));
  await p.saveSharing();
  p.editProfile();
  assert.equal(nav(h), '/pages/display-profile/index');
  assert.equal(posted(h, avatarPath).length, 0);
});
test('club: session reset removes preview, consent and images', async () => {
  let active = session;
  const h = harness('members', {
    [membersPath]: ok(directory),
    '/v1/auth/session': () => ok(active),
    '/v1/me/display-profile': ok({
      version: 1,
      nickname: null,
      avatar: 'data:image/jpeg;base64,/9j/AA==',
    }),
  });
  const p = await show(h, query);
  await p.chooseSharing(tap({ index: 0 }));
  assert.ok(p.data.preview.avatar);
  active = { ...session, user: { id: id(9) } };
  await h.requireLocal('utils/api.js').getClient().request('/v1/auth/session');
  assert.equal(p.data.preview, null);
  assert.equal(p.data.members.length, 0);
  await p.saveSharing();
  assert.equal(posted(h, avatarPath).length, 0);
});
test('club: a large roster stays below the per-update bridge limit', async () => {
  const avatar = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(10920);
  const members = Array.from({ length: 121 }, (_, i) => ({
    memberName: '合成球员' + i,
    role: i ? 'MEMBER' : 'CAPTAIN',
    isSelf: !i,
    membershipId: i ? id(i) : null,
    avatar,
  }));
  const h = harness('members', {
    [membersPath]: ok({ ...directory, club: { ...captain, memberCount: members.length }, members }),
  });
  const patch = h.page.setData.bind(h.page);
  let largest = 0;
  h.page.setData = (state, ...rest) => {
    largest = Math.max(largest, Buffer.byteLength(JSON.stringify(state)));
    return patch(state, ...rest);
  };
  const p = await show(h, query);
  assert.equal(p.data.members.length, members.length);
  assert.equal(p.data.members.at(-1).avatar, avatar);
  assert.ok(largest > 300000 && largest < 1024 * 1024);
});
test('club: members render photo, name and one role on each row, removal only in management', () => {
  const fixture = require('../../../tests/mini-program/fixtures/club-members.json');
  const { buildPreview } = require('./helpers/native-preview.cjs');
  const page = (managing) =>
    buildPreview({
      root,
      route: fixture.route,
      data: { ...fixture.data, managing },
      width: 320,
      height: 710,
    }).phone;
  const html = page(false);
  const rows = html.split('class="c-line member-row"').slice(1);
  assert.equal(rows.length, 2);
  for (const [i, row] of rows.entries()) {
    const name = fixture.data.members[i].memberName;
    const role = i ? '队员' : '队长';
    assert.ok(
      row.includes(i ? 'c-initials' : '<img') &&
        row.indexOf('class="member-photo"') < row.indexOf('class="c-grow member-name"') &&
        row.includes('>' + name) &&
        row.indexOf('class="c-grow member-name"') < row.indexOf('>' + role + '<'),
    );
    assert.equal(row.split('class="c-tag member-role').length, 2);
  }
  assert.equal(html.split('data-mini-bindtap="chooseSharing"').length, 2);
  assert.ok(!html.includes('在本队显示我的头像'));
  assert.ok(!html.includes('player-placeholder'));
  assert.ok(!html.includes('>移出<'));
  assert.equal(page(true).split('>移出<').length, 2);
});
