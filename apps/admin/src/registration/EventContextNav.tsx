import { Link, useLocation } from 'react-router-dom';
import './event-workspace.css';

type EventSection =
  | 'steward'
  | 'overview'
  | 'registration'
  | 'scheduling'
  | 'scoring'
  | 'standings'
  | 'broadcast'
  | 'live'
  | 'fan-media';
/** Context navigation changes presentation only; each destination retains its own authorization. */
export function EventContextNav({
  eventId,
  active,
  canManageChannels,
  canManageSchedule,
}: {
  eventId: string;
  active?: EventSection;
  canManageChannels?: boolean;
  canManageSchedule?: boolean;
}) {
  const { pathname } = useLocation();
  const tabs: [EventSection, string, string][] = [
    ['overview', '概览', `/events/${eventId}`],
    ['registration', '报名审核', `/events/${eventId}/registration`],
    ['scheduling', '赛程编排', `/events/${eventId}/scheduling`],
    ['scoring', '现场记分', `/events/${eventId}/scoring`],
    ['standings', '积分排名', `/events/${eventId}/standings`],
    ['broadcast', '直播包装', '/broadcast'],
    ['fan-media', '球迷素材', `/events/${eventId}/fan-media`],
  ];
  if (canManageSchedule)
    tabs.splice(1, 0, ['steward', 'AI 赛事管家', `/events/${eventId}/steward`]);
  if (canManageChannels)
    tabs.push(['live', '直播管理', '/live?eventId=' + encodeURIComponent(eventId)]);
  return (
    <nav className="uir-event-tabs" aria-label="当前赛事工作区">
      {tabs.map(([key, label, to]) => {
        const selected = active
          ? active === key
          : pathname === to || (key !== 'overview' && pathname.startsWith(`${to}/`));
        return (
          <Link
            key={key}
            to={to}
            aria-current={selected ? 'page' : undefined}
            className={selected ? 'is-active' : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
