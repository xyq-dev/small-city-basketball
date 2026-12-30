import type { EventRecord } from '../domain/types';
import type { ApiClient } from '../api/client';

export interface Desk {
  event: EventRecord;
  organizer: { region?: string } | null;
  courts: { name: string }[];
  published: boolean;
  revisionId: string | null;
  scheduleNotice: { publicEventId: string } | null;
}
interface Game {
  officialOrder: number;
  date: string;
  time: string;
  court: string;
}
export interface GroupGame extends Game {
  group: string;
  home: string;
  away: string;
}
export interface Slot extends Game {
  slotCode: string;
  homeGroupKey: string;
  homeGroupRank: number;
  awayGroupKey: string;
  awayGroupRank: number;
}
export type Match = GroupGame | Slot;
export interface Parsed {
  method: 'AI' | 'RULES';
  sheetName: string;
  corrections: { officialOrder: number; from: string; to: string }[];
  rows: GroupGame[];
  slots: Slot[];
}
export interface Draft extends Parsed {
  filename: string;
  city: string;
}
export type ImportHistory = Map<
  string,
  { at: number; version: number; draft: Draft; saved: boolean }[]
>;
export interface Preview {
  hash: string;
  newTeamCount: number;
  reusedTeamCount: number;
  conflicts: { message: string }[];
  shortGapWarnings: {
    officialOrder: number;
    nextOfficialOrder: number;
    gapMinutes: number;
    message: string;
    requiresConfirmation: boolean;
  }[];
}
interface Publication {
  publicEventId: string;
  matchCount: number;
  slotCount: number;
}

export function service(client: ApiClient, orgId: string, eventId: string) {
  const base =
    '/v1/orgs/' +
    encodeURIComponent(orgId) +
    '/events/' +
    encodeURIComponent(eventId) +
    '/organizer';
  const send = async <T>(action: string, body: unknown) =>
    (
      await client.request<T>(base + '/steward/' + action, {
        method: 'POST',
        body: JSON.stringify(body),
      })
    ).data;
  function plan(draft: Draft, version: number) {
    return {
      expectedEventVersion: version,
      city: draft.city.trim(),
      rows: draft.rows,
      slots: draft.slots,
      durationMinutes: 90,
    };
  }
  return {
    async desk() {
      const { data } = await client.request<Desk>(base);
      if (data?.event?.id !== eventId || !Array.isArray(data.courts))
        throw new Error('赛事不匹配，请返回赛事中心重新选择');
      return data;
    },
    async parse(file: File) {
      if (!/\.(xlsx|csv)$/i.test(file.name) || !file.size || file.size > 524288)
        throw new Error('请选择不超过 512 KB 的 .xlsx 或 .csv 赛程表');
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('读取文件失败，请重新选择'));
        reader.readAsDataURL(file);
      });
      const data = await send<Parsed>('parse', { filename: file.name, base64 });
      if (
        !Array.isArray(data?.rows) ||
        !Array.isArray(data.slots) ||
        !Array.isArray(data.corrections) ||
        !data.rows.length
      )
        throw new Error('未获取完整的识别结果，请核对模板');
      return data;
    },
    async preview(draft: Draft, version: number) {
      const result = await send<Preview>('preview', plan(draft, version));
      if (
        !result?.hash ||
        !Array.isArray(result.conflicts) ||
        !Array.isArray(result.shortGapWarnings) ||
        !Number.isInteger(result.newTeamCount) ||
        !Number.isInteger(result.reusedTeamCount)
      )
        throw new Error('核对信息不完整，请重新检查');
      return result;
    },
    async publish(draft: Draft, version: number, preview: Preview, confirmed: boolean) {
      const result = await send<Publication>('publish', {
        ...plan(draft, version),
        hash: preview.hash,
        confirmPublic: true,
        shortGapConfirmed: confirmed,
        ...(confirmed
          ? { shortGapReason: '主办方已核对并保留原定时间，前场超时后场顺延，不同时开赛' }
          : {}),
      });
      if (
        !result?.publicEventId ||
        result.matchCount !== draft.rows.length ||
        result.slotCount !== draft.slots.length
      )
        throw new Error('发布回执不完整，请先重新读取公告状态');
      return result.publicEventId;
    },
  };
}

export function games(draft: Draft): Match[] {
  return [...draft.rows, ...draft.slots].sort((a, b) => a.officialOrder - b.officialOrder);
}
export const sides = (m: Match) =>
  'home' in m
    ? [m.home, m.away]
    : [
        m.homeGroupKey + '组第' + m.homeGroupRank + '名',
        m.awayGroupKey + '组第' + m.awayGroupRank + '名',
      ];
export function shortDate(d: string) {
  const [, month, day] = d.split('-');
  return month && day ? Number(month) + '月' + Number(day) + '日' : d;
}

// A UTF-8 Excel-readable example. Never place uploaded content or untrusted names in CSV formulas.
export function template(start: string) {
  const list = ['场次,日期,时间,组别,主队,客队,场地'];
  function add(group: string, home: string, away: string) {
    const n = list.length;
    const date = new Date(start + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + Math.floor((n - 1) / 2));
    list.push(
      [n, date.toISOString().slice(0, 10), n % 2 ? '19:00' : '20:30', group, home, away, ''].join(
        ',',
      ),
    );
  }
  for (const pair of ['12', '34', '13', '24', '14', '23'])
    for (const group of 'ABCDEFGH')
      add(group, '示例' + group + pair[0] + '队', '示例' + group + pair[1] + '队');
  ['AC', 'BD', 'EG', 'FH', 'CA', 'DB', 'GE', 'HF'].forEach((pair, i) =>
    add('P0' + (i + 1), pair[0] + '2', pair[1] + '3'),
  );
  return 'data:text/csv;charset=utf-8,' + encodeURIComponent('\ufeff' + list.join('\r\n'));
}
