const api = require('../../utils/api');
const ui = require('../../utils/ui');
const roster = require('../../utils/roster03');

const positions = Object.keys(roster.positionLabels);
const blank = {
  loginRequired: false,
  clubs: [],
  clubIndex: -1,
  clubId: '',
  ageAsOf: '',
  deadlinePassed: false,
  summaryOnly: false,
  entryId: '',
  eventName: '',
  deadline: '',
  teamName: '',
  playerName: '',
  jerseyNumber: '',
  kindIndex: 0,
  positionIndex: 0,
  heightCm: '',
  weightKg: '',
  identityMasked: '',
  age: '',
  registeredPlace: '',
  ancestralPlace: '',
  workplace: '',
  scopeIndex: 0,
  remarks: '',
  preview: '',
  file: '',
  legacyOnly: false,
  legacyAllowed: false,
  source: '',
  status: '',
  readOnly: false,
  hasProfile: false,
  profileVersion: 0,
  version: 0,
  registrationConsent: false,
  albumConsent: false,
  saveProfile: false,
  loaded: false,
  busy: false,
  error: '',
  notice: '',
  sheet: '',
  draft: {},
};
function photoData(filePath) {
  if (!filePath) return Promise.resolve('');
  return new Promise((resolve, reject) =>
    wx.getFileSystemManager().readFile({
      filePath,
      encoding: 'base64',
      success: ({ data }) => {
        if (!data || typeof data !== 'string') reject(new Error('没有读到图片，请重新选择。'));
        else if (data.length > 2666668)
          reject(new Error('照片超过 2 MB，请换一张小一点的证件照。'));
        else resolve(data);
      },
      fail: () => reject(new Error('没有读到图片，请重新选择。')),
    }),
  );
}
function agePreview(id, asOf) {
  if (!asOf) return '';
  const years =
    Number(asOf.slice(0, 4)) -
    Number(id.slice(6, 10)) -
    (asOf.slice(5, 7) + asOf.slice(8, 10) < id.slice(10, 14) ? 1 : 0);
  return years >= 0 && years < 130 ? years : '';
}
function clubContext(clubs, index) {
  const club = clubs[index];
  return {
    clubIndex: index,
    clubId: club?.id || '',
    teamName: club?.name || '',
    jerseyNumber: club?.jerseyNumber ?? '',
    kindIndex: club?.kind === 'FOREIGN' ? 1 : 0,
  };
}
function validate(d) {
  if (
    !d.playerName.trim() ||
    !d.identityMasked ||
    !d.registeredPlace.trim() ||
    !d.ancestralPlace.trim() ||
    !d.workplace.trim() ||
    !d.scopeIndex
  )
    return '请先补齐个人资料和户籍范围。';
  if (!d.applicationId && d.clubs.length && !d.clubId) return '请选择需要填写资料的球队。';
  if (
    (d.applicationId || d.clubId) &&
    (!/^(0|[1-9]\d?)$/.test(d.jerseyNumber) ||
      (d.kindIndex === 0 ? Number(d.jerseyNumber) < 30 : Number(d.jerseyNumber) > 29))
  )
    return '本土球员请选 30 至 99 号，外援球员请选 0 至 29 号。';
  if (!positions[d.positionIndex]) return '请选择场上位置。';
  if (
    !Number.isInteger(Number(d.heightCm)) ||
    Number(d.heightCm) < 120 ||
    Number(d.heightCm) > 250 ||
    !Number.isInteger(Number(d.weightKg)) ||
    Number(d.weightKg) < 30 ||
    Number(d.weightKg) > 200
  )
    return '请核对身高（120–250 cm）和体重（30–200 kg），填写整数。';
  if (!d.preview) return '请添加本人的近期一寸大头照。';
  return '';
}
Page({
  data: {
    ...blank,
    applicationId: '',
    positions,
    positionNames: Object.values(roster.positionLabels),
    kinds: [
      { value: 'REGULAR', label: '本土球员' },
      { value: 'FOREIGN', label: '外援球员' },
    ],
    scopes: ['请选择户籍范围', '茂名市内', '茂名市外'],
  },
  onLoad(query) {
    this._identity = '';
    this._closed = false;
    this._clubId = query.applicationId ? '' : query.clubId || '';
    const client = api.getClient();
    roster.bindSession(this, client, () => {
      this._identity = this._newIdentity = '';
      this.setData({
        ...blank,
        loginRequired: client.hasSession?.() === false,
      });
    });
    this.setData({ ...blank, applicationId: query.applicationId || '' });
  },
  onUnload() {
    this._closed = true;
    this._identity = this._newIdentity = '';
    roster.release(this);
  },
  path() {
    if (!this.data.applicationId) return '/v1/me/roster-personal/card';
    return '/v1/me/roster-applications/' + this.data.applicationId + '/personal';
  },
  login() {
    const id = this.data.applicationId;
    ui.login(
      ui.routes['roster-profile'] +
        (id
          ? '?applicationId=' + encodeURIComponent(id)
          : this._clubId
            ? '?clubId=' + encodeURIComponent(this._clubId)
            : ''),
    );
  },
  onShow() {
    if (!this.data.loaded && !this.data.busy) return this.read();
  },
  async read() {
    if (this._closed || this.data.busy) return;
    roster.dispose(this);
    const revision = this._rosterRevision;
    this._identity = this._newIdentity = '';
    if (api.getClient().hasSession?.() === false) {
      this.setData({ ...blank, loginRequired: true });
      return;
    }
    const profileOnly = !this.data.applicationId;
    this.setData({ ...blank, busy: true });
    try {
      const a = roster.payload(await api.getClient().request(this.path()));
      if (revision !== this._rosterRevision) return;
      const info = {
        hasProfile: a.hasProfile === true,
        profileVersion: a.profileVersion || 0,
        loaded: true,
      };
      const clubs = profileOnly && Array.isArray(a.clubs) ? a.clubs : [];
      const index = this._clubId
        ? clubs.findIndex((x) => x.id === this._clubId)
        : clubs.length === 1
          ? 0
          : -1;
      if (profileOnly && this._clubId && index < 0)
        throw new Error('尚未加入该球队或成员身份已变化，请从我的球队重新进入。');
      if (!profileOnly && a.applicationId !== this.data.applicationId)
        throw new Error('报名资料不匹配，请重新进入。');
      const preview = a.imageBase64 ? await roster.writeLocal(this, a.imageBase64, 'jpg') : '';
      if (revision !== this._rosterRevision) return;
      this.setData({
        ...info,
        entryId: a.entryId || '',
        eventName: a.eventName || '',
        deadline: roster.dateText(a.deadline),
        teamName: a.teamName || '',
        legacyAllowed: Boolean(
          a.legacyAllowed && a.entryId && ['DRAFT', 'RETURNED'].includes(a.status),
        ),
        status: a.status || '',
        version: a.version || 0,
        source: a.source || '',
        deadlinePassed: a.deadlinePassed === true,
        ageAsOf: a.ageAsOf || a.startDate || '',
        readOnly: a.deadlinePassed === true || ['SUBMITTED', 'LOCKED'].includes(a.status),
        playerName: a.playerName || '',
        jerseyNumber: String(a.jerseyNumber ?? ''),
        positionIndex: positions.indexOf(a.position),
        kindIndex: a.kind === 'FOREIGN' ? 1 : 0,
        heightCm: a.heightCm || '',
        weightKg: a.weightKg || '',
        age: a.age || '',
        identityMasked: a.identityMasked || '',
        registeredPlace: a.registeredPlace || '',
        ancestralPlace: a.ancestralPlace || '',
        workplace: a.workplace || '',
        scopeIndex: a.hometownScope === 'MAOMING' ? 1 : a.hometownScope === 'OTHER' ? 2 : 0,
        remarks: a.remarks || '',
        preview,
        clubs,
        ...(profileOnly ? clubContext(clubs, index) : {}),
      });
    } catch (e) {
      if (revision !== this._rosterRevision) return;
      if (e?.status === 401 || e?.code === 'UNAUTHENTICATED') {
        this.setData({ ...blank, loginRequired: true });
        return;
      }
      if (
        profileOnly &&
        (e?.status === 404 ||
          ['PARTICIPANT_DATA_UNAVAILABLE', 'ROSTER_GUARDIAN_REQUIRED'].includes(e?.code))
      ) {
        try {
          const summary = roster.payload(await api.getClient().request('/v1/me/roster-personal'));
          if (revision === this._rosterRevision)
            this.setData({
              loaded: true,
              summaryOnly: true,
              hasProfile: summary.hasProfile === true,
              profileVersion: summary.profileVersion || 0,
              error: e?.status === 404 ? '当前服务暂不支持直接建档。' : ui.message(e),
            });
        } catch (f) {
          if (revision === this._rosterRevision) this.setData({ error: ui.message(f) });
        }
        return;
      }
      if (!profileOnly && e?.code === 'PARTICIPANT_DATA_UNAVAILABLE') {
        try {
          const own = roster.payload(
            await api.getClient().request('/v1/me/roster-applications/' + this.data.applicationId),
          );
          if (revision !== this._rosterRevision) return;
          if (own.id === this.data.applicationId && own.status === 'APPROVED') {
            this.setData({
              loaded: true,
              legacyOnly: true,
              legacyAllowed: true,
              entryId: own.entryId || '',
            });
            return;
          }
        } catch (f) {
          if (revision === this._rosterRevision) this.setData({ error: ui.message(f) });
          return;
        }
      }
      this.setData({ error: ui.message(e) });
    } finally {
      if (revision === this._rosterRevision) this.setData({ busy: false });
    }
  },
  changeClub(e) {
    const d = this.data;
    const index = Number(e.detail.value);
    if (d.applicationId || d.busy || d.sheet || !d.clubs[index] || index === d.clubIndex) return;
    this._clubId = d.clubs[index].id;
    this.setData({
      ...clubContext(d.clubs, index),
      notice: '已切换球队，请核对号码和球员类型。',
      error: '',
      saveProfile: false,
    });
  },
  applications() {
    if (!this.data.busy) ui.open('roster-apply');
  },
  openSheet(e) {
    const sheet = e.currentTarget.dataset.sheet;
    if (this.data.busy || (this.data.readOnly && sheet !== 'privacy')) return;
    this._newIdentity = '';
    this.setData({
      sheet,
      error: '',
      draft: {
        scopeIndex: this.data.scopeIndex,
        kindIndex: this.data.kindIndex,
        positionIndex: this.data.positionIndex,
      },
      notice: '',
      registrationConsent: false,
      albumConsent: false,
      saveProfile: false,
    });
  },
  closeSheet() {
    if (!this.data.busy) {
      this._newIdentity = '';
      this.setData({ sheet: '', error: '', draft: {} });
    }
  },
  input(e) {
    const key = e.currentTarget.dataset.key;
    const value = e.detail.value;
    if (key === 'identityNumber') {
      this._newIdentity = String(value).trim().toUpperCase();
      return;
    }
    this.setData({ ['draft.' + key]: key.endsWith('Index') ? Number(value) : value });
  },
  keepChanges() {
    const draft = { ...this.data.draft };
    if (this._newIdentity) {
      if (!/^\d{17}[\dX]$/.test(this._newIdentity)) {
        this.setData({ error: '请核对 18 位身份证号码。' });
        return;
      }
      this._identity = this._newIdentity;
      draft.identityMasked = this._identity.slice(0, 3) + '***********' + this._identity.slice(-4);
      draft.age = agePreview(this._identity, this.data.ageAsOf);
    }
    this.setData({
      ...draft,
      notice: this.data.applicationId
        ? '资料已更新，确认提交后保存。'
        : '修改尚未保存，请核对后保存球员档案。',
    });
    this.closeSheet();
  },
  choose() {
    if (this.data.busy || this.data.readOnly) return;
    if (typeof wx.chooseMedia !== 'function') {
      this.setData({ error: '请更新微信后选择照片。' });
      return;
    }
    const revision = this._rosterRevision;
    this.setData({ busy: true, notice: '', error: '' });
    const fail = (error) => {
      if (revision !== this._rosterRevision) return;
      const msg = String(error?.errMsg || '');
      this.setData({
        busy: false,
        error: /cancel/i.test(msg)
          ? ''
          : Number(error?.errno) === 112
            ? '微信尚未允许选择照片，请联系赛事管理员核对小程序隐私指引。'
            : '未能打开相册或相机，请核对微信权限后重试。',
      });
    };
    try {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (result) => {
          if (revision !== this._rosterRevision) return;
          const file = result.tempFiles?.[0];
          if (!file?.tempFilePath || file.size > 2000000) {
            this.setData({ busy: false, error: '请选择不超过 2 MB 的近期证件照。' });
            return;
          }
          this.setData({
            preview: file.tempFilePath,
            file: file.tempFilePath,
            busy: false,
            notice: '请核对脸部是否完整。将按 3:4 裁切并去除定位信息。',
          });
        },
        fail,
      });
    } catch (e) {
      fail(e);
    }
  },
  askSubmit() {
    if (this.data.busy || !this.data.loaded) return;
    if (this.data.readOnly) {
      ui.open('roster-apply');
      return;
    }
    const error = validate(this.data);
    this.setData({
      sheet: error ? '' : 'consent',
      error,
      notice: '',
      registrationConsent: false,
      albumConsent: false,
      saveProfile: false,
    });
  },
  toggleConsent(e) {
    const choices = e.detail.value || [];
    this.setData({
      registrationConsent: choices.includes('registration'),
      albumConsent: choices.includes('album'),
      saveProfile: choices.includes('profile'),
    });
  },
  body() {
    const d = this.data;
    return {
      playerName: d.playerName.trim(),
      jerseyNumber: d.jerseyNumber,
      position: positions[d.positionIndex],
      heightCm: d.heightCm === '' ? null : Number(d.heightCm),
      weightKg: d.weightKg === '' ? null : Number(d.weightKg),
      kind: d.kinds[d.kindIndex].value,
      albumConsent: d.albumConsent === true,
    };
  },
  async submit(e) {
    const d = this.data;
    if (this._closed || d.readOnly || d.busy || !d.loaded || d.sheet !== 'consent') return;
    const error = validate(d);
    const card = !d.applicationId;
    if (error || (card ? !d.saveProfile : !d.registrationConsent || !d.albumConsent)) {
      this.setData({
        error:
          error ||
          (card ? '请确认将资料保存至本人档案。' : '请分别确认报名资料和相册用途，长期保存可选。'),
      });
      return;
    }
    const revision = this._rosterRevision;
    const { jerseyNumber, kind, albumConsent, ...person } = this.body();
    const selected = d.clubs[d.clubIndex];
    const showInTeam = e?.currentTarget?.dataset?.scope === 'team';
    const body = {
      ...person,
      profileVersion: d.profileVersion,
      identityNumber: this._identity,
      registeredPlace: d.registeredPlace.trim(),
      ancestralPlace: d.ancestralPlace.trim(),
      workplace: d.workplace.trim(),
      hometownScope: d.scopeIndex === 1 ? 'MAOMING' : 'OTHER',
      ...(card
        ? {
            profileConsent: d.saveProfile,
            ...(selected
              ? {
                  club: {
                    clubId: selected.id,
                    membershipId: selected.membershipId,
                    showInTeam,
                    kind,
                    jerseyNumber,
                  },
                }
              : {}),
          }
        : {
            remarks: d.remarks.trim(),
            registrationConsent: true,
            saveProfile: d.saveProfile,
            version: d.version,
            jerseyNumber,
            kind,
            albumConsent,
          }),
    };
    this.setData({ busy: true, error: '' });
    try {
      const imageBase64 = await photoData(d.file);
      if (revision !== this._rosterRevision) return;
      const result = roster.payload(
        await api.getClient().request(this.path(), 'POST', { ...body, imageBase64 }, false, 60000),
      );
      if (revision !== this._rosterRevision) return;
      if (card) {
        if (result.profileSaved !== true || result.profileVersion !== d.profileVersion + 1)
          throw new Error('未收到保存确认，请重新读取。');
        this._identity = this._newIdentity = '';
        this.setData({ busy: false });
        await this.read();
        if (this.data.hasProfile && !this.data.summaryOnly)
          this.setData({
            notice:
              selected && showInTeam && this.data.clubs[this.data.clubIndex]?.showInTeam
                ? '档案已保存，姓名和照片已在本队展示。'
                : '档案已保存。参赛请进入赛事入队申请，确认本届报名。',
          });
        return;
      }
      if (result.status !== 'SUBMITTED') throw new Error('未收到提交确认，请重新读取。');
      this._identity = '';
      this.setData({ busy: false });
      await this.read();
      if (this.data.loaded && this.data.readOnly)
        this.setData({
          notice: result.profileSaved ? '本届报名已提交，个人档案已保存。' : '已提交本届报名。',
        });
    } catch (e) {
      if (revision === this._rosterRevision) this.setData({ busy: false, error: ui.message(e) });
    }
  },
  async forget() {
    if (!this.data.hasProfile || this.data.busy || this._closed) return;
    const revision = this._rosterRevision;
    if (
      !(await ui.confirm(
        '清除个人档案',
        '删除长期保存的资料与照片，不影响已报名的赛事。本页未提交的修改也将清空。',
      )) ||
      revision !== this._rosterRevision ||
      this.data.busy
    )
      return;
    this.setData({ busy: true, error: '' });
    try {
      const response = roster.payload(
        await api.getClient().request('/v1/me/roster-personal/forget', 'POST', {
          profileVersion: this.data.profileVersion,
        }),
      );
      if (revision !== this._rosterRevision) return;
      if (!response.forgotten) throw new Error('清除未完成，请重新读取。');
      this.setData({ busy: false });
      await this.read();
      if (this.data.loaded) this.setData({ notice: '个人档案已清除。已提交的本届材料保留。' });
    } catch (e) {
      if (revision === this._rosterRevision) this.setData({ busy: false, error: ui.message(e) });
    }
  },
  // Legacy roster drafts contain basic basketball fields only.
  inputLegacy(e) {
    if (this.data.busy || this.data.sheet !== 'legacy') return;
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: key.endsWith('Index') ? Number(e.detail.value) : e.detail.value });
  },
  async submitLegacy() {
    const d = this.data;
    const revision = this._rosterRevision;
    if (!d.legacyAllowed || d.sheet !== 'legacy' || d.busy || d.readOnly) return;
    if (!d.playerName.trim() || !d.jerseyNumber)
      return this.setData({ error: '请填写姓名和球衣号码。' });
    if (
      (await ui.confirm('提交普通名册', '普通名册不包含证件信息，无法生成两份 Word。确认继续？')) &&
      revision === this._rosterRevision &&
      this.data.sheet === 'legacy'
    )
      return this.save(true);
  },
  async save(submit = false) {
    if (
      this.data.busy ||
      this._closed ||
      this.data.readOnly ||
      (this.data.loaded && !this.data.legacyAllowed)
    )
      return;
    const revision = this._rosterRevision;
    this.setData({ busy: true, error: '' });
    try {
      const result = roster.payload(
        await api.getClient().request('/v1/me/roster-profile', 'POST', {
          applicationId: this.data.applicationId,
          ...this.body(),
        }),
      );
      if (revision !== this._rosterRevision) return;
      this.setData({ entryId: result.id, notice: '已保存基础名册草稿。' });
      if (!submit) return;
      const url = '/v1/me/roster-entries/' + result.id;
      if (this.data.albumConsent && this.data.file) {
        const imageBase64 = await photoData(this.data.file);
        if (revision !== this._rosterRevision) return;
        await api.getClient().request(url + '/avatar', 'POST', { imageBase64 }, false, 60000);
        if (revision !== this._rosterRevision) return;
      }
      const response = roster.payload(await api.getClient().request(url + '/submit', 'POST', {}));
      if (revision !== this._rosterRevision) return;
      if (response.status !== 'SUBMITTED') throw new Error('请重新读取，确认本届名册状态。');
      this._identity = this._newIdentity = '';
      this.setData({
        ...blank,
        legacyOnly: true,
        loaded: true,
        readOnly: true,
        notice: '已提交本届普通名册。',
      });
    } catch (e) {
      if (revision === this._rosterRevision) this.setData({ error: ui.message(e) });
    } finally {
      if (revision === this._rosterRevision) this.setData({ busy: false });
    }
  },
});
