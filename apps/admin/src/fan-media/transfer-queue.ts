import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  DownloadFailure,
  downloadOriginals,
  type OriginalDownload,
  type TransferMethod,
} from './original-download';
import { original, type Asset, type DownloadScope, type Pack } from './workbench';

type Job = {
  file: Asset;
  url?: string;
  scenes: string[];
  outcome?: 'saved' | 'started';
  failure?: string;
  method?: TransferMethod;
};
type Batch = {
  id: number;
  scope?: DownloadScope;
  packId?: string;
  jobs: Job[];
  skipped: number;
  error?: string;
  cancelled?: boolean;
};

// Only the progress indicators subscribe to chunk updates. A background transfer
// shouldn't rerender the preview, shot list and library on every chunk.
function progressMeter(files: OriginalDownload[], method: TransferMethod) {
  const listeners = new Set<() => void>();
  const bytes = new Map(files.map((file) => [file.id, 0]));
  const total = files.reduce((n, file) => n + file.byteLength, 0);
  let received = 0;
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(id: string, value: number) {
      received += value - (bytes.get(id) ?? 0);
      bytes.set(id, value);
      listeners.forEach((listener) => listener());
    },
    has: (id: string) => bytes.has(id),
    read(id?: string) {
      if (method === 'browser') return undefined;
      if (id) return bytes.get(id);
      return Math.min(100, Math.floor((received / total) * 100));
    },
  };
}
export type Meter = ReturnType<typeof progressMeter>;
export function useProgress(meter: Meter, id?: string) {
  return useSyncExternalStore(meter.subscribe, () => meter.read(id));
}

function pickerError(e: unknown, aborted: boolean) {
  if (aborted || (e instanceof DOMException && e.name === 'AbortError'))
    return '本次操作已取消，未完成的文件可重新下载。';
  if (e instanceof DownloadFailure) return e.message;
  if (e instanceof DOMException && e.name === 'NotAllowedError')
    return '未获文件夹写入权限，请使用普通下载。';
  return '无法使用文件夹保存，请改用普通下载。';
}

