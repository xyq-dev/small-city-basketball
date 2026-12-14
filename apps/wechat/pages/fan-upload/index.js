const api = require('../../utils/api');
const ui = require('../../utils/ui');
const directory = require('../../utils/directory');
const { sha256 } = require('../../utils/media-request');
const PART = 5 * 1024 * 1024;
const CATEGORIES = [
  'goal',
  'drive',
  'three',
  'dunk',
  'defense',
  'cheer',
  'bts',
  'team_photo',
  'award',
  'other',
];
const LABELS = [
  '精彩进球',
  '突破',
  '三分',
  '扣篮',
  '防守',
  '球迷助威',
  '赛场花絮',
  '球队合照',
  '颁奖',
  '其他',
];

function uuid() {
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += hex[(Math.random() * 4) | 8];
    else out += hex[(Math.random() * 16) | 0];
  }
  return out;
}
function mb(bytes) {
  return Math.max(1, Math.round(Number(bytes) / (1024 * 1024))) + ' MB';
}
function readSlice(path, position, length) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath: path,
      position,
      length,
      success(res) {
        resolve(new Uint8Array(res.data));
      },
      fail() {
        reject({ code: 'READ_FAILED', message: '读取原文件失败，请重新选择' });
      },
    });
  });
}

Page({
  data: {
    eventId: '',
    matchId: '',
    choosing: false,
    events: [],
    eventIndex: 0,
    eventLabel: '请选择',
    matches: [],
    matchIndex: 0,
    matchLabel: '请选择',
    choiceError: '',
    files: [],
    displayName: '',
    note: '',
    highlights: '',
    promoConsent: false,
    commercialConsent: false,
    minorDepicted: false,
    identifiablePeople: false,
    brand: '',
    channels: '',
    categoryIndex: 9,
    categoryLabels: LABELS,
    imageLimit: '10 MB',
    videoLimit: '500 MB',
    termsPromo: '授权主办方在期限内把素材用于本赛事的宣传、集锦和回放。',
    termsCommercial: '授权主办方在期限内把素材用于标明品牌的商业广告。',
    message: '',
    busy: false,
    overall: 0,
  },
  onLoad(query) {
    this.batchId = uuid();
    const eventId = typeof query.event === 'string' ? query.event : '';
    const matchId = typeof query.match === 'string' ? query.match : '';
    this.setData({ eventId, matchId, choosing: !/^[A-Za-z0-9_-]{43}$/.test(eventId) });
    if (this.data.choosing) this.loadChoices();
    else this.loadLimits();
  },
  async loadChoices() {
    const seq = (this._choiceSeq = (this._choiceSeq || 0) + 1);
    try {
      const page = await directory.collect(api.getClient());
      if (seq !== this._choiceSeq) return;
      const events = [{ publicEventId: '', name: '请选择' }].concat(page.items || []);
      const selected = events.findIndex(
        (item) => item.publicEventId && item.publicEventId === this.data.eventId,
      );
      const eventIndex = selected > 0 ? selected : 0;
      this.setData({
        events,
        eventIndex,
        eventId: eventIndex ? events[eventIndex].publicEventId : '',
        eventLabel: eventIndex ? events[eventIndex].name : '请选择',
        choiceError: page.items && page.items.length ? '' : '当前没有可投稿的公开赛事。',
      });
    } catch (error) {
      if (seq !== this._choiceSeq) return;
      this.setData({ choiceError: directory.failure(error) });
    }
  },
  async pickEvent(e) {
    const eventIndex = Number(e.detail.value) || 0;
    const event = this.data.events[eventIndex];
    if (!event) return;
    if (!event.publicEventId) {
      this._matchSeq = (this._matchSeq || 0) + 1;
      this.setData({
        eventIndex: 0,
        eventId: '',
        eventLabel: '请选择',
        matchId: '',
        matches: [],
        matchIndex: 0,
        matchLabel: '请选择',
      });
      return;
    }
    const seq = (this._matchSeq = (this._matchSeq || 0) + 1);
    const eventId = event.publicEventId;
    this.setData({
      eventIndex,
      eventId,
      eventLabel: event.name || '请选择',
      matchId: '',
      matches: [{ publicMatchId: '', label: '请选择' }],
      matchIndex: 0,
      matchLabel: '请选择',
    });
    try {
      const rows = await api.allSchedule(api.getClient(), eventId);
      if (seq !== this._matchSeq || this.data.eventId !== eventId) return;
      this.setData({
        matches: [{ publicMatchId: '', label: '请选择' }].concat(
          rows.map((match) => ({
            publicMatchId: match.publicMatchId,
            label:
              api.publicTime(match.startsAt) +
              ' ' +
              (match.home && match.home.teamName ? match.home.teamName : '主队') +
              ' VS ' +
              (match.away && match.away.teamName ? match.away.teamName : '客队'),
          })),
        ),
        matchIndex: 0,
        matchId: '',
        matchLabel: '请选择',
        choiceError: rows.length ? '' : '这场赛事还没有已发布的比赛。',
      });
      this.loadLimits();
    } catch (error) {
      if (seq !== this._matchSeq || this.data.eventId !== eventId) return;
      this.setData({ choiceError: ui.message(error) });
    }
  },
  pickMatch(e) {
    const matchIndex = Number(e.detail.value) || 0;
    const match = this.data.matches[matchIndex];
    if (!match || !match.publicMatchId) {
      this.setData({ matchIndex: 0, matchId: '', matchLabel: '请选择' });
      return;
    }
    this.setData({
      matchIndex,
      matchId: match.publicMatchId,
      matchLabel: match.label || '请选择',
    });
  },
  async loadLimits() {
    if (!/^[A-Za-z0-9_-]{43}$/.test(this.data.eventId)) return;
    try {
      const query =
        '/v1/fan-media/limits?publicEventId=' +
        this.data.eventId +
        (this.data.matchId ? '&publicMatchId=' + this.data.matchId : '');
      const limits = await api.getClient().request(query);
      const data = limits.data || limits;
      this.setData({
        imageLimit: mb(data.imageMaxBytes),
        videoLimit: mb(data.videoMaxBytes),
        termsPromo: data.termsPromo || this.data.termsPromo,
        termsCommercial: data.termsCommercial || this.data.termsCommercial,
      });
    } catch (error) {
      if (error && error.code !== 'UNAUTHENTICATED')
        this.setData({ message: error.message || '暂时无法读取上传限制' });
    }
  },
  choose() {
    if (this.data.busy) return;
    wx.chooseMedia({
      count: 9,
      mediaType: ['image', 'video'],
      sourceType: ['album', 'camera'],
      sizeType: ['original'],
      success: (res) => {
        const added = (res.tempFiles || []).map((file) => ({
          clientAssetId: uuid(),
          path: file.tempFilePath,
          name: (file.tempFilePath || '素材').split('/').pop(),
          size: file.size,
          kind: file.fileType === 'video' ? 'video' : 'image',
          durationMs: Number.isFinite(file.duration) ? Math.round(file.duration * 1000) : null,
          progress: 0,
          assetId: '',
          received: [],
        }));
        this.setData({ files: this.data.files.concat(added).slice(0, 20), message: '' });
      },
    });
  },
  remove(e) {
    if (this.data.busy) return;
    this.setData({
      files: this.data.files.filter((file) => file.clientAssetId !== e.currentTarget.dataset.id),
    });
  },
  setName(e) {
    this.setData({ displayName: e.detail.value });
  },
  setNote(e) {
    this.setData({ note: e.detail.value });
  },
  setHighlights(e) {
    this.setData({ highlights: e.detail.value });
  },
  setBrand(e) {
    this.setData({ brand: e.detail.value });
  },
  setCategory(e) {
    this.setData({ categoryIndex: Number(e.detail.value) || 0 });
  },
  togglePromo() {
    this.setData({ promoConsent: !this.data.promoConsent });
  },
  toggleCommercial() {
    this.setData({
      commercialConsent: !this.data.commercialConsent,
      brand: this.data.commercialConsent ? '' : this.data.brand,
    });
  },
  toggleMinor() {
    this.setData({ minorDepicted: !this.data.minorDepicted });
  },
  togglePeople() {
    this.setData({ identifiablePeople: !this.data.identifiablePeople });
  },
  back() {
    wx.navigateBack({ delta: 1 });
  },
  async submit() {
    if (this.data.busy) return;
    if (!/^[A-Za-z0-9_-]{43}$/.test(this.data.eventId)) {
      this.setData({ message: '请先选择赛事。' });
      return;
    }
    if (this.data.choosing && !/^[A-Za-z0-9_-]{43}$/.test(this.data.matchId)) {
      this.setData({ message: '请先选择比赛。' });
      return;
    }
    const client = api.getClient();
    if (!client.hasSession()) {
      ui.login(
        '/pages/fan-upload/index?event=' +
          this.data.eventId +
          (this.data.matchId ? '&match=' + this.data.matchId : ''),
      );
      return;
    }
    const name = (this.data.displayName || '').trim();
    if (!name) {
      this.setData({ message: '请填写投稿署名' });
      return;
    }
    if (this.data.commercialConsent && !(this.data.brand || '').trim()) {
      this.setData({ message: '选择商业广告授权时请填写品牌' });
      return;
    }
    if (this.data.commercialConsent && !this.channelList().length) {
      this.setData({ message: '选择商业广告授权时请填写发布渠道' });
      return;
    }
    this.setData({ busy: true, message: '' });
    try {
      for (let index = 0; index < this.data.files.length; index++) {
        await this.sendFile(index);
      }
      this.setData({ busy: false, message: '已提交，主办方审核通过后才会入库' });
      ui.open('fan-submissions');
    } catch (error) {
      this.setData({
        busy: false,
        message: (error && error.message) || '上传未完成，已成功的分段不会重传',
      });
    }
  },
  setChannels(event) {
    this.setData({ channels: event.detail.value });
  },
  channelList() {
    return (this.data.channels || '')
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean);
  },
  highlights() {
    return (this.data.highlights || '')
      .split(/[,，\s]+/)
      .filter(Boolean)
      .slice(0, 20)
      .map((item) => Math.round(Number(item) * 1000))
      .filter((item) => Number.isInteger(item) && item >= 0 && item <= 86400000);
  },
  async sendFile(index) {
    const file = this.data.files[index];
    const client = api.getClient();
    const created = await client.request('/v1/fan-media/assets', 'POST', {
      clientBatchId: this.batchId,
      clientAssetId: file.clientAssetId,
      publicEventId: this.data.eventId,
      publicMatchId: this.data.matchId || null,
      displayName: this.data.displayName.trim(),
      note: this.data.note.trim(),
      filename: file.name,
      kind: file.kind,
      category: CATEGORIES[this.data.categoryIndex] || 'other',
      byteLength: file.size,
      durationMs: file.kind === 'video' ? file.durationMs : null,
      highlights: this.highlights(),
      caption: this.data.note.trim(),
      creditName: this.data.displayName.trim(),
      promoConsent: this.data.promoConsent,
      commercialConsent: this.data.commercialConsent,
      brand: this.data.commercialConsent ? this.data.brand.trim() : '',
      channels: this.data.commercialConsent ? this.channelList() : [],
      minorDepicted: this.data.minorDepicted,
      identifiablePeople: this.data.identifiablePeople,
    });
    const data = created.data || created;
    const files = this.data.files.slice();
    files[index] = {
      ...file,
      assetId: data.id,
      received: data.receivedParts || file.received,
    };
    this.setData({ files });
    const partCount = data.partCount;
    for (let part = 1; part <= partCount; part++) {
      if (files[index].received.includes(part)) continue;
      const length = part < partCount ? PART : file.size - (partCount - 1) * PART;
      const bytes = await readSlice(file.path, (part - 1) * PART, length);
      const digest = sha256(bytes);
      await client.uploadOctet(
        '/v1/fan-media/assets/' + data.id + '/parts/' + part,
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        digest,
      );
      files[index].received = files[index].received.concat(part);
      files[index].progress = Math.round((files[index].received.length / partCount) * 100);
      this.setData({
        files,
        overall: Math.round(
          ((index + files[index].received.length / partCount) / this.data.files.length) * 100,
        ),
      });
    }
    await client.request('/v1/fan-media/assets/' + data.id + '/complete', 'POST', {});
  },
});
