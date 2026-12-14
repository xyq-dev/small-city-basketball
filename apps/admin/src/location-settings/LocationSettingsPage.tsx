import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type {
  LocationCommandResult,
  LocationProviderName,
  LocationSecretAction,
  LocationSettingsSnapshot,
} from '@small-city-basketball/contracts';
import {
  AlertCircle,
  CheckCircle2,
  LoaderCircle,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ApiError, type ApiClient } from '../api/client';
import { createLocationSettingsApi } from './api';
import '../storage-settings/storage-settings.css';
import './location-settings.css';

export interface LocationSettingsPageProps {
  client: ApiClient;
  userId: string;
  platformOperator: boolean;
  identityKey?: string;
}
const providers: { id: LocationProviderName; title: string; detail: string }[] = [
  { id: 'AMAP', title: '高德', detail: '默认主用。Web 服务 Key，可选数字签名。' },
  { id: 'TENCENT', title: '腾讯', detail: '保留现有 Key 兼容，需手动切换后才会使用。' },
];
function errorText(cause: unknown) {
  return cause instanceof ApiError ? cause.message : '暂时无法完成操作，请稍后重试';
}
export function LocationSettingsPage({
  client,
  userId,
  platformOperator,
  identityKey,
}: LocationSettingsPageProps) {
  const api = useMemo(() => createLocationSettingsApi(client), [client]);
  const identity = useMemo(
    () => `${userId}:${platformOperator}:${identityKey ?? ''}`,
    [userId, platformOperator, identityKey],
  );
  if (!platformOperator) {
    return (
      <section className="storage-settings ss-denied panel">
        <ShieldCheck size={28} />
        <h1>当前身份无法管理定位与地图</h1>
        <p>仅有效平台管理员可以保存、检测、启用或停用。机构管理员不能代为配置。</p>
      </section>
    );
  }
  return <Desk key={identity} api={api} />;
}
function Desk({ api }: { api: ReturnType<typeof createLocationSettingsApi> }) {
  const alive = useRef(true);
  const [snapshot, setSnapshot] = useState<LocationSettingsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [provider, setProvider] = useState<LocationProviderName>('AMAP');
  const [signatureEnabled, setSignatureEnabled] = useState(false);
  const [webKeyAction, setWebKeyAction] = useState<LocationSecretAction>('REPLACE');
  const [webKey, setWebKey] = useState('');
  const [privateKeyAction, setPrivateKeyAction] = useState<LocationSecretAction>('KEEP');
  const [privateKey, setPrivateKey] = useState('');
  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, []);
  async function reload(preserveError = false) {
    setBusy(true);
    if (!preserveError) setError('');
    try {
      const next = await api.read();
      if (!alive.current) return;
      setSnapshot(next);
      if (next.draft) {
        setProvider(next.draft.provider);
        setSignatureEnabled(next.draft.signatureEnabled);
        setWebKeyAction('KEEP');
        setPrivateKeyAction(next.draft.signatureEnabled ? 'KEEP' : 'CLEAR');
      }
      setWebKey('');
      setPrivateKey('');
    } catch (cause) {
      if (alive.current) setError(errorText(cause));
    } finally {
      if (alive.current) {
        setBusy(false);
        setLoading(false);
      }
    }
  }
  async function run(work: () => Promise<LocationCommandResult>, done: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await work();
      if (!alive.current) return;
      if (result.status === 'FAILED') setError(result.error?.message || '操作没有完成');
      else if (result.status === 'RUNNING')
        setNotice('操作已提交，尚未完成。请重新读取状态核对结果。');
      else setNotice(done);
      setWebKey('');
      setPrivateKey('');
      await reload(true);
    } catch (cause) {
      if (alive.current) setError(errorText(cause));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (!snapshot) return;
    void run(
      () =>
        api.save({
          commandId: crypto.randomUUID(),
          expectedVersion: snapshot.version,
          provider,
          signatureEnabled: provider === 'AMAP' && signatureEnabled,
          webKeyAction,
          ...(webKeyAction === 'REPLACE' ? { webKey } : {}),
          privateKeyAction: provider === 'AMAP' && signatureEnabled ? privateKeyAction : 'CLEAR',
          ...(privateKeyAction === 'REPLACE' ? { privateKey } : {}),
        }),
      '草稿已保存。当前线上服务商没有切换。',
    );
  }
  const draft = snapshot?.draft;
  const testPassed =
    snapshot?.test?.status === 'PASSED' && snapshot.test.configVersion === draft?.version;
  const draftDirty =
    !!draft &&
    (provider !== draft.provider ||
      (provider === 'AMAP' && signatureEnabled) !== draft.signatureEnabled ||
      webKeyAction !== 'KEEP' ||
      (provider === 'AMAP' && signatureEnabled && privateKeyAction !== 'KEEP'));
  const opened = snapshot?.active.status === 'ACTIVE' && snapshot.active.applied;
  const activeLabel =
    snapshot?.active.status === 'DISABLED'
      ? '已停用'
      : opened
        ? '已启用'
        : snapshot?.active.source === 'ENVIRONMENT'
          ? '沿用环境中的腾讯配置'
          : '尚未启用';
  return (
    <div className="storage-settings location-settings">
      <header className="ss-heading">
        <div>
          <h1>定位与地图</h1>
          <p>保存、检测、启用是三个独立动作。草稿保存后不会切换当前实际服务。</p>
        </div>
        <span className="ss-scope">
          <ShieldCheck size={16} />
          平台级配置
        </span>
      </header>
      {error && (
        <div className="ss-message ss-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="ss-message" role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
        </div>
      )}
      {loading ? (
        <section className="panel ss-state" role="status">
          <LoaderCircle className="ss-spinner" size={23} />
          正在读取定位与地图配置…
        </section>
      ) : !snapshot ? (
        <section className="panel ss-state">
          <p>暂时无法读取配置。</p>
          <button className="button button-secondary" type="button" onClick={() => void reload()}>
            重新读取状态
          </button>
        </section>
      ) : !snapshot.canManage ? (
        <section className="storage-settings ss-denied panel">
          <ShieldCheck size={28} />
          <h1>当前身份无法管理定位与地图</h1>
          <p>平台权限已变化。机构管理员不能代为保存、检测或启用。</p>
        </section>
      ) : (
        <>
          {!snapshot.keyConfigured && (
            <div className="ss-warning">
              <strong>服务尚未配置密钥保护</strong>
              <p>请由平台运维配置地图配置加密密钥后，再保存 Key。</p>
            </div>
          )}
          {snapshot.test?.status === 'FAILED' && (
            <div className="ss-warning location-test-failure" role="status">
              <strong>当前配置检测失败，无法启用</strong>
              <p>保存不会切换生效版本。请根据检测结果修正配置，再检测这一版草稿。</p>
            </div>
          )}
          <section className="ss-card location-active" aria-label="实际定位状态">
            <h2>当前实际服务</h2>
            <div className="location-active-value">
              <MapPin size={20} />
              <strong>
                {snapshot.active.provider === 'AMAP'
                  ? '高德地图'
                  : snapshot.active.provider === 'TENCENT'
                    ? '腾讯地图'
                    : '未使用外部地图'}
              </strong>
              <span className="ss-badge">{activeLabel}</span>
            </div>
            <p>
              {snapshot.active.version !== null
                ? `配置版本 v${snapshot.active.version}`
                : '没有已启用的后台版本'}{' '}
              · 不自动换供应商重试。
            </p>
          </section>
          <div className="location-config">
            <form className="ss-card" onSubmit={save} autoComplete="off" aria-busy={busy}>
              <div className="ss-card-head">
                <h2>配置草稿{draft ? ` v${draft.version}` : ''}</h2>
                <span className="ss-badge">
                  {draft && snapshot.active.version === draft.version && opened
                    ? '当前已启用版本'
                    : '未生效'}
                </span>
                <button
                  className="ss-text-button"
                  type="button"
                  disabled={busy}
                  onClick={() => void reload()}
                >
                  <RefreshCw size={13} />
                  重新读取状态
                </button>
              </div>
              <div className="ss-card-body">
                <div className="location-provider-tabs" role="group" aria-label="草稿服务商">
                  {providers.map((item) => (
                    <label
                      className={`ss-provider${provider === item.id ? ' is-selected' : ''}`}
                      key={item.id}
                    >
                      <input
                        type="radio"
                        name="location-provider"
                        disabled={busy}
                        checked={provider === item.id}
                        onChange={() => setProvider(item.id)}
                      />
                      <strong>{item.title}地图</strong>
                    </label>
                  ))}
                </div>
                <p className="location-provider-help">
                  {providers.find((item) => item.id === provider)?.detail}
                </p>
                <label className="ss-field">
                  <span>Web 服务 Key</span>
                  <span className="location-key-state">
                    {draft?.webKeyConfigured ? '已保存 · 密钥不会回显' : '尚未保存 Key'}
                  </span>
                  <select
                    value={webKeyAction}
                    onChange={(event) =>
                      setWebKeyAction(event.target.value as LocationSecretAction)
                    }
                  >
                    <option value="KEEP">保留已保存的值</option>
                    <option value="REPLACE">更换</option>
                    <option value="CLEAR">清除</option>
                  </select>
                  <span className="location-key-actions">
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => setWebKeyAction('REPLACE')}
                    >
                      更换密钥
                    </button>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setWebKeyAction('CLEAR');
                        setWebKey('');
                      }}
                    >
                      清除密钥
                    </button>
                  </span>
                  {webKeyAction === 'CLEAR' && (
                    <span className="location-key-state">
                      保存草稿后才会清除；当前服务不会自动切换。
                    </span>
                  )}
                  {webKeyAction === 'REPLACE' && (
                    <input
                      type="password"
                      name="location-web-key"
                      aria-label="Web 服务 Key 新值"
                      autoComplete="new-password"
                      value={webKey}
                      onChange={(event) => setWebKey(event.target.value)}
                    />
                  )}
                </label>
                {provider === 'AMAP' && (
                  <details className="location-signature">
                    <summary>数字签名设置（可选）</summary>
                    <label className="ss-field">
                      <span>数字签名</span>
                      <input
                        type="checkbox"
                        checked={signatureEnabled}
                        onChange={(event) => setSignatureEnabled(event.target.checked)}
                      />
                      使用签名私钥
                      {signatureEnabled && (
                        <>
                          <select
                            value={privateKeyAction}
                            onChange={(event) =>
                              setPrivateKeyAction(event.target.value as LocationSecretAction)
                            }
                          >
                            <option value="KEEP">保留已保存的私钥</option>
                            <option value="REPLACE">更换私钥</option>
                            <option value="CLEAR">清除私钥</option>
                          </select>
                          {privateKeyAction === 'REPLACE' && (
                            <input
                              type="password"
                              name="location-private-key"
                              autoComplete="new-password"
                              value={privateKey}
                              onChange={(event) => setPrivateKey(event.target.value)}
                            />
                          )}
                        </>
                      )}
                    </label>
                  </details>
                )}
                {provider === 'TENCENT' && (
                  <p>
                    腾讯沿用原有 Web 服务
                    Key。切换为腾讯只在启用这一版草稿后生效，不会把两家结果拼在一起。
                  </p>
                )}
                {draftDirty && (
                  <p className="location-unsaved" role="status">
                    当前表单有未保存修改。请先保存草稿，再检测并启用新的版本。
                  </p>
                )}
                <div className="location-command-actions">
                  <button className="button button-primary" type="submit" disabled={busy}>
                    保存草稿
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={busy || !draft || draftDirty}
                    onClick={() =>
                      void run(
                        () =>
                          api.test({
                            commandId: crypto.randomUUID(),
                            configVersion: draft!.version,
                            confirmCloudTest: true,
                          }),
                        '检测已完成。结果只属于这一版草稿。',
                      )
                    }
                  >
                    检测配置
                  </button>
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={busy || draftDirty || !testPassed || !snapshot.test}
                    onClick={() =>
                      void run(
                        () =>
                          api.activate({
                            commandId: crypto.randomUUID(),
                            expectedVersion: snapshot.version,
                            configVersion: draft!.version,
                            testId: snapshot.test!.id,
                          }),
                        '这一版配置已启用。之后每次请求只使用这一版。',
                      )
                    }
                  >
                    启用配置
                  </button>
                </div>
                <section className="location-test-result" aria-label="检测结果">
                  <h3>检测结果</h3>
                  <p className={snapshot.test?.status === 'FAILED' ? 'location-failed' : ''}>
                    {snapshot.test?.message ?? '还没有检测记录。保存草稿后可主动检测。'}
                  </p>
                  <p>
                    {snapshot.test
                      ? `草稿 v${snapshot.test.configVersion} · ${snapshot.test.completedAt ? new Date(snapshot.test.completedAt).toLocaleString() : '等待检测完成'}`
                      : '检测结果只属于受检版本，不自动启用。'}
                  </p>
                  {snapshot.test ? (
                    <ul>
                      {snapshot.test.checks.map((check) => (
                        <li key={check.key}>
                          {check.key} · {check.status}
                          {check.message ? ` · ${check.message}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>还没有检测记录。</p>
                  )}
                </section>
                <details className="location-help">
                  <summary>配置说明与权限要求</summary>
                  <ul>
                    <li>高德控制台需开通 Web 服务，并把服务器 IP 加入该 Key 的白名单。</li>
                    <li>
                      Key
                      权限、签名和额度以高德控制台为准。这里不显示剩余额度，也不探测微信后台权限。
                    </li>
                    <li>
                      检测使用公开参考点“高州市人民政府”，需要主动点击。没有真实 Key
                      时只能做隔离测试。
                    </li>
                    <li>地图地点只是选点参考，不会自动变成已审核、可预约的平台场地。</li>
                    <li>定位失败时，小程序仍可手动选城并浏览全国。</li>
                  </ul>
                </details>
              </div>
            </form>
          </div>
          <section className="location-disable">
            <div>
              <strong>停用外部地图</strong>
              <p>停用后保留手动选城。环境变量不会把外部地图重新打开。</p>
            </div>
            <button
              className="button button-secondary"
              type="button"
              disabled={busy || snapshot.active.status === 'DISABLED'}
              onClick={() =>
                void run(
                  () =>
                    api.disable({
                      commandId: crypto.randomUUID(),
                      expectedVersion: snapshot.version,
                    }),
                  '外部地图已停用。环境变量不会把它重新打开。',
                )
              }
            >
              停用外部服务
            </button>
          </section>
          <p className="location-footnote">
            地图地点只作为选点参考。定位失败时仍可手动选城并浏览全国。
          </p>
        </>
      )}
    </div>
  );
}
