<script setup lang="ts">
import { ref, computed } from 'vue';
import { onLoad, onHide, onUnload } from '@dcloudio/uni-app';
import ScoreBoard from '../../components/ScoreBoard.vue';
import RegionPicker from '../../components/RegionPicker.vue';
import { api, regionId, version } from '../../lib/api';
import {
  isLive,
  isNext,
  eventStatus,
  dayOf,
  short,
  timeOf,
  focus,
  clock,
  status,
  Unavailable,
  type Tournament,
  type Game,
  type Area,
} from '../../lib/model';
import { favorites, usePublicPage, visit } from '../../lib/page';

const scopes = ['本地', '全域', '全国', '关注'];
const selected = ref(2),
  area = ref<Area>(),
  picker = ref(false),
  search = ref(''),
  expanded = ref(false);
const list = ref<Tournament[]>([]),
  rows = ref<Game[]>([]),
  received = ref(0),
  more = ref(false),
  gamesError = ref('');
const areaKey = 'scb.pilot.area.v1';
const areaName = computed(() =>
  selected.value >= 2
    ? '全国'
    : (area.value?.label || '选择地区') + (selected.value === 0 ? '·' + area.value?.town : ''),
);
const featured = computed(() => list.value[0]);
const board = computed(() => focus(rows.value, now.value));
const liveCount = computed(() => rows.value.filter(isLive).length);
const game = computed(() => board.value.first);
const next = computed(() => board.value.next);
const filtered = computed(() => list.value.filter((t) => matches(t, search.value.trim())));
const directory = computed(() =>
  search.value || selected.value === 3
    ? filtered.value
    : filtered.value.slice(1, expanded.value ? undefined : 3),
);
function matches(t: Tournament, q: string) {
  return [t.name, t.venueName, t.displayCity].some((s) => s?.includes(q));
}
onLoad(() => {
  try {
    const a = uni.getStorageSync(areaKey) as Area;
    if (
      a &&
      regionId.test(a.regionId) &&
      version.test(a.catalogVersion) &&
      typeof a.label === 'string' &&
      typeof a.town === 'string'
    ) {
      area.value = a;
      selected.value = a.town ? 0 : 1;
    }
  } catch {
    /* Start in nationwide mode when storage is disabled. */
  }
});
function choose(a: Area) {
  area.value = a;
  picker.value = false;
  try {
    uni.setStorageSync(areaKey, a);
  } catch {
    uni.showToast({ title: '地区仅本次有效', icon: 'none' });
  }
  switchTo(a.town ? 0 : 1);
}
function clear() {
  invalidatePages();
  pending = [];
  seen.clear();
  rows.value = [];
  list.value = [];
  more.value = false;
  gamesError.value = '';
}
function switchTo(i: number) {
  if ((i === 0 && !area.value?.town) || (i === 1 && !area.value)) {
    picker.value = true;
    return;
  }
  selected.value = i;
  search.value = '';
  expanded.value = false;
  clear();
  void refresh();
}
type Batch = { group: 'LIVE' | 'UPCOMING' | 'HISTORY'; after: string };
let pending: Batch[] = [];
let directoryAt = 0,
  paged = false;
