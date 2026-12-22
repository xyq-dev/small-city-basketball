import { createHash } from 'node:crypto';
import { ApiError } from './errors.js';
import { invalid, resourceId } from './validation.js';

export const FAN_PART_BYTES = 5 * 1024 * 1024;
export const FAN_MEDIA_DEFAULTS = {
  imageMaxBytes: 10 * 1024 * 1024,
  videoMaxBytes: 500 * 1024 * 1024,
  maxFilesPerBatch: 20,
  orgQuotaBytes: 50 * 1024 * 1024 * 1024,
  retentionDays: 365,
  promoDays: 365,
  commercialDays: 90,
  termsVersion: 'fan-media-terms-2026-12',
  termsPromo: '授权主办方在期限内把素材用于本赛事的宣传、集锦和回放。',
  termsCommercial: '授权主办方在期限内把素材用于标明品牌的商业广告。不勾选不影响投稿。',
};
export const FAN_CATEGORIES = [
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
] as const;
export type FanCategory = (typeof FAN_CATEGORIES)[number];
export type FanPurpose = 'promo' | 'commercial';
const PUBLIC_ID = /^[A-Za-z0-9_-]{43}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{64}$/;

export function fanPublicId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !PUBLIC_ID.test(value))
    invalid('请选择有效赛事', { [field]: '公开链接无效' });
  return value;
}
export function fanUuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID.test(value))
    invalid('请检查提交编号', { [field]: '编号无效' });
  return value.toLowerCase();
}
export function partPlan(byteLength: number) {
  if (!Number.isInteger(byteLength) || byteLength < 32)
    invalid('文件过小或大小无效', { byteLength: '请重新选择文件' });
  const partCount = Math.ceil(byteLength / FAN_PART_BYTES);
  if (partCount > 10000) invalid('文件超过可上传的分段数量', { byteLength: '请压缩后再上传' });
  return { partSize: FAN_PART_BYTES, partCount };
}
export function expectedPartLength(byteLength: number, partNumber: number) {
  const { partCount, partSize } = partPlan(byteLength);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > partCount)
    invalid('分段序号无效', { partNumber: '请按顺序重试这一段' });
  if (partNumber < partCount) return partSize;
  return byteLength - (partCount - 1) * partSize;
}
export function sha256Hex(body: Buffer) {
  return createHash('sha256').update(body).digest('hex');
}
export const FAN_MEDIA_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
} as const;
export type FanContentType = keyof typeof FAN_MEDIA_EXTENSIONS;

