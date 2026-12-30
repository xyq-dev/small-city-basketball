import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Clock3,
  FileText,
  FolderOpen,
  Info,
  LayoutGrid,
  List,
  LoaderCircle,
  MapPin,
  PencilLine,
  Plus,
  Radio,
  Search,
  Settings2,
  ShieldCheck,
  Tag,
  Trophy,
  UsersRound,
  Video,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { OrgRole } from '@small-city-basketball/contracts';
import type { CreateEventInput, EventRecord, EventRepository, EventStatus } from './domain/types';
import {
  EVENT_FORMAT_LABELS as formatLabels,
  EVENT_STATUS_LABELS as statusLabels,
} from './domain/types';
import { AppError, eventRepository } from './domain/repository';
import { validateEventInput } from './domain/validation';
import type { ImportHistory } from './steward/schedule';
import type { RegistrationWorkspace } from './registration/shared';
import { TeamsPage, TeamDetailPage } from './registration/TeamsPages';
import { RegistrationIndexPage, EventRegistrationPage } from './registration/StaffPages';
import { LeaderHomePage, EntryDetailPage } from './registration/EntryPages';
import './registration/registration.css';
import { CourtsPage } from './scheduling/CourtsPage';
import { EventSchedulingPage, SchedulingIndexPage } from './scheduling/SchedulePages';
import './scheduling/scheduling.css';
import { ScoringIndexPage, EventScoringPage, ScoringWorkbenchPage } from './scoring/ScoringPages';
import './scoring/scoring.css';
import './viewing/viewing.css';
import { isBookingPath } from './booking/routes';
import type { ApiClient } from './api/client';
import { EventContextNav } from './registration/EventContextNav';
import { WorkDashboard } from './workspace/WorkDashboard';
import { WorkspaceHub } from './workspace/WorkspaceHubs';
import { activeWorkspaceGroup, workspaceNavigation } from './workspace/navigation';

const PosterStudioPage = lazy(() =>
  import('./poster-studio/PosterStudioPage').then((m) => ({ default: m.PosterStudioPage })),
);

const YuwangWorkspacePage = lazy(() =>
  import('./yuwang/YuwangWorkspacePage').then((m) => ({ default: m.YuwangWorkspacePage })),
);

const StorageSettingsPage = lazy(() =>
  import('./storage-settings/StorageSettingsPage').then((m) => ({
    default: m.StorageSettingsPage,
  })),
);
const WechatSettingsPage = lazy(() => import('./wechat-settings/WechatSettingsPage'));
const LocationSettingsPage = lazy(() =>
  import('./location-settings/LocationSettingsPage').then((m) => ({
    default: m.LocationSettingsPage,
  })),
);

const BookingPage = lazy(() =>
  import('./booking/BookingPages').then((m) => ({ default: m.BookingPage })),
);

const StandingsIndexPage = lazy(() =>
  import('./viewing/PrivatePages').then((viewing) => ({ default: viewing.StandingsIndexPage })),
);
const EventStandingsPage = lazy(() =>
  import('./viewing/PrivatePages').then((viewing) => ({ default: viewing.EventStandingsPage })),
);
const EventLifecyclePage = lazy(() =>
  import('./lifecycle/LifecyclePage').then((m) => ({ default: m.EventLifecyclePage })),
);
const EventGroupKnockoutPage = lazy(() =>
  import('./groups/GroupKnockoutPage').then((m) => ({ default: m.EventGroupKnockoutPage })),
);
const ChannelPage = lazy(() => import('./live/ChannelPage'));
const FanMediaPage = lazy(() =>
  import('./fan-media/FanMediaPage').then((m) => ({ default: m.FanMediaPage })),
);
const FanLibraryPage = lazy(() =>
  import('./fan-media/FanLibraryPage').then((m) => ({ default: m.FanLibraryPage })),
);
const OrgCommercePage = lazy(() =>
  import('./commerce/CommercePages').then((m) => ({ default: m.OrgCommercePage })),
);
const OrgMembershipPage = lazy(() =>
  import('./membership/MembershipPages').then((m) => ({ default: m.OrgMembershipPage })),
);
const DispatchOperationsPage = lazy(() =>
  import('./operations/DispatchPage').then((m) => ({ default: m.DispatchOperationsPage })),
);
const TrainingOperationsPage = lazy(() =>
  import('./operations/TrainingPage').then((m) => ({ default: m.TrainingOperationsPage })),
);
const InsuranceOperationsPage = lazy(() =>
  import('./operations/InsurancePage').then((m) => ({ default: m.InsuranceOperationsPage })),
);
const SponsorOperationsPage = lazy(() =>
  import('./operations/SponsorPage').then((m) => ({ default: m.SponsorOperationsPage })),
);
const EventKnockoutPage = lazy(() =>
  import('./knockout/KnockoutPage').then((m) => ({ default: m.EventKnockoutPage })),
);
const EventPlayerStatisticsPage = lazy(() =>
  import('./player-summary/PlayerStatisticsPage').then((m) => ({
    default: m.EventPlayerStatisticsPage,
  })),
);
const BroadcastIndexPage = lazy(() =>
  import('./overlay/PrivatePages').then((m) => ({ default: m.BroadcastIndexPage })),
);
const EventStewardPage = lazy(() => import('./steward/EventStewardPage'));
const DirectorPage = lazy(() => import('./director/DirectorPage'));
const CeremonyDirector = lazy(() => import('./director/CeremonyDirector'));
const MatchOverlayPage = lazy(() =>
  import('./overlay/PrivatePages').then((m) => ({ default: m.MatchOverlayPage })),
);
const overlayFallback = (
  <section className="panel registration-state" role="status">
    正在读取比分包装…
  </section>
);
const standingsFallback = (
  <section className="panel registration-state" role="status">
    正在读取排名工作台…
  </section>
);

const RepositoryContext = createContext<EventRepository>(eventRepository);
const useRepository = () => useContext(RepositoryContext);

export interface WorkspaceConfiguration {
  mode: 'mock' | 'api';
  organizationName: string;
  userDisplayName: string;
  role?: OrgRole;
  organizationSwitcher?: ReactNode;
  headerActions?: ReactNode;
  storageSettings?: {
    client: ApiClient;
    userId: string;
    platformOperator: boolean;
    identityKey: string;
  };
  posterStudio?: {
    scopeKey: string;
    canGenerateImages: boolean;
    onUnauthorized?: () => void;
  };
  yuwang?: {
    client: ApiClient;
    organizationId: string;
    identityKey: string;
    recoveryScope: string;
  };
  registration?: RegistrationWorkspace;
}
const defaultWorkspace: WorkspaceConfiguration = {
  mode: 'mock',
  organizationName: '城市体育',
  userDisplayName: '示例管理员',
};
const WorkspaceContext = createContext<WorkspaceConfiguration>(defaultWorkspace);
const useWorkspace = () => useContext(WorkspaceContext);
function mayCreate(workspace: WorkspaceConfiguration) {
  return (
    workspace.mode === 'mock' || workspace.role === 'ORG_OWNER' || workspace.role === 'ORG_ADMIN'
  );
}
function mayEdit(workspace: WorkspaceConfiguration, event: EventRecord) {
  return (
    event.status === 'DRAFT' &&
    (workspace.mode === 'mock' || event.permissions?.canEditDraft === true)
  );
}
function CreationDenied() {
  return (
    <section className="panel empty-state runtime-route-denied">
      <ShieldCheck size={30} />
      <h1>当前身份不能创建赛事</h1>
      <p>
        仅机构负责人和机构管理员可以创建赛事。你可以查看已分配的赛事，编辑权限由服务器按赛事授予。
      </p>
      <Link className="button button-secondary" to="/events">
        查看可见赛事
      </Link>
    </section>
  );
}

