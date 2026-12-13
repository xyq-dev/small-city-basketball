import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { ApiError, createApiClient, createAuthApi } from '../api/client';
import { details, kinds, readPages, phases, regions, useRead } from './data';
import type { Query, Region, Row } from './data';
import './mobile.css';

const tabs = [
  ['home', '首页', '球场首页', 'COURTSIDE'],
  ['events', '赛事', '赛事日历', 'GAME DAY'],
  ['local', '同城', '同城服务', 'NEIGHBORHOOD'],
  ['teams', '球队', '我的球队', 'TEAM ROOM'],
  ['account', '我的', '个人中心', 'PLAYER ID'],
];
const asset = (key: string) => '/courtside/' + key + '.svg',
  route = (key: string) => (key === 'home' ? '/m' : '/m/' + key);
function Action({
  to,
  children,
  className,
}: {
  to: string;
  children: React.ReactNode;
  className?: string;
}) {
  return to.startsWith('/m/') || to === '/m' ? (
    <Link className={className} to={to}>
      {children}
    </Link>
  ) : (
    <a className={className} href={to}>
      {children}
    </a>
  );
}
function Notice({
  title,
  body,
  children,
  error = false,
}: {
  title: string;
  body?: string;
  children?: React.ReactNode;
  error?: boolean;
}) {
  return (
    <div className="cs-note" role={error ? 'alert' : 'status'}>
      <span className="cs-glyph">
        <Layers size={19} />
      </span>
      <div>
        <strong>{title}</strong>
        {body && <p>{body}</p>}
        {children}
      </div>
    </div>
  );
}
function Wait({ r }: { r: { error?: string; reload: () => void } }) {
  return r.error ? (
    <Notice title="读取未完成" body={r.error} error>
      <button onClick={r.reload}>重新读取</button>
    </Notice>
  ) : (
    <div className="cs-loading" role="status">
      正在读取…
    </div>
  );
}
// Bounded return points for public drill-downs. Store positions only,
// never rows, credentials or private team data. Revalidate against fresh cursors.
type ReturnPoint = { filter: string; count: number; href: string; top: number };
const ReturnContext = createContext<Map<string, ReturnPoint> | null>(null);
function Feed({ query, empty, hint }: { query: Query; empty: string; hint: string }) {
  const loc = useLocation(),
    point = useContext(ReturnContext),
    filter = JSON.stringify(query);
  const [back, setBack] = useState(() =>
    point?.get(loc.key)?.filter === filter ? point.get(loc.key) : undefined,
  );
  const root = useRef<HTMLDivElement>(null),
    restored = useRef(false);
  const [cursor, setCursor] = useState(''),
    [pages, setPages] = useState(0),
    [prior, setPrior] = useState<Row[]>([]);
  const limit = cursor ? 1 : back?.count || 1;
  const r = useRead(JSON.stringify([query, cursor, limit]), (s, renew) =>
      readPages(query, cursor, limit, s, renew),
    ),
    rows = [...new Map([...prior, ...(r.data?.rows ?? [])].map((x) => [x.id, x])).values()];
  useEffect(() => {
    if (!back || !r.data || restored.current) return;
    restored.current = true;
    const a = Array.from(root.current?.querySelectorAll('a') || []).find(
      (el) => el.getAttribute('href') === back.href,
    );
    if (a) {
      a.focus({ preventScroll: true });
      window.scrollTo(0, a.getBoundingClientRect().top + window.scrollY - back.top);
    }
  }, [back, r.data]);
  return (
    <div
      className="cs-feed"
      ref={root}
      onClickCapture={(e) => {
        if (
          !point ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey ||
          e.button !== 0 ||
          (query.type !== 'local' && query.type !== 'search')
        )
          return;
        const a = e.target instanceof Element ? e.target.closest('a') : null;
        const href = a?.getAttribute('href');
        if (a && href?.startsWith('/m/')) {
          point.delete(loc.key);
          if (point.size >= 20) point.delete(point.keys().next().value!);
          point.set(loc.key, {
            filter,
            count: pages + (r.data?.count || 0),
            href,
            top: a.getBoundingClientRect().top,
          });
        }
      }}
    >
      {rows.map((x) => {
        const info = (
          <>
            <small>{x.tag}</small>
            <h3>{x.title}</h3>
            {x.body && <p>{x.body}</p>}
          </>
        );
        return x.url ? (
          <Action key={x.id} className="cs-card" to={x.url}>
            <div>{info}</div>
            <ChevronRight size={18} />
          </Action>
        ) : (
          <article key={x.id} className="cs-card">
            <div>{info}</div>
          </article>
        );
      })}
      {!r.data ? <Wait r={r} /> : !rows.length && <Notice title={empty} body={hint} />}
      {!cursor && back && limit > 1 && r.error && (
        <button
          onClick={() => {
            point?.delete(loc.key);
            setBack(undefined);
          }}
        >
          从第一页重新读取
        </button>
      )}
      {r.data?.next && (
        <button
          onClick={() => {
            setPages(pages + r.data!.count);
            setPrior(rows);
            setCursor(r.data!.next);
          }}
        >
          加载更多
        </button>
      )}
    </div>
  );
}
function RegionSheet({
  value,
  select,
  close,
}: {
  value?: Region;
  select: (r?: Region) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    y = useRef<number | null>(null),
    [q, set] = useState(''),
    [size, limit] = useState(60);
  const r = useRead('regions', regions),
    items = r.data?.filter((t) => t.label.includes(q.trim())) || [];
  useEffect(() => {
    const d = ref.current!,
      before = document.activeElement as HTMLElement,
      overflow = document.body.style.overflow;
    d.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      d.close();
      document.body.style.overflow = overflow;
      before?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="cs-sheet"
      aria-labelledby="cs-region-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && e.clientY < ref.current!.getBoundingClientRect().top)
          close();
      }}
    >
      <div
        className="cs-grip"
        aria-hidden="true"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          y.current = e.clientY;
        }}
        onPointerMove={(e) => {
          if (
            y.current !== null &&
            ref.current &&
            !matchMedia('(prefers-reduced-motion: reduce)').matches
          )
            ref.current.style.translate = '0 ' + Math.max(0, e.clientY - y.current) + 'px';
        }}
        onPointerUp={(e) => {
          if (ref.current) ref.current.style.translate = '';
          if (y.current != null && e.clientY - y.current > 60) close();
          y.current = null;
        }}
        onPointerCancel={() => {
          if (ref.current) ref.current.style.translate = '';
          y.current = null;
        }}
      />
      <header>
        <h2 id="cs-region-title">选择地区</h2>
        <button aria-label="关闭地区选择" onClick={close}>
          <X size={18} />
        </button>
      </header>
      <label className="cs-find">
        <Search size={18} />
        <input
          aria-label="搜索地区"
          placeholder="搜索省、市、区县"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            limit(60);
          }}
        />
      </label>
      <section>
        <button onClick={() => select()}>全部地区{!value && <Check size={17} />}</button>
        {!r.data ? (
          <Wait r={r} />
        ) : !items.length ? (
          <p>没有匹配的地区</p>
        ) : (
          items.slice(0, size).map((t) => (
            <button key={t.regionId} onClick={() => select(t)}>
              {t.label}
              {value?.regionId === t.regionId && <Check size={17} />}
            </button>
          ))
        )}
        {items.length > size && <button onClick={() => limit(size + 60)}>显示更多</button>}
      </section>
    </dialog>
  );
}
function Hero() {
  return (
    <section className="cs-hero">
      <img alt="" src={asset('court-edition')} />
      <small>●　COURTSIDE　/　城市球场</small>
      <h2>让热爱，有主场</h2>
      <p>在小城市，把每一场球打精彩。</p>
      <b>SCB　 /　 BASKETBALL CLUB</b>
    </section>
  );
}
function Quick() {
  return (
    <div className="cs-quick">
      {[
        ['看赛事', 'event', '/m/events'],
        ['找球场', 'court', '/m/local?kind=COURT'],
        ['找球员', 'player', '/m/search?kind=PLAYER'],
        ['同城服务', 'local', '/m/local'],
      ].map(([label, icon, to]) => (
        <Action key={label} to={to}>
          <img src={asset('service-' + icon)} alt="" />
          {label}
        </Action>
      ))}
    </div>
  );
}
function Games({ home, region }: { home: boolean; region?: Region }) {
  const [params, update] = useSearchParams(),
    s = params.get('stage') || '',
    stage = Object.hasOwn(phases, s) ? s : 'LIVE',
    query: Query = { type: 'event', stage, region };
  return (
    <>
      {home && (
        <>
          <Hero />
          <Quick />
        </>
      )}
      <Link className="cs-find" to="/m/search">
        <Search size={18} />
        搜索公开赛事、球队、球员
      </Link>
      <div className="cs-label">
        <h2>{home ? '赛场速览' : '公开赛事'}</h2>
        {home && (
          <Link to={'/m/events?stage=' + stage}>
            全部赛事 <ArrowUpRight size={14} />
          </Link>
        )}
      </div>
      <div
        className="cs-segment"
        style={{ '--index': Object.keys(phases).indexOf(stage) } as React.CSSProperties}
      >
        {Object.entries(phases).map(([k, v]) => (
          <button
            aria-pressed={k === stage}
            key={k}
            onClick={() => update({ stage: k }, { replace: true })}
          >
            {v}
          </button>
        ))}
      </div>
      <Feed
        key={JSON.stringify(query)}
        query={query}
        empty="暂无该阶段的公开赛事"
        hint="切换赛事阶段或地区再看看。"
      />
    </>
  );
}
function Local({ region }: { region?: Region }) {
  const [params, update] = useSearchParams(),
    k = params.get('kind') || '',
    kind = Object.hasOwn(kinds, k) ? k : '',
    query: Query = { type: 'local', kind, region };
  return (
    <>
      <label className="cs-select">
        服务类型
        <select value={kind} onChange={(e) => update({ kind: e.target.value }, { replace: true })}>
          <option value="">全部服务</option>
          {Object.entries(kinds).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <h2>已发布服务</h2>
      <Feed
        key={JSON.stringify(query)}
        query={query}
        empty="暂无匹配的服务"
        hint="试试其他服务类型或地区。"
      />
    </>
  );
}
function Detail({ kind, id }: { kind: string; id: string }) {
  const r = useRead(kind + '/' + id, (s) => details(kind, id, s));
  return !r.data ? (
    <Wait r={r} />
  ) : (
    <>
      <article className="cs-block">
        <h2>{r.data.title}</h2>
        <p>{r.data.body}</p>
        <p>{r.data.note}</p>
      </article>
      <h2>{r.data.heading}</h2>
      <div className="cs-block">
        {r.data.lines.length ? r.data.lines.map((t, i) => <p key={i}>{t}</p>) : '暂无公开时段'}
      </div>
      {kind === 'local' && <p>预约请在小城市篮球微信小程序的同城页办理。</p>}
    </>
  );
}
function Find() {
  const [p, update] = useSearchParams(),
    term = p.get('q') || '',
    kind = p.get('kind') === 'PLAYER' ? 'PLAYER' : p.get('kind') === 'TEAM' ? 'TEAM' : 'ALL',
    [q, set] = useState(term);
  return (
    <>
      <form
        className="cs-find"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: q.trim(), kind }, { replace: true });
        }}
      >
        <Search size={18} />
        <input
          aria-label="搜索关键词"
          placeholder="输入名称"
          value={q}
          maxLength={40}
          onChange={(e) => set(e.target.value)}
        />
        <button>搜索</button>
      </form>
      <p>
        在全部地区搜索公开
        {kind === 'PLAYER' ? '球员' : kind === 'TEAM' ? '球队' : '赛事、球队和球员'}。
      </p>
      {term && (
        <Feed
          key={kind + term}
          query={{ type: 'search', term, kind }}
          empty="没有匹配的记录"
          hint="换个关键词试试。"
        />
      )}
    </>
  );
}
const auth = createAuthApi(createApiClient());
function Personal({ teams }: { teams: boolean }) {
  const r = useRead('session', async () => {
    try {
      return await auth.session();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [org, setOrg] = useState(''),
    pending = useRef(false);
  async function submit(form?: HTMLFormElement) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (form) {
        const v = new FormData(form);
        await auth.login(String(v.get('user')).trim(), String(v.get('password')));
        form.reset();
      } else await auth.logout();
      window.dispatchEvent(new Event('cs-session'));
    } catch {
      setError(
        form ? '登录未完成，请检查填写的信息或稍后重试。' : '退出未确认，请重新核对登录状态。',
      );
      r.reload();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    const refresh = () => r.reload();
    window.addEventListener('cs-session', refresh);
    const refocus = () => {
      if (r.data) refresh();
    };
    window.addEventListener('pageshow', refocus);
    window.addEventListener('focus', refocus);
    return () => {
      window.removeEventListener('cs-session', refresh);
      window.removeEventListener('pageshow', refocus);
      window.removeEventListener('focus', refocus);
    };
  }, [r.data]);
  const u = r.data,
    orgId = u?.organizations.find((x) => x.id === org)?.id || u?.organizations[0]?.id;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {u === undefined ? (
        <Wait r={r} />
      ) : !u ? (
        <form
          className="cs-block"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <small>SCB　/　MEMBER</small>
          <h2>{teams ? '登录查看球队' : '登录球场'}</h2>
          <label>
            邮箱或用户名
            <input autoComplete="username" name="user" required />
          </label>
          <label>
            密码
            <input autoComplete="current-password" type="password" name="password" required />
          </label>
          <button className="cs-primary" disabled={busy}>
            {busy ? '正在登录…' : '登录'}
          </button>
        </form>
      ) : u.passwordChangeRequired ? (
        <Notice title="请先修改密码">
          <a href="/">前往账号安全</a>
        </Notice>
      ) : teams ? (
        <>
          {u.teamContexts.length > 0 && (
            <div className="cs-block">
              <h2>关联球队</h2>
              {u.teamContexts.map((t) => (
                <p key={t.orgId + t.teamId}>
                  {t.teamName} · {t.organizationName}
                </p>
              ))}
            </div>
          )}
          {orgId ? (
            <>
              <label className="cs-select">
                所属机构
                <select value={orgId} onChange={(e) => setOrg(e.target.value)}>
                  {u.organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              <Feed
                key={orgId}
                query={{ type: 'team', org: orgId }}
                empty="暂无机构球队"
                hint="可切换所属机构查看。"
              />
            </>
          ) : (
            !u.teamContexts.length && (
              <Notice title="暂无关联球队" body="接受球队邀请后可在这里查看。" />
            )
          )}
        </>
      ) : (
        <div className="cs-block">
          <small>SCB　/　MEMBER</small>
          <h2>{u.user.displayName}</h2>
          <Link to="/m/teams">我的球队</Link>
          <Link to="/m/fan-submissions">我的投稿</Link>
          <a href="/players">球员预约市场</a>
          <a href="/player-bookings">我的球员预约</a>
          <a href="/player-data">球员数据</a>
          <button disabled={busy} onClick={() => void submit()}>
            退出登录
          </button>
        </div>
      )}
      {teams && (
        <Link className="cs-find" to="/m/search">
          <Search size={18} />
          搜索公开球队
        </Link>
      )}
    </>
  );
}
function loadRegion() {
  try {
    const r = JSON.parse(sessionStorage.getItem('cs-region') || 'null');
    if (
      typeof r?.regionId === 'string' &&
      typeof r.catalogVersion === 'string' &&
      typeof r.label === 'string'
    )
      return r as Region;
  } catch {}
  return undefined;
}
function FanSubmissions() {
  const [items, setItems] = useState<{ id: string; filename: string; status: string }[]>([]);
  const [message, setMessage] = useState('正在读取投稿');
  const [eventId, setEventId] = useState('');
  const [promoConsent, setPromoConsent] = useState(false);
  const [commercialConsent, setCommercialConsent] = useState(false);
  const [brand, setBrand] = useState('');
  const [channelsText, setChannelsText] = useState('');
  useEffect(() => {
    fetch('/v1/fan-media/mine', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (response.status === 401) {
          setMessage('请先在「我的」登录');
          return;
        }
        if (!response.ok) {
          setMessage('暂时无法读取投稿');
          return;
        }
        const payload = await response.json();
        setItems(payload.data?.items || []);
        setMessage(payload.data?.items?.length ? '' : '还没有投稿');
      })
      .catch(() => setMessage('网络异常，请重试'));
  }, []);
  async function upload(file: File) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(eventId)) {
      setMessage('请填写 43 位公开赛事编号');
      return;
    }
    const channels = commercialConsent
      ? channelsText
          .split(/[,，]/)
          .map((item) => item.trim())
          .filter(Boolean)
      : [];
    if (commercialConsent && (!brand.trim() || !channels.length)) {
      setMessage('选择商业广告授权时请填写品牌和发布渠道。不勾选也可以投稿。');
      return;
    }
    const id = crypto.randomUUID();
    const created = await fetch('/v1/fan-media/assets', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientBatchId: crypto.randomUUID(),
        clientAssetId: id,
        publicEventId: eventId,
        displayName: '现场观众',
        filename: file.name,
        kind: file.type.startsWith('video/') ? 'video' : 'image',
        category: 'other',
        byteLength: file.size,
        promoConsent,
        commercialConsent,
        brand: commercialConsent ? brand.trim() : '',
        channels,
        minorDepicted: false,
        identifiablePeople: false,
      }),
    });
    if (!created.ok) {
      setMessage('投稿没有创建');
      return;
    }
    const payload = await created.json();
    const asset = payload.data;
    const partSize = asset.partSize as number;
    for (let part = 1; part <= asset.partCount; part++) {
      if ((asset.receivedParts || []).includes(part)) continue;
      const slice = file.slice((part - 1) * partSize, Math.min(file.size, part * partSize));
      const bytes = new Uint8Array(await slice.arrayBuffer());
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const sent = await fetch(`/v1/fan-media/assets/${asset.id}/parts/${part}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/octet-stream',
          'X-Part-Sha256': sha,
        },
        body: bytes,
      });
      if (!sent.ok) {
        setMessage('有分段没有传完，请重新选择同一文件重试');
        return;
      }
    }
    const done = await fetch(`/v1/fan-media/assets/${asset.id}/complete`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: '{}',
    });
    setMessage(done.ok ? '已提交，等待主办方审核' : '完成登记没有成功');
  }
  return (
    <section>
      <p>{message}</p>
      {items.map((item) => (
        <p key={item.id}>
          {item.filename} · {item.status}
        </p>
      ))}
      <label>
        公开赛事编号
        <input value={eventId} onChange={(event) => setEventId(event.target.value.trim())} />
      </label>
      <label>
        <input
          type="checkbox"
          checked={promoConsent}
          onChange={(event) => setPromoConsent(event.target.checked)}
        />
        赛事宣传使用授权。不勾选也可以投稿。
      </label>
      <label>
        <input
          type="checkbox"
          checked={commercialConsent}
          onChange={(event) => setCommercialConsent(event.target.checked)}
        />
        商业广告使用授权。默认不勾选，拒绝后仍可投稿。
      </label>
      {commercialConsent && (
        <>
          <label>
            广告品牌
            <input value={brand} onChange={(event) => setBrand(event.target.value)} />
          </label>
          <label>
            发布渠道，用逗号分隔
            <input value={channelsText} onChange={(event) => setChannelsText(event.target.value)} />
          </label>
        </>
      )}
      <input
        type="file"
        accept="image/jpeg,image/png,video/mp4,video/quicktime"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
    </section>
  );
}
function Court() {
  const loc = useLocation(),
    nav = useNavigate(),
    pieces = loc.pathname.replace(/\/+$/, '').split('/').slice(2),
    [name = 'home', id] = pieces;
  const detail = pieces.length === 2 && (name === 'local' || name === 'archive') && !!id,
    search = name === 'search' && pieces.length === 1,
    fan = name === 'fan-submissions' && pieces.length === 1;
  const index = tabs.findIndex((t) => t[0] === name),
    known = index >= 0 && pieces.length <= 1,
    root = known && !detail && !search;
  const [region, setRegion] = useState<Region | undefined>(loadRegion),
    [compact, setCompact] = useState(false);
  const title = fan
    ? '我的投稿'
    : detail
      ? name === 'local'
        ? '服务详情'
        : '公开档案'
      : search
        ? '公开搜索'
        : known
          ? tabs[index][2]
          : '未找到页面';
  const showRegion = root && index < 3,
    sheet = showRegion && loc.state?.sheet === true;
  const close = () => nav(-1);
  useEffect(() => {
    const scroll = () => setCompact((v) => window.scrollY > (v ? 20 : 64));
    window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, []);
  useEffect(() => {
    document
      .querySelector('meta[name="viewport"]')
      ?.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', '小城市篮球 · 城市球场');
    document.title = title + ' · 小城市篮球';
    window.scrollTo(0, 0);
    document.getElementById('cs-title')?.focus({ preventScroll: true });
  }, [loc.pathname, title]);
  return (
    <div className={'courtside' + (compact ? ' compact' : '')}>
      <header className="cs-top">
        {!root && (
          <button
            aria-label="返回"
            onClick={() =>
              window.history.state?.idx > 0 ? nav(-1) : nav(name === 'local' ? '/m/local' : '/m')
            }
          >
            <ChevronLeft size={18} />
          </button>
        )}
        <span>
          <i />
          <b key={compact ? title : 'brand'}>{compact ? title : '小城市篮球'}</b>
        </span>
        {showRegion && (
          <button
            aria-haspopup="dialog"
            onClick={() => nav(loc.pathname + loc.search, { state: { sheet: true } })}
          >
            <MapPin size={14} />
            <span>{region?.label.split(' / ').at(-1) || '全部地区'}</span>
            <ChevronDown size={12} />
          </button>
        )}
      </header>
      <main key={loc.pathname}>
        <div className="cs-lead">
          <small>
            {root ? tabs[index][3] : 'COURTSIDE'}　/　{root ? '0' + (index + 1) : 'SCB'}
          </small>
          <h1 tabIndex={-1} id="cs-title">
            {title}
          </h1>
        </div>
        {fan ? (
          <FanSubmissions />
        ) : detail ? (
          <Detail kind={name} id={id} />
        ) : search ? (
          <Find />
        ) : !known ? (
          <Link to="/m">返回首页</Link>
        ) : index < 2 ? (
          <Games home={index === 0} region={region} />
        ) : index === 2 ? (
          <Local region={region} />
        ) : (
          <Personal teams={index === 3} />
        )}
      </main>
      {root && (
        <nav
          className="cs-dock"
          aria-label="主导航"
          style={{ '--index': index } as React.CSSProperties}
        >
          {tabs.map(([key, label], i) => (
            <Link key={key} to={route(key)} aria-current={i === index ? 'page' : undefined}>
              <img src={asset('nav-' + key)} alt="" />
              {label}
            </Link>
          ))}
        </nav>
      )}
      {sheet && (
        <RegionSheet
          value={region}
          close={close}
          select={(r) => {
            setRegion(r);
            try {
              sessionStorage.setItem('cs-region', JSON.stringify(r || null));
            } catch {}
            close();
          }}
        />
      )}
    </div>
  );
}
export default function Mobile() {
  const [point] = useState(() => new Map<string, ReturnPoint>());
  return (
    <BrowserRouter>
      <ReturnContext.Provider value={point}>
        <Court />
      </ReturnContext.Provider>
    </BrowserRouter>
  );
}