export function sniffFanMedia(kind: 'image' | 'video', head: Buffer): FanContentType | null {
  if (kind === 'image') {
    if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)
      return 'image/jpeg';
    if (
      head.length >= 8 &&
      head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    )
      return 'image/png';
    return null;
  }
  if (head.length < 12 || head.subarray(4, 8).toString('ascii') !== 'ftyp') return null;
  const brand = head.subarray(8, 12).toString('ascii');
  if (brand === 'qt  ') return 'video/quicktime';
  if (['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'MSNV', 'dash'].includes(brand))
    return 'video/mp4';
  return null;
}

function objectInput(value: unknown, allowed: readonly string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('请求必须是JSON对象');
  const object = value as Record<string, unknown>;
  if (Object.keys(object).some((key) => !allowed.includes(key))) invalid('请求包含不允许的字段');
  return object;
}
function words(value: unknown, field: string, min: number, max: number) {
  if (typeof value !== 'string') invalid('请检查填写的资料', { [field]: '请输入文字' });
  const trimmed = value.trim();
  const size = Array.from(trimmed).length;
  if (size < min || size > max)
    invalid('请检查填写的资料', { [field]: `请输入 ${min}–${max} 个字` });
  return trimmed;
}
function flag(value: unknown, field: string) {
  if (typeof value !== 'boolean') invalid('请检查授权选项', { [field]: '请明确选择是否授权' });
  return value;
}
function channels(value: unknown) {
  if (value === undefined) return [] as string[];
  if (!Array.isArray(value) || value.length > 8) invalid('发布渠道过多', { channels: '最多 8 个' });
  return value.map((item, index) => words(item, `channels.${index}`, 1, 40));
}

export interface FanAssetInput {
  clientBatchId: string;
  clientAssetId: string;
  source: 'DIRECT' | 'EVENT';
  publicEventId: string | null;
  publicMatchId: string | null;
  displayName: string;
  note: string;
  capturedAt: string | null;
  filename: string;
  kind: 'image' | 'video';
  category: FanCategory;
  byteLength: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  highlights: number[];
  caption: string;
  minorDepicted: boolean;
  identifiablePeople: boolean;
  creditName: string;
  promoConsent: boolean;
  commercialConsent: boolean;
  promoDays?: number;
  commercialDays?: number;
  brand: string;
  channels: string[];
}

export function parseFanAssetInput(raw: unknown): FanAssetInput {
  const body = objectInput(raw, [
    'clientBatchId',
    'clientAssetId',
    'publicEventId',
    'publicMatchId',
    'displayName',
    'note',
    'capturedAt',
    'filename',
    'kind',
    'category',
    'byteLength',
    'width',
    'height',
    'durationMs',
    'highlights',
    'caption',
    'minorDepicted',
    'identifiablePeople',
    'creditName',
    'promoConsent',
    'commercialConsent',
    'promoDays',
    'commercialDays',
    'brand',
    'channels',
  ]);
  const kind = body.kind === 'image' || body.kind === 'video' ? body.kind : null;
  if (!kind) invalid('请选择照片或视频', { kind: '类型无效' });
  const category = body.category === undefined ? 'other' : body.category;
  if (!FAN_CATEGORIES.includes(category as FanCategory))
    invalid('请选择素材分类', { category: '分类无效' });
  if (!Number.isInteger(body.byteLength)) invalid('文件大小无效', { byteLength: '请重新选择文件' });
  const highlights = Array.isArray(body.highlights) ? body.highlights : [];
  if (
    highlights.length > 20 ||
    highlights.some((item) => !Number.isInteger(item) || item < 0 || item > 86_400_000)
  )
    invalid('精彩时间点无效', { highlights: '请填写毫秒，最多 20 个' });
  const dimension = (value: unknown, field: string) => {
    if (value === undefined || value === null) return null;
    if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 8192)
      invalid('画面尺寸无效', { [field]: '请填写 1–8192 的整数' });
    return value as number;
  };
  const days = (key: 'promoDays' | 'commercialDays') => {
    const value = body[key];
    if (value === undefined) return undefined;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 3650)
      invalid('授权期限无效', { [key]: '请重新确认授权期限' });
    return value;
  };
  const commercial = flag(body.commercialConsent ?? false, 'commercialConsent');
  const brand = commercial ? words(body.brand, 'brand', 1, 40) : '';
  const grantedChannels = commercial ? channels(body.channels) : [];
  if (commercial && grantedChannels.length < 1)
    invalid('请填写发布渠道', { channels: '商业授权至少填写 1 个渠道' });
  if (!commercial && body.brand !== undefined && body.brand !== '')
    invalid('未授权商业使用时不要填写品牌', { brand: '请留空' });
  let capturedAt: string | null = null;
  if (body.capturedAt !== undefined && body.capturedAt !== null) {
    if (typeof body.capturedAt !== 'string' || !Number.isFinite(Date.parse(body.capturedAt)))
      invalid('拍摄时间无效', { capturedAt: '请填写时间' });
    capturedAt = new Date(body.capturedAt).toISOString();
  }
  const direct =
    body.publicEventId === undefined || body.publicEventId === null || body.publicEventId === '';
  const publicEventId = direct ? null : fanPublicId(body.publicEventId, 'publicEventId');
  const publicMatchId =
    body.publicMatchId === undefined || body.publicMatchId === null
      ? null
      : fanPublicId(body.publicMatchId, 'publicMatchId');
  if (direct && publicMatchId) invalid('直接上传不用选择比赛', { publicMatchId: '请留空' });
  const displayName =
    body.displayName === undefined || body.displayName === ''
      ? '现场球迷'
      : words(body.displayName, 'displayName', 1, 40);
  return {
    clientBatchId: fanUuid(body.clientBatchId, 'clientBatchId'),
    clientAssetId: fanUuid(body.clientAssetId, 'clientAssetId'),
    source: direct ? 'DIRECT' : 'EVENT',
    publicEventId,
    publicMatchId,
    displayName,
    note: body.note === undefined ? '' : words(body.note, 'note', 0, 200),
    capturedAt,
    filename: words(body.filename, 'filename', 1, 120),
    kind,
    category: category as FanCategory,
    byteLength: body.byteLength as number,
    width: dimension(body.width, 'width'),
    height: dimension(body.height, 'height'),
    durationMs:
      body.durationMs === undefined || body.durationMs === null
        ? null
        : Number.isInteger(body.durationMs) &&
            (body.durationMs as number) >= 0 &&
            (body.durationMs as number) <= 86_400_000
          ? (body.durationMs as number)
          : invalid('视频时长无效', { durationMs: '请填写毫秒' }),
    highlights: highlights as number[],
    caption: body.caption === undefined ? '' : words(body.caption, 'caption', 0, 200),
    minorDepicted: flag(body.minorDepicted ?? false, 'minorDepicted'),
    identifiablePeople: flag(body.identifiablePeople ?? false, 'identifiablePeople'),
    creditName:
      body.creditName === undefined || body.creditName === ''
        ? displayName
        : words(body.creditName, 'creditName', 1, 40),
    promoConsent: flag(body.promoConsent ?? false, 'promoConsent'),
    commercialConsent: commercial,
    promoDays: days('promoDays'),
    commercialDays: days('commercialDays'),
    brand,
    channels: grantedChannels,
  };
}