const statusTone: Record<EventStatus, string> = {
  DRAFT: 'neutral',
  REGISTRATION_OPEN: 'blue',
  REGISTRATION_CLOSED: 'neutral',
  SCHEDULED: 'amber',
  RUNNING: 'green',
  COMPLETED: 'neutral',
  ARCHIVED: 'neutral',
  CANCELLED: 'red',
};
const roadmap: Record<
  string,
  { title: string; phase: string; description: string; icon: LucideIcon; points: string[] }
> = {
  registration: {
    title: '报名审核',
    phase: 'P03',
    description: '把球队报名、名单和资格审核放在同一条清晰的流程中。',
    icon: ClipboardCheck,
    points: ['球队与球员自行补齐资料', '本届参赛名单独立保存', '支持外购保险凭证提交'],
  },
  schedule: {
    title: '抽签排赛',
    phase: 'P04',
    description: '兼顾公平与现场安排，让每一次调赛都有据可查。',
    icon: CalendarDays,
    points: ['种子队与分组抽签', '球队、场地和休息时间冲突检查', '手动调赛与赛程版本记录'],
  },
  teams: {
    title: '球队与球员',
    phase: 'P03',
    description: '长期积累球队资料，保留每届赛事各自的名单。',
    icon: UsersRound,
    points: ['球队长期档案', '球员邀请与本人资料', '参赛授权与隐私分开管理'],
  },
  staff: {
    title: '工作人员',
    phase: 'P02',
    description: '把合适的权限分配给本届赛事的每个工作人员。',
    icon: ShieldCheck,
    points: ['机构与赛事范围授权', '记录员、审核员和直播员分工', '跨机构数据隔离'],
  },
  broadcast: {
    title: '直播与 OBS',
    phase: 'P06',
    description: '记分数据与直播包装共用同一场比赛，OBS 负责导播与推流。',
    icon: Radio,
    points: ['OBS 浏览器源只读包装', '实时比分、节次与计时', '品牌与赞助素材展示'],
  },
  delivery: {
    title: '内容与交付',
    phase: 'P06',
    description: '让赛事结束后，成绩和精彩时刻都有完整的交付。',
    icon: Video,
    points: ['确认赛果与成绩册', '回放及事件集锦', '视频状态与用量记录'],
  },
  sponsors: {
    title: '赞助管理',
    phase: '后续阶段',
    description: '为机构品牌和赞助伙伴保留清晰、可核对的展示位置。',
    icon: Tag,
    points: ['冠名与素材管理', '赛事及直播展示位', '真实统计口径与交付记录'],
  },
  plan: {
    title: '套餐与用量',
    phase: '后续阶段',
    description: '软件办赛服务与视频用量分别管理。',
    icon: ChartNoAxesCombined,
    points: ['按届服务与人工开通', '额度与到期规则', '视频成本独立核算'],
  },
  settings: {
    title: '机构设置',
    phase: 'P02',
    description: '机构资料、品牌与工作人员权限将在业务基础阶段接入。',
    icon: Settings2,
    points: ['机构资料与品牌', '工作人员邀请', '权限与操作审计'],
  },
};

function CourtArt({ compact = false, tone = 0 }: { compact?: boolean; tone?: number }) {
  const colors =
    tone % 3 === 1
      ? ['#2B5970', '#163B52', '#BD9373']
      : tone % 3 === 2
        ? ['#53556E', '#272F4A', '#E09B6B']
        : ['#24465D', '#102C44', '#E17D4B'];
  const id = `court-${tone}-${compact ? 's' : 'l'}`;
  return (
    <svg
      className={`court-art ${compact ? 'compact' : ''}`}
      viewBox="0 0 600 220"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="300" y1="0" x2="300" y2="220" gradientUnits="userSpaceOnUse">
          <stop stopColor={colors[0]} />
          <stop offset="1" stopColor={colors[1]} />
        </linearGradient>
        <linearGradient id={`${id}-sun`} x1="400" y1="40" x2="400" y2="180">
          <stop stopColor={colors[2]} stopOpacity=".4" />
          <stop offset="1" stopColor={colors[2]} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M0 0h600v220H0z" />
      <circle cx="460" cy="78" r="102" fill={`url(#${id}-sun)`} />
      <g fill="#0C2337" opacity=".55">
        <path d="M0 95h27V63h19v32h18V48h28v47h24V71h23v24h15V42h20v53h31V61h29v34h24V51h21v44h24V74h25v21h18V37h22v58h29V61h18v34h25V48h28v47h23V69h18v26h36V34h28v61h21V57h22v38h27V77h27v18h35V61h30v34h15v125H0Z" />
      </g>
      <path d="M0 138h600" stroke="#B0CAD6" strokeOpacity=".14" />
      <g stroke="#D6E3E8" strokeOpacity=".4" strokeWidth="1.4" fill="none">
        <path d="m83 221 74-92h285l75 92M119 176h362M299 129v91" />
        <ellipse cx="299" cy="179" rx="50" ry="22" />
        <path d="m235 220 18-36h93l17 36M181 220c0-36 53-64 118-64s118 28 118 64" />
      </g>
      <g stroke="#BCCCD5" strokeWidth="2" opacity=".6">
        <path d="M451 98v62m-21-61h42v-21h-42z" />
        <path d="M440 100h20l-4 9h-12z" stroke="#F2A275" />
      </g>
      <g fill="#D4E2E9" opacity=".18">
        <circle cx="58" cy="47" r="1" />
        <circle cx="198" cy="20" r="1" />
        <circle cx="343" cy="35" r="1" />
      </g>
    </svg>
  );
}

function StatusBadge({ status }: { status: EventStatus }) {
  return (
    <span className={`status-badge ${statusTone[status]}`}>
      <span className="status-dot" />
      {statusLabels[status]}
    </span>
  );
}
function dateLabel(value: string) {
  return value.replaceAll('-', '.');
}
function dateRange(event: EventRecord) {
  return `${dateLabel(event.startDate)} — ${dateLabel(event.endDate)}`;
}
function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '暂时无法完成操作，请稍后重试。';
}

function useEvents(query = '', status: EventStatus | 'ALL' = 'ALL') {
  const repository = useRepository();
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void repository
      .list({ query, status })
      .then((data) => {
        if (active) setEvents(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, status, repository, retry]);
  return { events, loading, error, reload: () => setRetry((n) => n + 1) };
}

function LoadingState({ label = '正在读取赛事' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <LoaderCircle className="spin" size={23} />
      <span>{label}…</span>
    </div>
  );
}
function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty-state error-state" role="alert">
      <span className="empty-icon">
        <CircleHelp size={27} />
      </span>
      <h3>暂时无法读取</h3>
      <p>{message}</p>
      {onRetry && (
        <button className="button button-secondary" onClick={onRetry}>
          重新加载
        </button>
      )}
    </div>
  );
}
function EmptyState({ filtered = false, onClear }: { filtered?: boolean; onClear?: () => void }) {
  const canCreate = mayCreate(useWorkspace());
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <FolderOpen size={30} />
      </span>
      <h3>
        {filtered
          ? '没有找到符合条件的赛事'
          : canCreate
            ? '你的第一场赛事，从这里开始'
            : '当前没有可见赛事'}
      </h3>
      <p>
        {filtered
          ? '试试其他名称或状态，也可以清空筛选。'
          : canCreate
            ? '创建赛事草稿，逐步完善你的办赛计划。'
            : '请等待机构管理员分配赛事，或切换到其他已获授权的机构。'}
      </p>
      {filtered ? (
        <button className="button button-secondary" onClick={onClear}>
          清空筛选
        </button>
      ) : canCreate ? (
        <Link className="button button-primary" to="/events/new">
          <Plus size={17} />
          创建赛事
        </Link>
      ) : null}
    </div>
  );
}

