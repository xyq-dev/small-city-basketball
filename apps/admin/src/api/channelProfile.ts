import {
  MATCH_STATUSES,
  type MatchStatus,
  type RelayProtocol,
} from '@small-city-basketball/contracts';
import { ApiError, type ApiClient } from './client';

export interface ChannelMatch {
  id: string;
  homeTeamName: string;
  awayTeamName: string;
  startsAt: string;
  courtName: string;
  status: MatchStatus;
  score: { home: number; away: number } | null;
  pushConfigured: boolean;
}
export interface ChannelSettings {
  name: string;
  finderUserName: string;
  enabled: boolean;
}
export interface ChannelProfile extends ChannelSettings {
  eventId: string;
  version: number;
  matches: ChannelMatch[];
  templates: { key: string; label: string; protocol?: RelayProtocol }[];
}
export type ChannelChange = ChannelSettings & {
  expectedVersion: number;
  push?:
    | { matchId: string; templateKey: string; publishKey: string; protocol?: RelayProtocol }
    | { matchId: string; clear: true };
};

// Servers predating explicit protocol selection only support RTMPS.
export function sameRelayProtocol(
  a: RelayProtocol | null = 'rtmps',
  b: RelayProtocol | null = 'rtmps',
) {
  return (a === 'rtmp' || a === 'rtmps') && a === b;
}
export const relayLabel = (protocol?: RelayProtocol | null) =>
  protocol === undefined || protocol === 'rtmps'
    ? 'RTMPS'
    : protocol === 'rtmp'
      ? 'RTMP 明文'
      : '协议待核验';
export const relayWarning = 'RTMP 明文传输，网络链路可见画面、声音和密钥。请核对官方地址。';
export const validChannelId = (value: string) => /^sph[A-Za-z0-9]{5,64}$/.test(value);
export const validChannelName = (value: string) =>
  /^[\p{Script=Han}A-Za-z0-9 _·-]{1,40}$/u.test(value) && /[\p{Script=Han}A-Za-z0-9]/u.test(value);

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}
function count(n: unknown) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}
function validProfile(v: unknown, eventId: string): v is ChannelProfile {
  return (
    exact(v, ['eventId', 'version', 'name', 'finderUserName', 'enabled', 'matches', 'templates']) &&
    v.eventId === eventId &&
    count(v.version) &&
    typeof v.name === 'string' &&
    typeof v.finderUserName === 'string' &&
    typeof v.enabled === 'boolean' &&
    (v.version === 0
      ? v.name === '' && v.finderUserName === '' && !v.enabled
      : validChannelId(v.finderUserName) && validChannelName(v.name)) &&
    Array.isArray(v.templates) &&
    v.templates.every(
      (t) =>
        (exact(t, ['key', 'label']) ||
          (exact(t, ['key', 'label', 'protocol']) &&
            (t.protocol === 'rtmp' || t.protocol === 'rtmps'))) &&
        typeof t.key === 'string' &&
        !!t.key &&
        typeof t.label === 'string' &&
        !!t.label,
    ) &&
    Array.isArray(v.matches) &&
    v.matches.every(
      (m) =>
        exact(m, [
          'id',
          'homeTeamName',
          'awayTeamName',
          'startsAt',
          'courtName',
          'status',
          'score',
          'pushConfigured',
        ]) &&
        typeof m.id === 'string' &&
        !!m.id &&
        typeof m.homeTeamName === 'string' &&
        typeof m.awayTeamName === 'string' &&
        typeof m.courtName === 'string' &&
        typeof m.startsAt === 'string' &&
        Number.isFinite(Date.parse(m.startsAt)) &&
        MATCH_STATUSES.includes(m.status as MatchStatus) &&
        typeof m.pushConfigured === 'boolean' &&
        (m.score === null ||
          (exact(m.score, ['home', 'away']) && count(m.score.home) && count(m.score.away))),
    ) &&
    new Set(v.matches.map((m) => m.id)).size === v.matches.length
  );
}

export async function channelProfile(
  client: ApiClient,
  orgId: string,
  eventId: string,
  signal: AbortSignal,
  change?: ChannelChange,
) {
  const path = `/v1/orgs/${encodeURIComponent(orgId)}/events/${encodeURIComponent(eventId)}/channel-profile`;
  const { data } = await client.request<unknown>(
    path,
    change ? { method: 'POST', body: JSON.stringify(change), signal } : { signal },
  );
  if (!validProfile(data, eventId) || (change && data.version <= change.expectedVersion)) {
    throw new ApiError(200, 'INVALID_CHANNEL_PROFILE', '赛事直播资料与请求不符，请重新读取');
  }
  return data;
}
