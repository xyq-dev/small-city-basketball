<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import NavBar from '../../components/NavBar.vue';
import DateStrip from '../../components/DateStrip.vue';
import ScoreBoard from '../../components/ScoreBoard.vue';
import VenueBar from '../../components/VenueBar.vue';
import GameLine from '../../components/GameLine.vue';
import PlayinLine from '../../components/PlayinLine.vue';
import { calendar, filters, selectFixtures, type Filter } from '../../lib/schedule';
import { api } from '../../lib/api';
import { visit, toggle, favorites, usePublicPage } from '../../lib/page';
import {
  short,
  clock,
  stage,
  days,
  dayOf,
  china,
  eventStatus,
  Unavailable,
  participants,
  focus,
  isLive,
  mask,
  isNext,
  type Game,
  type Tournament,
  type Table,
  type Team,
} from '../../lib/model';

const id = ref(''),
  event = ref<Tournament>(),
  rows = ref<Game[]>([]),
  table = ref<Table>();
const tab = ref('schedule'),
  selected = ref(''),
  received = ref(0),
  saved = ref<string[]>([]),
  team = ref('');
const tabs = [
  { key: 'schedule', name: '赛程' },
  { key: 'ranking', name: '积分榜' },
  { key: 'bracket', name: '晋级图' },
  { key: 'teams', name: '球队' },
  { key: 'media', name: '视频' },
];
const groups = computed(
  () =>
    table.value?.groups ||
    (table.value?.rows
      ? [{ groupKey: 'all', label: '积分排名', rows: table.value.rows, tieBreakRequired: false }]
      : []),
);
const rounds = computed(() => table.value?.rounds || table.value?.bracket?.rounds || []);
const teams = computed(() => participants(table.value, rows.value));
const playins = computed(() =>
  (table.value?.playinSlots ?? []).map((slot) => ({
    slot,
    game: rows.value.find((m) => m.publicMatchId === slot.publicMatchId),
  })),
);
const agenda = computed(() => calendar(rows.value, table.value?.playinSlots));
const filter = ref<Filter>('全部'),
  query = ref(''),
  teamQuery = ref(''),
  tableError = ref('');