let pageVersion = 0;
const paging = ref(false);
const invalidatePages = () => {
  pageVersion++;
  paging.value = false;
};
onHide(invalidatePages);
onUnload(invalidatePages);
async function read(current: () => boolean, manual: boolean) {
  const s = selected.value;
  // A score-only poll cannot clear a failed directory or favorites request.
  const periodic = !paging.value && !paged && Date.now() - directoryAt >= 60000;
  if (manual || error.value || periodic) {
    paged = false;
    invalidatePages();
    if (s === 3) {
      const ids = Array.from(new Set(favorites().map((k) => k.split('.')[0])));
      const result: Tournament[] = [];
      for (const id of ids) {
        if (!current()) return;
        try {
          result.push(await api.event(id));
        } catch (e) {
          if (!(e instanceof Unavailable)) throw e;
        }
      }
      if (current()) {
        directoryAt = Date.now();
        list.value = result;
        more.value = false;
        rows.value = [];
      }
      return;
    }
    const region = s < 2 ? area.value : undefined;
    const queue: Batch[] = [
      { group: 'LIVE', after: '' },
      { group: 'UPCOMING', after: '' },
      { group: 'HISTORY', after: '' },
    ];
    await batch(queue, [], region, s === 0 ? region?.town || '' : '', current);
    if (current()) directoryAt = Date.now();
  }
  const t = featured.value;
  if (!current() || !t || s === 3) return;
  try {
    const result = await api.schedule(t.publicEventId);
    if (current()) {
      rows.value = result;
      received.value = Date.now();
      gamesError.value = '';
    }
  } catch (e) {
    if (e instanceof Unavailable) throw e;
    if (current()) {
      rows.value = [];
      gamesError.value = '赛程暂时无法读取，点击重试';
    }
  }
}
const seen = new Set<string>();
async function batch(
  queue: Batch[],
  existing: Tournament[],
  region: Area | undefined,
  keyword: string,
  current: () => boolean,
) {
  const merged = new Map(existing.map((t) => [t.publicEventId, t]));
  const visited = new Set(existing.length ? seen : []);
  for (let i = 0; i < 3 && queue.length; i++) {
    const q = queue.shift()!;
    const { items, next } = await api.directory(q.group, region, q.after);
    if (!current()) return;
    for (const t of items)
      if (!merged.has(t.publicEventId) && matches(t, keyword)) merged.set(t.publicEventId, t);
    if (next) {
      const key = q.group + ':' + next;
      if (visited.has(key)) throw new Error('目录已变化，请刷新');
      visited.add(key);
      queue.push({ ...q, after: next });
    }
    if (merged.size - existing.length >= 3) break;
  }
  if (current()) {
    if (!existing.length && featured.value?.publicEventId !== merged.keys().next().value) {
      rows.value = [];
      gamesError.value = '';
    }
    if (existing.length) paged = true;
    pending = queue;
    more.value = !!pending.length;
    list.value = [...merged.values()];
    seen.clear();
    visited.forEach((v) => seen.add(v));
  }
}
const { loading, error, refresh, now } = usePublicPage(read, clear, () =>
  liveCount.value ? 5000 : 15000,
);
async function loadMore() {
  if (loading.value || paging.value || !more.value) return;
  const currentQueue = pending,
    version = ++pageVersion;
  paging.value = true;
  try {
    await batch(
      [...pending],
      list.value,
      selected.value < 2 ? area.value : undefined,
      selected.value === 0 ? area.value?.town || '' : '',
      () => pageVersion === version && pending === currentQueue && selected.value !== 3,
    );
    if (
      pageVersion === version &&
      !rows.value.length &&
      list.value.length &&
      currentQueue !== pending
    )
      void refresh(false);
  } catch {
    if (pageVersion === version) uni.showToast({ title: '读取失败，请重试', icon: 'none' });
  } finally {
    if (pageVersion === version) paging.value = false;
  }
}
function gameLabel(m: Game) {
  if (error.value && isLive(m)) return '同步中断';
  const c = clock(m, received.value, now.value);
  return isLive(m) ? c || '进行中' : short(dayOf(m)) + ' ' + timeOf(m);
}
function viewGame() {
  if (game.value && featured.value) visit(featured.value.publicEventId, game.value.publicMatchId);
}
</script>
<template>
  <view class="wrap home">
    <view class="head"
      ><view class="flex brand"
        ><image src="/static/home.png" mode="aspectFit" />小城市篮球</view
      ></view
    >
    <view class="flex search">
      <button class="flex area" @tap="picker = true">
        <view class="pin" /><text class="cut">{{ areaName }}</text
        ><image class="ico" src="/static/chevron-down.svg" />
      </button>
      <view class="flex query"
        ><image class="ico" src="/static/search.svg" /><input
          v-model="search"
          class="grow"
          placeholder="搜赛事、场馆"
          maxlength="40"
          confirm-type="search"
        /><button v-if="search" aria-label="清空搜索" @tap="search = ''">×</button></view
      >
    </view>
    <view class="tabs scopes"
      ><button
        v-for="(label, i) in scopes"
        :key="label"
        :class="{ active: i === selected }"
        @tap="switchTo(i)"
      >
        {{ i === 1 && area?.label.endsWith('市') ? '全市' : label }}
      </button></view
    >
    <view v-if="error" class="error">{{ error }}<button @tap="refresh()">重新读取</button></view>
    <view v-if="!list.length && !error" class="card"
      ><view v-if="!loading" class="empty-cover cover"
        ><image class="photo" src="/static/court.jpg" mode="aspectFill" /><view
          class="shade"
        /><view class="front">{{ selected === 3 ? '我的关注' : areaName + '赛事' }}</view></view
      ><view class="section"
        >{{
          loading ? '正在读取公开赛事…' : selected === 3 ? '还没有已关注的公开球队' : '暂无公开赛事'
        }}
        <view v-if="!loading && selected !== 3" class="small">可切换地区或稍后下拉刷新</view>
        <button v-if="!loading" class="link" @tap="switchTo(2)">
          {{ selected === 2 ? '重新读取' : '查看全国赛事' }}
        </button>
      </view></view
    >
    <view v-if="featured && !search && selected !== 3" class="cover hero">
      <image class="photo" mode="aspectFill" src="/static/court.jpg" /><view class="shade" />
      <button class="between front banner" @tap="visit(featured.publicEventId)">
        <text class="eventName" :class="{ long: featured.name.length > 12 }"
          >{{ featured.name }} 〉</text
        ><text class="tag" :class="{ hot: game && isLive(game) }">{{
          game ? status(game) : eventStatus(featured)
        }}</text>
      </button>
      <view class="front spotlight">
        <button v-if="game" class="wide" @tap="viewGame">
          <ScoreBoard :game="game" :caption="gameLabel(game)" />
        </button>
        <view v-else>{{ short(featured.startDate) }} — {{ short(featured.endDate) }}</view>
        <button class="cta" @tap="game ? viewGame() : visit(featured.publicEventId)">
          <view class="play" />{{ game ? (isNext(game) ? '比赛详情' : '看比分') : '看赛程' }}
        </button>
        <text class="ground">{{ game?.courtName || featured.venueName || '场馆待公布' }}</text>
      </view>
      <button
        class="front between next"
        v-if="next"
        @tap="visit(featured.publicEventId, next.publicMatchId)"
      >
        <text>下一场</text><text class="blue">{{ short(dayOf(next)) }} {{ timeOf(next) }}</text
        ><text class="grow cut">{{ next.home.teamName }} VS {{ next.away.teamName }}</text
        >〉
      </button>
    </view>
    <view v-if="featured && !search && selected !== 3" class="card shortcuts flex">
      <button @tap="visit(featured.publicEventId, '', 'all')">全部赛程</button>
      <button v-if="liveCount" class="text-live" @tap="visit(featured.publicEventId, '', 'live')">
        进行中 {{ liveCount }}
      </button>
      <button @tap="visit(featured.publicEventId, '', 'ranking')">积分榜</button>
      <button @tap="visit(featured.publicEventId, '', 'bracket')">晋级图</button>
    </view>
    <button v-if="gamesError" class="error" @tap="refresh()">{{ gamesError }}</button>
    <view
      v-if="list.length && (list.length > 1 || more || selected === 3 || search)"
      class="title group"
      >{{
        search
          ? '赛事搜索'
          : selected === 3
            ? '本机关注的球队所在赛事'
            : selected === 2
              ? '更多全国赛事'
              : '更多本地赛事'
      }}
      <button
        v-if="selected !== 3 && !search && (more || list.length > 3)"
        class="small"
        @tap="expanded = !expanded"
      >
        {{ expanded ? '收起' : '查看全部 〉' }}
      </button></view
    >
    <view v-if="search && !directory.length" class="section">当前已加载赛事中没有匹配结果</view>
    <button
      v-for="(t, i) in directory"
      :key="t.publicEventId"
      class="flex item card"
      @tap="visit(t.publicEventId, '', selected === 3 ? 'teams' : '')"
    >
      <image mode="aspectFill" :src="i % 2 ? '/static/event-court-v4.jpg' : '/static/layup.jpg'" />
      <view class="grow"
        ><view class="cut">{{ t.name }}</view
        ><view class="small cut"
          >{{ t.displayCity || t.venueName || '场馆待公布' }} · {{ eventStatus(t) }}</view
        ><view class="small">{{ t.startDate }} 至 {{ t.endDate }}</view></view
      ><text class="pill">{{ selected === 3 ? '看球队' : '看赛程' }}</text>
    </button>
    <button
      v-if="more && (expanded || search || list.length < 2)"
      class="link wide"
      :disabled="paging"
      @tap="loadMore"
    >
      {{ paging ? '读取中' : '加载更多赛事' }}
    </button>
    <button
      v-if="featured && !search && selected !== 3"
      class="card between follow"
      @tap="visit(featured.publicEventId, '', 'teams')"
    >
      <image class="ico" src="/static/heart.svg" />关注球队<text class="blue cut">{{
        featured.name
      }}</text
      >〉
    </button>
    <view class="dock">
      <button :class="{ current: selected !== 3 }" @tap="switchTo(selected === 3 ? 2 : selected)">
        <image src="/static/home-active.svg" />首页
      </button>
      <button @tap="featured ? visit(featured.publicEventId) : switchTo(2)">
        <image src="/static/event.svg" />赛事
      </button>
      <button
        v-if="featured && liveCount"
        @tap="liveCount > 1 ? visit(featured.publicEventId, '', 'live') : viewGame()"
      >
        <image src="/static/live.svg" />比分
      </button>
      <button :class="{ current: selected === 3 }" @tap="switchTo(3)">
        <image src="/static/heart.svg" />关注
      </button>
    </view>
    <RegionPicker v-if="picker" :area="area" @close="picker = false" @choose="choose" />
  </view>
