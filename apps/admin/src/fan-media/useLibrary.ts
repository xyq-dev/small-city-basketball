import { useEffect, useState } from 'react';
import type { ApiClient } from '../api/client';
import type { Asset, Info, Intake, Library, Workbench } from './workbench';
import { canPreview } from './workbench';
import { probeVideo } from './video-info';

const empty: Workbench = { events: [], packs: [], downloads: [] };
export function useLibrary(client: ApiClient, root: string) {
  const [library, setLibrary] = useState<Library>({ items: [], role: 'event', nextCursor: null });
  const [initialLibrary, gotLibrary] = useState(false);
  const [initialMeta, gotMeta] = useState(false);
  const [meta, setMeta] = useState<Workbench>(empty);
  const [intake, setIntake] = useState<Intake | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, refresh] = useState(0);
  const [metaRevision, update] = useState(0);
  const [sideError, showSideError] = useState('');
  const [limit, setLimit] = useState(400);
  useEffect(() => {
    const ctl = new AbortController();
    setLoading(true);
    setError('');
    (async () => {
      const items: Asset[] = [];
      const seen = new Set<string>();
      let cursor: string | null = null;
      const cursors = new Set<string>();
      do {
        const res: { data: Library } = await client.request<Library>(
          root + '/library' + (cursor ? '?before=' + cursor : ''),
          { signal: ctl.signal },
        );
        if (ctl.signal.aborted) return;
        for (const item of res.data.items)
          if (!seen.has(item.id)) {
            items.push(item);
            seen.add(item.id);
          }
        if (res.data.nextCursor && cursors.has(res.data.nextCursor))
          throw new Error('分页异常，请刷新');
        cursor = res.data.nextCursor;
        if (cursor) cursors.add(cursor);
        if (!cursor || items.length >= limit) setLibrary({ ...res.data, items });
      } while (cursor && items.length < limit);
    })()
      .catch((e) => {
        if (!ctl.signal.aborted) {
          setLibrary({ items: [], role: 'event', nextCursor: null });
          setError(e.message || '素材加载失败');
        }
      })
      .finally(() => {
        if (!ctl.signal.aborted) {
          setLoading(false);
          gotLibrary(true);
        }
      });
    return () => ctl.abort();
  }, [client, root, revision, limit]);
  useEffect(() => {
    const ctl = new AbortController();
    showSideError('');
    client
      .request<Workbench>(root + '/workbench', { signal: ctl.signal })
      .then((r) => {
        if (!ctl.signal.aborted) setMeta(r.data);
      })
      .catch(() => {
        if (!ctl.signal.aborted) {
          setMeta(empty);
          showSideError('剪辑包与下载记录暂时无法加载，请刷新重试');
        }
      })
      .finally(() => {
        if (!ctl.signal.aborted) gotMeta(true);
      });
    client
      .request<Intake>(root + '/intake', { signal: ctl.signal })
      .then((r) => {
        if (!ctl.signal.aborted) setIntake(r.data);
      })
      .catch(() => {
        if (!ctl.signal.aborted) setIntake(null);
      });
    return () => ctl.abort();
  }, [client, root, revision, metaRevision]);
  return {
    ready: initialLibrary && initialMeta,
    library,
    meta,
    intake,
    loading,
    error,
    sideError,
    reload: () => refresh((v) => v + 1),
    reloadMeta: () => update((v) => v + 1),
    more: () => setLimit((v) => v + 400),
  };
}

// Probe only a page of thumbnails unless a technical filter actually requires a wider scan.
export function useVideoInfo(root: string, items: Asset[], priority: string, revision: Asset[]) {
  const [info, setInfo] = useState<Record<string, Info>>({});
  const [probing, setProbing] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    const queue = items.filter((a) => a.kind === 'video' && canPreview(a) && !(a.id in info));
    if (priority) queue.sort((a, b) => Number(b.id === priority) - Number(a.id === priority));
    setProbing(!!queue.length);
    async function worker() {
      while (!ctl.signal.aborted && queue.length) {
        const item = queue.shift()!;
        const data = await probeVideo(
          root + '/items/' + item.id + '/preview',
          item.byteLength,
          ctl.signal,
        ).catch(() => ({}));
        if (!ctl.signal.aborted && Object.keys(data).length)
          setInfo((prev) => ({ ...prev, [item.id]: data }));
      }
    }
    void Promise.all([worker(), worker()]).then(() => {
      if (!ctl.signal.aborted) setProbing(false);
    });
    return () => ctl.abort();
  }, [root, items, priority, revision]);
  return { info, probing };
}
