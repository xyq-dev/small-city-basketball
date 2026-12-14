import { useEffect, useState } from 'react';
export type Region = { regionId: string; catalogVersion: string; label: string };
export type Row = { id: string; title: string; tag: string; body: string; url?: string };
type Dict = Record<string, unknown>;
const invalid = (): never => {
  throw Error('资料格式异常，请重新读取。');
};
function dict(x: unknown): Dict {
  return x && typeof x === 'object' && !Array.isArray(x) ? (x as Dict) : invalid();
}
const list = (x: unknown) => (Array.isArray(x) ? x.map(dict) : invalid());
function str(x: unknown) {
  return typeof x === 'string' && x.trim() ? x : invalid();
}
function id(x: unknown) {
  return /^[a-z0-9_-]{1,128}$/i.test(str(x)) ? str(x) : invalid();
}
const join = (...a: unknown[]) => a.filter((x) => typeof x === 'string' && x).join(' · ');
export const kinds: Record<string, string> = {
  COURT: '球场',
  REFEREE: '裁判',
  SCORER: '记分员',
  RECORDER: '技术记录',
  STREAMER: '直播',
  PHOTOGRAPHER: '摄影',
  MEDIC: '医务',
};
export const phases: Record<string, string> = {
  LIVE: '进行中',
  UPCOMING: '即将开始',
  HISTORY: '历史赛事',
};
export function useRead<T>(
  key: string,
  loader: (signal: AbortSignal, renew: () => void) => Promise<T>,
) {
  const [revision, setRev] = useState(0),
    stamp = JSON.stringify([key, revision]);
  const [v, set] = useState<{ stamp: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!key) return;
    const ac = new AbortController();
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const renew = () => {
      if (!live) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (live) {
          live = false;
          ac.abort();
          set({ stamp, error: '读取超时，请重试。' });
        }
      }, 12000);
    };
    renew();
    loader(ac.signal, renew)
      .then(
        (data) => {
          if (live) set({ stamp, data });
        },
        (e) => {
          if (live)
            set({
              stamp,
              error: e instanceof ReadError ? e.message : '暂时无法读取，请稍后重试。',
            });
        },
      )
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      ac.abort();
    };
  }, [stamp]);
  return { ...(v?.stamp === stamp ? v : {}), reload: () => setRev((x) => x + 1) };
}
class ReadError extends Error {}
async function read(path: string, signal: AbortSignal, body?: Dict, privateRead = false) {
  const r = await fetch('/v1/' + path, {
    signal,
    credentials: privateRead ? 'same-origin' : 'omit',
    cache: 'no-store',
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!r.ok)
    throw new ReadError(
      r.status === 401
        ? '登录已过期，请返回我的重新登录。'
        : r.status === 403
          ? '当前账号无权查看。'
          : r.status === 410
            ? '该内容已停止公开。'
            : r.status === 422
              ? '筛选条件不可用，请调整或重选地区。'
              : r.status === 429
                ? '读取过于频繁，请稍后重试。'
                : '暂时无法读取，请稍后重试。',
    );
  return dict(await r.json());
}
export async function regions(s: AbortSignal) {
  const d = dict((await read('public/regions', s)).data),
    catalogVersion = str(d.catalogVersion);
  const records = list(d.regions),
    byId = new Map(records.map((x) => [x.id, x]));
  return records.map((x) => {
    let p = x;
    const names = [str(p.name)];
    for (let i = 0; p.parentId && i < 2; i++) {
      p = byId.get(p.parentId) ?? invalid();
      names.unshift(str(p.name));
    }
    return { regionId: id(x.id), catalogVersion, label: names.join(' / ') };
  });
}
export type Query = {
  type: 'event' | 'local' | 'search' | 'team';
  region?: Region;
  stage?: string;
  kind?: string;
  term?: string;
  org?: string;
};
export async function page(q: Query, cursor: string, s: AbortSignal) {
  const base = {
    limit: '20',
    ...(cursor ? { cursor } : {}),
    ...(q.region ? { regionId: q.region.regionId, catalogVersion: q.region.catalogVersion } : {}),
  };
  const params = new URLSearchParams(base);
  let data: unknown, next: unknown, convert: (d: Dict) => Row;
  if (q.type === 'event') {
    params.set('status', q.stage || 'LIVE');
    const res = await read('public/directory?' + params, s);
    data = res.data;
    next = dict(res.meta).nextCursor;
    convert = (d) => ({
      id: id(d.publicEventId),
      title: str(d.name),
      tag: join(phases[q.stage || 'LIVE'], d.startDate),
      body: join(d.displayCity, d.venueName) || '场地待定',
      url: '/watch/' + id(d.publicEventId),
    });
  } else if (q.type === 'local') {
    const d = dict(
      (
        await read('public/local-search', s, {
          ...base,
          limit: 20,
          ...(q.kind ? { kind: q.kind } : {}),
        })
      ).data,
    );
    data = d.items;
    next = d.nextCursor;
    convert = (x) => ({
      id: id(x.id),
      title: str(x.title),
      tag: kinds[str(x.kind)] || '同城服务',
      body: join(x.address),
      url: '/m/local/' + id(x.id),
    });
  } else if (q.type === 'search') {
    params.set('kind', q.kind || 'ALL');
    params.set('q', q.term || '');
    const d = dict((await read('public/search?' + params, s)).data);
    data = d.items;
    next = d.nextCursor;
    convert = (x) => ({
      id: id(x.publicKey),
      title: str(x.displayName),
      tag: x.kind === 'EVENT' ? '赛事' : x.kind === 'TEAM' ? '球队' : '球员',
      body: join(x.city),
      url: (x.kind === 'EVENT' ? '/watch/' : '/m/archive/') + id(x.publicKey),
    });
  } else {
    const d = await read('orgs/' + id(q.org) + '/teams?' + params, s, undefined, true);
    data = d.data;
    next = dict(d.meta).nextCursor;
    convert = (x) =>
      x.orgId === q.org
        ? {
            id: id(x.id),
            title: str(x.name),
            tag: '机构球队',
            body:
              list(x.members)
                .map((m) => str(m.name))
                .join('、') || '暂无成员',
          }
        : invalid();
  }
  if (next != null && (typeof next !== 'string' || !next || next === cursor)) invalid();
  return { rows: list(data).map(convert), next: typeof next === 'string' ? next : '' };
}
export async function details(type: string, key: string, s: AbortSignal) {
  const d = dict(
    (await read('public/' + (type === 'local' ? 'local-listings/' : 'archives/') + id(key), s))
      .data,
  );
  if (type === 'local') {
    const x = dict(d.listing);
    if (x.id !== key) invalid();
    const fmt = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return {
      title: str(x.title),
      body: join(x.address, x.description),
      note: join(d.terms),
      heading: '公开时段 · 北京时间',
      lines: list(d.slots).map(
        (a) =>
          fmt.format(new Date(str(a.startsAt))) +
          ' – ' +
          fmt.format(new Date(str(a.endsAt))) +
          ' · ' +
          (a.available === true ? '可预约' : '不可预约'),
      ),
    };
  }
  if (d.publicKey !== key) invalid();
  return {
    title: str(d.displayName),
    body: d.kind === 'PLAYER' ? '球员档案' : d.kind === 'TEAM' ? '球队档案' : '',
    note: '仅展示已公开的统计。',
    heading: '公开记录',
    lines: [
      ['授权来源', d.authorizedSourceCount],
      ['已确认比赛', d.confirmedMatchCount],
      ['记录得分', d.recordedMatchCount ? d.points : null],
    ].map(([k, v]) => k + ' · ' + (typeof v === 'number' ? v : '未统计')),
  };
}

export async function readPages(
  query: Query,
  cursor: string,
  limit: number,
  signal: AbortSignal,
  renew: () => void,
) {
  const seen = new Set<string>();
  let next = cursor,
    count = 0;
  const rows: Row[] = [];
  do {
    if (signal.aborted || seen.has(next)) throw new Error('读取已停止');
    seen.add(next);
    renew();
    const result = await page(query, next, signal);
    rows.push(...result.rows);
    next = result.next;
    count++;
  } while (count < limit && next);
  return { rows, next, count };
}