function SectionTitle({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </div>
      {children}
    </div>
  );
}

function Dashboard() {
  const workspace = useWorkspace();
  const result = useEvents();
  return <WorkDashboard workspace={workspace} {...result} />;
}

function EventsPage() {
  const workspace = useWorkspace();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<EventStatus | 'ALL'>('ALL');
  const { events, loading, error, reload } = useEvents(query, status);
  const filtered = Boolean(query.trim() || status !== 'ALL');
  const clear = () => {
    setQuery('');
    setStatus('ALL');
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">EVENT MANAGEMENT</div>
          <h1>赛事管理</h1>
          <p>把每一届赛事安排妥当，让每一个主场被看见。</p>
        </div>
        {mayCreate(workspace) && (
          <Link className="button button-primary" to="/events/new">
            <Plus size={18} />
            创建赛事
          </Link>
        )}
      </div>
      {workspace.mode === 'api' && !mayCreate(workspace) && (
        <p className="runtime-readonly">
          当前身份不能创建赛事；仅可查看分配的赛事，草稿编辑以每场授权为准。
        </p>
      )}
      {workspace.registration && (
        <nav className="uir-event-directory" aria-label="赛事工作入口">
          {[
            { to: '/registration', label: '报名审核' },
            { to: '/scheduling', label: '赛程编排' },
            { to: '/scoring', label: '现场记分' },
            { to: '/standings', label: '积分排名' },
            { to: '/broadcast', label: '直播包装' },
          ].map((item) => (
            <Link key={item.to} to={item.to}>
              {item.label}
              <ChevronRight size={16} />
            </Link>
          ))}
        </nav>
      )}
      <section className="panel events-panel">
        <div className="list-toolbar">
          <div className="list-toolbar-title">
            <span className="round-icon">
              <Trophy size={18} />
            </span>
            <h2>全部赛事</h2>
            {!loading && !error && <span className="count-badge">{events.length}</span>}
          </div>
          <div className="list-filters">
            <label className="search-box">
              <Search size={17} />
              <input
                aria-label="搜索赛事"
                placeholder="搜索赛事名称"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button
                  className="icon-button compact"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                >
                  <X size={15} />
                </button>
              )}
            </label>
            <label className="select-wrapper">
              <span className="sr-only">赛事状态</span>
              <select
                aria-label="赛事状态"
                value={status}
                onChange={(event) => setStatus(event.target.value as EventStatus | 'ALL')}
              >
                <option value="ALL">全部状态</option>
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            {filtered && (
              <button className="clear-filters" onClick={clear}>
                清空筛选
              </button>
            )}
          </div>
        </div>
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : events.length === 0 ? (
          <EmptyState filtered={filtered} onClear={clear} />
        ) : (
          <>
            <div className="event-table-head" aria-hidden="true">
              <span>赛事名称</span>
              <span>比赛日期</span>
              <span>赛制 / 地点</span>
              <span>赛事状态</span>
              <span>操作</span>
            </div>
            <div className="event-table" aria-label="赛事列表">
              {events.map((event, index) => (
                <article className="event-table-row" key={event.id}>
                  <div className="event-name-cell">
                    <span className={`event-thumb thumb-${index % 3}`}>
                      <Trophy size={24} />
                    </span>
                    <div>
                      <Link to={`/events/${event.id}`}>{event.name}</Link>
                      <span className="event-subtitle">
                        {workspace.organizationName} ·{' '}
                        {workspace.mode === 'api' ? '机构赛事' : '演示赛事'}
                      </span>
                    </div>
                  </div>
                  <div className="table-dates">
                    <span>{dateLabel(event.startDate)}</span>
                    <span className="muted">至 {dateLabel(event.endDate)}</span>
                  </div>
                  <div className="table-venue">
                    <span>{formatLabels[event.format]}</span>
                    <span className="muted">
                      <MapPin size={12} />
                      {event.venueName || '地点待定'}
                    </span>
                  </div>
                  <div>
                    <StatusBadge status={event.status} />
                  </div>
                  <Link className="table-action" to={`/events/${event.id}`}>
                    管理
                    <ChevronRight size={14} />
                  </Link>
                </article>
              ))}
            </div>
            <div className="table-footer">
              <span>
                共 {events.length} 届赛事{filtered && ' · 当前筛选结果'}
              </span>
              <span>
                <ShieldCheck size={14} />
                {workspace.mode === 'api' ? '业务服务保存，刷新保留' : '演示数据，仅本次会话有效'}
              </span>
            </div>
          </>
        )}
      </section>
      <div className="tip-strip">
        <Info size={16} />
        <p>
          {workspace.registration
            ? '新建赛事先保存为草稿。进入报名审核设置规则，再按权限开放球队报名。'
            : '新建赛事将保存为草稿，可以在详情页继续编辑。报名、排赛和正式发布将在后续阶段开放。'}
        </p>
      </div>
    </>
  );
}

