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
// A hidden page cannot publish late results. Re-entry always revalidates public access.
export function usePublicPage(
  load: (current: () => boolean, manual: boolean) => Promise<void>,
  clear: () => void,
  interval = 0,
) {
  const loading = ref(true),
    error = ref(''),
    removed = ref(false),
    now = ref(Date.now());
  let generation = 0,
    active = false,
    busy = false;
  let timer: ReturnType<typeof setInterval> | undefined,
    tick: ReturnType<typeof setInterval> | undefined;
  function pause() {
    active = false;
    generation++;
    busy = false;
    clearInterval(timer);
    clearInterval(tick);
    timer = undefined;
    tick = undefined;
  }
  async function refresh(manual = true) {
    if (!active || (!manual && busy)) return;
    const seq = ++generation;
    const current = () => active && seq === generation;
    busy = true;
    loading.value = true;
    try {
      await load(current, manual);
      if (current()) {
        error.value = '';
        removed.value = false;
        if (interval && timer === undefined) startPolling();
      }
    } catch (e) {
      if (!current()) return;
      removed.value = e instanceof Unavailable;
      if (removed.value) {
        clear();
        clearInterval(timer);
        timer = undefined;
      }
      error.value = e instanceof Error ? e.message : '读取失败，请重试';
    } finally {
      if (current()) {
        busy = false;
        loading.value = false;
        uni.stopPullDownRefresh();
      }
    }
  }
  function startPolling() {
    timer = setInterval(() => {
      void refresh(false);
    }, interval);
  }
  onShow(() => {
    pause();
    active = true;
    now.value = Date.now();
    void refresh();
    if (interval) startPolling();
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
