import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronDown,
  CircleUserRound,
  Info,
  LockKeyhole,
  Smartphone,
  Trophy,
  Video,
} from 'lucide-react';
import { ApiError, type ApiClient } from '../api/client';
import {
  channelProfile,
  relayLabel,
  relayWarning,
  validChannelName,
  validChannelId,
  type ChannelChange,
  type ChannelMatch,
  type ChannelProfile,
  type ChannelSettings,
} from '../api/channelProfile';
import type { EventRepository } from '../domain/types';
import { ResourceState, useResource } from '../registration/shared';
import { matchStatusLabels } from '../scoring/shared';
import cover from './cover.jpg';
import logo from './logo.png';
import './channel.css';

type Scope = { client: ApiClient; organizationId: string };
export default function ChannelPage({
  client,
  organizationId,
  repository,
}: Scope & { repository: EventRepository }) {
  const read = useCallback(
    async () => (await repository.list()).filter((e) => e.permissions?.canManageEvent === true),
    [repository],
  );
  const events = useResource(read);
  const [query, setQuery] = useSearchParams();
  if (!events.data) return <ResourceState {...events} />;
  const eventId =
    query.get('eventId') ??
    events.data.find((e) => e.status === 'RUNNING')?.id ??
    events.data[0]?.id;
  const selected = events.data.find((item) => item.id === eventId);
  const titleCounts = new Map<string, number>();
  for (const e of events.data) titleCounts.set(e.name, (titleCounts.get(e.name) ?? 0) + 1);
  const picker = (
    <label className="channel-picker">
      <Trophy size={21} aria-hidden="true" />
      <select
        aria-label="切换赛事"
        value={selected?.id || ''}
        onChange={(e) => setQuery({ eventId: e.target.value })}
      >
        {!selected && (
          <option value="" disabled>
            选择可管理的赛事
          </option>
        )}
        {events.data.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
            {titleCounts.get(e.name)! > 1 ? ' · ' + e.startDate : ''}
          </option>
        ))}
      </select>
      <ChevronDown size={16} aria-hidden="true" />
    </label>
  );
  const slot = document.getElementById('channel-event-picker');
  return (
    <div className="channel-page">
      {events.data.length > 0 && (slot ? createPortal(picker, slot) : picker)}
      <h1>直播管理</h1>
      {selected ? (
        <EventChannel
          key={selected.id}
          client={client}
          organizationId={organizationId}
          eventId={selected.id}
        />
      ) : (
        <section className="channel-card channel-empty">
          <h2>{events.data.length ? '无法管理这届赛事' : '暂无可管理的赛事'}</h2>
          <p>仅机构负责人、机构管理员或本届赛事管理员可以配置视频号。</p>
          <Link to="/events">返回赛事中心</Link>
        </section>
      )}
    </div>
  );
}

function EventChannel({ client, organizationId, eventId }: Scope & { eventId: string }) {
  const [profile, setProfile] = useState<ChannelProfile>();
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const writing = useRef(false);

  // Score changes never overwrite a draft. A concurrent settings change or
  // revoked access invalidates the entire editor, including its write-only key.
  const request = useCallback(
    async (change?: ChannelChange) => {
      if (writing.current || (!change && pending.current)) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      const timeout = setTimeout(() => controller.abort(), 20_000);
      if (change) {
        writing.current = true;
        setBusy(true);
        setNotice('');
      }
      try {
        const result = await channelProfile(
          client,
          organizationId,
          eventId,
          controller.signal,
          change,
        );
        if (pending.current !== controller) return;
        if (!change && profile && profile.version !== result.version) {
          setFailure('其他管理员已更新配置，请重新读取后核对。');
          return;
        }
        setProfile(result);
        if (change) setNotice('配置已保存');
      } catch (error) {
        if (pending.current !== controller) return;
        const status = error instanceof ApiError ? error.status : 0;
        setFailure(
          [401, 403, 404].includes(status)
            ? '无法访问此赛事，请核对本届管理权限。'
            : status === 409
              ? '配置已变更或本场推流正在使用，请重新核对。'
              : status === 422
                ? '配置无效，请核对视频号信息和推流模板。'
                : change
                  ? '提交结果未确认，重新读取后再操作。'
                  : '无法同步本届直播资料，请重新读取。',
        );
      } finally {
        clearTimeout(timeout);
        if (pending.current === controller) {
          pending.current = null;
          writing.current = false;
          setBusy(false);
        }
      }
    },
    [client, organizationId, eventId, profile],
  );

  useEffect(() => {
    if (failure) return;
    if (!profile) void request();
    const refresh = () => {
      if (!document.hidden) void request();
    };
    const timer = setInterval(refresh, 10_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      pending.current?.abort();
      pending.current = null;
    };
  }, [profile, request, failure]);

  if (failure || !profile)
    return (
      <ResourceState
        loading={!failure}
        error={failure}
        reload={() => {
          setFailure('');
          setProfile(undefined);
          setNotice('');
        }}
      />
    );
  return (
    <Editor
      profile={profile}
      busy={busy}
      notice={notice}
      clearNotice={() => setNotice('')}
      save={request}
    />
  );
}