export function orientationOf(width: number | null, height: number | null) {
  if (!width || !height) return 'unknown';
  if (width === height) return 'square';
  return width > height ? 'landscape' : 'portrait';
}

export interface ConsentFacts {
  purpose: FanPurpose;
  status: string;
  expiresAt: Date;
  brand: string;
  channels: string[];
}
export interface UseRequest {
  brand: string;
  channels: string[];
}
export interface AssetFacts {
  status: string;
  peopleClearance: string;
  minorDepicted: boolean;
  identifiablePeople: boolean;
  purgedAt: Date | null;
}
// The one-page client no longer asks contributors to certify who appears on camera.
// New commercial grants always go through the existing staff clearance flow.
export function initialPeopleClearance(
  input: Pick<FanAssetInput, 'commercialConsent' | 'minorDepicted' | 'identifiablePeople'>,
) {
  return input.commercialConsent || input.minorDepicted || input.identifiablePeople
    ? 'pending'
    : 'not_required';
}
export function consentUsable(consent: ConsentFacts | undefined, now: Date) {
  return !!consent && consent.status === 'active' && consent.expiresAt.getTime() > now.getTime();
}
export function assetUsableFor(
  asset: AssetFacts,
  consent: ConsentFacts | undefined,
  now: Date,
  request?: UseRequest,
) {
  if (asset.purgedAt) return { ok: false, reason: '原片已按保留期限清理' };
  if (!['accepted', 'adopted'].includes(asset.status)) return { ok: false, reason: '素材尚未入库' };
  if (!consentUsable(consent, now))
    return {
      ok: false,
      reason: consent?.status === 'withdrawn' ? '授权已撤回' : '没有对应授权或授权已到期',
    };
  if (
    (asset.peopleClearance === 'pending' || asset.minorDepicted || asset.identifiablePeople) &&
    asset.peopleClearance !== 'cleared' &&
    consent?.purpose === 'commercial'
  )
    return { ok: false, reason: '人物许可尚未核验，不能用于商业广告' };
  if (asset.peopleClearance === 'blocked') return { ok: false, reason: '人物许可未通过' };
  if (consent?.purpose === 'commercial') {
    const brand = request?.brand.trim() ?? '';
    if (!consent.brand || brand !== consent.brand)
      return { ok: false, reason: '商业授权品牌与本次使用不一致' };
    const allowed = new Set(consent.channels);
    const wanted = request?.channels ?? [];
    if (!wanted.length || wanted.some((channel) => !allowed.has(channel)))
      return { ok: false, reason: '发布渠道不在授权范围内' };
  }
  return { ok: true, reason: '' };
}

export function crc32(buffer: Uint8Array) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
export function zipStored(files: { name: string; data: Uint8Array }[]) {
  const locals: Uint8Array[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    if (file.name.includes('/') || file.name.includes('\\') || file.name.length > 80)
      throw new ApiError(422, 'VALIDATION_ERROR', '剪辑包文件名无效');
    const name = Buffer.from(file.name);
    const crc = crc32(file.data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(20, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, file.data);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + file.data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

export function parseFanCommand(raw: unknown, allowed: readonly string[]) {
  const body = objectInput(raw, [
    'command',
    'reason',
    'purpose',
    'name',
    'brand',
    'channels',
    'assetIds',
  ]);
  const command = body.command;
  if (typeof command !== 'string' || !allowed.includes(command))
    invalid('无法识别这个操作', { command: '请重新选择' });
  const reason = body.reason === undefined ? '' : words(body.reason, 'reason', 0, 200);
  return { command, reason, body };
}
export function routeId(value: string) {
  return resourceId(value);
}
export function assertSha(value: string) {
  if (!SHA.test(value)) invalid('分段校验无效', { sha256: '请重传这一段' });
  return value;
}
