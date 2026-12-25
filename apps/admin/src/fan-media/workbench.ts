export type Purpose = 'promo' | 'commercial';
export interface Grant {
  status: string;
  brand: string;
  channels: string[];
  expiresAt: string;
}
export type Status =
  'pending_review' | 'accepted' | 'needs_changes' | 'adopted' | 'rejected' | 'withdrawn';
export const statuses: Record<Status, string> = {
  pending_review: '待审核',
  accepted: '已入库',
  needs_changes: '需修改',
  adopted: '已采用',
  rejected: '已拒绝',
  withdrawn: '已撤回',
};
export interface Asset {
  id: string;
  filename: string;
  caption: string;
  capturedAt?: string | null;
  homeTeamName?: string;
  awayTeamName?: string;
  eventName?: string;
  note?: string;
  category?: string;
  cosStored?: boolean;
  peopleClearance?: string;
  bytesReceived?: number;
  source: 'DIRECT' | 'EVENT';
  kind: 'image' | 'video';
  uploadedAt: string | null;
  contributorName: string;
  creditName: string;
  eventId: string | null;
  assignedEventId: string | null;
  width: number | null;
  height: number | null;
  contentType: string;
  durationMs: number | null;
  byteLength: number;
  status: Status;
  canReview: boolean;
  canDownloadForEditing?: boolean;
  reviewNote: string;
  promo: Grant | null;
  commercial: Grant | null;
  promoUse: { ok: boolean; reason: string };
  commercialUse: { ok: boolean; reason: string };
}
export type Info = { width?: number; height?: number; fps?: number; durationMs?: number };
export type Pack = {
  id: string;
  name: string;
  purpose: Purpose;
  brand: string;
  channels: string[];
  assetIds: string[];
};
export type Library = {
  items: Asset[];
  role: 'admin' | 'review' | 'edit' | 'event';
  nextCursor: string | null;
};
export type Workbench = {
  archiveEnabled?: boolean;
  events: { id: string; name: string; canAssign: boolean }[];
  packs: Pack[];
  downloads: { assetId: string; requestedAt: string }[];
};
export type Intake = {
  autoWhenSingleOrg: boolean;
  orgId: string | null;
  receivesHere: boolean;
  canEdit: boolean;
  activeOrganizations: number;
  orgName: string;
};
export function size(n: number) {
  if (n === 0) return '0 MB';
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB';
  return n >= 1024 ** 2
    ? (n / 1024 ** 2).toFixed(1) + ' MB'
    : Math.max(1, Math.ceil(n / 1024)) + ' KB';
}
export function clock(ms?: number | null) {
  if (!ms) return '';
  const sec = Math.floor(ms / 1000);
  return [Math.floor(sec / 60), sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
export function time(iso?: string | null) {
  if (!iso) return '—';
  return new Date(new Date(iso).getTime() + 28800000).toISOString().slice(0, 16).replace('T', ' ');
}
export function geometry(a: Asset, info?: Info) {
  const width = info?.width || a.width,
    height = info?.height || a.height;
  const short = width && height ? Math.min(width, height) : 0;
  const quality =
    short >= 2160
      ? '4K'
      : short >= 1440
        ? '2K'
        : short >= 1080
          ? '1080P'
          : short >= 720
            ? '720P'
            : short
              ? short + 'P'
              : '';
  return {
    width,
    height,
    short,
    quality,
    direction:
      width && height ? (width === height ? '方形' : width > height ? '横屏' : '竖屏') : '未知',
  };
}
export function allowed(a: Asset, p: Purpose) {
  const use = p === 'promo' ? a.promoUse : a.commercialUse;
  const grant = a[p];
  return !!(
    use?.ok &&
    grant?.status === 'active' &&
    Date.parse(grant.expiresAt) > Date.now() &&
    ['adopted', 'accepted'].includes(a.status)
  );
}
export type DownloadScope = { purpose: Purpose; brand?: string; channels?: string[] };
export function canTransfer(a: Asset, scope: DownloadScope) {
  if (!allowed(a, scope.purpose)) return false;
  if (scope.purpose === 'promo') return true;
  const grant = a.commercial!;
  return (
    (scope.brand ?? grant.brand) === grant.brand &&
    !!(scope.channels ?? grant.channels).length &&
    (scope.channels ?? grant.channels).every((channel) => grant.channels.includes(channel))
  );
}
export function blockedReason(a: Asset, scope?: DownloadScope) {
  if (scope?.purpose === 'commercial')
    return a.commercialUse?.reason || '商业授权已失效或品牌、渠道不匹配';
  return a.promoUse?.reason || '没有有效的使用授权';
}
type EditingAsset = Pick<
  Asset,
  'id' | 'filename' | 'contentType' | 'byteLength' | 'canDownloadForEditing'
> & { status: string };
export function canPreview(a: Asset) {
  return (
    a.status !== 'withdrawn' &&
    a.peopleClearance !== 'blocked' &&
    a.cosStored !== false &&
    (a.bytesReceived === undefined || a.bytesReceived === a.byteLength)
  );
}

export function canEditOriginal(a: EditingAsset) {
  return (
    a.canDownloadForEditing === true &&
    ['pending_review', 'needs_changes', 'accepted', 'adopted'].includes(a.status)
  );
}

export function editingOriginal(a: EditingAsset, root: string) {
  if (!canEditOriginal(a)) return null;
  return {
    id: a.id,
    filename: a.filename,
    byteLength: a.byteLength,
    contentType: a.contentType,
    url: root + '/items/' + a.id + '/original?purpose=internal_edit',
  };
}
export function useLabel(a: Asset, scope?: DownloadScope) {
  if (!scope && canEditOriginal(a)) return '可下载用于内部剪辑';
  if (scope && !canTransfer(a, scope)) return '仅供审核';
  if (scope?.purpose !== 'commercial' && allowed(a, 'promo')) return '可用于赛事宣传';
  if (canTransfer(a, { purpose: 'commercial' })) return '可用于商业广告';
  return '仅供审核';
}
export function original(a: Asset, root: string, pack?: DownloadScope) {
  if (!pack && canEditOriginal(a)) return editingOriginal(a, root);
  const purpose = pack?.purpose || (allowed(a, 'promo') ? 'promo' : 'commercial');
  if (!canTransfer(a, pack ?? { purpose })) return null;
  const params = new URLSearchParams({ purpose });
  if (purpose === 'commercial') {
    params.set('brand', pack?.brand || a.commercial!.brand);
    for (const ch of pack?.channels || a.commercial!.channels) params.append('channel', ch);
  }
  return {
    id: a.id,
    filename: a.filename,
    byteLength: a.byteLength,
    contentType: a.contentType,
    url: root + '/items/' + a.id + '/original?' + params,
  };
}
export function title(a: Asset) {
  return a.caption?.trim() || a.filename;
}
export const categories: Record<string, string> = {
  goal: '进球',
  drive: '突破',
  three: '三分',
  dunk: '扣篮',
  defense: '防守',
  cheer: '观众助威',
  bts: '花絮',
  team_photo: '合影',
  award: '颁奖',
  other: '其他',
};
export const initialFilters = {
  team: '',
  category: '',
  dateBasis: 'upload',
  kind: '',
  event: '',
  search: '',
  quality: 0,
  direction: '',
  fps: 0,
  source: '',
  status: '',
  use: '',
  start: '',
  end: '',
  range: 0,
  oldest: false,
};
export type Filters = typeof initialFilters;

export function matches(a: Asset, f: Filters, info?: Info, notes = '') {
  const g = geometry(a, info);
  const captured = f.dateBasis === 'capture';
  if (captured && !a.capturedAt && (f.start || f.end || f.range)) return false;
  const date = time(captured ? a.capturedAt : a.uploadedAt).slice(0, 10);
  if (f.team && f.team !== a.homeTeamName && f.team !== a.awayTeamName) return false;
  if (f.category && f.category !== a.category) return false;
  if (
    (f.kind && a.kind !== f.kind) ||
    (f.event && f.event !== (a.assignedEventId || a.eventId)) ||
    (f.source && f.source !== a.source) ||
    (f.status && a.status !== f.status)
  )
    return false;
  if (
    (f.start && date < f.start) ||
    (f.end && date > f.end) ||
    (f.range &&
      date < time(new Date(Date.now() - 86400000 * (f.range - 1)).toISOString()).slice(0, 10))
  )
    return false;
  if (
    (f.use === 'none' && (allowed(a, 'promo') || canTransfer(a, { purpose: 'commercial' }))) ||
    (f.use === 'promo' && !allowed(a, 'promo')) ||
    (f.use === 'commercial' && !allowed(a, 'commercial'))
  )
    return false;
  if (
    (f.direction && g.direction !== f.direction) ||
    g.short < f.quality ||
    (info?.fps || 0) + 0.1 < f.fps
  )
    return false;
  const q = f.search.toLocaleLowerCase().trim();
  return (
    !q ||
    [
      a.caption,
      a.filename,
      a.contributorName,
      a.creditName,
      a.id,
      a.homeTeamName,
      a.awayTeamName,
      a.note,
      a.eventName,
      a.category && categories[a.category],
      notes,
    ].some((s) => s?.toLocaleLowerCase().includes(q))
  );
}
