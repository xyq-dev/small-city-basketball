import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  EventRegistrationData,
  LocalBookingData,
  ScoringMatchSummary,
} from '@small-city-basketball/contracts';
import type { WorkspaceConfiguration } from '../App';
import type { EventRecord } from '../domain/types';
import { createRegistrationApi } from '../api/registration';
import { createScoringApi } from '../api/scoring';
import { createYuwangApi } from '../api/yuwang';

const dayKey = (value: string | Date) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
const timeLabel = (value: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
interface ReadState<T> {
  data?: T;
  loading: boolean;
  error: string;
}
const notAvailable = { loading: false, error: '当前工作空间未提供该项数据' };

export function WorkDashboard({
  workspace,
  events,
  loading,
  error,
  reload,
}: {
  workspace: WorkspaceConfiguration;
  events: EventRecord[];
  loading: boolean;
  error: string;
  reload: () => void;
}) {
  const [reviews, setReviews] = useState<ReadState<EventRegistrationData[]>>(notAvailable);
  const [matches, setMatches] = useState<ReadState<ScoringMatchSummary[]>>(notAvailable);
  const [bookings, setBookings] =
    useState<ReadState<{ items: LocalBookingData[]; limit: number }>>(notAvailable);
  const [retry, setRetry] = useState(0);
  const registration = workspace.registration;
  const yuwang = workspace.yuwang;
  useEffect(() => {
    let active = true;
    setReviews(notAvailable);
    setMatches(notAvailable);
    setBookings(notAvailable);
    if (loading || error) return;
    if (registration?.organizationId && !registration.teamContext) {
      const api = createRegistrationApi(registration.client, registration.organizationId);
      const scoring = createScoringApi(registration.client, registration.organizationId);
      setReviews({ loading: true, error: '' });
      setMatches({ loading: true, error: '' });
      // Each endpoint enforces the caller's event permissions. Never show a partial count as a total.
      const visible = events.filter(
        (event) => !['DRAFT', 'ARCHIVED', 'CANCELLED'].includes(event.status),
      );
      const collected: EventRegistrationData[] = [];
      let nextIndex = 0;
      async function readNext() {
        while (active && nextIndex < visible.length) {
          const event = visible[nextIndex++];
          const data = await api.registration(event!.id);
          collected.push(data);
        }
      }
      void Promise.all(Array.from({ length: Math.min(4, visible.length) }, () => readNext()))
        .then(() => collected)
        .then((data) => {
          if (active) setReviews({ data, loading: false, error: '' });
        })
        .catch((cause) => {
          if (active)
            setReviews({
              loading: false,
              error: cause instanceof Error ? cause.message : '报名待办读取失败',
            });
        });
      void scoring
        .matches()
        .then((data) => {
          if (active) setMatches({ data, loading: false, error: '' });
        })
        .catch((cause) => {
          if (active)
            setMatches({
              loading: false,
              error: cause instanceof Error ? cause.message : '赛程读取失败',
            });
        });
    }
    if (yuwang) {
      setBookings({ loading: true, error: '' });
      void createYuwangApi(yuwang.client, yuwang.organizationId)
        .bookings()
        .then((data) => {
          if (active) setBookings({ data, loading: false, error: '' });
        })
        .catch((cause) => {
          if (active)
            setBookings({
              loading: false,
              error: cause instanceof Error ? cause.message : '预约读取失败',
            });
        });
    }
    return () => {
      active = false;
    };
  }, [registration, yuwang, events, loading, error, retry]);
  const today = dayKey(new Date());
  // Approved cancellations retain the original match status in the API.
  const nonCancelledMatches = matches.data?.filter(
    (match) => match.status !== 'CANCELLED' && match.adjudication?.kind !== 'CANCELLED',
  );
  const todayMatches = nonCancelledMatches
    ?.filter((match) => dayKey(match.startsAt) === today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const pendingMatches = nonCancelledMatches?.filter(
    (match) => match.status === 'PENDING_CONFIRMATION' && !match.adjudication,
  );
  const pendingEventMatches = [...new Set(pendingMatches?.map((match) => match.eventId))].map(
    (eventId) => {
      const eventMatches = pendingMatches!.filter((match) => match.eventId === eventId);
      return { eventId, eventName: eventMatches[0]!.eventName, count: eventMatches.length };
    },
  );
  const todayBookings = bookings.data?.items.filter(
    (booking) =>
      dayKey(booking.startsAt) === today &&
      !['CANCELLED', 'DECLINED', 'EXPIRED'].includes(booking.status),
  );
  const pendingReviews = reviews.data?.filter((item) => item.counts.SUBMITTED > 0);
  const canCreate =
    workspace.mode === 'mock' || workspace.role === 'ORG_OWNER' || workspace.role === 'ORG_ADMIN';
  const metrics = [
    {
      label: '待审核报名',
      value: reviews.data?.reduce((sum, item) => sum + item.counts.SUBMITTED, 0),
      state: reviews,
      note: '核对名单与参赛资格',
      to: registration ? '/registration' : '/roadmap/registration',
    },
    {
      label: '待确认赛果',
      value: pendingMatches?.length,
      state: matches,
      note: '确认后更新正式榜单',
      to: registration ? '/scoring' : '/events',
    },
    {
      label: '今日预约',
      value:
        bookings.data && bookings.data.items.length < bookings.data.limit
          ? todayBookings?.length
          : undefined,
      state: bookings,
      note:
        bookings.data && bookings.data.items.length >= bookings.data.limit
          ? '列表已达上限，请进入预约核对'
          : '预约与付款状态分开',
      to: yuwang ? '/yuwang' : '/services',
    },
    {
      label: '正在进行的赛事',
      value: events.filter((event) => event.status === 'RUNNING').length,
      state: { loading, error },
      note: '查看全部赛事',
      to: '/events',
    },
  ];
  const ready = !loading && !error;
  return (
    <div className="uir-dashboard">
      <div className="uir-page-heading">
        <h1>
          <span className="uir-desktop-copy">今天，把比赛安排好</span>
          <span className="uir-mobile-copy">今日工作</span>
        </h1>
        <p className="uir-desktop-copy">
          {new Intl.DateTimeFormat('zh-CN', {
            timeZone: 'Asia/Shanghai',
            month: 'long',
            day: 'numeric',
            weekday: 'short',
          }).format(new Date())}{' '}
          · 先处理待办，再进入赛事
        </p>
        <p className="uir-mobile-copy">{workspace.organizationName} / 当前机构</p>
      </div>
      {loading ? (
        <section className="uir-empty" role="status">
          正在读取工作台…
        </section>
      ) : error ? (
        <section className="uir-empty" role="alert">
          <h2>暂时无法读取</h2>
          <p>{error}</p>
          <button className="button button-secondary" onClick={reload}>
            重新加载
          </button>
        </section>
      ) : (
        <>
          <section className="uir-metrics" aria-label="赛事概览">
            {metrics.map((metric, index) => (
              <Link
                className={`uir-metric ${index > 1 ? 'uir-desktop-metric' : ''}`}
                to={metric.to}
                key={metric.label}
              >
                <span>{metric.label}</span>
                <strong
                  aria-label={`${metric.label}：${metric.state.loading ? '读取中' : metric.state.error || metric.value === undefined ? '未读取' : metric.value}`}
                >
                  {metric.state.loading
                    ? '…'
                    : metric.state.error || metric.value === undefined
                      ? '—'
                      : String(metric.value).padStart(2, '0')}
                </strong>
                <small>
                  {metric.state.loading
                    ? '正在读取'
                    : metric.state.error
                      ? '进入页面核对'
                      : metric.note}
                </small>
              </Link>
            ))}
          </section>
          <section className="uir-work-panel uir-priorities">
            <div className="uir-section-heading">
              <h2>待处理</h2>
              <Link to="/events">查看全部</Link>
            </div>
            {pendingReviews?.map((item) => (
              <div className="uir-work-row" key={item.event.id}>
                <span>{item.event.name}</span>
                <strong>{item.counts.SUBMITTED} 支球队报名待审核</strong>
                <span>报名审核</span>
                <Link to={`/events/${item.event.id}/registration`}>去处理</Link>
              </div>
            ))}
            {pendingEventMatches.slice(0, 3).map((item) => (
              <div className="uir-work-row" key={item.eventId}>
                <span>{item.eventName}</span>
                <strong>{item.count} 场比赛等待赛果确认</strong>
                <span>赛果确认</span>
                <Link to={`/events/${item.eventId}/scoring`}>去处理</Link>
              </div>
            ))}
            {todayBookings?.slice(0, 2).map((booking) => (
              <div className="uir-work-row" key={booking.id}>
                <span>场馆预约</span>
                <strong>{booking.title}</strong>
                <span>预约核对</span>
                <Link to="/yuwang">查看预约</Link>
              </div>
            ))}
            {reviews.loading || matches.loading || bookings.loading ? (
              <p className="uir-panel-message" role="status">
                正在读取待办…
              </p>
            ) : reviews.error || matches.error || (yuwang && bookings.error) ? (
              <div className="uir-panel-message">
                <p>部分待办尚未读取，请进入对应业务核对。</p>
                {registration && (
                  <button
                    className="uir-text-button"
                    onClick={() => setRetry((value) => value + 1)}
                  >
                    重新读取待办
                  </button>
                )}
              </div>
            ) : !pendingReviews?.length && !pendingMatches?.length && !todayBookings?.length ? (
              <p className="uir-panel-message">当前可见资料中暂无待处理事项</p>
            ) : null}
          </section>
          <section className="uir-work-panel uir-today">
            <div className="uir-section-heading">
              <h2>今日赛程</h2>
              <Link to="/events">
                <span className="uir-desktop-copy">进入赛事中心</span>
                <span className="uir-mobile-copy">全部</span>
              </Link>
            </div>
            {matches.loading ? (
              <p className="uir-panel-message" role="status">
                正在读取今日赛程…
              </p>
            ) : matches.error ? (
              <div className="uir-panel-message">
                <p>今日赛程尚未读取</p>
                <p>{matches.error}</p>
                {registration && (
                  <button
                    className="uir-text-button"
                    onClick={() => setRetry((value) => value + 1)}
                  >
                    重新读取赛程
                  </button>
                )}
              </div>
            ) : todayMatches?.length ? (
              todayMatches.map((match) => (
                <div className="uir-work-row uir-match-row" key={match.matchId}>
                  <span>
                    {timeLabel(match.startsAt)} · {match.eventName}
                  </span>
                  <strong>
                    {match.homeTeamName} VS {match.awayTeamName}
                  </strong>
                  <span>
                    {match.courtName}
                    {match.adjudication?.kind === 'FORFEIT' ? ' · 弃权裁定' : ''}
                  </span>
                  <Link to={`/matches/${match.matchId}/scoring`}>
                    {match.adjudication?.kind === 'FORFEIT'
                      ? '查看弃权裁定'
                      : match.status === 'FINAL'
                        ? '查看赛果'
                        : match.status === 'PENDING_CONFIRMATION'
                          ? '确认赛果'
                          : '进入记分'}
                  </Link>
                </div>
              ))
            ) : (
              <p className="uir-panel-message">今日暂无已安排的比赛，进入赛事中心查看完整赛程。</p>
            )}
          </section>
        </>
      )}
      {ready && (
        <div className="uir-quick-actions">
          <Link
            className="button button-primary uir-desktop-copy"
            to={canCreate ? '/events/new' : '/events'}
          >
            {canCreate ? '创建赛事' : '进入赛事中心'}
          </Link>
          <Link className="button button-primary uir-mobile-copy" to="/events">
            进入赛事中心
          </Link>
          {workspace.posterStudio && (
            <Link className="button button-secondary uir-desktop-copy" to="/posters">
              制作赛事海报
            </Link>
          )}
          <Link className="button button-secondary" to={yuwang ? '/yuwang' : '/services'}>
            管理场馆时段
          </Link>
        </div>
      )}
    </div>
  );
}
