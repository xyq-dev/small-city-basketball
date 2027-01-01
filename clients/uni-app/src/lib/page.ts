import { ref, onUnmounted } from 'vue';
import { onShow, onHide, onUnload, onPullDownRefresh } from '@dcloudio/uni-app';
import { publicId, Unavailable, type Team } from './model';

export function visit(id: string, mid = '', tab = '', replace = false) {
  const url = mid
    ? '/pages/match/index?event=' + publicId(id) + '&match=' + publicId(mid)
    : '/pages/event/index?event=' + publicId(id);
  const path = url + (tab ? '&tab=' + encodeURIComponent(tab) : '');
  if (replace || getCurrentPages().length >= 9) uni.redirectTo({ url: path });
  else uni.navigateTo({ url: path });
}
export function back(id = '') {
  if (getCurrentPages().length > 1) uni.navigateBack();
  else if (id) visit(id, '', '', true);
  else uni.reLaunch({ url: '/pages/home/index' });
}
export function copy(data: string) {
  if (data)
    uni.setClipboardData({ data, fail: () => uni.showToast({ title: '复制失败', icon: 'none' }) });
}
// Secondary reads may outlive a polling cycle, but never a manual refresh or a page visit.
export interface PageSession {
  valid: () => boolean;
  revoke: () => void;
}
// A hidden page cannot publish late results. Re-entry always revalidates public access.
export function usePublicPage(
  load: (current: () => boolean, manual: boolean, session: PageSession) => Promise<void>,
  clear: () => void,
  interval: number | (() => number) = 0,
) {
  const loading = ref(true),
    error = ref(''),
    removed = ref(false),
    now = ref(Date.now());
  let generation = 0,
    visit = 0,
    delay = 0,
    failures = 0,
    active = false,
    busy = false;
  let timer: ReturnType<typeof setInterval> | undefined,
    tick: ReturnType<typeof setInterval> | undefined;
  function pause() {
    active = false;
    generation++;
    visit++;
    delay = 0;
    busy = false;
    clearInterval(timer);
    clearInterval(tick);
    timer = undefined;
    tick = undefined;
  }
  function revoke() {
    generation++;
    visit++;
    clear();
    busy = false;
    removed.value = true;
    error.value = new Unavailable().message;
    loading.value = false;
    clearInterval(timer);
    timer = undefined;
    delay = 0;
    uni.stopPullDownRefresh();
  }
  function schedule() {
    const base = typeof interval === 'function' ? interval() : interval;
    if (!base || !active || removed.value) return;
    const next = failures ? Math.min(30000, Math.max(5000, base) * 2 ** (failures - 1)) : base;
    if (delay === next && timer !== undefined) return;
    clearInterval(timer);
    delay = next;
    timer = setInterval(() => {
      void refresh(false);
    }, delay);
  }
  async function refresh(manual = true) {
    if (!active || (!manual && (busy || removed.value))) return;
    if (manual) visit++;
    const token = visit;
    const seq = ++generation;
    const valid = () => active && token === visit;
    const current = () => valid() && seq === generation;
    busy = true;
    loading.value = true;
    try {
      await load(current, manual, {
        valid,
        revoke: () => {
          if (valid()) revoke();
        },
      });
      if (current()) {
        failures = 0;
        now.value = Date.now();
        error.value = '';
        removed.value = false;
      }
    } catch (e) {
      if (!current()) return;
      if (e instanceof Unavailable) return revoke();
      failures = Math.min(5, failures + 1);
      error.value = e instanceof Error ? e.message : '读取失败，请重试';
    } finally {
      if (current()) {
        busy = false;
        loading.value = false;
        schedule();
        if (manual) uni.stopPullDownRefresh();
      }
    }
  }
  onShow(() => {
    pause();
    active = true;
    failures = 0;
    now.value = Date.now();
    void refresh();

    tick = setInterval(() => {
      if (!error.value) now.value = Date.now();
    }, 1000);
  });
  onPullDownRefresh(() => {
    void refresh();
  });
  onHide(pause);
  onUnload(pause);
  onUnmounted(pause);
  return { loading, error, removed, refresh, now };
}
const key = 'scb.pilot.teams.v1';
export function favorites(): string[] {
  try {
    const saved = uni.getStorageSync(key);
    return Array.isArray(saved)
      ? saved.filter(
          (k) => typeof k === 'string' && /^[a-zA-Z0-9_-]{43}\.[a-zA-Z0-9_-]{22}$/.test(k),
        )
      : [];
  } catch {
    return [];
  }
}
export function toggle(id: string, t: Team) {
  const entry = publicId(id) + '.' + t.teamKey;
  const all = favorites(),
    next = all.includes(entry) ? all.filter((k) => k !== entry) : [...all, entry];
  try {
    uni.setStorageSync(key, next);
    return next;
  } catch {
    uni.showToast({ title: '无法保存关注', icon: 'none' });
    return all;
  }
}
