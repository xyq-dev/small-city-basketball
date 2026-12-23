import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import type { RegistrationWorkspace } from '../registration/shared';
import { EventContextNav } from '../registration/EventContextNav';
import { editingOriginal, canEditOriginal } from './workbench';
import { downloadOriginals } from './original-download';
import './fan-media.css';

type Asset = {
  id: string;
  filename: string;
  kind: string;
  category: string;
  status: string;
  byteLength: number;
  contentType: string;
  canDownloadForEditing?: boolean;
  creditName: string;
  caption: string;
  reviewNote: string;
  orientation: string;
  eventName: string;
  homeTeamName: string | null;
  awayTeamName: string | null;
  highlights: number[];
  minorDepicted: boolean;
  identifiablePeople: boolean;
  peopleClearance: string;
  promo: Consent | null;
  commercial: Consent | null;
};
type Consent = {
  purpose: string;
  status: string;
  brand: string;
  expiresAt: string;
  channels: string[];
};
type Settings = {
  imageMaxBytes: number;
  videoMaxBytes: number;
  maxFilesPerBatch: number;
  orgQuotaBytes: number;
  retentionDays: number;
  promoDays: number;
  commercialDays: number;
  termsVersion: string;
};
const TABS = ['审核', '素材库', '剪辑包', '授权与撤回', '素材配置'] as const;
const STATUS: Record<string, string> = {
  pending_review: '待审核',
  needs_changes: '需修改',
  accepted: '已入库',
  rejected: '已拒绝',
  adopted: '已采用',
  withdrawn: '已撤回',
};
function text(error: unknown) {
  return error instanceof ApiError ? error.message : '暂时无法完成操作，请稍后重试';
}
function size(bytes: number) {
  if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
  if (bytes >= 1024 * 1024) return Math.round(bytes / (1024 * 1024)) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

export function FanMediaPage({ context }: { context: RegistrationWorkspace }) {
  const { eventId = '' } = useParams();
  if (!context.organizationId) return <p className="fan-note">请先进入机构工作台。</p>;
  return (
    <FanMediaWorkspace
      key={`${context.organizationId}:${eventId}`}
      client={context.client}
      orgId={context.organizationId}
      eventId={eventId}
    />
  );
}

function FanMediaWorkspace({
  client,
  orgId,
  eventId,
}: {
  client: RegistrationWorkspace['client'];
  orgId: string;
  eventId: string;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('审核');
  const [items, setItems] = useState<Asset[]>([]);
  const [cursor, setCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [pack, setPack] = useState<{ id: string; included: number; excluded: number } | null>(null);
  const [channelsText, setChannelsText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [kind, setKind] = useState('');
  const [consent, setConsent] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [purpose, setPurpose] = useState<'promo' | 'commercial'>('promo');
  const [packName, setPackName] = useState('');
  const [brand, setBrand] = useState('');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [withdrawals, setWithdrawals] = useState<
    {
      id: string;
      filename: string;
      purpose: string;
      reason: string;
      status: string;
      externalCopies: string;
    }[]
  >([]);

  const load = useCallback(
    async (append = false, position: { before: string; beforeId: string } | null = null) => {
      const query = new URLSearchParams();
      if (kind) query.set('kind', kind);
      if (consent) query.set('consent', consent);
      if (tab === '审核') query.set('status', 'pending_review');
      if (append && position) {
        query.set('before', position.before);
        query.set('beforeId', position.beforeId);
      }
      const suffix = query.toString() ? `?${query}` : '';
      const result = await client.request<{
        items: Asset[];
        nextCursor: { before: string; beforeId: string } | null;
      }>(`/v1/orgs/${orgId}/events/${eventId}/fan-media${suffix}`);
      setCursor(result.data.nextCursor);
      setItems((current) => (append ? current.concat(result.data.items) : result.data.items));
    },
    [client, orgId, eventId, kind, consent, tab],
  );

  useEffect(() => {
    let live = true;
    setError('');
    load().catch((cause) => {
      if (live) setError(text(cause));
    });
    return () => {
      live = false;
    };
  }, [load]);

  async function review(id: string, command: string) {
    const reason = ['return', 'reject', 'block_people'].includes(command)
      ? window.prompt('请填写原因，投稿人会看到') || ''
      : '';
    if (['return', 'reject', 'block_people'].includes(command) && reason.trim().length < 2) {
      setError('请至少填写两个字的原因');
      return;
    }
    setError('');
    try {
      await client.request(`/v1/orgs/${orgId}/events/${eventId}/fan-media/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ command, reason }),
      });
      setNotice(command === 'approve' ? '已入库，尚未公开发布' : '审核已记录');
      await load();
    } catch (cause) {
      setError(text(cause));
    }
  }

  async function preview(id: string) {
    const response = await fetch(`/v1/orgs/${orgId}/events/${eventId}/fan-media/${id}/preview`, {
      credentials: 'same-origin',
    });
    if (!response.ok) {
      setError('暂时无法预览这份素材。');
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const [saving, setSaving] = useState<AbortController | null>(null);
  useEffect(() => () => saving?.abort(), [saving]);
  async function saveForEditing(item: Asset) {
    const file = editingOriginal(item, '/v1/orgs/' + orgId + '/fan-media');
    if (!file || saving) return;
    const ctl = new AbortController();
    setSaving(ctl);
    setError('');
    setNotice('');
    let failure: string | null = null;
    try {
      const mode = await downloadOriginals(
        [file],
        ctl.signal,
        () => {},
        (_, reason) => {
          failure = reason;
        },
      );
      if (failure) setError(failure);
      else setNotice(mode === 'saved' ? '原片已保存' : '已发起下载，请在浏览器确认');
    } catch (e) {
      if (!ctl.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError'))
        setError('无法保存原片，请检查写入权限后重试');
    } finally {
      setSaving(null);
    }
  }

  async function download(item: Asset) {
    const params = new URLSearchParams({ purpose });
    if (purpose === 'commercial') {
      const grant = item.commercial;
      if (!grant?.brand || !grant.channels.length) {
        setError('这份素材没有可用于当前品牌和渠道的商业授权。');
        return;
      }
      params.set('brand', grant.brand);
      for (const channel of grant.channels) params.append('channel', channel);
    }
    const response = await fetch(
      `/v1/orgs/${orgId}/events/${eventId}/fan-media/${item.id}/original?${params}`,
      { credentials: 'same-origin' },
    );
    if (!response.ok) {
      setError('原片不能下载。请核对授权、人物许可和入库状态。');
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fan-original';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function createPack(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const channels =
        purpose === 'commercial'
          ? channelsText
              .split(/[,，]/)
              .map((item) => item.trim())
              .filter(Boolean)
          : [];
      const result = await client.request<{ id: string; included: string[]; excluded: string[] }>(
        `/v1/orgs/${orgId}/events/${eventId}/fan-media/packs`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: packName,
            purpose,
            brand: purpose === 'commercial' ? brand : '',
            channels,
            assetIds: selected,
          }),
        },
      );
      setPack({
        id: result.data.id,
        included: result.data.included.length,
        excluded: result.data.excluded.length,
      });
      setNotice(
        `已放入 ${result.data.included.length} 份，排除 ${result.data.excluded.length} 份。`,
      );
    } catch (cause) {
      setError(text(cause));
    }
  }

  async function loadWithdrawals() {
    const result = await client.request<{
      items: {
        id: string;
        filename: string;
        purpose: string;
        reason: string;
        status: string;
        externalCopies: string;
      }[];
    }>(`/v1/orgs/${orgId}/fan-media/withdrawals`);
    setWithdrawals(result.data.items);
  }

  async function loadSettings() {
    const result = await client.request<Settings>(`/v1/orgs/${orgId}/fan-media/settings`);
    setSettings(result.data);
  }

  useEffect(() => {
    if (tab === '授权与撤回') loadWithdrawals().catch((cause) => setError(text(cause)));
    if (tab === '素材配置') loadSettings().catch((cause) => setError(text(cause)));
  }, [tab]);

  const visible = useMemo(() => items, [items]);

  return (
    <section className="fan-media">
      <EventContextNav eventId={eventId} active="fan-media" />
      <header className="fan-head">
        <div>
          <p>赛事中心</p>
          <h1>球迷素材</h1>
        </div>
      </header>
      <div className="fan-tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </div>
      {error && <p className="fan-error">{error}</p>}
      {notice && <p className="fan-ok">{notice}</p>}
      {tab !== '素材配置' && tab !== '授权与撤回' && (
        <div className="fan-filters">
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            aria-label="照片或视频"
          >
            <option value="">照片和视频</option>
            <option value="image">照片</option>
            <option value="video">视频</option>
          </select>
          <select
            value={consent}
            onChange={(event) => setConsent(event.target.value)}
            aria-label="授权"
          >
            <option value="">全部授权</option>
            <option value="promo">赛事宣传授权</option>
            <option value="commercial">商业广告授权</option>
          </select>
          <select
            value={purpose}
            onChange={(event) =>
              setPurpose(event.target.value === 'commercial' ? 'commercial' : 'promo')
            }
            aria-label="对外取用用途"
          >
            <option value="promo">宣传取用</option>
            <option value="commercial">商业广告取用</option>
          </select>
        </div>
      )}
      {(tab === '审核' || tab === '素材库') && (
        <div className="fan-grid">
          {visible.map((item) => (
            <article key={item.id}>
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  onChange={() =>
                    setSelected((current) =>
                      current.includes(item.id)
                        ? current.filter((id) => id !== item.id)
                        : current.concat(item.id),
                    )
                  }
                />
                {item.filename}
              </label>
              <p>
                {item.creditName} · {STATUS[item.status] || item.status} · {size(item.byteLength)} ·{' '}
                {item.orientation}
              </p>
              <p>
                {item.homeTeamName || '未关联场次'}
                {item.awayTeamName ? ` 对 ${item.awayTeamName}` : ''}
              </p>
              <p>
                宣传 {item.promo ? item.promo.status : '未授权'} · 商业{' '}
                {item.commercial ? item.commercial.status : '未授权'}
              </p>
              {item.reviewNote && <p>原因：{item.reviewNote}</p>}
              {(item.minorDepicted || item.identifiablePeople) && (
                <p>人物许可：{item.peopleClearance}</p>
              )}
              <div className="fan-actions">
                {tab === '审核' && (
                  <>
                    <button type="button" onClick={() => review(item.id, 'approve')}>
                      审核通过
                    </button>
                    <button type="button" onClick={() => review(item.id, 'return')}>
                      退回修改
                    </button>
                    <button type="button" onClick={() => review(item.id, 'reject')}>
                      拒绝入库
                    </button>
                  </>
                )}
                {item.peopleClearance === 'pending' && (
                  <>
                    <button type="button" onClick={() => review(item.id, 'clear_people')}>
                      核验人物许可
                    </button>
                    <button type="button" onClick={() => review(item.id, 'block_people')}>
                      人物许可不通过
                    </button>
                  </>
                )}
                {item.status === 'accepted' && (
                  <button type="button" onClick={() => review(item.id, 'adopt')}>
                    标记采用
                  </button>
                )}
                <button type="button" onClick={() => preview(item.id)}>
                  预览
                </button>
                {canEditOriginal(item) && (
                  <button
                    type="button"
                    disabled={!!saving}
                    onClick={() => void saveForEditing(item)}
                  >
                    下载原片（内部剪辑）
                  </button>
                )}
                {(!canEditOriginal(item) || item[purpose]?.status === 'active') && (
                  <button type="button" onClick={() => download(item)}>
                    {canEditOriginal(item)
                      ? purpose === 'promo'
                        ? '宣传取用'
                        : '商业取用'
                      : '下载原片'}
                  </button>
                )}
              </div>
            </article>
          ))}
          {!visible.length && <p className="fan-note">这一栏还没有素材。</p>}
          {cursor && (
            <button
              type="button"
              onClick={() => load(true, cursor).catch((cause) => setError(text(cause)))}
            >
              加载更早的素材
            </button>
          )}
        </div>
      )}
      {tab === '剪辑包' && (
        <form className="fan-pack" onSubmit={createPack}>
          <p>
            已选 {selected.length}{' '}
            份。切换到商业广告后，没有授权、已到期或已撤回的素材会在建立剪辑包时排除。
          </p>
          <input
            value={packName}
            onChange={(event) => setPackName(event.target.value)}
            placeholder="剪辑包名称"
            required
          />
          {purpose === 'commercial' && (
            <>
              <input
                value={brand}
                onChange={(event) => setBrand(event.target.value)}
                placeholder="使用品牌"
                required
              />
              <input
                value={channelsText}
                onChange={(event) => setChannelsText(event.target.value)}
                placeholder="发布渠道，用逗号分隔"
                required
              />
            </>
          )}
          <button type="submit">加入剪辑包</button>
          {pack && (
            <button
              type="button"
              onClick={() => {
                fetch(`/v1/orgs/${orgId}/events/${eventId}/fan-media/packs/${pack.id}/export`, {
                  method: 'POST',
                  credentials: 'same-origin',
                  headers: { Accept: 'application/json' },
                })
                  .then(async (response) => {
                    if (!response.ok) {
                      setError('剪辑包没有导出。');
                      return;
                    }
                    const type = response.headers.get('content-type') || '';
                    if (type.includes('zip')) {
                      const url = URL.createObjectURL(await response.blob());
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = 'fan-edit-pack.zip';
                      link.click();
                      URL.revokeObjectURL(url);
                      setNotice('剪辑包已开始下载。');
                      return;
                    }
                    const payload = (await response.json()) as { data?: { message?: string } };
                    setNotice(payload.data?.message || '文件较大，请逐份下载原片');
                  })
                  .catch(() => setError('剪辑包没有导出。'));
              }}
            >
              导出剪辑包（已放入 {pack.included} 份，排除 {pack.excluded} 份）
            </button>
          )}
          <p className="fan-note">导出原片时，服务器不能删除已经下载到外部设备的副本。</p>
        </form>
      )}
      {tab === '授权与撤回' && (
        <div className="fan-grid">
          {withdrawals.map((item) => (
            <article key={item.id}>
              <h2>{item.filename}</h2>
              <p>
                {item.purpose === 'commercial' ? '商业广告' : '赛事宣传'} · {item.status}
              </p>
              <p>{item.reason}</p>
              <p>{item.externalCopies}</p>
              {item.status !== 'resolved' && (
                <button
                  type="button"
                  onClick={() =>
                    client
                      .request(`/v1/orgs/${orgId}/fan-media/withdrawals/${item.id}/resolve`, {
                        method: 'POST',
                        body: JSON.stringify({
                          command: 'resolve',
                          reason: window.prompt('处理说明') || '',
                        }),
                      })
                      .then(() => loadWithdrawals())
                      .catch((cause) => setError(text(cause)))
                  }
                >
                  记录处理结果
                </button>
              )}
            </article>
          ))}
          {!withdrawals.length && <p className="fan-note">没有待处理的撤回。</p>}
        </div>
      )}
      {tab === '素材配置' && settings && (
        <form
          className="fan-pack"
          onSubmit={(event) => {
            event.preventDefault();
            client
              .request(`/v1/orgs/${orgId}/fan-media/settings`, {
                method: 'PUT',
                body: JSON.stringify(settings),
              })
              .then(() => setNotice('素材配置已保存'))
              .catch((cause) => setError(text(cause)));
          }}
        >
          <label>
            图片上限（字节）
            <input
              type="number"
              value={settings.imageMaxBytes}
              onChange={(event) =>
                setSettings({ ...settings, imageMaxBytes: Number(event.target.value) })
              }
            />
          </label>
          <label>
            视频上限（字节）
            <input
              type="number"
              value={settings.videoMaxBytes}
              onChange={(event) =>
                setSettings({ ...settings, videoMaxBytes: Number(event.target.value) })
              }
            />
          </label>
          <label>
            每批数量
            <input
              type="number"
              value={settings.maxFilesPerBatch}
              onChange={(event) =>
                setSettings({ ...settings, maxFilesPerBatch: Number(event.target.value) })
              }
            />
          </label>
          <label>
            机构额度（字节）
            <input
              type="number"
              value={settings.orgQuotaBytes}
              onChange={(event) =>
                setSettings({ ...settings, orgQuotaBytes: Number(event.target.value) })
              }
            />
          </label>
          <label>
            保留天数
            <input
              type="number"
              value={settings.retentionDays}
              onChange={(event) =>
                setSettings({ ...settings, retentionDays: Number(event.target.value) })
              }
            />
          </label>
          <label>
            宣传授权天数
            <input
              type="number"
              value={settings.promoDays}
              onChange={(event) =>
                setSettings({ ...settings, promoDays: Number(event.target.value) })
              }
            />
          </label>
          <label>
            商业授权天数
            <input
              type="number"
              value={settings.commercialDays}
              onChange={(event) =>
                setSettings({ ...settings, commercialDays: Number(event.target.value) })
              }
            />
          </label>
          <p className="fan-note">
            当前条款版本 {settings.termsVersion}。示例为宣传 365 天、商业 90
            天，正式条款仍需人工核对。
          </p>
          <button type="submit">保存配置</button>
        </form>
      )}
    </section>
  );
}