type FieldErrors = Partial<Record<keyof CreateEventInput, string>>;
const emptyInput = (): CreateEventInput => ({
  name: '',
  startDate: '',
  endDate: '',
  timezone: 'Asia/Shanghai',
  venueName: '',
  format: 'ROUND_ROBIN',
});
function EventForm({
  initial,
  onSave,
  onCancel,
  onConflictReload,
  editing = false,
}: {
  initial?: CreateEventInput;
  onSave: (input: CreateEventInput) => Promise<void>;
  onCancel: () => void;
  onConflictReload?: () => void;
  editing?: boolean;
}) {
  const [input, setInput] = useState<CreateEventInput>(initial ?? emptyInput);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  function change<K extends keyof CreateEventInput>(field: K, value: CreateEventInput[K]) {
    setInput((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    setFailure('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current || onConflictReload) return;
    const nextErrors = validateEventInput(input);
    setErrors(nextErrors);
    setFailure('');
    const firstError = Object.keys(nextErrors).find(
      (key) => nextErrors[key as keyof CreateEventInput],
    );
    if (firstError) {
      document.getElementById(`field-${firstError}`)?.focus();
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    try {
      await onSave(input);
    } catch (cause) {
      if (cause instanceof AppError && cause.fieldErrors) setErrors(cause.fieldErrors);
      setFailure(errorMessage(cause));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }
  const fieldProps = (name: keyof CreateEventInput) => ({
    id: `field-${name}`,
    'aria-invalid': Boolean(errors[name]),
    'aria-required': name !== 'venueName',
    'aria-describedby': errors[name] ? `error-${name}` : undefined,
  });
  const fieldError = (name: keyof CreateEventInput) =>
    errors[name] && (
      <span className="field-error" id={`error-${name}`}>
        {errors[name]}
      </span>
    );
  return (
    <form
      className="event-form"
      onSubmit={(event) => {
        void submit(event);
      }}
      noValidate
    >
      <div className="form-grid">
        <section className="panel form-main">
          <div className="form-section-title">
            <span className="step-number">01</span>
            <div>
              <h2>赛事基本信息</h2>
              <p>先保存草稿，其他办赛设置可在后续逐步完善。</p>
            </div>
          </div>
          <div className="form-fields">
            <label className="field-label" htmlFor="field-name">
              赛事名称 <span className="required">*</span>
            </label>
            <div className="text-input-wrap">
              <input
                {...fieldProps('name')}
                name="name"
                autoComplete="off"
                value={input.name}
                maxLength={160}
                placeholder="例如：2026 秋季城市联赛"
                onChange={(event) => change('name', event.target.value)}
              />
              <span className="input-counter">{Array.from(input.name).length}/80</span>
            </div>
            {fieldError('name')}
            <div className="field-hint">起一个让球员和观众容易记住的名字。</div>
            <div className="form-row">
              <div className="form-field">
                <label className="field-label" htmlFor="field-startDate">
                  开始日期 <span className="required">*</span>
                </label>
                <input
                  {...fieldProps('startDate')}
                  name="startDate"
                  type="date"
                  value={input.startDate}
                  onChange={(event) => change('startDate', event.target.value)}
                />
                {fieldError('startDate')}
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="field-endDate">
                  结束日期 <span className="required">*</span>
                </label>
                <input
                  {...fieldProps('endDate')}
                  name="endDate"
                  type="date"
                  value={input.endDate}
                  onChange={(event) => change('endDate', event.target.value)}
                />
                {fieldError('endDate')}
              </div>
            </div>
            <label className="field-label" htmlFor="field-venueName">
              比赛地点 <span className="optional">选填</span>
            </label>
            <div className="input-with-icon">
              <MapPin size={17} />
              <input
                {...fieldProps('venueName')}
                name="venueName"
                value={input.venueName ?? ''}
                maxLength={200}
                placeholder="填写球场或场馆名称"
                onChange={(event) => change('venueName', event.target.value)}
              />
            </div>
            {fieldError('venueName')}
            <div className="field-hint">尚未确定可以留空；填写地点不代表已预订场地。</div>
            <div className="timezone-field">
              <span>
                <Clock3 size={17} />
                赛事时区
              </span>
              <strong>
                中国标准时间 <span>Asia/Shanghai</span>
              </strong>
            </div>
            {fieldError('timezone')}
          </div>
        </section>
        <aside className="form-side">
          <section className="panel format-panel">
            <div className="form-section-title">
              <span className="step-number">02</span>
              <div>
                <h2>选择赛制</h2>
                <p>当前仅保存赛制配置</p>
              </div>
            </div>
            <fieldset className="format-options">
              <legend className="sr-only">赛事赛制</legend>
              {(
                [
                  {
                    value: 'ROUND_ROBIN',
                    label: '循环赛',
                    hint: '参赛球队按循环方式交锋',
                    icon: List,
                  },
                  {
                    value: 'GROUP_KNOCKOUT',
                    label: '分组后淘汰',
                    hint: '小组赛晋级后进行淘汰赛',
                    icon: LayoutGrid,
                  },
                  {
                    value: 'DOUBLE_ROUND_ROBIN',
                    label: '双循环',
                    hint: '每两队主客各赛一场',
                    icon: List,
                  },
                  {
                    value: 'SINGLE_ELIMINATION',
                    label: '单淘汰赛',
                    hint: '逐轮淘汰，直至决出冠军',
                    icon: Trophy,
                  },
                ] as const
              ).map(({ value, label, hint, icon: Icon }) => (
                <label
                  className={`format-option ${input.format === value ? 'selected' : ''}`}
                  key={value}
                >
                  <input
                    type="radio"
                    name="format"
                    value={value}
                    checked={input.format === value}
                    onChange={() => change('format', value)}
                  />
                  <span className="format-option-icon">
                    <Icon size={19} />
                  </span>
                  <span>
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </span>
                  <span className="radio-indicator">{input.format === value && <span />}</span>
                </label>
              ))}
            </fieldset>
            {fieldError('format')}
          </section>
          <div className="form-aside-note">
            <ShieldCheck size={21} />
            <div>
              <strong>先创建，再完善</strong>
              <p>保存后仅生成草稿。不会自动发布赛事、开放报名或产生任何费用。</p>
            </div>
          </div>
        </aside>
      </div>
      {(failure || onConflictReload) && (
        <div className="form-alert" role="alert">
          <CircleHelp size={19} />
          <div>
            <strong>保存未完成</strong>
            <p>{onConflictReload ? '赛事已被其他人更新，本次修改尚未保存。' : failure}</p>
            <span>
              {onConflictReload
                ? '已填写的内容仍保留。请先复制需要保留的内容，再读取最新赛事后重新编辑；取消或返回详情也会重新读取。'
                : '已填写的内容仍保留，请检查后重试。'}
            </span>
            {onConflictReload && (
              <button
                className="button button-secondary"
                type="button"
                disabled={submitting}
                onClick={onConflictReload}
              >
                放弃本次修改并读取最新赛事
              </button>
            )}
          </div>
        </div>
      )}
      <div className="form-actions">
        <span>
          <FileText size={16} />
          {editing ? '修改仅影响当前草稿' : '保存为赛事草稿'}
        </span>
        <div>
          <button
            className="button button-secondary"
            type="button"
            disabled={submitting}
            onClick={onCancel}
          >
            取消
          </button>
          <button
            className="button button-primary"
            type="submit"
            disabled={submitting || Boolean(onConflictReload)}
          >
            {submitting ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}{' '}
            {submitting ? '正在保存…' : editing ? '保存修改' : '保存草稿'}
          </button>
        </div>
      </div>
    </form>
  );
}

function NewEventPage() {
  const workspace = useWorkspace();
  const repository = useRepository();
  const navigate = useNavigate();
  const requestGeneration = useRef(0);
  useEffect(() => {
    requestGeneration.current += 1;
    return () => {
      requestGeneration.current += 1;
    };
  }, [repository]);
  async function save(input: CreateEventInput) {
    if (!mayCreate(workspace))
      throw new AppError('INVALID_EVENT_STATE', '当前身份没有创建赛事的权限');
    const generation = requestGeneration.current;
    const event = await repository.create(input);
    if (generation === requestGeneration.current) {
      navigate(`/events/${event.id}`, { state: { created: true } });
    }
  }
  if (!mayCreate(workspace)) return <CreationDenied />;
  return (
    <>
      <Link className="back-link" to="/events">
        <ChevronLeft size={16} />
        返回赛事列表
      </Link>
      <div className="page-heading">
        <div>
          <div className="eyebrow">CREATE YOUR NEXT EVENT</div>
          <h1>创建赛事</h1>
          <p>让新的一届，从一个好计划开始。</p>
        </div>
        <span className="draft-indicator">
          <span />
          新建草稿
        </span>
      </div>
      <EventForm onSave={save} onCancel={() => navigate('/events')} />
    </>
  );
}

function EventDetailPage() {
  const workspace = useWorkspace();
  const { id = '' } = useParams();
  const repository = useRepository();
  const location = useLocation();
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saved, setSaved] = useState(false);
  const [versionConflict, setVersionConflict] = useState(false);
  const requestGeneration = useRef(0);
  const created = Boolean((location.state as { created?: boolean } | null)?.created);
  useEffect(() => {
    let active = true;
    requestGeneration.current += 1;
    setEditing(false);
    setSaved(false);
    setVersionConflict(false);
    setEvent(null);
    setLoading(true);
    setError('');
    setNotFound(false);
    void repository
      .get(id)
      .then((record) => {
        if (active) setEvent(record);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(errorMessage(cause));
        setNotFound(cause instanceof AppError && cause.code === 'NOT_FOUND');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      requestGeneration.current += 1;
    };
  }, [id, repository, revision]);
  async function save(input: CreateEventInput) {
    if (!event) return;
    if (!mayEdit(workspace, event))
      throw new AppError('INVALID_EVENT_STATE', '当前身份没有编辑此草稿的权限');
    const generation = requestGeneration.current;
    try {
      const updated = await repository.updateDraft(event.id, input, event.version);
      if (generation !== requestGeneration.current) return;
      setEvent(updated);
      setEditing(false);
      setSaved(true);
    } catch (cause) {
      if (generation !== requestGeneration.current) return;
      if (cause instanceof AppError && cause.code === 'VERSION_CONFLICT') setVersionConflict(true);
      throw cause;
    }
  }
  function cancelEditing() {
    if (versionConflict) setRevision((n) => n + 1);
    else setEditing(false);
  }
  if (loading)
    return (
      <div className="panel">
        <LoadingState label="正在读取赛事详情" />
      </div>
    );
  if (error || !event)
    return (
      <>
        <Link className="back-link" to="/events">
          <ChevronLeft size={16} />
          返回赛事列表
        </Link>
        <div className="panel">
          {notFound ? (
            <div className="empty-state">
              <span className="empty-icon">
                <Search size={28} />
              </span>
              <h1>没有找到这届赛事</h1>
              <p>
                {workspace.mode === 'api'
                  ? '赛事不存在，或当前身份没有访问此赛事的权限。'
                  : '赛事可能不存在，或演示数据已在刷新后重置。'}
              </p>
              <Link className="button button-primary" to="/events">
                查看赛事列表
              </Link>
            </div>
          ) : (
            <ErrorState
              message={error || '赛事暂时不可用'}
              onRetry={() => setRevision((n) => n + 1)}
            />
          )}
        </div>
      </>
    );
  if (editing && mayEdit(workspace, event))
    return (
      <>
        <button className="back-link" onClick={cancelEditing}>
          <ChevronLeft size={16} />
          返回赛事详情
        </button>
        <div className="page-heading">
          <div>
            <div className="eyebrow">EDIT EVENT DRAFT</div>
            <h1>编辑赛事</h1>
            <p>完善基本资料，为这一届做好准备。</p>
          </div>
          <StatusBadge status={event.status} />
        </div>
        <EventForm
          key={`${event.id}-${event.version}`}
          initial={{
            name: event.name,
            startDate: event.startDate,
            endDate: event.endDate,
            timezone: event.timezone,
            venueName: event.venueName ?? '',
            format: event.format,
          }}
          editing
          onSave={save}
          onCancel={cancelEditing}
          onConflictReload={versionConflict ? () => setRevision((n) => n + 1) : undefined}
        />
      </>
    );
  return (
    <>
      <Link className="back-link" to="/events">
        <ChevronLeft size={16} />
        返回赛事列表
      </Link>
      {(created || saved) && (
        <div className="success-notice" role="status">
          <CheckCheck size={19} />
          {saved ? '修改已保存，列表与详情已更新。' : '赛事草稿已创建，可以继续完善基本信息。'}
        </div>
      )}
      <section className="event-detail-hero">
        <div className="detail-hero-copy">
          <div className="detail-kicker">
            <Trophy size={15} />
            {workspace.organizationName} <span>·</span> 赛事管理
          </div>
          <h1>{event.name}</h1>
          <div className="detail-hero-meta">
            <span>
              <CalendarDays size={15} />
              {dateRange(event)}
            </span>
            <span>
              <MapPin size={15} />
              {event.venueName || '地点待定'}
            </span>
          </div>
          <div className="detail-hero-actions">
            <StatusBadge status={event.status} />
            <span>{formatLabels[event.format]}</span>
          </div>
        </div>
        <div className="detail-hero-art">
          <CourtArt tone={1} />
        </div>
      </section>
      {workspace.registration && (
        <EventContextNav
          eventId={event.id}
          canManageChannels={event.permissions?.canManageEvent === true}
          canManageSchedule={
            !workspace.registration.teamContext &&
            event.permissions?.canManageEvent === true &&
            event.format === 'GROUP_KNOCKOUT'
          }
        />
      )}
      <div className="detail-grid">
        <section className="panel detail-info">
          <SectionTitle title="赛事基本信息">
            {mayEdit(workspace, event) && (
              <button
                className="button button-secondary button-small"
                onClick={() => {
                  setEditing(true);
                  setSaved(false);
                }}
              >
                <PencilLine size={15} />
                编辑草稿
              </button>
            )}
          </SectionTitle>
          <dl className="detail-fields">
            <div>
              <dt>赛事名称</dt>
              <dd>{event.name}</dd>
            </div>
            <div>
              <dt>开始日期</dt>
              <dd>{dateLabel(event.startDate)}</dd>
            </div>
            <div>
              <dt>结束日期</dt>
              <dd>{dateLabel(event.endDate)}</dd>
            </div>
            <div>
              <dt>赛事时区</dt>
              <dd>
                Asia/Shanghai <span>（中国标准时间）</span>
              </dd>
            </div>
            <div>
              <dt>比赛地点</dt>
              <dd>{event.venueName || '待定'}</dd>
            </div>
            <div>
              <dt>赛制配置</dt>
              <dd>{formatLabels[event.format]}</dd>
            </div>
            <div>
              <dt>当前状态</dt>
              <dd>
                <StatusBadge status={event.status} />
              </dd>
            </div>
            <div>
              <dt>资料版本</dt>
              <dd>v{event.version}</dd>
            </div>
          </dl>
          {!mayEdit(workspace, event) && (
            <div className="readonly-note">
              <Info size={16} />
              <p>
                {workspace.mode === 'api'
                  ? event.status === 'DRAFT'
                    ? '当前身份仅可查看此赛事，没有编辑草稿的权限。'
                    : '当前赛事资料只读；完赛、归档与重新开放请进入赛事生命周期。'
                  : '此为非草稿示例赛事，当前原型仅允许编辑草稿。正式状态流转将在后续接入。'}
              </p>
            </div>
          )}
        </section>
        <aside className="detail-side">
          <section className="panel detail-progress">
            <SectionTitle title="办赛准备" />
            <div className="prepared-item">
              <span className="prepared-icon">
                <Check size={17} />
              </span>
              <div>
                <strong>赛事基本信息</strong>
                <p>
                  {mayEdit(workspace, event)
                    ? '草稿已保存，可继续编辑'
                    : workspace.mode === 'api'
                      ? '机构资料，只读展示'
                      : '示例资料，只读展示'}
                </p>
              </div>
              <span className="prepared-tag">可体验</span>
            </div>
            {[
              {
                title: '机构与工作人员',
                note: workspace.mode === 'api' ? '身份与赛事授权已接入' : 'P02 规划中',
              },
              {
                title: '球队报名与名单',
                note: workspace.registration ? '进入报名审核配置与处理' : 'P03 规划中',
              },
              {
                title: '抽签与赛程',
                note: workspace.registration ? '单循环与正式发布已开放' : 'P04 规划中',
              },
            ].map(({ title, note }) => (
              <div className="prepared-item muted-item" key={title}>
                <span className="prepared-icon">
                  <Clock3 size={16} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{note}</p>
                </div>
              </div>
            ))}
          </section>
          <div className="mini-callout">
            <Info size={19} />
            <p>
              {workspace.mode === 'api'
                ? '赛事资料已由业务服务保存，刷新页面后保留。当前未接入收费、直播或保险购买。'
                : '本次演示数据保存在内存中，刷新页面后重置。保存草稿不会产生费用。'}
            </p>
          </div>
        </aside>
      </div>
      <section className="panel event-modules">
        <SectionTitle
          title="赛事功能"
          note={
            workspace.registration
              ? '报名、排赛、记分、排名、球员基础数据与完赛归档已开放。'
              : '以下模块按项目计划逐步开放，当前仅展示规划入口。'
          }
        />
        <div className="module-grid">
          {workspace.registration &&
            !workspace.registration.teamContext &&
            event.format === 'GROUP_KNOCKOUT' && (
              <Link className="module-card" to={`/events/${event.id}/groups`}>
                <Trophy size={24} />
                <div>
                  <h3>分组积分与淘汰晋级</h3>
                  <p>核对分组、处理同分抽签，按独立确认赛果发布晋级轮。</p>
                </div>
                <ArrowUpRight size={18} />
              </Link>
            )}
          {workspace.registration && !workspace.registration.teamContext && (
            <>
              {event.format === 'SINGLE_ELIMINATION' && (
                <Link className="module-card" to={`/events/${event.id}/knockout`}>
                  <span className="module-icon">
                    <ChartNoAxesCombined size={21} />
                  </span>
                  <div>
                    <h3>淘汰赛签位与晋级</h3>
                    <span>独立确认 · 逐轮发布 · 最终名次</span>
                  </div>
                  <ChevronRight size={16} />
                </Link>
              )}
              <Link className="module-card" to={`/events/${event.id}/lifecycle`}>
                <span className="module-icon">
                  <FolderOpen size={21} />
                </span>
                <div>
                  <h3>赛事生命周期</h3>
                  <span>完赛 · 归档 · 重新开放</span>
                </div>
                <ChevronRight size={16} />
              </Link>
              <Link className="module-card" to={`/events/${event.id}/player-statistics`}>
                <span className="module-icon">
                  <ChartNoAxesCombined size={21} />
                </span>
                <div>
                  <h3>球员基础数据榜</h3>
                  <span>有效确认 · 采集覆盖 · 共同名次</span>
                </div>
                <ChevronRight size={16} />
              </Link>
            </>
          )}
          {(['registration', 'schedule', 'broadcast', 'delivery'] as const).map((key) => {
            const item = roadmap[key]!;
            const Icon = item.icon;
            return (
              <Link
                className="module-card"
                to={
                  key === 'registration' && workspace.registration
                    ? `/events/${event.id}/registration`
                    : key === 'schedule' &&
                        workspace.registration &&
                        !workspace.registration.teamContext
                      ? `/events/${event.id}/scheduling`
                      : `/roadmap/${key}`
                }
                key={key}
              >
                <span className="module-icon">
                  <Icon size={21} />
                </span>
                <div>
                  <h3>{item.title}</h3>
                  <span>
                    {key === 'registration' && workspace.registration
                      ? '规则 · 审核 · 冻结'
                      : key === 'schedule' && workspace.registration
                        ? '单循环 · 安排 · 发布'
                        : `${item.phase} · 规划中`}
                  </span>
                </div>
                <ChevronRight size={16} />
              </Link>
            );
          })}
        </div>
      </section>
    </>
  );
}

function RoadmapPage() {
  const { module = '' } = useParams();
  const item = Object.hasOwn(roadmap, module) ? roadmap[module] : undefined;
  if (!item) return <NotFoundPage />;
  const Icon = item.icon;
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">BUILDING THE NEXT CHAPTER</div>
          <h1>{item.title}</h1>
          <p>{item.description}</p>
        </div>
      </div>
      <section className="panel roadmap-panel">
        <span className="roadmap-symbol">
          <Icon size={38} />
        </span>
        <span className="roadmap-phase">{item.phase} · 规划中</span>
        <h2>每一项能力，都按计划落地。</h2>
        <p>当前可体验赛事草稿创建与编辑，本模块尚未接入真实业务。</p>
        <div className="roadmap-points">
          {item.points.map((point) => (
            <span key={point}>
              <Check size={16} />
              {point}
            </span>
          ))}
        </div>
        <Link className="button button-primary" to="/events">
          先去管理赛事
          <ArrowRight size={17} />
        </Link>
      </section>
    </>
  );
}
function NotFoundPage() {
  return (
    <div className="panel">
      <div className="empty-state">
        <span className="empty-icon">
          <MapPin size={30} />
        </span>
        <h1>这个页面还没有开场</h1>
        <p>请返回工作总览，继续管理你的赛事。</p>
        <Link className="button button-primary" to="/">
          返回工作总览
        </Link>
      </div>
    </div>
  );
}

const channelMenuIcons = {
  home: LayoutGrid,
  events: Trophy,
  live: Video,
  library: FolderOpen,
  teams: UsersRound,
  services: CalendarDays,
  posters: PencilLine,
  applications: List,
  system: Settings2,
};

function WorkspaceLayout() {
  const workspace = useWorkspace();
  const repository = useRepository();
  const api = workspace.mode === 'api';
  const registration = workspace.registration;
  const teamWorkspace = Boolean(registration?.teamContext);
  const nav = workspaceNavigation(workspace);
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const activeGroup = activeWorkspaceGroup(location.pathname, teamWorkspace);
  const roleLabel = teamWorkspace
    ? '球队工作空间'
    : workspace.role
      ? {
          ORG_OWNER: '机构负责人',
          ORG_ADMIN: '机构管理员',
          EVENT_MANAGER: '赛事管理员',
          REVIEWER: '审核员',
          SCORER: '记录员',
          STREAMER: '直播员',
        }[workspace.role]
      : '工作空间';
  const isLive = activeGroup === 'live' && !teamWorkspace && !!registration;
  const isLibrary = activeGroup === 'library' && !teamWorkspace && !!registration;
  // Retain unsaved edits across internal links, never across users or organizations.
  const selectionSession = useMemo(
    () => ({}),
    [registration?.organizationId, registration?.userId, teamWorkspace],
  );
  const currentLabel = isLibrary
    ? '素材库'
    : location.pathname === '/system'
      ? '系统管理'
      : location.pathname === '/applications'
        ? '更多应用'
        : location.pathname === '/services'
          ? '同城服务'
          : location.pathname === '/yuwang' || location.pathname.startsWith('/yuwang/')
            ? '场馆预约'
            : location.pathname === '/posters' || location.pathname.startsWith('/posters/')
              ? location.pathname.replace(/\/$/, '') === '/posters/tournament'
                ? new URLSearchParams(location.search).get('view') === 'draw'
                  ? '抽签舞台'
                  : '赛程预演'
                : '海报制作'
              : location.pathname === '/system/storage'
                ? '系统设置 / 对象存储'
                : location.pathname === '/system/location' || location.pathname === '/system/wechat'
                  ? location.pathname === '/system/wechat'
                    ? '系统设置 / 微信小程序'
                    : '系统设置 / 定位与地图'
                  : location.pathname === '/commerce'
                    ? '套餐、订单与权益'
                    : location.pathname === '/membership'
                      ? '会员与权益'
                      : location.pathname === '/dispatch'
                        ? '跨城调度'
                        : location.pathname === '/training'
                          ? '培训排课'
                          : location.pathname === '/insurance'
                            ? '保险运营'
                            : location.pathname === '/sponsor-commerce'
                              ? '广告结算'
                              : location.pathname.endsWith('/groups')
                                ? '分组积分与淘汰晋级'
                                : location.pathname.endsWith('/lifecycle')
                                  ? '赛事生命周期'
                                  : location.pathname.endsWith('/knockout')
                                    ? '淘汰赛签位与晋级'
                                    : location.pathname.endsWith('/player-statistics')
                                      ? '球员基础数据榜'
                                      : location.pathname === '/broadcast' ||
                                          location.pathname.endsWith('/overlay')
                                        ? '直播与 OBS'
                                        : location.pathname === '/standings' ||
                                            location.pathname.endsWith('/standings')
                                          ? '排名与观赛'
                                          : location.pathname === '/scoring' ||
                                              /\/scoring$/.test(location.pathname)
                                            ? '记分与赛果'
                                            : location.pathname === '/courts'
                                              ? '机构场地'
                                              : location.pathname === '/scheduling' ||
                                                  /\/scheduling(?:\/|$)/.test(location.pathname)
                                                ? '抽签排赛'
                                                : location.pathname.startsWith('/entries/')
                                                  ? '报名详情'
                                                  : location.pathname === '/my-team' ||
                                                      teamWorkspace
                                                    ? '我的球队'
                                                    : location.pathname.startsWith('/teams')
                                                      ? '球队与球员'
                                                      : location.pathname === '/registration' ||
                                                          location.pathname.endsWith(
                                                            '/registration',
                                                          )
                                                        ? '报名审核'
                                                        : location.pathname === '/'
                                                          ? '工作台'
                                                          : location.pathname === '/events/new'
                                                            ? '创建赛事'
                                                            : location.pathname.startsWith(
                                                                  '/events/',
                                                                )
                                                              ? '赛事详情'
                                                              : location.pathname === '/events'
                                                                ? '赛事管理'
                                                                : (roadmap[
                                                                    location.pathname.split(
                                                                      '/',
                                                                    )[2] ?? ''
                                                                  ]?.title ?? '页面');
  useEffect(() => {
    setMenuOpen(false);
    document.title = `${currentLabel} · 小城市篮球`;
    window.scrollTo(0, 0);
  }, [location.pathname, currentLabel]);
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());
    const mobile = window.matchMedia?.('(max-width: 860px)');
    const onViewportChange = () => {
      if (!mobile?.matches) setMenuOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    mobile?.addEventListener('change', onViewportChange);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      mobile?.removeEventListener('change', onViewportChange);
      window.removeEventListener('keydown', onEscape);
    };
  }, [menuOpen]);
  function closeMenu() {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }
  function trapMenu(event: ReactKeyboardEvent<HTMLElement>) {
    if (!menuOpen) return;
    if (event.key !== 'Tab') return;
    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'a[href]:not([tabindex="-1"]),button:not([disabled]),select:not([disabled]),input:not([disabled]),summary',
      ),
    );
    const first = controls[0],
      last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  return (
    <div
      className={`app-shell uir-shell ${isLive ? 'channel-shell' : ''} ${isLibrary ? 'library-shell' : ''} ${api ? 'api-mode' : ''}`}
    >
      <a className="skip-link" href="#main-content">
        跳转至主要内容
      </a>
      {menuOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="关闭导航遮罩"
          onClick={closeMenu}
          tabIndex={-1}
        />
      )}
      <aside
        id="workspace-navigation"
        className={`sidebar ${menuOpen ? 'is-open' : ''}`}
        aria-label="机构工作台导航"
        role={menuOpen ? 'dialog' : undefined}
        aria-modal={menuOpen ? true : undefined}
        onKeyDown={trapMenu}
        onTransitionEnd={(event) => {
          if (
            menuOpen &&
            event.target === event.currentTarget &&
            event.propertyName === 'transform'
          ) {
            closeRef.current?.focus({ preventScroll: true });
          }
        }}
      >
        <div className="sidebar-brand">
          <Link
            to="/"
            tabIndex={menuOpen ? -1 : undefined}
            aria-label="小城市篮球工作总览"
            onClick={() => setMenuOpen(false)}
          >
            <span>
              <strong>小城市篮球</strong>
              <small>管理工作台</small>
            </span>
          </Link>
          <span className="uir-drawer-title">后台菜单</span>
          <button
            className="sidebar-close"
            ref={closeRef}
            onClick={closeMenu}
            aria-label="关闭导航"
          >
            关闭
          </button>
        </div>
        <p className="uir-drawer-identity">
          当前身份：{workspace.userDisplayName} · {roleLabel}
          {workspace.storageSettings?.platformOperator ? ' · 平台管理员' : ''}
        </p>
        <nav aria-label="主要导航">
          <span className="uir-nav-section uir-nav-organization-label">机构</span>
          <span className="uir-nav-section uir-nav-team-label">球队</span>
          {nav.some((item) => item.group === 'system') && (
            <span className="uir-nav-section uir-nav-platform-label">平台</span>
          )}
          {nav.map(({ group, label, to, hint }) => {
            const Icon = channelMenuIcons[group];
            return (
              <Link
                key={group}
                aria-label={label}
                to={to}
                onClick={() => setMenuOpen(false)}
                aria-current={activeGroup === group ? 'page' : undefined}
                className={`nav-item uir-nav-${group} ${activeGroup === group ? 'active' : ''}`}
              >
                {isLive && <Icon aria-hidden="true" size={21} />}
                <span>{label}</span>
                <small>{hint}</small>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="uir-workspace-context">
            {workspace.organizationSwitcher ?? (
              <p>
                {workspace.organizationName} · {teamWorkspace ? '当前球队' : '当前机构'}
              </p>
            )}
          </div>
          <div className="uir-account-links">
            <span>{workspace.userDisplayName}</span>
            {workspace.headerActions}
          </div>
          {api && (
            <a className="uir-mobile-account" href="/account/wechat">
              <strong>账号与安全</strong>
              <small>登录与密码</small>
            </a>
          )}
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="menu-trigger"
              ref={menuButtonRef}
              aria-label="打开导航"
              aria-expanded={menuOpen}
              aria-controls="workspace-navigation"
              onClick={() => setMenuOpen(true)}
            >
              菜单
            </button>
            {isLive ? (
              <div id="channel-event-picker" />
            ) : (
              <Link className="topbar-home" to="/">
                {workspace.organizationName} / {teamWorkspace ? '球队工作空间' : '机构工作空间'}
              </Link>
            )}
          </div>
          <span className="uir-mobile-brand">
            {isLive
              ? '直播管理'
              : location.pathname === '/'
                ? '小城市篮球'
                : currentLabel.split(' / ').at(-1)}
          </span>
          <div className="topbar-right">
            <span className="user-profile">
              {workspace.userDisplayName}
              <span className="uir-desktop-copy"> · {roleLabel}</span>
            </span>
          </div>
        </header>
        {!api && (
          <div className="demo-notice">
            <Info size={15} />
            <span>
              <strong>演示模式 · Mock 数据</strong>
              <span className="notice-separator">—</span>本次演示数据保存在内存中，刷新页面后重置。
            </span>
          </div>
        )}
        <main className="main-content" id="main-content" tabIndex={-1}>
          <Routes>
            <Route path="/system" element={<WorkspaceHub workspace={workspace} kind="system" />} />
            <Route
              path="/applications"
              element={<WorkspaceHub workspace={workspace} kind="applications" />}
            />
            <Route
              path="/services"
              element={<WorkspaceHub workspace={workspace} kind="services" />}
            />
            <Route
              path="/yuwang/*"
              element={
                workspace.yuwang ? (
                  <Suspense fallback={<p role="status">正在读取场馆预约…</p>}>
                    <YuwangWorkspacePage key={workspace.yuwang.identityKey} {...workspace.yuwang} />
                  </Suspense>
                ) : (
                  <section className="panel empty-state">
                    <ShieldCheck size={30} />
                    <h1>当前身份无法管理场馆预约</h1>
                    <p>请切换到有权限的机构负责人或机构管理员身份。</p>
                  </section>
                )
              }
            />
            <Route
              path="/posters/*"
              element={
                workspace.posterStudio ? (
                  <Suspense fallback={<p role="status">正在读取海报工作台…</p>}>
                    <PosterStudioPage
                      key={
                        workspace.storageSettings?.identityKey ?? workspace.posterStudio.scopeKey
                      }
                      {...workspace.posterStudio}
                    />
                  </Suspense>
                ) : (
                  <section className="panel empty-state">
                    <ShieldCheck size={30} />
                    <h1>当前身份无法使用海报工作台</h1>
                    <p>请使用平台管理员或机构负责人、机构管理员、赛事管理员账号。</p>
                  </section>
                )
              }
            />
            <Route
              path="/system/storage"
              element={
                workspace.storageSettings ? (
                  <Suspense fallback={<p role="status">正在读取对象存储设置…</p>}>
                    <StorageSettingsPage {...workspace.storageSettings} />
                  </Suspense>
                ) : (
                  <section className="panel empty-state">
                    <ShieldCheck size={30} />
                    <h1>当前身份无法管理平台存储</h1>
                    <p>对象存储仅限平台管理员配置，请使用具备平台权限的业务账号。</p>
                  </section>
                )
              }
            />
            <Route
              path="/system/wechat"
              element={
                workspace.storageSettings?.platformOperator ? (
                  <Suspense fallback={<p role="status">正在读取微信小程序配置…</p>}>
                    <WechatSettingsPage {...workspace.storageSettings} />
                  </Suspense>
                ) : (
                  <section className="panel empty-state">
                    <ShieldCheck size={30} />
                    <h1>仅平台管理员可配置微信小程序</h1>
                  </section>
                )
              }
            />
            <Route
              path="/system/location"
              element={
                workspace.storageSettings ? (
                  <Suspense fallback={<p role="status">正在读取定位与地图设置…</p>}>
                    <LocationSettingsPage {...workspace.storageSettings} />
                  </Suspense>
                ) : (
                  <section className="panel empty-state">
                    <ShieldCheck size={30} />
                    <h1>当前身份无法管理定位与地图</h1>
                    <p>定位与地图仅限平台管理员配置，请使用具备平台权限的业务账号。</p>
                  </section>
                )
              }
            />
            {registration && (
              <>
                <Route
                  path="/membership"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <OrgMembershipPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/commerce"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <OrgCommercePage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/dispatch"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <DispatchOperationsPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/training"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <TrainingOperationsPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/insurance"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <InsuranceOperationsPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/sponsor-commerce"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <SponsorOperationsPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/fan-library"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={<p role="status">正在读取素材库…</p>}>
                        <FanLibraryPage context={registration} session={selectionSession} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/events/:eventId/fan-media"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <FanMediaPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/events/:eventId/groups"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <EventGroupKnockoutPage context={registration} />
                      </Suspense>
                    )
                  }
                />
              </>
            )}
            <Route
              path="/"
              element={
                teamWorkspace && registration ? (
                  <LeaderHomePage context={registration} />
                ) : (
                  <Dashboard />
                )
              }
            />
            <Route
              path="/events"
              element={teamWorkspace ? <Navigate to="/my-team" replace /> : <EventsPage />}
            />
            <Route
              path="/events/new"
              element={teamWorkspace ? <Navigate to="/my-team" replace /> : <NewEventPage />}
            />
            <Route
              path="/events/:id"
              element={teamWorkspace ? <Navigate to="/my-team" replace /> : <EventDetailPage />}
            />
            {registration && (
              <>
                <Route
                  path="/teams"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <TeamsPage context={registration} />
                    )
                  }
                />
                <Route path="/teams/:teamId" element={<TeamDetailPage context={registration} />} />
                <Route
                  path="/registration"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <RegistrationIndexPage context={registration} repository={repository} />
                    )
                  }
                />
                <Route
                  path="/events/:eventId/registration"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <EventRegistrationPage context={registration} />
                    )
                  }
                />
                <Route
                  path="/scheduling"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <SchedulingIndexPage context={registration} repository={repository} />
                    )
                  }
                />
                <Route
                  path="/courts"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <CourtsPage context={registration} />
                    )
                  }
                />
                <Route
                  path="/events/:eventId/scheduling"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <EventSchedulingPage context={registration} />
                    )
                  }
                />
                <Route
                  path="/events/:eventId/scheduling/history/:revisionId"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <EventSchedulingPage context={registration} />
                    )
                  }
                />
                <Route
                  path="/scoring"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <ScoringIndexPage context={registration} />
                    )
                  }
                />
                <Route
                  path="/events/:eventId/scoring"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <EventScoringPage context={registration} />
                    )
                  }
                />
                <Route
                  path="/matches/:matchId/scoring"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <ScoringWorkbenchPage context={registration} />
                    )
                  }
                />
                <Route
                  path="/live"
                  element={
                    teamWorkspace || !registration.organizationId ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={<p role="status">正在读取直播管理…</p>}>
                        <ChannelPage
                          key={registration.userId + ':' + registration.organizationId}
                          organizationId={registration.organizationId}
                          client={registration.client}
                          repository={repository}
                        />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/broadcast"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={overlayFallback}>
                        <BroadcastIndexPage context={registration} repository={repository} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/matches/:matchId/overlay"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={overlayFallback}>
                        <MatchOverlayPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/standings"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <StandingsIndexPage context={registration} repository={repository} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/events/:eventId/knockout"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <EventKnockoutPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/events/:eventId/lifecycle"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <EventLifecyclePage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/events/:eventId/player-statistics"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <EventPlayerStatisticsPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/events/:eventId/standings"
                  element={
                    teamWorkspace ? (
                      <Navigate to="/my-team" replace />
                    ) : (
                      <Suspense fallback={standingsFallback}>
                        <EventStandingsPage context={registration} />
                      </Suspense>
                    )
                  }
                />
                <Route
                  path="/my-team"
                  element={
                    teamWorkspace ? (
                      <LeaderHomePage context={registration} />
                    ) : (
                      <Navigate to="/teams" replace />
                    )
                  }
                />
                <Route
                  path="/entries/:entryId"
                  element={<EntryDetailPage context={registration} />}
                />
              </>
            )}
            <Route path="/roadmap/:module" element={<RoadmapPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
        {!api && <footer className="workspace-footer">本地演示 · 示例数据</footer>}
      </div>
    </div>
  );
}

