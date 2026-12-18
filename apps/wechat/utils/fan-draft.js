const ui = require('./ui');

const emptyDetails = () => ({ who: '', what: '', seconds: '' });
const emptyBatch = () => ({ author: '', place: '', date: '', time: '' });
const emptyGrant = () => ({ promo: false, commercial: false, brand: '', channels: '' });
const mb = (size) => (size / 1048576).toFixed(1) + ' MB';
const stamp = (batch) => (batch.date || batch.time ? ui.chinaStamp(batch.date, batch.time) : null);
const caption = (row) => [row.who.trim(), row.what.trim()].filter(Boolean).join(' · ');

function duration(ms) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

// WeChat chat files can have an opaque temporary path. Keep the actual path for
// reading, but never send the chat filename or conversation metadata to the API.
function chatFile(row) {
  const path = typeof row?.path === 'string' ? row.path : '';
  const suffix = (value) => /\.([^.\\/]+)$/.exec(value || '')?.[1].toLowerCase();
  const pathExt = suffix(path);
  const namedExt = suffix(row?.name);
  const ext = pathExt && pathExt !== 'tmp' ? pathExt : namedExt;
  const kind = /^(mp4|mov)$/.test(ext) ? 'video' : 'image';
  const same = (a, b) => a === b || (a === 'jpg' && b === 'jpeg') || (a === 'jpeg' && b === 'jpg');
  const valid =
    path &&
    /^(jpe?g|png|mp4|mov)$/.test(ext) &&
    (!namedExt || same(namedExt, ext)) &&
    (row.type === kind || row.type === 'file');
  return {
    tempFilePath: path,
    fileType: valid ? kind : '',
    chatExtension: valid ? ext : '',
    size: row?.size,
  };
}

function selectedFile(raw, limits, id) {
  const path = raw.tempFilePath || '';
  const kind = raw.fileType;
  const video = kind === 'video';
  const name = raw.chatExtension
    ? 'media-' + id.slice(0, 8) + '.' + raw.chatExtension
    : path.split('/').pop().trim();
  if (
    (!video && kind !== 'image') ||
    !name ||
    !(video ? /\.(mp4|mov)$/i : /\.(jpe?g|png)$/i).test(name)
  ) {
    throw new Error('请选择 JPG、PNG 照片或 MP4、MOV 视频');
  }
  const size = raw.size;
  const max = video ? limits.videoMaxBytes : limits.imageMaxBytes;
  if (!Number.isSafeInteger(size) || size < 32) throw new Error('文件大小无效');
  if (size > max) throw new Error('超过 ' + mb(max));
  const durationMs =
    video && Number.isFinite(raw.duration) ? Math.round(raw.duration * 1000) : null;
  if (durationMs !== null && (durationMs < 0 || durationMs > 86400000))
    throw new Error('视频时长无效');
  return {
    clientAssetId: id,
    kind,
    path,
    name: Array.from(name).slice(-120).join(''),
    size,
    thumb: video ? raw.thumbTempFilePath || '' : path,
    sizeLabel: mb(size),
    durationMs,
    durationLabel: durationMs ? duration(durationMs) : '视频',
    state: 'queued',
    progress: 0,
    error: '',
    needReselect: false,
    details: emptyDetails(),
  };
}

function highlights(file, row) {
  if (file.kind !== 'video' || !row.seconds.trim()) return [];
  const values = row.seconds.trim().split(/[,，\s]+/);
  if (values.length > 20) throw new Error('精彩时间最多填 20 个');
  return values.map((value) => {
    const ms = Math.round(Number(value) * 1000);
    if (
      !/^\d+(?:\.\d{1,3})?$/.test(value) ||
      ms > 86400000 ||
      (file.durationMs && ms > file.durationMs)
    )
      throw new Error('请填写片长以内的秒数，例如 6，12');
    return ms;
  });
}

function summary(batch, files) {
  const shot = files.find((f) => f.details && (caption(f.details) || f.details.seconds.trim()));
  const detail = shot && (caption(shot.details) || '已标记精彩时间');
  return [batch.place.trim(), detail, batch.author.trim(), batch.date, batch.time]
    .filter(Boolean)
    .join(' · ');
}

function validateInfo(batch, files) {
  if (!!batch.date !== !!batch.time) throw new Error('请同时选择日期和时间，或清空拍摄时间');
  stamp(batch);
  if (Array.from(batch.author.trim()).length > 40 || Array.from(batch.place.trim()).length > 200)
    throw new Error('署名最多 40 字，地点最多 200 字');
  files.forEach((file, index) => {
    try {
      if (Array.from(caption(file.details)).length > 200)
        throw new Error('人物与说明合计不能超过 200 字（含分隔符）');
      highlights(file, file.details);
    } catch (error) {
      throw Object.assign(new Error('第 ' + (index + 1) + ' 份：' + error.message), { index });
    }
  });
}

function channels(grant) {
  if (!grant.commercial) return [];
  const values = grant.channels
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!grant.brand.trim() || Array.from(grant.brand.trim()).length > 40)
    throw new Error('请填写广告品牌，最多 40 字');
  if (!values.length || values.length > 8 || values.some((v) => Array.from(v).length > 40))
    throw new Error('请填写 1 至 8 个发布渠道，每个最多 40 字');
  return values;
}

function payload(data, file, batchId) {
  const { batch, consent } = data;
  const displayName = batch.author.trim() || '现场球迷';
  const row = file.details || emptyDetails();
  return {
    clientBatchId: batchId,
    clientAssetId: file.clientAssetId,
    publicEventId: data.direct ? null : data.eventId,
    publicMatchId: data.direct ? null : data.matchId || null,
    displayName,
    creditName: displayName,
    note: batch.place.trim(),
    capturedAt: stamp(batch),
    filename: file.name,
    kind: file.kind,
    category: 'other',
    byteLength: file.size,
    durationMs: file.durationMs ?? null,
    highlights: highlights(file, row),
    caption: caption(row),
    promoConsent: consent.promo,
    commercialConsent: consent.commercial,
    ...(consent.promo ? { promoDays: data.promoDays } : {}),
    ...(consent.commercial ? { commercialDays: data.commercialDays } : {}),
    brand: consent.commercial ? consent.brand.trim() : '',
    channels: channels(consent),
  };
}
module.exports = {
  emptyBatch,
  emptyDetails,
  emptyGrant,
  chatFile,
  selectedFile,
  summary,
  validateInfo,
  channels,
  payload,
  mb,
};