function matchLabel(m: ChannelMatch) {
  const when = new Date(m.startsAt).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${when}　${m.homeTeamName} vs ${m.awayTeamName}　${m.courtName}`;
}
function fields({ name, finderUserName, enabled }: ChannelProfile): ChannelSettings {
  return { name, finderUserName, enabled };
}

function Editor({
  profile,
  busy,
  notice,
  clearNotice,
  save,
}: {
  profile: ChannelProfile;
  busy: boolean;
  notice: string;
  clearNotice: () => void;
  save: (change: ChannelChange) => Promise<void>;
}) {
  const [form, setForm] = useState(() => fields(profile));
  const [help, setHelp] = useState(false);
  const [error, setError] = useState('');
  const [listing, setListing] = useState(false);
  const [matchId, setMatchId] = useState(
    profile.matches.find((m) => m.status === 'LIVE')?.id ?? profile.matches[0]?.id ?? '',
  );
  const [push, setPush] = useState<'update' | 'clear'>();
  const [template, setTemplate] = useState('');
  const protocol = profile.templates.find((t) => t.key === template)?.protocol;
  const keyField = useRef<HTMLInputElement>(null);
  const matches = profile.matches;
  const match =
    matches.find((m) => m.id === matchId) ??
    (matchId ? undefined : (matches.find((m) => m.status === 'LIVE') ?? matches[0]));
  const canConfigure =
    match && ['LIVE', 'READY', 'SCHEDULED'].includes(match.status) && profile.templates.length > 0;
  function resetPush() {
    setPush(undefined);
    setTemplate('');
    if (keyField.current) keyField.current.value = '';
  }
  function choose(m: ChannelMatch) {
    setMatchId(m.id);
    resetPush();
    setListing(false);
    setError('');
    clearNotice();
  }
  function update(values: Partial<ChannelSettings>) {
    setForm((prev) => ({ ...prev, ...values }));
    setError('');
    clearNotice();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = form.name.trim(),
      finderUserName = form.finderUserName.trim();
    if (!validChannelName(name))
      return setError(
        '视频号名称限 1–40 个字，可用中文、字母、数字、空格、间隔号、短横线和下划线。',
      );
    if (!validChannelId(finderUserName))
      return setError('请填写以 sph 开头的视频号 ID，后接 5–64 位字母或数字。');
    if (finderUserName !== profile.finderUserName && matches.some((m) => m.pushConfigured))
      return setError('更换视频号前，请先保留原 ID 并逐场清除原推流配置。');
    const change: ChannelChange = {
      expectedVersion: profile.version,
      name,
      finderUserName,
      enabled: form.enabled,
    };
    if (push === 'update') {
      const publishKey = keyField.current?.value ?? '';
      if (!match || !canConfigure || !profile.templates.some((t) => t.key === template))
        return setError('请先选择本场有效的推流地址。');
      if (
        !publishKey ||
        /[\s\\#]/u.test(publishKey) ||
        publishKey.includes('://') ||
        publishKey.length > 1024
      )
        return setError('请输入本场推流密钥，请勿填写完整链接、空格或换行。');
      change.push = { matchId: match.id, templateKey: template, publishKey, protocol };
    } else if (push === 'clear') {
      if (!match?.pushConfigured) return setError('请重新核对本场配置。');
      change.push = { matchId: match.id, clear: true };
    }
    resetPush();
    update({ name, finderUserName });
    await save(change);
  }
  return (
    <>
      <nav className="channel-tabs" aria-label="直播管理">
        <button
          disabled={busy}
          aria-current={!listing ? 'page' : undefined}
          onClick={() => setListing(false)}
        >
          视频号配置
        </button>
        <button
          disabled={busy || !!push}
          aria-current={listing ? 'page' : undefined}
          onClick={() => setListing(true)}
        >
          直播场次
        </button>
        <Link to={'/events/' + encodeURIComponent(profile.eventId) + '/ceremony-director'}>
          开幕式导播
        </Link>
        <Link to={match ? '/matches/' + encodeURIComponent(match.id) + '/overlay' : '/broadcast'}>
          画面包装
        </Link>
      </nav>
      {listing ? (
        <section className="channel-card">
          <h2>直播场次</h2>
          {!matches.length && <p>本届暂无已发布场次。</p>}
          {matches.map((m) => (
            <button key={m.id} className="channel-list-item" onClick={() => choose(m)}>
              <span>{matchLabel(m)}</span>
              <small>
                {matchStatusLabels[m.status]} · {m.pushConfigured ? '已配置' : '未配置'} ›
              </small>
            </button>
          ))}
        </section>
      ) : (
        <div className="channel-grid">
          <form onSubmit={submit} autoComplete="off">
            <fieldset disabled={busy}>
              <section className="channel-card">
                <header>
                  <h2>主办方视频号</h2>
                  <button
                    type="button"
                    role="switch"
                    className="channel-toggle"
                    aria-checked={form.enabled}
                    onClick={() => update({ enabled: !form.enabled })}
                  >
                    <i />
                    展示直播入口
                  </button>
                </header>
                <label className="channel-field">
                  视频号名称
                  <input
                    value={form.name}
                    placeholder="填写视频号主页名称"
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </label>
                <div className="channel-field">
                  <label htmlFor="channel-id">视频号 ID</label>
                  <div className="channel-inline">
                    <input
                      id="channel-id"
                      placeholder="sph 开头的 ID"
                      value={form.finderUserName}
                      onChange={(e) => update({ finderUserName: e.target.value })}
                    />
                    <button type="button" aria-expanded={help} onClick={() => setHelp(!help)}>
                      如何获取？
                    </button>
                  </div>
                </div>
                {help && (
                  <p className="channel-tip">
                    使用管理员微信登录视频号助手，在首页复制视频号 ID。这里仅填写公开
                    ID，请勿粘贴推流密钥。
                  </p>
                )}
                <label className="channel-field">
                  观看方式
                  <select disabled>
                    <option>跳转视频号主页</option>
                  </select>
                </label>
                <p className="channel-tip">
                  <Info size={16} />
                  仅用于当前赛事，观众从主页进入直播间。
                </p>
              </section>
              <section className="channel-card">
                <header>
                  <h2>本场推流</h2>
                  <span className={'channel-state' + (match?.pushConfigured ? ' configured' : '')}>
                    {match?.pushConfigured ? '已配置' : '未配置'}
                  </span>
                </header>
                {matches.length ? (
                  <>
                    <label className="channel-field">
                      比赛场次
                      <select
                        aria-label="比赛场次"
                        value={match?.id || ''}
                        disabled={!!push}
                        onChange={(e) => {
                          const m = matches.find((item) => item.id === e.target.value);
                          if (m) choose(m);
                        }}
                      >
                        {!match && (
                          <option value="" disabled>
                            场次已更新，请重新选择
                          </option>
                        )}
                        {matches.map((m) => (
                          <option key={m.id} value={m.id}>
                            {matchLabel(m)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="channel-credential">
                      <p className="channel-tip">
                        <LockKeyhole size={16} />
                        {match?.pushConfigured ? '推流地址与密钥已隐藏' : '推流信息仅用于本场'}
                      </p>
                      <button
                        type="button"
                        disabled={!push && !canConfigure && !match?.pushConfigured}
                        onClick={() => {
                          if (push) resetPush();
                          else {
                            setMatchId(match!.id);
                            setPush('update');
                          }
                          setError('');
                          clearNotice();
                        }}
                      >
                        {push
                          ? '收起并放弃更改'
                          : match?.pushConfigured
                            ? '更新推流信息'
                            : '设置推流信息'}
                      </button>
                    </div>
                    {!canConfigure && (
                      <p className="channel-tip">
                        {!profile.templates.length
                          ? '暂无已核验推流地址，仍可保存视频号主页。'
                          : '当前场次不可新增推流配置。'}
                      </p>
                    )}
                    {push === 'update' && canConfigure && (
                      <>
                        <label className="channel-field">
                          推流地址
                          <select
                            aria-label="推流地址"
                            value={template}
                            onChange={(e) => setTemplate(e.target.value)}
                          >
                            <option value="">选择已核验地址</option>
                            {profile.templates.map((t) => (
                              <option value={t.key} key={t.key}>
                                {relayLabel(t.protocol)} · {t.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {protocol === 'rtmp' && (
                          <p className="channel-tip" role="alert">
                            {relayWarning}
                          </p>
                        )}
                        <label className="channel-field">
                          推流密钥
                          <input
                            key={template}
                            ref={keyField}
                            type="password"
                            autoComplete="new-password"
                            placeholder="仅写入，不回显"
                            maxLength={1024}
                          />
                        </label>
                      </>
                    )}
                    {push && match?.pushConfigured && (
                      <label className="channel-clear">
                        <input
                          type="checkbox"
                          checked={push === 'clear'}
                          onChange={(e) => setPush(e.target.checked ? 'clear' : 'update')}
                        />
                        保存时清除本场推流信息
                      </label>
                    )}
                  </>
                ) : (
                  <p className="channel-tip">
                    暂无已发布场次。保存本届视频号后，发布赛程即可按场配置。
                  </p>
                )}
                {error && <p role="alert">{error}</p>}
                <footer>
                  <span role="status">{notice}</span>
                  <button
                    type="button"
                    onClick={() => {
                      update(fields(profile));
                      resetPush();
                    }}
                  >
                    取消
                  </button>
                  <button type="submit" className="channel-primary">
                    {busy ? '保存中…' : '保存配置'}
                  </button>
                </footer>
              </section>
            </fieldset>
          </form>
          <Preview match={match} form={form} />
        </div>
      )}
    </>
  );
}

function Preview({ form, match }: { form: ChannelSettings; match?: ChannelMatch }) {
  return (
    <aside className="channel-card channel-preview">
      <h2>
        <Smartphone size={23} />
        小程序预览
      </h2>
      <div className="channel-screen">
        {match && (
          <>
            <div className="channel-cover">
              <img src={cover} alt="" />
              <span>{match.status === 'LIVE' ? '比赛中' : matchStatusLabels[match.status]}</span>
            </div>
            <div className="channel-score">
              <span>{match.homeTeamName}</span>
              <strong>{match.score ? `${match.score.home} – ${match.score.away}` : 'VS'}</strong>
              <span>{match.awayTeamName}</span>
            </div>
          </>
        )}
        {form.enabled &&
        validChannelName(form.name.trim()) &&
        validChannelId(form.finderUserName.trim()) ? (
          <>
            <div className="channel-host">
              <img src={logo} alt="" />
              <div>
                <strong>{form.name.trim()}</strong>
                <small>主办方视频号</small>
              </div>
            </div>
            <span className="channel-cta">
              <Video />
              去视频号主页
              <ArrowUpRight size={19} />
            </span>
            <p>进入主页后，点「直播中」观看比赛</p>
          </>
        ) : (
          <p className="channel-hidden">
            <CircleUserRound />
            {form.enabled ? '填写有效的视频号名称和 ID 后预览' : '直播入口已关闭'}
          </p>
        )}
      </div>
      {match?.status !== 'LIVE' && (
        <p className="channel-tip">
          比赛入口仅在比赛进行中向观众显示，开幕式入口可在「开幕式导播」中单独开启。
        </p>
      )}
    </aside>
  );
}
