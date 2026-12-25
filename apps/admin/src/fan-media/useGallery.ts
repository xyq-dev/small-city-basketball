import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ArchiveAsset, ArchivePage, ArchiveQuery, archiveApi } from './archive-api';

type Api = ReturnType<typeof archiveApi>;
const step = 24;
const changed = '素材范围已变化，已清空选择并重新加载，请重选。';
class RangeChanged extends Error {}

// The server's days summary precedes team, contributor and text filtering. Never
// use its counts to decide which originals to download or move to the trash.
export async function readDay(api: Api, query: ArchiveQuery, day: string, signal: AbortSignal) {
  const assets = new Map<string, ArchiveAsset>();
  let total: number | undefined;
  do {
    const batch = await api.list({ ...query, day, offset: assets.size, limit: 100 }, signal);
    signal.throwIfAborted();
    total ??= batch.total;
    if (batch.total !== total || !batch.items.length || batch.day !== day)
      throw new RangeChanged(changed);
    for (const row of batch.items) {
      if (row.day !== day || assets.has(row.id)) throw new RangeChanged(changed);
      assets.set(row.id, row);
    }
  } while (assets.size < total);
  if (assets.size !== total) throw new RangeChanged(changed);
  return [...assets.values()];
}

export function useGallery(
  api: Api,
  revision: number,
  onExpired: () => void,
  notice: (message: string) => void,
) {
  const [query, setQuery] = useState<ArchiveQuery>({});
  const [search, setSearch] = useState('');
  const [data, publish] = useState<ArchivePage>();
  const [loading, busy] = useState(true);
  const [error, fail] = useState('');
  const [selected, select] = useState<ArchiveAsset[]>([]);
  const [complete, mark] = useState(new Set<string>());
  const [reading, setReading] = useState('');
  const active = useRef<AbortController | null>(null);

  function cancelRead() {
    active.current?.abort();
    active.current = null;
    setReading('');
  }
  function clear() {
    cancelRead();
    select([]);
    mark(new Set());
  }
  function change(next: ArchiveQuery) {
    clear();
    setQuery(next);
    setSearch(next.q ?? '');
  }
  function filter(patch: ArchiveQuery) {
    change({ ...query, q: search.trim() || undefined, ...patch });
  }
  const typing = search.trim() !== (query.q ?? '');
  useEffect(() => {
    if (!typing) return;
    const timer = setTimeout(() => filter({}), 240);
    return () => clearTimeout(timer);
  }, [search, query, typing]);

  function failed(e: { message?: string; status?: number }) {
    if (e.status === 401) onExpired();
    return e.message || '读取素材失败，请重试';
  }

  useLayoutEffect(() => {
    clear();
    busy(true);
    fail('');
    const ctl = new AbortController();
    void api
      .list({ ...query, offset: 0, limit: step }, ctl.signal)
      .then((next) => {
        if (ctl.signal.aborted) return;
        publish(next);
        busy(false);
      })
      .catch((e) => {
        if (ctl.signal.aborted) return;
        fail(failed(e));
        publish(undefined);
        busy(false);
      });
    return () => {
      ctl.abort();
      active.current?.abort();
    };
  }, [api, revision, query]);

  const rows = useMemo(() => {
    const groups = new Map<string, ArchiveAsset[]>();
    if (!loading)
      for (const row of data?.items ?? []) {
        const key = row.day || '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(row);
      }
    return [...groups].sort(([a], [b]) => b.localeCompare(a));
  }, [data, loading]);

  async function read(key: string, run: (signal: AbortSignal) => Promise<void>) {
    if (loading || reading || typing) return;
    const ctl = new AbortController();
    active.current = ctl;
    setReading(key);
    try {
      await run(ctl.signal);
    } catch (e) {
      if (!ctl.signal.aborted) {
        if (e instanceof RangeChanged) {
          select([]);
          mark(new Set());
          setQuery({ ...query });
        }
        notice(failed(e as Error));
      }
    } finally {
      if (!ctl.signal.aborted) setReading('');
    }
  }
  function more() {
    if (!data) return;
    return read('more', async (signal) => {
      const offset = data.items.length;
      const next = await api.list({ ...query, offset, limit: step }, signal);
      signal.throwIfAborted();
      const items = [...data.items, ...next.items];
      if (
        !next.items.length ||
        next.total !== data.total ||
        items.length > next.total ||
        next.items.some((a) => complete.has(a.day ?? '') && !ids.has(a.id)) ||
        new Set(items.map((a) => a.id)).size !== items.length
      )
        throw new RangeChanged(changed);
      publish({ ...next, items });
    });
  }

  const ids = new Set(selected.map((a) => a.id));
  function toggle(a: ArchiveAsset) {
    if (ids.has(a.id)) {
      select(selected.filter((item) => item.id !== a.id));
      const dates = new Set(complete);
      dates.delete(a.day ?? '');
      mark(dates);
    } else select([...selected, a]);
  }
  function all(day: string, items: ArchiveAsset[]) {
    return (
      (complete.has(day) || data?.items.length === data?.total) && items.every((a) => ids.has(a.id))
    );
  }
  function toggleDay(day: string, items: ArchiveAsset[]) {
    if (!data || !day) return;
    const other = selected.filter((a) => a.day !== day);
    const dates = new Set(complete);
    if (all(day, items)) {
      select(other);
      dates.delete(day);
      mark(dates);
      return;
    }
    return read(day, async (signal) => {
      const batch =
        data.items.length === data.total ? items : await readDay(api, query, day, signal);
      signal.throwIfAborted();
      const found = new Set(batch.map((a) => a.id));
      if (items.some((a) => !found.has(a.id)) || other.some((a) => found.has(a.id)))
        throw new RangeChanged(changed);
      dates.add(day);
      mark(dates);
      select([...other, ...batch]);
    });
  }
  return {
    query,
    change,
    filter,
    search,
    setSearch: (text: string) => {
      clear();
      setSearch(text);
    },
    data,
    rows,
    selected,
    ids,
    clear,
    toggle,
    all,
    toggleDay,
    more,
    error,
    loading,
    reading,
    disabled: loading || typing || !!reading,
  };
}