export function useTransferQueue(
  root: string,
  refresh: () => void,
  assets?: ReadonlyMap<string, Asset>,
  packs?: readonly Pack[],
) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selected, setSelected] = useState<number>();
  const [occupied, setOccupied] = useState<number[]>([]);
  function select(id?: number, existing: number[] = []) {
    setSelected(id);
    setOccupied(existing);
  }
  const [running, setRunning] = useState<{ id: number; meter: Meter }>();
  const serial = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const current = batches.find((b) => b.id === selected);
  const active = batches.find((b) => b.id === running?.id);

  // Library is keyed by organization and user. No queue, URLs or file handles
  // are persisted beyond that instance.
  useLayoutEffect(() => {
    return () => {
      const previous = controller.current;
      controller.current = null;
      previous?.abort();
    };
  }, [root]);
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  // Recheck the current grant without ever switching to a different purpose.
  function source(job: Job, batch = current) {
    const file = assets ? assets.get(job.file.id) : job.file;
    if (!file || !batch || !job.url) return null;
    let scope = batch.scope;
    if (batch.packId !== undefined) {
      const pack = packs?.find((p) => p.id === batch.packId);
      if (!pack?.assetIds.includes(file.id)) return null;
      scope = pack;
    }
    const src = original(file, root, scope);
    return src?.url === job.url ? src : null;
  }

  function open(
    items: Asset[],
    scope?: DownloadScope | Pack,
    shots?: readonly { assetId: string }[],
  ) {
    if (!items.length) return;
    const pending = new Map<string, number>();
    for (const batch of batches) {
      for (const job of batch.jobs) {
        if (!job.outcome && job.url && source(job, batch)) pending.set(job.url, batch.id);
      }
    }
    const unique = [...new Map(items.map((a) => [a.id, a])).values()];
    const jobs: Job[] = [];
    const duplicates = new Set<number>();
    for (const file of unique) {
      const url = original(file, root, scope)?.url;
      const existing = url ? pending.get(url) : undefined;
      if (existing !== undefined) {
        duplicates.add(existing);
        continue;
      }
      jobs.push({
        file,
        url,
        scenes:
          shots?.flatMap((s, i) =>
            s.assetId === file.id ? [String(i + 1).padStart(2, '0')] : [],
          ) ?? [],
      });
    }
    if (!jobs.length) {
      const ids = [...duplicates].sort((a, b) => a - b);
      return select(ids[0], ids);
    }
    const batch: Batch = {
      id: ++serial.current,
      jobs,
      packId: scope && 'id' in scope ? scope.id : undefined,
      scope: scope && {
        purpose: scope.purpose,
        brand: scope.brand,
        channels: scope.channels?.slice(),
      },
      skipped: unique.length - jobs.length,
    };
    setBatches((prev) => [...prev, batch]);
    select(batch.id);
  }

  function remove() {
    if (!current || current === active) return;
    setBatches((prev) => prev.filter((b) => b.id !== current.id));
    select(active?.id ?? batches.findLast((b) => b.id !== current.id)?.id);
  }

  // A fresh gesture is required for each batch. Never carry over a directory
  // handle, auto-click on completion, or start another request while aborting.
  async function run(method: TransferMethod, jobs: Job[]) {
    if (!current || controller.current || !jobs.length) return;
    const update = (change: (batch: Batch) => Batch) =>
      setBatches((prev) => prev.map((b) => (b.id === current.id ? change(b) : b)));
    const files = jobs.flatMap((job) => source(job) ?? []);
    if (files.length !== jobs.length) {
      update((b) => ({ ...b, error: '原片权限已变化，请刷新素材库。' }));
      return;
    }
    const ctl = new AbortController();
    controller.current = ctl;
    const meter = progressMeter(files, method);
    setRunning({ id: current.id, meter });
    update((b) => ({
      ...b,
      error: undefined,
      cancelled: false,
      jobs: b.jobs.map((j) =>
        meter.has(j.file.id) ? { ...j, failure: undefined, outcome: undefined, method } : j,
      ),
    }));
    let attempted = false;
    let committed = 0;
    try {
      await downloadOriginals(
        files,
        ctl.signal,
        meter.update,
        (id, failure) => {
          // A writer.close() already in flight can commit after Stop. Keep that
          // result only for the live owner and never schedule the next file.
          if (controller.current !== ctl) return;
          if (method === 'folder' && !failure) committed++;
          else if (ctl.signal.aborted) return;
          attempted = true;
          update((b) => ({
            ...b,
            jobs: b.jobs.map((j) => {
              if (j.file.id !== id) return j;
              return failure
                ? { ...j, failure }
                : { ...j, outcome: method === 'folder' ? 'saved' : 'started' };
            }),
          }));
        },
        method,
      );
      if (committed < files.length) ctl.signal.throwIfAborted();
    } catch (e) {
      if (controller.current !== ctl) return;
      const cancelled =
        ctl.signal.aborted || (e instanceof DOMException && e.name === 'AbortError');
      const error =
        method === 'folder' || cancelled || e instanceof DownloadFailure
          ? pickerError(e, cancelled)
          : '无法发起下载，请改用逐份下载或选择文件夹。';
      update((b) => ({ ...b, error, cancelled }));
    } finally {
      if (controller.current === ctl) {
        controller.current = null;
        setRunning(undefined);
        if (attempted && (!ctl.signal.aborted || committed > 0)) refresh();
      }
    }
  }

  function status(batch: Batch) {
    if (batch === active) return '下载中';
    if (batch.cancelled) return '已停止';
    if (batch.error || batch.jobs.some((j) => j.failure))
      return batch.jobs.some((j) => j.outcome) ? '部分失败' : '下载失败';
    if (batch.jobs.some((j) => !j.outcome && source(j, batch)))
      return batch.jobs.some((j) => j.outcome) ? '待继续' : '待开始';
    if (batch.jobs.some((j) => !j.outcome)) return '不可下载';
    if (batch.jobs.some((j) => j.outcome === 'started')) return '已发起';
    return '已保存';
  }
  const next =
    active ??
    batches.find((b) => b.error || b.jobs.some((j) => j.failure)) ??
    batches.find((b) => b.jobs.some((j) => !j.outcome && j.url)) ??
    batches.at(-1);
  return {
    batches,
    current,
    occupied,
    select,
    active,
    meter: running?.meter,
    next,
    status,
    open,
    source,
    run,
    stop: () => controller.current?.abort(),
    remove,
  };
}
