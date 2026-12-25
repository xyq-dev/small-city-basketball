import type { ApiClient } from '../api/client';
import type { Asset } from './workbench';

export type ArchiveAsset = Asset & {
  day: string | null; // YYYY-MM-DD Beijing
  basis: 'manual' | 'match' | 'capture' | 'upload' | 'unknown';
  timeSource?: 'batch' | 'file' | null;
  pending: boolean;
  duplicate: boolean;
  inUse: boolean;
  archiveEventId: string | null;
  archiveMatchId: string | null;
  archiveName: string;
  archiveNote: string;
  tags: string[];
};
export type ArchiveQuery = {
  eventId?: string;
  day?: string; // YYYY-MM-DD or 'latest' or omit for all
  matchId?: string;
  team?: string;
  contributor?: string;
  q?: string;
  tab?: 'all' | 'pending' | 'review' | 'accepted' | 'duplicate';
  kind?: 'video' | 'image';
  sort?: 'capture' | 'upload' | 'oldest';
  limit?: number;
  offset?: number;
};
export type ArchivePage = {
  globalPending?: number;
  items: ArchiveAsset[];
  total: number;
  day: string | null;
  counts: {
    all: number;
    review: number;
    pending: number;
    accepted: number;
    duplicate: number;
    trash: number;
  };
  days: { day: string; count: number; videos: number; matches: number }[];
  events: { id: string; name: string }[];
  matches: {
    id: string;
    eventId: string;
    day: string;
    home: string;
    away: string;
    startsAt: string;
  }[];
  teams: string[];
  contributors: { id: string; name: string }[];
};
export type ArchiveCommand =
  | { action: 'edit'; ids: string[]; name: string; note: string; tags: string[] }
  | { action: 'assign'; ids: string[]; day: string; eventId: string | null; matchId: string | null }
  | { action: 'unassign'; ids: string[] }
  | { action: 'trash'; ids: string[]; reason: string }
  | { action: 'restore'; ids: string[] }
  | { action: 'purge'; ids: string[]; trashedAt: string; confirm: '永久删除' };
export type TrashItem = {
  id: string;
  filename: string;
  byteLength: number;
  trashedAt: string;
  expiresAt: string;
  reason: string;
  purgeRequested: boolean;
};
export type HistoryItem = {
  id: string;
  filename: string;
  actor: string;
  action: string;
  reason: string;
  createdAt: string;
};
export function archiveApi(client: ApiClient, root: string) {
  const read = async <T>(path: string, query: object, signal?: AbortSignal) => {
    const qs = new URLSearchParams();
    for (const [key, v] of Object.entries(query))
      if (v !== undefined && v !== null && v !== '') qs.set(key, String(v));
    return (await client.request<T>(root + '/' + path + '?' + qs, { signal })).data;
  };
  return {
    list: (q: ArchiveQuery, signal?: AbortSignal) => read<ArchivePage>('archive', q, signal),
    trash: (q: { limit?: number; offset?: number }, signal?: AbortSignal) =>
      read<{ items: TrashItem[]; total: number }>('trash', q, signal),
    history: (q: { limit?: number; offset?: number }, signal?: AbortSignal) =>
      read<{ items: HistoryItem[]; total: number }>('archive/history', q, signal),
    command: async (input: ArchiveCommand) =>
      (
        await client.request<{ action: string; count: number }>(
          root + (['trash', 'restore', 'purge'].includes(input.action) ? '/trash' : '/archive'),
          { method: 'POST', body: JSON.stringify(input) },
        )
      ).data,
  };
}
