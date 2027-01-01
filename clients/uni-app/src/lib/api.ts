import {
  game,
  publicId,
  scoped,
  Unavailable,
  validateTeam,
  type Tournament,
  type Area,
  type Game,
  type Region,
  type Media,
  type Table,
} from './model';

const ORIGIN = 'https://basketball.playhubs.cn';
let origin = ORIGIN;
// #ifdef H5
if (typeof window !== 'undefined') origin = '';
// #endif
interface Envelope<T> {
  data: T;
  meta: { requestId: string; nextCursor?: string | null };
}
export type RequestPublic = <T>(path: string) => Promise<Envelope<T>>;
const request: RequestPublic = <T>(path: string) =>
  new Promise<Envelope<T>>((resolve, reject) => {
    uni.request({
      url: origin + '/v1/public/' + path,
      method: 'GET',
      timeout: 8000,
      withCredentials: false,
      header: { Accept: 'application/json' },
      success(res) {
        if ([401, 403, 404, 410].includes(res.statusCode)) return reject(new Unavailable());
        const body = res.data as unknown as Envelope<T>;
        if (
          res.statusCode !== 200 ||
          !body ||
          typeof body.meta?.requestId !== 'string' ||
          body.data == null
        )
          return reject(
            new Error(res.statusCode === 429 ? '访问频繁，请稍后重试' : '公开数据暂时无法读取'),
          );
        resolve(body);
      },
      fail() {
        reject(new Error('网络连接失败，请检查网络'));
      },
    });
  });
function cursor(value: unknown) {
  if (value == null) return '';
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,512}$/.test(value))
    throw new Error('分页标识异常');
  return value;
}
function eventPath(id: string) {
  return 'events/' + publicId(id);
}
function matchPath(id: string, mid: string) {
  return eventPath(id) + '/matches/' + publicId(mid);
}
export const regionId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export const version = /^[a-z0-9][a-z0-9-]{0,63}$/;
export function createApi(get: RequestPublic = request) {
  return {
    async regions() {
      const { data } = await get<{ catalogVersion: string; regions: Region[] }>('regions');
      if (
        !version.test(data.catalogVersion) ||
        !Array.isArray(data.regions) ||
        data.regions.length > 10000 ||
        data.regions.some((n) => !regionId.test(n.id) || typeof n.name !== 'string')
      )
        throw new Error('地区资料无效');
      return data;
    },
    async directory(group: 'LIVE' | 'UPCOMING' | 'HISTORY', area?: Area, after = '') {
      let path = 'directory?status=' + group + '&limit=20';
      if (area) {
        if (!regionId.test(area.regionId) || !version.test(area.catalogVersion))
          throw new Error('请重新选择地区');
        path += '&regionId=' + area.regionId + '&catalogVersion=' + area.catalogVersion;
      }
      if (after) path += '&cursor=' + cursor(after);
      const { data, meta } = await get<Tournament[]>(path);
      if (!Array.isArray(data)) throw new Error('目录格式异常');
      for (const item of data) {
        publicId(item.publicEventId);
        if (!item.name || typeof item.name !== 'string') throw new Error('赛事资料无效');
      }
      return { items: data, next: cursor(meta.nextCursor) };
    },
    async event(id: string) {
      const { data } = await get<Tournament>(eventPath(id));
      return scoped(data, id);
    },
    async schedule(id: string) {
      const rows: Game[] = [];
      const seen = new Set<string>(),
        ids = new Set<string>();
      let after = '';
      for (let i = 0; i < 20; i++) {
        const { data, meta } = await get<Game[]>(
          eventPath(id) + '/schedule?limit=50&view=live' + (after ? '&cursor=' + after : ''),
        );
        if (!Array.isArray(data)) throw new Error('赛程格式异常');
        for (const m of data) {
          if (ids.has(m.publicMatchId)) throw new Error('赛程有变化，请刷新');
          ids.add(m.publicMatchId);
          rows.push(game(m, id));
        }
        after = cursor(meta.nextCursor);
        if (!after) return rows;
        if (seen.has(after)) throw new Error('分页重复，请刷新');
        seen.add(after);
      }
      throw new Error('赛程分页超限');
    },
    async table(event: Tournament) {
      const id = event.publicEventId;
      const suffix =
        event.format === 'GROUP_KNOCKOUT'
          ? 'groups'
          : event.format === 'SINGLE_ELIMINATION'
            ? 'knockout'
            : 'standings';
      const { data } = await get<Table>(eventPath(id) + '/' + suffix);
      scoped(data, id);
      if (data.bracket) scoped(data.bracket, id);
      for (const row of data.rows || []) validateTeam(row);
      for (const group of data.groups || []) group.rows.forEach(validateTeam);
      for (const round of data.rounds ?? data.bracket?.rounds ?? []) {
        for (const slot of round.slots) {
          for (const team of [slot.bye, slot.home, slot.away, slot.winner])
            if (team != null) validateTeam(team);
          if (slot.publicMatchId != null) publicId(slot.publicMatchId);
        }
      }
      for (const slot of data.playinSlots ?? []) {
        for (const team of [slot.home, slot.away, slot.winner])
          if (team != null) validateTeam(team);
        if (slot.publicMatchId != null) publicId(slot.publicMatchId);
      }
      for (const q of data.roundOf16?.qualifiedTeams ?? []) validateTeam(q.team);
      return data;
    },
    async match(id: string, mid: string) {
      const { data } = await get<Game>(matchPath(id, mid) + '?solo=1');
      return game(scoped(data, id, mid), id);
    },
    async media(id: string, mid: string) {
      const path = matchPath(id, mid) + '/media';
      const { data } = await get<{
        publicEventId: string;
        publicMatchId: string;
        media: Media[];
      }>(path);
      scoped(data, id, mid);
      return data.media
        .map((item) => {
          const file = '/v1/public/' + path + '/' + publicId(item.publicMediaId) + '/content';
          return {
            ...item,
            src: item.contentPath === file ? origin + file : '',
            externalUrl: /^https:\/\//.test(item.externalUrl || '') ? item.externalUrl : '',
          };
        })
        .filter((item) => item.src || item.externalUrl);
    },
  };
}
export const api = createApi();