function RoutedWorkspace() {
  const workspace = useWorkspace();
  const repository = useRepository();
  const location = useLocation();
  const staff = workspace.registration;
  // Keep the last few imports in this signed-in workspace only, never in web storage.
  const imports = useMemo<ImportHistory>(
    () => new Map(),
    [staff?.userId, staff?.organizationId, staff?.teamContext],
  );
  if (/^\/events\/[^/]+\/steward\/?$/.test(location.pathname)) {
    if (!staff?.organizationId || staff.teamContext || workspace.mode !== 'api')
      return <Navigate to="/" replace />;
    return (
      <Suspense fallback={<p role="status">正在打开 AI 赛事管家…</p>}>
        <Routes>
          <Route
            path="/events/:eventId/steward"
            element={
              <EventStewardPage
                key={JSON.stringify([staff.userId, staff.organizationId, location.pathname])}
                client={staff.client}
                orgId={staff.organizationId}
                repository={repository}
                userName={workspace.userDisplayName}
                history={imports}
              />
            }
          />
        </Routes>
      </Suspense>
    );
  }
  if (
    /^\/(matches\/[^/]+\/director|events\/[^/]+\/ceremony-director)\/?$/.test(location.pathname)
  ) {
    const registration = workspace.registration;
    if (!registration?.organizationId || registration.teamContext)
      return <Navigate to="/" replace />;
    return (
      <Suspense fallback={overlayFallback}>
        <Routes>
          <Route
            path="/events/:eventId/ceremony-director"
            element={
              <CeremonyDirector
                key={registration.userId + ':' + registration.organizationId}
                client={registration.client}
                orgId={registration.organizationId}
                repository={repository}
              />
            }
          />
          <Route
            path="/matches/:matchId/director"
            element={
              <DirectorPage
                key={registration.userId + ':' + registration.organizationId}
                client={registration.client}
                orgId={registration.organizationId}
              />
            }
          />
        </Routes>
      </Suspense>
    );
  }
  if (isBookingPath(location.pathname)) {
    if (workspace.mode === 'api' && !workspace.registration?.client)
      return <p role="alert">当前预约服务上下文不可用，请重新登录。</p>;
    return (
      <Suspense
        fallback={
          <section className="panel registration-state" role="status">
            正在读取球员预约…
          </section>
        }
      >
        <BookingPage client={workspace.registration?.client} />
      </Suspense>
    );
  }
  return <WorkspaceLayout />;
}

export default function App({
  repository = eventRepository,
  workspace = defaultWorkspace,
}: {
  repository?: EventRepository;
  workspace?: WorkspaceConfiguration;
}) {
  return (
    <RepositoryContext.Provider value={repository}>
      <WorkspaceContext.Provider value={workspace}>
        <BrowserRouter>
          <RoutedWorkspace />
        </BrowserRouter>
      </WorkspaceContext.Provider>
    </RepositoryContext.Provider>
  );
}
