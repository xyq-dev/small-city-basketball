import { createContext, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { projectAsset, type Shot } from './selection-projects';
import type { Asset } from './workbench';

const MB = 1024 * 1024;
const limit = 16 * MB;
const small = 4 * MB;
type Source =
  | { status: 'pending'; started?: number; nearlyReady?: boolean; showDirectCover?: boolean }
  | { status: 'fallback' | 'denied' }
  | { status: 'ready'; url: string; proxy: boolean; blob: Blob };

const pending = { status: 'pending' } as const;
const fallback = { status: 'fallback' } as const;
const denied = { status: 'denied' } as const;
const expired = { status: 'expired' } as const;

export const PreviewSources = createContext<ReadonlyMap<Asset, Source>>(new Map());

// Never fetch the download endpoint or warm the entire grid. Keep the current
// video, the next distinct video and at most one adjacent photo across cuts.
export function previewPlan(
  current: Asset | undefined,
  shots: Shot[],
  index: number,
  assets: Map<string, Asset>,
  playing: boolean,
) {
  const list = new Set<Asset>();
  function consider(a?: Asset) {
    if (
      !projectAsset(a) ||
      !a.byteLength ||
      (a.kind === 'image' && ((!playing && a === current) || a.byteLength > small))
    )
      return;
    if (Array.from(list).filter((b) => b.kind === a.kind).length < (a.kind === 'video' ? 2 : 1))
      list.add(a);
  }
  consider(current);
  for (const s of shots.slice(Math.max(index, 0), Math.max(index, 0) + 3))
    consider(assets.get(s.assetId));
  return [...list];
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(id);
      reject(signal.reason);
    };
    const id = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export async function prepareSource(
  root: string,
  asset: Asset,
  signal: AbortSignal,
  progress?: (nearlyReady: boolean) => void,
): Promise<Source | typeof expired> {
  if (
    !projectAsset(asset) ||
    !/^\/v1\/orgs\/[\w-]+\/fan-media$/.test(root) ||
    !/^[\w-]+$/.test(asset.id)
  )
    return denied;
  const proxy =
    asset.kind === 'video' && (asset.byteLength > small || asset.contentType !== 'video/mp4');
  if (!proxy && (asset.byteLength > small || asset.byteLength < 1)) return fallback;
  const url = root + '/items/' + asset.id + '/preview' + (proxy ? '-proxy' : '');
  for (let tries = 0; tries < 14; tries++) {
    signal.throwIfAborted();
    const res = await fetch(url, {
      signal,
      credentials: 'same-origin',
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
    });
    const reject = async (reason: Source | typeof expired) => {
      await res.body?.cancel().catch(() => {});
      return reason;
    };
    if (res.status === 401) return reject(expired);
    if (
      res.status === 403 ||
      (res.status === 404 && (!proxy || res.headers.get('x-preview-proxy') === '1'))
    )
      return reject(denied);
    if (proxy && res.status === 202) {
      await reject(pending);
      if (tries === 1) progress?.(false);
      signal.throwIfAborted();
      await pause(
        Math.min(5, Math.max(1, Number(res.headers.get('retry-after')) || 2)) * 1000,
        signal,
      );
      continue;
    }
    const type = res.headers.get('content-type')?.split(';')[0].trim();
    const size = Number(res.headers.get('content-length'));
    if (
      res.status !== 200 ||
      !res.body ||
      !Number.isSafeInteger(size) ||
      size < 1 ||
      size > limit ||
      (!proxy && size !== asset.byteLength) ||
      (asset.kind === 'video'
        ? type !== 'video/mp4'
        : type !== 'image/png' && type !== 'image/jpeg')
    )
      return reject(fallback);
    let announced = false;
    const reader = res.body.getReader();
    const data = new Uint8Array(size);
    let offset = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > size - offset) {
        await reader.cancel();
        return fallback;
      }
      data.set(value, offset);
      offset += value.length;
      // Only briefly wait on a transfer that is actually close to complete.
      if (!announced && offset < size && offset >= size * 0.75) {
        announced = true;
        progress?.(true);
      }
    }
    if (offset !== size) return fallback;
    signal.throwIfAborted();
    const blob = new Blob([data], { type });
    return { status: 'ready', blob, proxy, url: URL.createObjectURL(blob) };
  }
  return fallback;
}

type Slot = { control: AbortController; source: Source; timer: number; coverTimer: number };
function dispose(slot: Slot) {
  slot.control.abort();
  clearTimeout(slot.timer);
  clearTimeout(slot.coverTimer);
  if (slot.source.status === 'ready') URL.revokeObjectURL(slot.source.url);
}

// Parent remounts on identity changes. Key by the actual authorized asset object
// so a refresh, withdrawal or changed library cannot inherit an earlier URL.
export function usePreviewSources(
  root: string,
  current: Asset | undefined,
  shots: Shot[] | undefined,
  index: number,
  assets: Map<string, Asset>,
  playing: boolean,
  enabled: boolean,
  onExpired?: () => void,
) {
  const invalidate = useEffectEvent(() => onExpired?.());
  const plan = useMemo(
    () =>
      enabled &&
      typeof URL.createObjectURL === 'function' &&
      !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
        ? previewPlan(current, shots ?? [], index, assets, playing)
        : [],
    [enabled, current, shots, index, assets, playing],
  );
  const slots = useMemo(() => new Map<Asset, Slot>(), [root]);
  const [sources, publish] = useState(new Map<Asset, Source>());
  useEffect(
    () => () => {
      slots.forEach(dispose);
      slots.clear();
    },
    [slots],
  );
  useEffect(() => {
    function notify() {
      publish(new Map([...slots].map(([a, s]) => [a, s.source])));
    }
    for (const [a, s] of slots)
      if (!plan.includes(a)) {
        slots.delete(a);
        dispose(s);
      }
    for (const a of plan) {
      if (slots.has(a)) continue;
      const control = new AbortController();
      const timer = window.setTimeout(() => control.abort(), 45000);
      const started = performance.now();
      // A slow conversion must not hold back every cover or repeatedly delay
      // separate cuts of the same asset. All consumers share this deadline.
      const coverTimer = window.setTimeout(() => {
        if (slots.get(a) === slot && slot.source.status === 'pending') {
          slot.source = { ...slot.source, showDirectCover: true };
          notify();
        }
      }, 7500);
      const slot: Slot = { control, timer, coverTimer, source: { status: 'pending', started } };
      slots.set(a, slot);
      void prepareSource(root, a, control.signal, (nearlyReady) => {
        if (slots.get(a) === slot && slot.source.status === 'pending') {
          slot.source = {
            ...slot.source,
            nearlyReady,
            showDirectCover: !nearlyReady || slot.source.showDirectCover,
          };
          notify();
        }
      })
        .catch(() => fallback)
        .then((source) => {
          clearTimeout(timer);
          clearTimeout(coverTimer);
          if (slots.get(a) !== slot || control.signal.aborted) {
            if (source.status === 'ready') URL.revokeObjectURL(source.url);
            if (slots.get(a) !== slot) return;
            source = fallback;
          }
          if (source.status === 'expired') {
            slots.forEach(dispose);
            slots.clear();
            publish(new Map(plan.map((item) => [item, denied])));
            invalidate();
            return;
          }
          slot.source = source;
          notify();
        });
    }
    notify();
  }, [root, plan, slots]);
  return useMemo(() => new Map(plan.map((a) => [a, sources.get(a) ?? pending])), [plan, sources]);
}