</template>
<style scoped>
.home {
  padding: 0 16px calc(84px + env(safe-area-inset-bottom));
}
.shortcuts {
  margin: 8px 0;
}
.shortcuts button {
  min-height: 44px;
  flex: 1;
  font-size: 14px;
  font-weight: 650;
}
.shortcuts button + button {
  border-left: 1px solid #e9eef4;
}
.empty-cover {
  height: 158px;
  padding: 16px;
  font-size: 22px;
  font-weight: 750;
  display: flex;
  align-items: flex-end;
}
.empty-cover .shade {
  background: linear-gradient(0deg, #081f41cc, transparent);
}
.brand {
  font-size: 21px;
  font-weight: 750;
  gap: 7px;
  height: 57px;
}
.brand image {
  width: 29px;
  height: 29px;
}
.search {
  background: white;
  border-radius: 12px;
  height: 44px;
}
.area {
  width: 54%;
  font-size: 17px;
  font-weight: 750;
  gap: 6px;
  padding: 0 7px;
  height: 44px;
}
.pin {
  flex: none;
  width: 15px;
  height: 15px;
  background: #ff641a;
  transform: rotate(45deg);
  border-radius: 50% 50% 0;
}
.pin::before {
  content: '';
  display: block;
  background: white;
  width: 5px;
  height: 5px;
  margin: 5px;
  border-radius: 50%;
}
.query {
  width: 46%;
  background: #f8faff;
  border: 1px solid #d9e3f2;
  border-radius: 22px;
  height: 44px;
  padding: 0 10px;
  gap: 6px;
  font-size: 13px;
}
.query input {
  font-size: 13px;
  width: 0;
  height: 38px;
}
.scopes {
  border-bottom: 1px solid #dbe4ef;
  margin-bottom: 7px;
}
.hero {
  border-radius: 16px;
  box-shadow: 0 3px 8px #0b204b18;
}
.hero .photo {
  height: 182px;
}
.hero .shade {
  background: linear-gradient(180deg, #02153055, #02153055 24%, #102e4d 47%, #051b36);
}
.banner {
  width: 100%;
  padding: 9px 11px;
  font-size: 22px;
  font-weight: 750;
  text-align: left;
}
.eventName {
  min-width: 0;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  text-shadow: 0 1px 4px #051b36;
}
.eventName.long {
  font-size: 17px;
}
.banner .tag {
  flex-shrink: 0;
}
.spotlight {
  margin-top: 69px;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 5px 8px;
}
.wide {
  width: 100%;
}
.cta {
  margin: 3px auto;
}
.ground {
  font-size: 12px;
  color: #deeaff;
}
.next {
  min-height: 44px;
  background: white;
  color: #10253f;
  border-radius: 13px 13px 0 0;
  width: 100%;
  font-size: 14px;
  font-weight: 700;
  padding: 5px 9px;
}
.blue {
  color: #1756af;
  font-size: 13px;
}
.group {
  min-height: 44px;
}
.group button {
  min-height: 44px;
}
.item {
  padding: 4px;
  gap: 9px;
  margin-bottom: 8px;
  text-align: left;
  font-weight: 700;
  width: 100%;
}
.item image {
  width: 32%;
  height: 72px;
  border-radius: 11px;
}
.item .small {
  font-size: 11px;
  margin-top: 3px;
}
.follow {
  padding: 0 12px;
  min-height: 45px;
  font-weight: 650;
  width: 100%;
}
.follow .blue {
  flex: 1;
}
.dock {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: white;
  display: flex;
  padding: 5px 0 calc(6px + env(safe-area-inset-bottom));
  box-shadow: 0 -1px 4px #1729420a;
  z-index: 5;
}
.dock button {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-size: 12px;
  min-height: 48px;
}
.dock image {
  width: 24px;
  height: 24px;
}
.current {
  color: #e5560b;
  font-weight: 700;
}
@media (max-width: 360px) {
  .home {
    padding-left: 10px;
    padding-right: 10px;
  }
  .item image {
    width: 27%;
  }
  .item .small {
    font-size: 10px;
  }
  .area,
  .next {
    font-size: 14px;
  }
  .banner {
    font-size: 18px;
  }
}
</style>
