import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { LocalBookingData } from '@small-city-basketball/contracts';
import { ApiError } from '../api/client';
import type { ApiClient } from '../api/client';
import { createYuwangApi } from '../api/yuwang';
import type { CourtDetail, CourtListing, CourtSlot, SlotWrite } from '../api/yuwang';
import { buildCourtSlot, listAllowedEveningSlots } from './evening-slots';
import { clearRecovery, closeReasons, readRecovery, recoveryKey, saveRecovery } from './recovery';
import './yuwang.css';

type Props = {
  client: ApiClient;
  organizationId: string;
  identityKey: string;
  recoveryScope: string;
};
const labels: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '审核中',
  APPROVED: '审核通过',
  REJECTED: '审核未通过',
  SUSPENDED: '已暂停',
  HELD: '暂时占用',
  REQUESTED: '待经营方确认',
  CONFIRMED: '已确认',
  ARRIVED: '已到场',
  DELIVERED: '待需求方确认',
  COMPLETED: '已完成',
  DECLINED: '已拒绝',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
  DISPUTED: '争议处理中',
};
const time = (value: string) =>
  new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
const message = (e: unknown) => (e instanceof Error ? e.message : '读取未完成，请重试');

export function YuwangWorkspacePage(props: Props) {
  return (
    <CourtWorkspace
      key={JSON.stringify([props.identityKey, props.recoveryScope, props.organizationId])}
      {...props}
    />
  );
}
function CourtWorkspace({ client, organizationId, recoveryScope }: Props) {
  const api = useMemo(() => createYuwangApi(client, organizationId), [client, organizationId]);
  const key = recoveryKey(recoveryScope, organizationId);
  const [recovery] = useState(() => readRecovery(key));
  const [pending, setPending] = useState<SlotWrite | undefined>(recovery.command);
  const [storageError, setStorageError] = useState(recovery.error ?? '');
  const [busy, setBusy] = useState(false);
  const [retryOriginal, setRetryOriginal] = useState(false);
  const [courts, setCourts] = useState<CourtListing[]>();
  const [bookings, setBookings] = useState<LocalBookingData[]>();
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState<CourtDetail>();
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [date, setDate] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reference, setReference] = useState('');
  const [closing, setClosing] = useState<CourtSlot>();
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [serviceTab, setServiceTab] = useState('球场与场地');
  const mounted = useRef(true);
  const actionLock = useRef(false);
  const readGeneration = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const load = useCallback(async () => {
    const generation = ++readGeneration.current;
    setLoading(true);
    setError('');
    setNeedsRefresh(false);
    setCourts(undefined);
    setBookings(undefined);
    setDetail(undefined);
    try {
      const [nextCourts, orders] = await Promise.all([api.courts(), api.bookings()]);
      if (!mounted.current || generation !== readGeneration.current) return;
      setCourts(nextCourts);
      setBookings(orders.items);
      setSelected((current) =>
        nextCourts.some((c) => c.id === current) ? current : (nextCourts[0]?.id ?? ''),
      );
      setReload((value) => value + 1);
    } catch (e) {
      if (mounted.current && generation === readGeneration.current) setError(message(e));
    } finally {
      if (mounted.current && generation === readGeneration.current) setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    let current = true;
    setDetail(undefined);
    setDetailError('');
    setClosing(undefined);
    setReason('');
    setAcknowledged(false);
    if (!selected || !courts || loading) return;
    setDetailLoading(true);
    api
      .detail(selected)
      .then((value) => {
        if (current) setDetail(value);
      })
      .catch((e) => {
        if (current) setDetailError(message(e));
      })
      .finally(() => {
        if (current) setDetailLoading(false);
      });
    return () => {
      current = false;
    };
  }, [api, selected, reload, courts, loading]);
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);
  const complete = async () => {
    try {
      clearRecovery(key);
    } catch {
      if (mounted.current) {
        setStorageError('操作已成功，但本机凭据未清除。请保留原编号并联系管理员核对。');
      }
      return;
    }
    if (!mounted.current) return;
    setPending(undefined);
    setRetryOriginal(false);
    setClosing(undefined);
    setAcknowledged(false);
    setNotice('操作已确认，已重新读取场地与预约资料。');
    await load();
  };
  async function send(command: SlotWrite) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    setRetryOriginal(false);
    try {
      await api.write(command);
      if (mounted.current) await complete();
    } catch (e) {
      if (!mounted.current) return;
      if (
        e instanceof ApiError &&
        e.status >= 400 &&
        e.status < 500 &&
        ![408, 429].includes(e.status)
      ) {
        try {
          clearRecovery(key);
          setPending(undefined);
        } catch {
          setStorageError('操作未被接受，但凭据无法清除。请联系管理员核对。');
        }
        setNotice(
          e.status === 409
            ? '资料已变化，未自动重试。请刷新后重新核对操作。'
            : '本次操作未被接受。',
        );
        setError(message(e));
        setNeedsRefresh(true);
        if (e.status === 409) setDetail(undefined);
      } else {
        setError('操作结果尚未确认，请先核对原结果，勿重复建立新操作。');
      }
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function begin(command: SlotWrite) {
    if (pending || storageError || busy || actionLock.current) return;
    try {
      saveRecovery(key, command);
    } catch {
      setError('无法保存操作凭据，请确认浏览器存储可用后重试；本次没有发送操作。');
      return;
    }
    setPending(command);
    void send(command);
  }
  async function checkOriginal() {
    if (!pending || actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setRetryOriginal(false);
    setError('');
    try {
      await api.receipt(pending);
      if (mounted.current) await complete();
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof ApiError && e.status === 404) {
        setRetryOriginal(true);
        setNotice('暂未查到原操作结果。可保留原编号重试，系统会再次核对权限及最新资料。');
      } else setError(message(e));
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function openSlot(event: FormEvent) {
    event.preventDefault();
    if (
      !detail?.capabilities.canManage ||
      detail.listing.status !== 'APPROVED' ||
      !detail.listing.published ||
      pending ||
      storageError ||
      !courts ||
      loading
    )
      return;
    try {
      const interval = buildCourtSlot(date, start, end);
      begin({
        kind: 'OPEN',
        listingId: detail.listing.id,
        input: {
          commandId: crypto.randomUUID(),
          expectedVersion: detail.listing.version,
          ...interval,
        },
      });
    } catch (e) {
      setError(message(e));
    }
  }
  function closeSlot() {
    if (
      !detail?.capabilities.canManage ||
      !closing ||
      !detail.slots.some((slot) => slot.id === closing.id && slot.status === 'OPEN') ||
      !acknowledged ||
      !closeReasons.includes(reason as (typeof closeReasons)[number]) ||
      blocked
    )
      return;
    begin({
      kind: 'CLOSE',
      listingId: detail.listing.id,
      slotId: closing.id,
      input: { commandId: crypto.randomUUID(), expectedVersion: closing.version, reason },
    });
  }
  const blocked = busy || !!pending || !!storageError || loading || needsRefresh;
  const order = bookings?.find((value) => value.id === orderId);
  const visibleSlots =
    detail?.slots.filter(
      (slot) =>
        !filterDate ||
        new Date(slot.startsAt).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }) ===
          filterDate,
    ) ?? [];
  const scrollTo = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="yuwang-workspace">
      <div className="page-heading">
        <div>
          <h1>同城服务管理</h1>
          <p>管理当前机构的场地开放时段，核对预约与服务条款。</p>
        </div>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => {
            setServiceTab('球场与场地');
            requestAnimationFrame(() => scrollTo('yuwang-bookings'));
          }}
        >
          查看预约记录
        </button>
      </div>
      <div className="yuwang-service-tabs" role="group" aria-label="同城服务类别">
        {['球场与场地', '裁判', '记录员', '直播摄影', '友谊赛邀约'].map((name) => (
          <button
            type="button"
            key={name}
            className={serviceTab === name ? 'is-selected' : ''}
            aria-pressed={serviceTab === name}
            onClick={() => setServiceTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {!loading && serviceTab === '球场与场地' && courts && courts.length > 0 && (
        <div className="yuwang-toolbar">
          <label htmlFor="yuwang-court">
            选择场地供给
            <select
              id="yuwang-court"
              value={selected}
              disabled={busy || !!pending}
              onChange={(e) => setSelected(e.target.value)}
            >
              {courts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · {labels[c.status] ?? c.status}
                </option>
              ))}
            </select>
          </label>
          <label>
            筛选日期
            <input
              type="date"
              value={filterDate}
              onChange={(event) => setFilterDate(event.target.value)}
            />
          </label>
          <button
            className="button button-primary"
            type="button"
            disabled={blocked || !detail?.capabilities.canManage}
            onClick={() => scrollTo('yuwang-new-slot')}
          >
            新增开放时段
          </button>
        </div>
      )}
      <div className="panel yuwang-note">
        <strong>
          {serviceTab === '球场与场地'
            ? '当前页：本机构球场与开放时段'
            : `${serviceTab}：机构管理暂未接入`}
        </strong>
        <p>
          {serviceTab === '球场与场地'
            ? '人员服务统一后台仍为整合提案，已有小程序服务入口继续保留。'
            : '此类别的小程序服务入口继续保留；本页目前只提供已接通的球场与预约管理，不显示模拟业务结果。'}
        </p>
      </div>
      {notice && (
        <p role="status" className="panel yuwang-note">
          {notice}
        </p>
      )}
      {error && (
        <div role="alert" className="panel">
          <p>{error}</p>
          {!pending && (
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => void load()}
            >
              刷新并核对
            </button>
          )}
        </div>
      )}
      {storageError && (
        <p role="alert" className="panel">
          {storageError}
        </p>
      )}
      {pending && (
        <section className="panel yuwang-recovery" aria-label="原操作核对">
          <h2>{busy ? '正在处理操作' : '请先核对原操作'}</h2>
          <p>
            已保存{pending.kind === 'OPEN' ? '开放' : '关闭'}
            时段的原操作编号。核对完成前暂停新操作。
          </p>
          <code>{pending.input.commandId}</code>
          <button
            className="button button-secondary"
            type="button"
            disabled={busy}
            onClick={() => void checkOriginal()}
          >
            核对原结果
          </button>
          {retryOriginal && (
            <button
              className="button button-secondary"
              type="button"
              disabled={busy}
              onClick={() => void send(pending)}
            >
              使用原编号重试
            </button>
          )}
        </section>
      )}
      {loading && (
        <p role="status" className="panel">
          正在读取机构场地与预约…
        </p>
      )}
      {!loading && serviceTab === '球场与场地' && courts && (
        <section className="panel yuwang-section yuwang-court-section">
          <h2>开放时段</h2>
          {!courts.length ? (
            <p>当前没有场地供给。请先建立机构场地，并在同城服务中完善供给与审核。</p>
          ) : (
            <>
              <p className="yuwang-secondary">
                最多展示最近 200 项可管理供给中的场地。审核状态与是否已发布分别核对。
              </p>
            </>
          )}
          {detailLoading && <p role="status">正在读取场地时段…</p>}
          {detailError && (
            <div role="alert">
              <p>{detailError}</p>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setReload((v) => v + 1)}
              >
                重读场地资料
              </button>
            </div>
          )}
          {detail && (
            <>
              <div className="yuwang-listing-heading">
                <div>
                  <h3>{detail.listing.title}</h3>
                  <p>{detail.listing.address}</p>
                  <p>
                    {labels[detail.listing.status]} ·{' '}
                    {detail.listing.published ? '已发布' : '未发布'}
                  </p>
                </div>
                <details className="yuwang-service-terms">
                  <summary>查看当前服务条款</summary>
                  <p className="yuwang-terms">{detail.terms || '未填写服务条款'}</p>
                </details>
              </div>
              <p>“开放”仅表示时段配置未关闭，不代表没有预约或冲突；提交时会核对实际占用。</p>
              {!visibleSlots.length ? (
                <p className="yuwang-empty">
                  {filterDate
                    ? '该日期没有已配置时段，可更换日期或清空筛选。'
                    : '尚未配置开放时段。'}
                </p>
              ) : (
                <ul className="yuwang-slots yuwang-time-slots">
                  {visibleSlots.map((s) => (
                    <li key={s.id}>
                      <div>
                        <span>
                          {time(s.startsAt)} 至 {time(s.endsAt)}
                        </span>
                        <strong>{detail.listing.title}</strong>
                        <span className="yuwang-slot-status">
                          {s.status === 'OPEN' ? '开放配置' : '已关闭'}
                        </span>
                      </div>
                      {s.status === 'OPEN' && detail.capabilities.canManage && (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={blocked}
                          onClick={() => {
                            setClosing(s);
                            setReason('');
                            setAcknowledged(false);
                          }}
                        >
                          关闭此时段
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {closing && (
                <section className="yuwang-close" aria-label="确认关闭时段">
                  <h3>核对关闭影响</h3>
                  <p className="yuwang-close-condition">
                    {reason && acknowledged
                      ? '原因已选择，且已确认影响'
                      : '请选择关闭原因并确认影响'}
                  </p>
                  <p>
                    {time(closing.startsAt)} 至 {time(closing.endsAt)}
                  </p>
                  <p>
                    关闭会取消该时段的待确认和已确认预约，并可能同步取消关联约赛；已有履约或争议记录时无法自动关闭。
                  </p>
                  <label htmlFor="yuwang-close-reason">关闭原因</label>
                  <select
                    id="yuwang-close-reason"
                    value={reason}
                    disabled={busy || !!pending}
                    aria-describedby="yuwang-close-reason-hint"
                    onChange={(e) => setReason(e.target.value)}
                  >
                    <option value="">请选择关闭原因</option>
                    {closeReasons.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                  <p id="yuwang-close-reason-hint">请选择原因并确认影响后关闭时段。</p>
                  <label className="yuwang-check">
                    <input
                      type="checkbox"
                      checked={acknowledged}
                      disabled={busy || !!pending}
                      onChange={(e) => setAcknowledged(e.target.checked)}
                    />
                    我已核对关联预约及约赛的取消影响
                  </label>
                  <div className="yuwang-actions">
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={blocked}
                      onClick={() => setClosing(undefined)}
                    >
                      保留时段
                    </button>
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={
                        blocked ||
                        !acknowledged ||
                        !closeReasons.includes(reason as (typeof closeReasons)[number])
                      }
                      onClick={closeSlot}
                    >
                      确认关闭时段
                    </button>
                  </div>
                </section>
              )}
              {detail.capabilities.canManage && (
                <form id="yuwang-new-slot" onSubmit={openSlot} className="yuwang-form">
                  <h3>新增开放时段</h3>
                  <p>
                    自定义时段不受晚场参考限制，不改变赛事排程。供给需审核通过、已发布、经营方已确认且资格有效；保存时会再次核对。
                  </p>
                  <label htmlFor="yuwang-reference">晚场参考</label>
                  <select
                    id="yuwang-reference"
                    value={reference}
                    disabled={blocked}
                    onChange={(e) => {
                      const value = e.target.value;
                      setReference(value);
                      const slot = listAllowedEveningSlots().find((s) => s.startTime === value);
                      if (slot) {
                        setStart(slot.startTime);
                        setEnd(slot.endTime);
                      }
                    }}
                  >
                    <option value="">自定义时段</option>
                    {listAllowedEveningSlots().map((s) => (
                      <option key={s.startTime} value={s.startTime}>
                        渔网杯 {s.startTime}–{s.endTime}（{s.durationMinutes}分钟）
                      </option>
                    ))}
                  </select>
                  <div className="yuwang-fields">
                    <label>
                      开放日期
                      <input
                        type="date"
                        required
                        value={date}
                        disabled={blocked}
                        onChange={(e) => setDate(e.target.value)}
                      />
                    </label>
                    <label>
                      开始时间
                      <input
                        type="time"
                        required
                        value={start}
                        disabled={blocked}
                        onChange={(e) => {
                          setStart(e.target.value);
                          setReference('');
                        }}
                      />
                    </label>
                    <label>
                      结束时间
                      <input
                        type="time"
                        required
                        value={end}
                        disabled={blocked}
                        onChange={(e) => {
                          setEnd(e.target.value);
                          setReference('');
                        }}
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="button button-primary"
                    disabled={
                      blocked || detail.listing.status !== 'APPROVED' || !detail.listing.published
                    }
                  >
                    保存开放时段
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      )}
      {!loading && serviceTab === '球场与场地' && bookings && (
        <section id="yuwang-bookings" className="panel yuwang-section">
          <h2>机构场地预约</h2>
          <p>显示当前机构最近 200 条场地预约；仅显示当前机构的预约资料。</p>
          {!bookings.length ? (
            <p>暂无场地预约。</p>
          ) : (
            <ul className="yuwang-slots">
              {bookings.map((b) => (
                <li key={b.id}>
                  <div>
                    <strong>{b.title}</strong>
                    <span>
                      {time(b.startsAt)} 至 {time(b.endsAt)}
                    </span>
                    <span>{labels[b.status] ?? b.status}</span>
                  </div>
                  <button
                    type="button"
                    className="button button-secondary"
                    aria-expanded={orderId === b.id}
                    onClick={() => setOrderId(orderId === b.id ? '' : b.id)}
                  >
                    查看预约 {b.id.slice(-6)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {order && (
            <section className="yuwang-order" aria-label="预约详情">
              <h3>{order.title}</h3>
              <p>预约编号：{order.id}</p>
              <p>状态：{labels[order.status] ?? order.status}</p>
              <p>
                {time(order.startsAt)} 至 {time(order.endsAt)}
              </p>
              <p>{order.address}</p>
              <p className="yuwang-terms">预约条款：{order.terms || '未填写'}</p>
              {order.reason && <p>最近处理说明：{order.reason}</p>}
              <p>线上付款未开通；此处不提供收款或退款操作。</p>
            </section>
          )}
        </section>
      )}
      <footer className="yuwang-footer">
        <p>场地时段以北京时间显示。线上付款尚未开通，预约状态不表示已付款。</p>
        <div className="yuwang-actions">
          <Link className="button button-secondary" to="/services">
            全部同城服务
          </Link>
          <Link className="button button-secondary" to="/courts">
            管理机构场地
          </Link>
        </div>
      </footer>
    </div>
  );
}
