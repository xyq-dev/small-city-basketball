<script setup lang="ts">
import { computed, ref, getCurrentInstance } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import NavBar from '../../components/NavBar.vue';
import DateStrip from '../../components/DateStrip.vue';
import ScoreBoard from '../../components/ScoreBoard.vue';
import VenueBar from '../../components/VenueBar.vue';
import GameLine from '../../components/GameLine.vue';
import { api } from '../../lib/api';
import { copy, visit, usePublicPage, type PageSession } from '../../lib/page';
import { asOf, gameReport, isOlder, lastScores, pollMs } from '../../lib/live';
import {
  isLive,
  status,
  clock,
  timeOf,
  dayOf,
  china,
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
const here = computed(() => rows.value.find((m) => m.publicMatchId === mid.value));
const schedule = computed(() =>
  rows.value.map((m) =>
    m.publicMatchId === mid.value && game.value
      ? {
          ...game.value,
          groupKey: m.groupKey,
          officialOrder: game.value.officialOrder ?? m.officialOrder,
        }
      : m,
  ),
);
const visible = computed(() => schedule.value.filter((m) => dayOf(m) === selected.value));
const plays = computed(() => (game.value && !error.value ? lastScores(game.value) : []));
const report = computed(() => (game.value && !error.value ? gameReport(game.value) : undefined));
const quarters = computed(() => (game.value ? columns(game.value) : []));
const channels = computed(() =>
  !error.value &&
  game.value?.status === 'LIVE' &&
  here.value?.status === 'LIVE' &&
  !scheduleError.value &&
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
let scheduleAt = 0,
  mediaAt = 0;
let pendingSchedule = false,
  pendingMedia = false;
function clear() {
  game.value = undefined;
  rows.value = [];
  media.value = [];
  scheduleAt = mediaAt = 0;
  mediaError.value = scheduleError.value = '';
  selected.value = '';
  channelsOpen.value = false;
}
async function readSchedule(session: PageSession) {
  pendingSchedule = true;
  try {
    const list = await api.schedule(id.value);
    if (!session.valid()) return;
    if (!list.some((m) => m.publicMatchId === mid.value)) return session.revoke();
    rows.value = list;
    if (game.value && !schedule.value.some((m) => dayOf(m) === selected.value))
      selected.value = dayOf(game.value);
    scheduleError.value = '';
  } catch (e) {
    if (!session.valid()) return;
    if (e instanceof Unavailable) return session.revoke();
    scheduleError.value = '同日赛程读取失败，下拉重试';
    rows.value = [];
  } finally {
    if (session.valid()) pendingSchedule = false;
  }
}
async function readMedia(session: PageSession) {
  pendingMedia = true;
  try {
    const items = await api.media(id.value, mid.value);
    if (!session.valid()) return;
    media.value = items;
    mediaError.value = '';
  } catch (e) {
    if (!session.valid()) return;
    if (e instanceof Unavailable) return session.revoke();
    media.value = [];
    mediaError.value = '媒体读取失败，请下拉重试';
  } finally {
    if (session.valid()) pendingMedia = false;
  }
}
const { loading, error, removed, refresh, now } = usePublicPage(
  async (current, manual, session) => {
    if (manual) {
      pendingSchedule = pendingMedia = false;
      scheduleAt = mediaAt = 0;
      media.value = [];
    }
    const snapshot = await api.match(id.value, mid.value);
    if (!current()) return;
    if (isOlder(game.value, snapshot)) throw new Error('正在等待最新比分');
    const at = Date.now();
    const previous = game.value;
    const changed = previous?.status !== snapshot.status || previous.startsAt !== snapshot.startsAt;
    if (!previous || (changed && dayOf(previous) === selected.value))
      selected.value = dayOf(snapshot);
    received.value = at;
    game.value = snapshot;
    if (!isLive(snapshot)) channelsOpen.value = false;
    // Do not block the next scoreboard poll on media or the full calendar.
    if (
      !pendingSchedule &&
      (manual || changed || !scheduleAt || at - scheduleAt >= (channelsOpen.value ? 5000 : 30000))
    ) {
      scheduleAt = at;
      void readSchedule(session);
    }
    if (
      !pendingMedia &&
      (manual || changed || !mediaAt || at - mediaAt >= (tab.value === 'media' ? 10000 : 30000))
    ) {
      mediaAt = at;
      void readMedia(session);
    }
  },
  clear,
  () => pollMs(game.value),
);
function chooseTab(key: string) {
  tab.value = key;
  if (key === 'media' && !pendingMedia && Date.now() - mediaAt > 5000) void refresh();
}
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
            error ? '上次读取' : isLive(game) ? '比赛中' : status(game)
          }}</text>
          <button class="watch" v-if="channels.length" @tap="showChannels">
            <view class="circle center"><view class="play" /></view
            ><view class="cta">{{ channelsOpen ? '收起' : '去看台' }}</view>
          </button>
          <button class="front heading" @tap="visit(id)">
            {{ game.eventName }} · {{ stage(here || game) }}
          </button>
          <view class="front"><ScoreBoard compact :game="game" /></view>
          <view class="clock front"
            >{{
              game.adjudication
                ? result(game)
                : isLive(game)
                  ? error
                    ? '同步中断'
                    : clock(game, received, now) || '进行中'
                  : short(dayOf(game)) + ' ' + timeOf(game)
            }}<text v-if="!error && isLive(game) && game.clock?.running === false">
              · 停表</text
            ></view
          >
          <button
            v-if="isLive(game) && !error"
            class="syncTime"
            aria-label="立即同步比分"
            :disabled="loading"
            @tap="refresh()"
          >
            {{ asOf(game, received) }} 更新
          </button>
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
          @tap="chooseTab(t.key)"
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
        <view v-if="plays.length" class="card block">
          <view class="title">最近得分</view>
          <view v-for="(p, i) in plays" :key="i" class="line">
            <text class="small">{{
              game.rules && p.period > game.rules.regulationPeriods
                ? '加时' + (p.period - game.rules.regulationPeriods)
                : '第' + p.period + '节'
            }}</text>
            <text class="grow"
              >{{ p.team }} <text class="text-live">+{{ p.value }}</text></text
            >
            <text>{{ p.home }} : {{ p.away }}</text>
          </view>
        </view>
        <view v-if="report" class="card block">
          <view class="title">{{ report.title }}</view>
          <view v-if="report.manualScore" class="notice"
            >赛后补录 {{ report.manualScore }} · 仅供参考，不计入积分</view
          >
          <view class="story">{{ report.body }}</view>
        </view>
        <view class="card block day">
          <view class="title"
            >赛事日程<button class="link" @tap="visit(id, '', 'all')">全部赛程 〉</button></view
          >
          <DateStrip
            :rows="schedule"
            :today="china(now).slice(0, 10)"
            :selected="selected"
            @choose="selected = $event"
          />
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
            ><text>{{
              game.collected?.teamFouls === false ? '未统计' : game.totals.home.fouls
            }}</text
            >犯规<text>{{
              game.collected?.teamFouls === false ? '未统计' : game.totals.away.fouls
            }}</text></view
          >
          <view class="between line"
            ><text>{{
              game.collected?.teamTimeouts === false ? '未统计' : game.totals.home.timeouts
            }}</text
            >暂停<text>{{
              game.collected?.teamTimeouts === false ? '未统计' : game.totals.away.timeouts
            }}</text></view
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
.syncTime {
  position: absolute;
  top: 5px;
  right: 10px;
  min-height: 38px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 4px #001731;
}
.syncTime[disabled] {
  color: white;
  opacity: 1;
}
.notice {
  color: #b44407;
  margin-top: 6px;
}
.story {
  margin-top: 6px;
  white-space: pre-line;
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
