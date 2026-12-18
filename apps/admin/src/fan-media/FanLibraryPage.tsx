import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../api/client';
import type { RegistrationWorkspace } from '../registration/shared';
import './fan-media.css';

type Consent = {
  purpose: string;
  status: string;
  brand: string;
  channels: string[];
  expiresAt: string;
} | null;
type Asset = {
  id: string;
  filename: string;
  kind: string;
  status: string;
  byteLength: number;
  durationMs: number | null;
  creditName: string;
  contributorName: string;
  source: string;
  uploadedAt: string | null;
  capturedAt: string | null;
  cosStored: boolean;
  reviewNote: string;
  eventName: string | null;
  promo: Consent;
  commercial: Consent;
};
type Intake = {
  configured: boolean;
  receivesHere: boolean;
  canEdit: boolean;
  autoWhenSingleOrg: boolean;
  orgName: string;
  activeOrganizations: number;
};
const TABS = [
  ['DIRECT', '首页直传'],
  ['EVENT', '赛事投稿'],
  ['ALL', '全部素材'],
  ['PACK', '剪辑包'],
  ['GRANT', '使用授权'],
] as const;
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
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
function shanghai(value: string | null) {
  const time = Date.parse(value || '');
  if (!Number.isFinite(time)) return '—';
  const shifted = new Date(time + 8 * 3600000);
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`;
}
function duration(ms: number | null) {
  if (!ms) return '';
  const seconds = Math.round(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
function grantLabel(item: Asset) {
  if (item.commercial?.status === 'active') return '商业广告';
  if (item.promo?.status === 'active') return '赛事宣传';
  return '仅供审核';
}

export function FanLibraryPage({ context }: { context: RegistrationWorkspace }) {
  if (!context.organizationId) return <p className="fan-note">请先进入机构工作台。</p>;
  return <Library key={context.organizationId} context={context} orgId={context.organizationId} />;
}

function Library({ context, orgId }: { context: RegistrationWorkspace; orgId: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('DIRECT');
  const [items, setItems] = useState<Asset[]>([]);
  const [intake, setIntake] = useState<Intake | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [range, setRange] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [consent, setConsent] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ url: string; kind: string; name: string } | null>(null);
  const [eventId, setEventId] = useState('');
  const client = context.client;

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (tab === 'DIRECT' || tab === 'EVENT') params.set('source', tab);
    if (from || to) {
      if (from) params.set('from', from);
      if (to) params.set('to', to);
    } else if (range !== 'all') params.set('range', range);
    if (kind) params.set('kind', kind);
    if (status) params.set('status', status);
    if (consent) params.set('consent', consent);
    if (q.trim()) params.set('q', q.trim());
    const [library, setting] = await Promise.all([
      client.request<{ items: Asset[] }>(`/v1/orgs/${orgId}/fan-media/library?${params}`),
      client.request<Intake>(`/v1/orgs/${orgId}/fan-media/intake`),
    ]);
    setItems(library.data.items);
    setIntake(setting.data);
    setSelected([]);
  }, [client, consent, from, kind, orgId, q, range, status, tab, to]);

  useEffect(() => {
    if (tab === 'PACK' || tab === 'GRANT') return;
    let live = true;
    load().catch((cause) => {
      if (live) setError(text(cause));
    });
    return () => {
      live = false;
    };
  }, [load, tab]);

  async function review(ids: string[], command: string) {
    setError('');
    try {
      for (const id of ids) {
        await client.request(`/v1/orgs/${orgId}/fan-media/items/${id}/review`, {
          method: 'POST',
          body: JSON.stringify({
            command,
            reason: command === 'approve' ? '审核入库' : '退回修改',
          }),
        });
      }
      setNotice(command === 'approve' ? '已入库，尚未公开发布' : '审核已记录');
      await load();
    } catch (cause) {
      setError(text(cause));
    }
  }

  async function openPreview(item: Asset) {
    const response = await fetch(`/v1/orgs/${orgId}/fan-media/items/${item.id}/preview`, {
      credentials: 'same-origin',
    });
    if (!response.ok) {
      setError('暂时无法预览这份素材。');
      return;
    }
    const url = response.redirected ? response.url : URL.createObjectURL(await response.blob());
    setPreview({ url, kind: item.kind, name: item.filename });
  }

  async function download(item: Asset) {
    const purpose = item.commercial?.status === 'active' ? 'commercial' : 'promo';
    const params = new URLSearchParams({ purpose });
    if (purpose === 'commercial' && item.commercial) {
      params.set('brand', item.commercial.brand);
      for (const channel of item.commercial.channels) params.append('channel', channel);
    }
    const response = await fetch(
      `/v1/orgs/${orgId}/fan-media/items/${item.id}/original?${params}`,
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
    link.download = item.filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function pack(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    try {
      const result = await client.request<{ included: string[]; excluded: { reason: string }[] }>(
        `/v1/orgs/${orgId}/fan-media/packs`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: String(data.get('name') || '素材剪辑包'),
            purpose: String(data.get('purpose') || 'promo'),
            assetIds: selected,
            brand: String(data.get('brand') || ''),
            channels: String(data.get('channels') || '')
              .split(/[,，]/)
              .map((item) => item.trim())
              .filter(Boolean),
          }),
        },
      );
      setNotice(
        `已放入 ${result.data.included.length} 份，排除 ${result.data.excluded.length} 份。未授权、已撤回或已过期的素材不会进入剪辑包。`,
      );
    } catch (cause) {
      setError(text(cause));
    }
  }

  async function assign(id: string) {
    if (!eventId.trim()) return;
    setError('');
    try {
      await client.request(`/v1/orgs/${orgId}/fan-media/items/${id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ eventId: eventId.trim() }),
      });
      setNotice('已关联赛事，原始上传记录保持不变');
      await load();
    } catch (cause) {
      setError(text(cause));
    }
  }

  async function saveIntake(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await client.request('/v1/orgs/' + orgId + '/fan-media/intake', {
        method: 'PUT',
        body: JSON.stringify(
          data.get('mode') === 'auto'
            ? { autoWhenSingleOrg: true }
            : { orgId, autoWhenSingleOrg: false },
        ),
      });
      setNotice('接收机构已保存');
      await load();
    } catch (cause) {
      setError(text(cause));
    }
  }

  return (
    <section className="fan-media fan-library">
      <header className="fan-head">
        <p>素材管理</p>
        <h1>素材库</h1>
        <p>按上传时间从新到旧排列，时间均为北京时间。没有赛事也可以接收和审核原片。</p>
      </header>
      {intake && !intake.receivesHere && (
        <div className="fan-card" role="status">
          <strong>还没有把首页直传交到当前机构。</strong>
          <p>请先设置素材接收机构。设置完成后，即使一场赛事都没有，村民也能上传。</p>
          {intake.canEdit && (
            <form className="fan-actions" onSubmit={saveIntake}>
              <button name="mode" value="org" type="submit">
                收到当前机构
              </button>
              {intake.activeOrganizations === 1 && (
                <button name="mode" value="auto" type="submit">
                  仅一个机构时自动接收
                </button>
              )}
            </form>
          )}
        </div>
      )}
      {intake?.receivesHere && (
        <p className="fan-note">首页直传接收机构：{intake.orgName || '当前机构'}</p>
      )}
      <div className="fan-tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {tab === 'GRANT' && (
        <div className="fan-card">
          <h2>使用授权</h2>
          <p>上传本身只表示交给工作人员审核，不代表同意商业广告。</p>
          <p>赛事宣传和商业广告分开授权。未勾选商业授权的素材不能进入商业剪辑包。</p>
          <p>已撤回、已过期或人物许可未通过的素材保持原片，但不能按对应用途下载。</p>
        </div>
      )}
      {tab === 'PACK' && (
        <form className="fan-card fan-pack" onSubmit={pack}>
          <h2>剪辑包</h2>
          <p>先在素材列表勾选原片。没有对应授权的文件会被排除，不会改动原片。</p>
          <label>
            名称
            <input name="name" defaultValue="首页直传剪辑包" maxLength={40} />
          </label>
          <label>
            用途
            <select name="purpose" defaultValue="promo">
              <option value="promo">赛事宣传</option>
              <option value="commercial">商业广告</option>
            </select>
          </label>
          <label>
            品牌
            <input name="brand" maxLength={40} />
          </label>
          <label>
            渠道
            <input name="channels" placeholder="多个渠道用逗号隔开" />
          </label>
          <button type="submit" disabled={!selected.length}>
            加入剪辑包（{selected.length}）
          </button>
        </form>
      )}
      {tab !== 'PACK' && tab !== 'GRANT' && (
        <>
          <form
            className="fan-filters"
            onSubmit={(event) => {
              event.preventDefault();
              load().catch((cause) => setError(text(cause)));
            }}
          >
            <select
              aria-label="上传时间"
              value={range}
              onChange={(event) => setRange(event.target.value)}
            >
              <option value="all">全部时间</option>
              <option value="today">今天</option>
              <option value="yesterday">昨天</option>
              <option value="7">最近7天</option>
              <option value="30">最近30天</option>
            </select>
            <input
              aria-label="开始日期"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
            <input
              aria-label="结束日期"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
            <select
              aria-label="素材类型"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="">全部类型</option>
              <option value="image">照片</option>
              <option value="video">视频</option>
            </select>
            <select
              aria-label="审核状态"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">全部进度</option>
              {Object.entries(STATUS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="使用授权"
              value={consent}
              onChange={(event) => setConsent(event.target.value)}
            >
              <option value="">全部授权</option>
              <option value="none">仅供审核</option>
              <option value="promo">赛事宣传</option>
              <option value="commercial">商业广告</option>
            </select>
            <input
              aria-label="搜索投稿人或文件"
              value={q}
              placeholder="投稿人或文件编号"
              onChange={(event) => setQ(event.target.value)}
            />
            <button type="submit">筛选</button>
          </form>
          <div className="fan-actions">
            <button
              type="button"
              disabled={!selected.length}
              onClick={() => review(selected, 'approve')}
            >
              批量入库
            </button>
            <button
              type="button"
              disabled={!selected.length}
              onClick={() => review(selected, 'return')}
            >
              批量退回
            </button>
            <input
              aria-label="关联赛事编号"
              value={eventId}
              placeholder="赛事编号"
              onChange={(event) => setEventId(event.target.value)}
            />
          </div>
          <div className="fan-table" role="table">
            <div className="fan-row fan-row--head" role="row">
              <span />
              <span>原片</span>
              <span>上传时间</span>
              <span>投稿人</span>
              <span>腾讯云 COS</span>
              <span>使用范围</span>
              <span>审核进度</span>
              <span>操作</span>
            </div>
            {items.map((item) => (
              <div className="fan-row" role="row" key={item.id}>
                <input
                  type="checkbox"
                  aria-label={`选择 ${item.filename}`}
                  checked={selected.includes(item.id)}
                  onChange={() =>
                    setSelected((current) =>
                      current.includes(item.id)
                        ? current.filter((id) => id !== item.id)
                        : [...current, item.id],
                    )
                  }
                />
                <span>
                  <strong>{item.filename}</strong>
                  <small>
                    {item.kind === 'video' ? '视频' : '照片'} · {size(item.byteLength)}{' '}
                    {duration(item.durationMs)}
                  </small>
                  <small>{item.id.slice(0, 8)}</small>
                </span>
                <span>{shanghai(item.uploadedAt)}</span>
                <span>{item.contributorName || item.creditName}</span>
                <span>{item.cosStored ? '已存入' : '未完成'}</span>
                <span>{grantLabel(item)}</span>
                <span>{STATUS[item.status] || item.status}</span>
                <span className="fan-actions">
                  <button type="button" onClick={() => openPreview(item)}>
                    预览
                  </button>
                  {item.status === 'pending_review' && (
                    <button type="button" onClick={() => review([item.id], 'approve')}>
                      审核
                    </button>
                  )}
                  <button type="button" onClick={() => download(item)}>
                    下载
                  </button>
                  {item.source === 'DIRECT' && (
                    <button type="button" onClick={() => assign(item.id)}>
                      关联赛事
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
          {!items.length && (
            <p className="fan-note">这一栏还没有素材。新上传的原片会按时间出现在最上面。</p>
          )}
        </>
      )}
      {preview && (
        <div className="fan-modal" role="dialog" aria-label="素材预览">
          <button type="button" onClick={() => setPreview(null)}>
            关闭
          </button>
          {preview.kind === 'video' ? (
            <video src={preview.url} controls playsInline />
          ) : (
            <img src={preview.url} alt={preview.name} />
          )}
        </div>
      )}
    </section>
  );
}