const matchingTeams = computed(() =>
  teams.value.filter((t) => t.teamName.includes(teamQuery.value.trim())),
);
const followed = computed(() => new Set(teams.value.filter(following).map((t) => t.teamKey)));
const today = computed(() => china(now.value).slice(0, 10));
const filtered = computed(() => !!query.value.trim() || filter.value !== '全部');
function changeFilter(value: Filter) {
  filter.value = value;
  selected.value = '';
}
function reset() {
  query.value = '';
  changeFilter('全部');
}
const search = computed({
  get: () => query.value,
  set(value: string) {
    if (!query.value && value) selected.value = '';
    query.value = value;
  },
});
const qualifiers = computed(() => table.value?.roundOf16?.qualifiedTeams ?? []);
const games = computed(() =>
  selectFixtures(agenda.value, selected.value, filter.value, query.value, followed.value),
);
const highlights = computed(() =>
  selected.value && !filtered.value ? games.value.flatMap((r) => (r.game ? [r.game] : [])) : [],
);
const live = computed(() => highlights.value.find(isLive));
const upcoming = computed(() =>
  highlights.value.find((m) => isNext(m) && Date.parse(m.endsAt) > now.value),
);
const other = computed(() =>
  games.value.filter((r) => !r.game || (r.game !== live.value && r.game !== upcoming.value)),
);
const report = computed(() =>
  [...rows.value].reverse().find((m) => m.resultStatus === 'CONFIRMED' && !m.adjudication),
);
const videos = computed(() => rows.value.filter((m) => m.hasPublicVideo && !m.adjudication));
const teamGames = computed(() =>
  rows.value.filter((m) => m.home.teamKey === team.value || m.away.teamKey === team.value),
);
const label = computed(() =>
  rows.value.some(isLive) ? '比赛进行中' : event.value ? eventStatus(event.value) : '',
);
let allOnStart = false;
onLoad((q) => {
  id.value = q?.event || '';
  if (q?.tab === 'all' || q?.tab === 'live') allOnStart = true;
  if (q?.tab === 'live') filter.value = '进行中';
  if (q && tabs.some((t) => t.key === q.tab)) tab.value = q.tab;
});
onShareAppMessage(() =>
  event.value
    ? { title: event.value.name, path: '/pages/event/index?event=' + id.value }
    : { title: '小城市篮球', path: '/pages/home/index' },
);
function clear() {
  event.value = undefined;
  tableError.value = '';
  rows.value = [];
  table.value = undefined;
  team.value = '';
}
const { loading, error, removed, refresh, now } = usePublicPage(
  async (current) => {
    saved.value = favorites();
    const info = await api.event(id.value);
    if (!current()) return;
    const [matches, extra] = await Promise.all([
      api.schedule(id.value).then((items) => ({ items, at: Date.now() })),
      api.table(info).catch((e) => {
        if (e instanceof Unavailable) throw e;
        return undefined;
      }),
    ]);
    if (!current()) return;
    tableError.value = extra ? '' : '分组和晋级信息暂时无法读取，赛程仅显示已发布场次';
    const entries = calendar(matches.items, extra?.playinSlots);
    const keys = days(entries).map((d) => d.key);
    if (!event.value || (selected.value && !keys.includes(selected.value))) {
      const first = focus(matches.items).first;
      selected.value = allOnStart ? '' : (first && dayOf(first)) || keys[0] || '';
      allOnStart = false;
    }
    event.value = info;
    rows.value = matches.items;
    received.value = matches.at;
    table.value = extra;
    if (!teams.value.some((t) => t.teamKey === team.value)) team.value = '';
  },
  clear,
  () => (rows.value.some(isLive) ? 5000 : 15000),
);
function open(m: Game, media = false) {
  visit(id.value, m.publicMatchId, media ? 'media' : '');
}
function bracketMatch(mid?: string | null) {
  if (mid && rows.value.some((m) => m.publicMatchId === mid)) visit(id.value, mid);
}
function following(t: Team) {
  return saved.value.includes(id.value + '.' + t.teamKey);
}
function changeTeam(t: Team) {
  if (!error.value) saved.value = toggle(id.value, t);
}
</script>
<template>
  <view class="wrap">
    <NavBar title="赛事主页" />
    <view v-if="error" class="error"
      >{{ event ? '更新失败，正显示上次读取的赛程。' : '' }}{{ error
      }}<button v-if="!removed" @tap="refresh()">重新读取</button></view
    >
    <view v-if="loading && !event" class="section">正在读取赛事…</view>
    <view v-if="event">
      <view v-if="tableError" class="error"
        >{{ tableError }}<button @tap="refresh()">重试</button></view
      >
      <view class="card">
        <view class="cover venue-cover">
          <image class="photo" mode="aspectFill" src="/static/court.jpg" /><view class="shade" />
          <view class="front">
            <view class="flex kicker"
              ><text>{{ label }}</text
              >{{ short(event.startDate) }} — {{ short(event.endDate) }}</view
            >
            <view class="heading">{{ event.name }}</view>
            <view class="flex count"
              ><text>{{ teams.length }} 支球队</text
              ><text v-if="table?.groups?.length"> · {{ table.groups.length }} 个小组</text
              ><text v-if="agenda.length"> · {{ agenda.length }} 场</text
              ><button @tap="tab = 'teams'">关注球队</button></view
            >
          </view>
        </view>
        <VenueBar :venue="event.venueName" />
      </view>
      <view class="tabs"
        ><button
          v-for="item in tabs"
          :key="item.key"
          :class="{ active: tab === item.key }"
          @tap="tab = item.key"
        >
          {{ item.name }}
        </button></view
      >
      <view v-if="tab === 'schedule'">
        <view v-if="agenda.length" class="card strip">
          <DateStrip
            :rows="agenda"
            :today="today"
            :selected="selected"
            all
            @choose="selected = $event"
          />
          <view class="flex lookup">
            <image src="/static/search.svg" class="ico" />
            <input
              class="grow"
              v-model="search"
              placeholder="搜球队、组别、场次或场馆"
              maxlength="40"
              confirm-type="search"
            />
            <button v-if="filtered" class="link" @tap="reset">重置</button>
            <text v-else class="small">{{ games.length }} 场</text>
          </view>
          <view class="flex choices">
            <button
              v-for="f in filters"
              :key="f"
              :class="{ chosen: filter === f }"
              @tap="changeFilter(f)"
            >
              {{ f === '全部' ? '不限状态' : f }}
            </button>
          </view>
        </view>
        <view v-if="!games.length" class="section card">
          {{
            !agenda.length
              ? '暂无公开赛程'
              : filter === '关注' && !followed.size
                ? '还没有关注本届球队'
                : '当前条件下没有比赛'
          }}
          <button v-if="filter === '关注' && !followed.size" class="link" @tap="tab = 'teams'">
            选择球队
          </button>
          <button v-else-if="agenda.length" class="link" @tap="reset">查看全部赛程</button>
        </view>
        <view v-if="live" class="card panel current">
          <button class="full" @tap="open(live)">
            <view class="flex scoreboard"
              ><text class="tag hot">比赛中</text
              ><text v-if="!error">{{ clock(live, received, now) }}</text
              ><text class="small">{{ stage(live) }} {{ live.courtName }}</text></view
            >
            <ScoreBoard :game="live" />
          </button>
          <button class="cta" @tap="open(live)"><view class="play" />看比分</button>
        </view>
        <view v-if="upcoming" class="card panel next"
          ><view class="between"
            >下一场<text class="small">{{ stage(upcoming) }} {{ upcoming.courtName }}</text></view
          >
          <GameLine :game="upcoming" @choose="open(upcoming)"
        /></view>
        <view v-if="selected && !filtered && (report || videos.length)" class="title feedTitle"
          >赛事动态<button v-if="videos.length" class="small" @tap="tab = 'media'">
            更多 〉
          </button></view
        >
        <view v-if="selected && !filtered" class="flex feed">
          <button v-if="report" class="grow cover" @tap="open(report)">
            <image src="/static/drive.jpg" mode="aspectFill" class="photo" /><view
              class="shade"
            /><view class="front"
              >最新赛果<view class="cut"
                >{{ report.home.teamName }} {{ mask(report) }} {{ report.away.teamName }}</view
              ></view
            >
          </button>
          <button v-if="videos.length" class="grow cover" @tap="open(videos[0], true)">
            <image src="/static/layup.jpg" mode="aspectFill" class="photo" /><view
              class="shade"
            /><view class="front"
              >比赛视频<view class="cut"
                >{{ videos[0].home.teamName }} VS {{ videos[0].away.teamName }}</view
              ></view
            >
          </button>
        </view>
        <view v-if="other.length" class="card panel"
          ><view class="title"
            ><text>{{
              selected ? (live || upcoming ? '当日其他场次' : '当日赛程') : '全部赛程'
            }}</text
            ><text class="small">{{ other.length }} 场</text></view
          >
          <view v-for="(m, i) in other" :key="m.key">
            <view v-if="!selected && (!i || dayOf(m) !== dayOf(other[i - 1]))" class="dateLabel">{{
              dayOf(m) || '待排期'
            }}</view>
            <PlayinLine v-if="m.slot" :slot="m.slot" :game="m.game" @choose="open($event)" />
            <GameLine v-else-if="m.game" :game="m.game" @choose="open(m.game)" /> </view
        ></view>
      </view>
      <view v-else-if="tab === 'ranking'">
        <view v-if="!groups.length" class="card section">本届暂无积分榜</view>
        <view v-for="g in groups" :key="g.groupKey" class="card panel">
          <view class="title"
            >{{ g.label
            }}<text class="small">{{
              g.tieBreakRequired ? '同分待抽签' : '仅计已确认赛果'
            }}</text></view
          >
          <view class="line muted"
            ><text>排名</text><text class="grow">球队</text><text>胜 / 平 / 负</text
            ><text>积分</text></view
          >
          <view v-for="r in g.rows" :key="r.teamKey" class="line"
            ><text class="rank">{{ r.tied ? '并' : '' }}{{ r.rank ?? '—' }}</text
            ><text class="grow">{{ r.teamName }}</text
            ><text>{{ r.wins }} / {{ r.draws || 0 }} / {{ r.losses }}</text
            ><text class="rank">{{ r.leaguePoints }}</text></view
          >
        </view></view
      >
      <view v-else-if="tab === 'bracket'">
        <view v-if="!rounds.length && !playins.length && !qualifiers.length" class="card section"
          >暂无公开晋级对阵</view
        >
        <view v-if="playins.length" class="card panel">
          <view class="title"
            >十六强附加赛<text class="small">{{ playins.length }} 场</text></view
          >
          <PlayinLine
            v-for="item in playins"
            :key="item.slot.slotCode"
            :slot="item.slot"
            :game="item.game"
            @choose="open($event)"
          />
        </view>
        <view v-if="qualifiers.length" class="card panel">
          <view class="title"
            >十六强名单<text class="small">已确定 {{ qualifiers.length }} 支</text></view
          >
          <view v-for="q in qualifiers" :key="q.team.teamKey" class="line">
            <text class="grow">{{ q.team.teamName }}</text
            ><text class="small">{{ q.sourceLabel }}</text>
          </view>
        </view>
        <view v-for="r in rounds" :key="r.roundNo" class="card panel"
          ><view class="title">{{ r.label || '第' + r.roundNo + '轮' }}</view>
          <button
            v-for="s in r.slots"
            :key="s.positionNo"
            class="line"
            @tap="bracketMatch(s.publicMatchId)"
          >
            <text class="pair">{{ s.bye?.teamName || s.home?.teamName || '待定' }}</text
            ><text class="muted">{{ s.bye ? '轮空' : 'VS' }}</text
            ><text class="pair">{{ s.bye ? '' : s.away?.teamName || '待定' }}</text
            ><text v-if="s.winner" class="pill">{{ s.winner.teamName }} 胜</text>
          </button></view
        ></view
      >
      <view v-else-if="tab === 'teams'" class="card panel">
        <view class="title">参赛球队<text class="small">关注仅保存在本机</text></view>
        <view v-if="!teams.length" class="section">暂无公开球队</view>
        <view v-if="teams.length" class="flex lookup">
          <image src="/static/search.svg" class="ico" /><input
            class="grow"
            v-model="teamQuery"
            placeholder="输入村名或球队名"
            maxlength="40"
          />
          <button v-if="teamQuery" class="link" @tap="teamQuery = ''">清空</button>
        </view>
        <view v-if="teams.length && !matchingTeams.length" class="section">没有找到这支球队</view>
        <view v-for="t in matchingTeams" :key="t.teamKey">
          <view class="line"
            ><button class="team grow" @tap="team = team === t.teamKey ? '' : t.teamKey">
              {{ t.teamName }} {{ team === t.teamKey ? '−' : '＋' }}
            </button>
            <button class="link" :disabled="!!error" @tap="changeTeam(t)">
              {{ following(t) ? '取消关注' : '＋ 关注' }}
            </button></view
          >
          <view v-if="team === t.teamKey" class="teamGames">
            <GameLine
              v-for="m in teamGames"
              :key="m.publicMatchId"
              :game="m"
              dated
              @choose="open(m)"
            />
            <view class="section" v-if="!teamGames.length">暂无公开场次</view></view
          ></view
        >
      </view>
      <view v-else class="card panel">
        <view v-if="!videos.length" class="section">暂无已发布的比赛视频</view>
        <button v-for="m in videos" :key="m.publicMatchId" class="line" @tap="open(m, true)">
          {{ short(dayOf(m)) }} · {{ m.home.teamName }} VS {{ m.away.teamName }} 〉
        </button>
      </view>
      <!-- #ifdef MP-WEIXIN -->
      <button class="link full" open-type="share">分享赛事</button>
      <!-- #endif -->
    </view></view
  >
