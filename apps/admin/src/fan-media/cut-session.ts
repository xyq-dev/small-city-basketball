import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Asset } from './workbench';
import {
  identity,
  projectAsset,
  uniqueShotIndex,
  type Project,
  type Shot,
} from './selection-projects';

export type Cut = { startMs: number; endMs: number | null; positionMs: number };
type Entry = Cut & { assetId: string; target: string };
type Snapshot = { version: number; entries: Entry[] };
const limit = 200;
// An upload's duration is only an estimate. Persist the API's time domain;
// ClipControls checks each restored range against decoded metadata before use.
export function validCut(d: Cut) {
  const duration = 86_400_000;
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= duration;
  return (
    valid(d.startMs) &&
    valid(d.positionMs) &&
    (d.endMs === null ? d.startMs < duration : valid(d.endMs) && d.endMs > d.startMs)
  );
}
function filterEntries(
  entries: Entry[],
  shots: Shot[],
  assets: Map<string, Asset>,
  partial: boolean,
) {
  return entries.filter((d) => {
    const asset = assets.get(d.assetId);
    return (
      (asset ? projectAsset(asset) && asset.kind === 'video' && validCut(d) : partial) &&
      (!d.target || shots[uniqueShotIndex(shots, d.target)]?.assetId === d.assetId)
    );
  });
}
export function readCuts(key: string, version: number): Snapshot {
  const data = JSON.parse(sessionStorage.getItem(key) ?? 'null');
  const entries: Entry[] = [];
  if (data?.version === version && Array.isArray(data.entries)) {
    for (const d of data.entries.slice(-limit)) {
      if (!d || typeof d.assetId !== 'string' || typeof d.target !== 'string' || !validCut(d))
        continue;
      const { assetId, target, startMs, endMs, positionMs } = d;
      entries.push({ assetId, target, startMs, endMs, positionMs });
    }
  }
  return { version, entries };
}
export function useCutSession(
  scope: string,
  project: Project | undefined,
  assets: Map<string, Asset>,
  ready: boolean,
  partial: boolean,
  restoreFocus: (id: string) => void,
) {
  const [temporary, warn] = useState(false);
  const version = project?.version ?? 0,
    key = scope + ':' + (project?.id ?? 'new');
  const cache = useRef(new Map<string, Snapshot>());
  const last = useRef('');
  const promoted = useRef('');
  const [entries, show] = useState<Entry[]>([]);
  const [restored, setRestored] = useState('');
  const write = useCallback((path: string, data: Snapshot) => {
    cache.current.set(path, data);
    if (last.current === path) show(data.entries);
    try {
      if (data.entries.length) sessionStorage.setItem(path, JSON.stringify(data));
      else sessionStorage.removeItem(path);
    } catch {
      warn(true);
    }
  }, []);
  useLayoutEffect(() => {
    if (!ready) return;
    const changed = last.current !== key;
    last.current = key;
    let data = cache.current.get(key);
    if (!data || data.version !== version) {
      try {
        data = readCuts(key, version);
      } catch {
        warn(true);
        data = { version, entries: [] };
      }
    }
    const records = filterEntries(data.entries, project?.shots ?? [], assets, partial);
    write(key, { version, entries: records });
    if (!changed) return;
    if (promoted.current === key) {
      promoted.current = '';
      setRestored('');
      return;
    }
    const entry = records.findLast((d) => assets.has(d.assetId));
    setRestored(entry?.assetId ?? '');
    if (entry) restoreFocus(entry.assetId);
  }, [key, version, ready, assets, project, partial, restoreFocus, write]);
  const hydrated = last.current === key && cache.current.get(key)?.version === version;
  const current = hydrated ? entries : [];
  function latest(id: string, target?: string) {
    return current.findLast(
      (d) => d.assetId === id && (target === undefined || d.target === target),
    );
  }
  function record(assetId: string, shot: Shot | undefined, d: Cut) {
    const file = assets.get(assetId);
    const before = cache.current.get(key);
    if (
      !ready ||
      last.current !== key ||
      !before ||
      before.version !== version ||
      !projectAsset(file) ||
      file.kind !== 'video' ||
      !validCut(d)
    )
      return;
    const target = shot ? identity(shot) : '';
    const next = before.entries.filter((x) => x.assetId !== assetId || x.target !== target);
    const { startMs, endMs, positionMs } = d;
    next.push({ assetId, target, startMs, endMs, positionMs });
    setRestored('');
    write(key, { version, entries: next.slice(-limit) });
  }
  // Carry forward only edits made in this tab after a successful, versioned write.
  function saved(next: Project, applied?: { assetId: string; target: string }) {
    // Retry renders a provisional project ID. Its drafts still belong to
    // the last hydrated slot until the server confirms the first write.
    const newKey = scope + ':new';
    const first = last.current === newKey && version === 0 && next.version === 1;
    const sourceKey = first ? newKey : key;
    const before = cache.current.get(sourceKey);
    if (!before || before.version !== version || (!first && next.id !== project?.id)) return;
    const records = filterEntries(before.entries, next.shots, assets, partial).filter(
      (d) => !applied || d.assetId !== applied.assetId || d.target !== applied.target,
    );
    if (first) {
      // Move unconsumed drafts with the first project, without navigating away
      // from the shot the operator selected while the save was in flight.
      promoted.current = scope + ':' + next.id;
      write(promoted.current, { version: next.version, entries: records });
      write(sourceKey, { version: 0, entries: [] });
    } else write(key, { version: next.version, entries: records });
  }
  function dirty(id: string) {
    return current.some((d) => {
      if (d.assetId !== id) return false;
      const src = project?.shots.find((s) => identity(s) === d.target);
      const end = assets.get(id)?.durationMs;
      return d.startMs !== (src?.startMs ?? 0) || (d.endMs ?? end) !== (src?.endMs ?? end);
    });
  }
  return { hydrated, latest, record, temporary, restored, saved, dirty };
}
