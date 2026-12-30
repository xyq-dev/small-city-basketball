<script setup lang="ts">
import { computed, ref, getCurrentInstance } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import NavBar from '../../components/NavBar.vue';
import DateStrip from '../../components/DateStrip.vue';
import ScoreBoard from '../../components/ScoreBoard.vue';
import VenueBar from '../../components/VenueBar.vue';
import GameLine from '../../components/GameLine.vue';
import { api } from '../../lib/api';
import { copy, visit, usePublicPage } from '../../lib/page';
import {
  isLive,
  status,
  clock,
  timeOf,
  dayOf,
  short,
  columns,
  result,
  stage,
  Unavailable,
  type Game,
} from '../../lib/model';

const id = ref(''),
  mid = ref(''),
  received = ref(0),
  selected = ref(''),
  tab = ref('info');
const game = ref<Game>(),
  rows = ref<Game[]>([]),
  media = ref<Awaited<ReturnType<typeof api.media>>>([]);
const scheduleError = ref(''),
  mediaError = ref(''),
  channelsOpen = ref(false);
const tabs = [
  { key: 'info', label: '概况' },
  { key: 'stats', label: '比赛数据' },
  { key: 'media', label: '比赛动态' },
  { key: 'teams', label: '阵容' },
];
const visible = computed(() => rows.value.filter((m) => dayOf(m) === selected.value));
const here = computed(() => rows.value.find((m) => m.publicMatchId === mid.value));
const quarters = computed(() => (game.value ? columns(game.value) : []));
const channels = computed(() =>
  !error.value &&
  game.value?.status === 'LIVE' &&
  here.value?.status === 'LIVE' &&
  !game.value.adjudication
    ? (here.value.liveChannels || []).filter(
        (c) =>
          ['WECHAT_CHANNELS', 'DOUYIN'].includes(c.platform) &&
          typeof c.publicAccountName === 'string' &&
          c.publicAccountName === c.publicAccountName.trim() &&
          /^[\p{Script=Han}A-Za-z0-9 _·-]{1,40}$/u.test(c.publicAccountName) &&
          /[\p{Script=Han}A-Za-z0-9]/u.test(c.publicAccountName) &&
          Number.isFinite(Date.parse(c.verifiedAt)),
      )
    : [],
);
onLoad((q) => {
  id.value = q?.event || '';
  mid.value = q?.match || '';
  if (q?.tab === 'media') tab.value = 'media';
});
onShareAppMessage(() =>
  game.value
    ? {
        title: game.value.eventName + ' · 比赛',
        path: '/pages/match/index?event=' + id.value + '&match=' + mid.value,
      }
    : { title: '小城市篮球', path: '/pages/home/index' },
);
let lastRead = 0;
function clear() {
  game.value = undefined;
  rows.value = [];
  media.value = [];
  lastRead = 0;
  selected.value = '';
  channelsOpen.value = false;
}
const { loading, error, removed, refresh, now } = usePublicPage(
  async (current, manual) => {
    const snapshot = await api.match(id.value, mid.value);
    if (!current()) return;
    const at = Date.now();
    const shouldLoad = manual || !lastRead || at - lastRead >= 30000 || channelsOpen.value;
    const schedule = shouldLoad ? api.schedule(id.value) : Promise.resolve(rows.value);
    const [games, assets] = await Promise.allSettled([schedule, api.media(id.value, mid.value)]);
    if (!current()) return;
    for (const item of [games, assets])
      if (item.status === 'rejected' && item.reason instanceof Unavailable) throw item.reason;
    const list = games.status === 'fulfilled' ? games.value : null;
    const prev = list?.find((m) => m.publicMatchId === mid.value);
    if (list && !prev) throw new Unavailable();
    received.value = at;
    game.value = snapshot;
    media.value = assets.status === 'fulfilled' ? assets.value : [];
    mediaError.value = assets.status === 'rejected' ? '媒体读取失败，请下拉重试' : '';
    scheduleError.value = list ? '' : '赛程暂时无法读取，请下拉重试';
    if (list && shouldLoad) lastRead = at;
    if (!list) lastRead = 0;
    rows.value = (list || []).map((m) =>
      m.publicMatchId === mid.value
        ? { ...snapshot, groupKey: m.groupKey, liveChannels: m.liveChannels }
        : m,
    );
    if (!rows.value.some((m) => dayOf(m) === selected.value)) selected.value = dayOf(snapshot);
  },
  clear,
  5000,
);
const context = getCurrentInstance()?.proxy;
function seek(key: string, ms: number) {
  if (Number.isFinite(ms) && ms >= 0)
    uni.createVideoContext('clip-' + key, context).seek(ms / 1000);
}
function select(m: Game) {
  if (m.publicMatchId !== mid.value) visit(id.value, m.publicMatchId, '', true);
}
function showChannels() {
  channelsOpen.value = !channelsOpen.value;
  if (channelsOpen.value) void refresh();
}
</script>
<template>
  <view class="wrap">
    <NavBar title="比赛详情" :parent="game ? id : ''" />
    <view v-if="error" class="error"
      >{{ game ? '更新失败，以下为上次读取的比分。' : '' }}{{ error
      }}<button v-if="!removed" @tap="refresh()">重新读取</button></view
    >
    <view v-if="loading && !game" class="section">正在读取比赛…</view>
    <view v-if="game">
      <view class="card">
        <view class="cover hero">
          <image class="photo" mode="aspectFill" src="/static/drive.jpg" /><view class="shade" />
          <text class="tag" :class="{ hot: isLive(game) }">{{
            isLive(game) ? '比赛中' : status(game)
          }}</text>
          <button class="watch" v-if="channels.length" @tap="showChannels">
            <view class="circle center"><view class="play" /></view
            ><view class="cta">{{ channelsOpen ? '收起' : '去看台' }}</view>
          </button>
          <button class="front heading" @tap="visit(id)">
            {{ game.eventName }} · {{ stage(here || game) }}
          </button>
          <view class="front"><ScoreBoard compact :game="game" /></view>
          <view class="clock front">{{
            game.adjudication
              ? result(game)
              : isLive(game)
                ? error
                  ? '同步中断'
                  : clock(game, received, now) || '进行中'
                : short(dayOf(game)) + ' ' + timeOf(game)
          }}</view>
        </view>
        <VenueBar :venue="game.courtName" />
      </view>
      <view class="card panel" v-if="channelsOpen">
        <view v-if="loading" class="small">正在核对观赛渠道…</view>
        <view v-else-if="!channels.length" class="small">暂时没有可用的直播渠道</view>
        <button
          v-else
          v-for="channel in channels"
          :key="channel.platform + channel.publicAccountName"
          class="line"
          @tap="copy(channel.publicAccountName)"
        >
          {{ channel.platform === 'DOUYIN' ? '抖音' : '微信视频号' }} ·
          {{ channel.publicAccountName }}<text class="pill">复制账号</text>
        </button>
      </view>
      <view class="tabs"
        ><button
          v-for="t in tabs"
          :key="t.key"
          :class="{ active: tab === t.key }"
          @tap="tab = t.key"
        >
          {{ t.label }}
        </button></view
      >
      <view v-if="tab === 'info'">
        <view class="card block">
          <view class="title"
            >分节比分<text v-if="!error && isLive(game) && game.score" class="small sync"
              >记分台同步</text
            ></view
          >
          <scroll-view v-if="quarters.length && game.score" class="quarters" scroll-x>
            <view class="table">
              <view class="col names"
                ><text>球队</text><text>{{ game.home.teamName }}</text
                ><text>{{ game.away.teamName }}</text></view
              >
              <view v-for="q in quarters" :key="q.title" class="col"
                ><text>{{ q.title }}</text
                ><text>{{ q.home }}</text
                ><text>{{ q.away }}</text></view
              >
              <view class="col total"
                ><text>总分</text><text>{{ game.score.home }}</text
                ><text>{{ game.score.away }}</text></view
              >
            </view></scroll-view
          >
          <view v-else class="section">{{
            game.adjudication ? result(game) : '暂无可核对的分节比分'
          }}</view>
        </view>
        <view class="card block day">
          <view class="title"
            >赛事日程<button class="link" @tap="visit(id, '', 'all')">全部赛程 〉</button></view
          >
          <DateStrip :rows="rows" :selected="selected" @choose="selected = $event" />
          <view v-if="scheduleError" class="small">{{ scheduleError }}</view>
          <GameLine
            v-for="m in visible"
            :key="m.publicMatchId"
            :game="m"
            :selected="mid === m.publicMatchId"
            @choose="select(m)"
          />
        </view>
        <view class="card panel between"
          ><text>{{ result(game) }}</text
          ><text class="small">{{ dayOf(game) }} {{ timeOf(game) }}</text></view
        >
      </view>
      <view v-else-if="tab === 'stats'" class="card panel">
        <view class="title">球队数据</view>
        <view class="between line"
          ><text>{{ game.home.teamName }}</text
          >球队<text>{{ game.away.teamName }}</text></view
        >
        <view v-if="game.score" class="between line"
          ><text>{{ game.score.home }}</text
          >得分<text>{{ game.score.away }}</text></view
        >
        <view v-if="game.totals">
          <view class="between line"
            ><text>{{ game.totals.home.fouls }}</text
            >犯规<text>{{ game.totals.away.fouls }}</text></view
          >
          <view class="between line"
            ><text>{{ game.totals.home.timeouts }}</text
            >暂停<text>{{ game.totals.away.timeouts }}</text></view
          >
        </view>
        <view class="section">{{
          game.adjudication ? result(game) : '本场尚未公开球员个人技术统计'
        }}</view>
      </view>
      <view v-else-if="tab === 'teams'" class="card panel">
        <view class="title">对阵球队</view>
        <view class="between line"
          ><text>{{ game.home.teamName }}</text
          >VS<text>{{ game.away.teamName }}</text></view
        >
        <view class="section">本场尚未公开球员名单</view>
        <button class="link" @tap="visit(id, '', 'teams')">查看本届参赛球队 〉</button>
      </view>
      <view v-else>
        <view v-if="error || !media.length" class="card section">{{
          error ? '请重新核对比赛后查看媒体' : mediaError || '尚未发布比赛动态'
        }}</view>
        <view v-else v-for="m in media" :key="m.publicMediaId" class="panel card">
          <view class="title">{{ m.title }}</view>
          <image class="clip" mode="widthFix" v-if="m.kind === 'IMAGE' && m.src" :src="m.src" />
          <view v-if="m.kind === 'VIDEO' && m.src">
            <video :id="'clip-' + m.publicMediaId" class="clip" :src="m.src" controls />
            <button
              v-for="mark in m.markers"
              :key="mark.publicMarkerId"
              class="line"
              @tap="seek(m.publicMediaId, mark.startMs)"
            >
              {{ mark.label }} 〉
            </button></view
          >
          <button v-if="m.externalUrl" class="link" @tap="copy(m.externalUrl)">
            复制外部媒体链接
          </button>
        </view></view
      >
      <view class="center actions">
        <!-- #ifdef MP-WEIXIN -->
        <button class="link" open-type="share">分享本场比赛</button>
        <!-- #endif -->
        <button class="link" @tap="visit(id, '', 'ranking')">查看本届排名与晋级</button>
      </view></view
    ></view
  >