</template>
<style scoped>
.lookup {
  background: #f2f6fa;
  gap: 8px;
  min-height: 36px;
  padding: 0 10px;
  border-radius: 9px;
  margin: 6px 2px 2px;
  font-size: 14px;
}
.lookup input,
.choices button {
  min-height: 36px;
}
.choices button {
  flex: 1;
  font-size: 13px;
  color: #435772;
}
.choices .chosen {
  color: #b44407;
  background: #fff1e7;
  border-radius: 10px;
  font-weight: 700;
}
.venue-cover {
  min-height: 330rpx;
  padding: 16px 14px;
}
.venue-cover .shade {
  background: linear-gradient(90deg, #031735dd, #07183499 45%, transparent);
}
.kicker {
  font-size: 13px;
  gap: 9px;
}
.kicker text {
  color: #ffa459;
  font-weight: 700;
  border-right: 1px solid white;
  padding-right: 9px;
}
.kicker text::before {
  content: '';
  display: inline-block;
  width: 8px;
  height: 8px;
  background: #ff851b;
  border-radius: 50%;
  margin-right: 6px;
}
.heading {
  font-size: 23px;
  font-weight: 800;
  margin: 5px 0 10px;
  line-height: 1.4;
}
.count {
  font-size: 14px;
  gap: 4px;
  flex-wrap: wrap;
}
.count button {
  border-radius: 20px;
  border: 1px solid #fff9;
  padding: 5px 10px;
  font-size: 12px;
  margin-left: 8px;
}
.strip {
  padding: 4px;
}
.strip :deep(.dates) {
  background: white;
}
.full {
  width: 100%;
}
.scoreboard {
  gap: 10px;
  font-size: 15px;
  font-weight: 700;
  text-align: left;
  margin-bottom: 10px;
}
.scoreboard .small {
  margin-left: auto;
  text-align: right;
  max-width: 40%;
}
.current {
  padding: 9px 11px 6px;
}
.current .cta {
  margin: 4px auto 0;
  min-width: 132px;
  width: 40%;
}
.next {
  font-weight: 700;
  padding-bottom: 0;
}
.feedTitle {
  padding: 12px 5px 8px;
}
.feed {
  gap: 6px;
}
.feed .cover {
  height: 130px;
  border-radius: 11px;
  text-align: left;
}
.feed .shade {
  background: linear-gradient(transparent 34%, #03152be8);
}
.feed .front {
  position: absolute;
  left: 9px;
  right: 8px;
  bottom: 9px;
  font-weight: 650;
}
.feed .cut {
  font-size: 12px;
  font-weight: 400;
}
.rank {
  min-width: 30px;
  text-align: center;
  color: #b94600;
}
.dateLabel {
  margin: 12px 0 2px;
  background: #eef4fc;
  padding: 6px;
  font-weight: 650;
}
.team {
  text-align: left;
  min-height: 44px;
}
.teamGames {
  background: #f2f6fa;
  padding: 3px 5px;
}
</style>