</template>
<style scoped>
.hero {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  text-align: center;
  min-height: 455rpx;
  padding: 54px 9px 8px;
}
.tag {
  position: absolute;
  left: 12px;
  top: 12px;
}
.watch {
  position: relative;
  display: flex;
  align-items: center;
  flex-direction: column;
  margin: 0 auto 4px;
}
.circle {
  height: 46px;
  width: 46px;
  border-radius: 50%;
  background: #08173852;
  border: 1px solid #fff;
  margin-bottom: 6px;
}
.play {
  margin: 0 0 0 3px;
}
.cta {
  min-height: 27px;
  font-size: 15px;
  padding: 0 16px;
}
.heading {
  font-size: 14px;
  font-weight: 650;
  line-height: 22px;
  text-shadow: 0 1px 3px #061737;
}
.clock {
  font-size: 13px;
  min-height: 20px;
}
.block {
  padding: 9px 10px;
}
.sync::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  background: #14b182;
  margin-right: 5px;
  border-radius: 50%;
}
.table {
  display: flex;
  min-width: 100%;
  margin-top: 5px;
}
.col {
  flex: 1;
  min-width: 42px;
  text-align: center;
  font-weight: 750;
  display: flex;
  flex-direction: column;
}
.col text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 30px;
}
.col text:first-child {
  background: #f2f5fa;
  font-weight: 600;
  line-height: 25px;
  font-size: 13px;
  color: #536276;
}
.col text:last-child {
  border-top: 1px solid #e7edf3;
}
.names {
  flex: 1.6;
  min-width: 70px;
}
.total {
  color: #ee6000;
  font-size: 18px;
}
.day {
  margin-top: 9px;
}
.day .title {
  margin-bottom: 6px;
}
.day .link {
  margin: -6px 0;
}
.clip {
  width: 100%;
  margin-top: 10px;
}
.actions {
  gap: 10px;
  padding-top: 6px;
}
@media (max-width: 360px) {
  .col {
    min-width: 38px;
    font-size: 13px;
  }
  .names {
    min-width: 66px;
  }
  .total {
    font-size: 15px;
  }
}
</style>
