import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CircleAlert,
  CircleCheck,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ApiError, type ApiClient } from '../api/client';
import {
  appIdPattern,
  failureMessage,
  readConfiguration,
  postCommand,
  type ConsoleCommand,
  saveConfiguration,
  type WechatConfiguration,
} from './api';
import { LoginControls } from './LoginControls';
import { PolicyPanel } from './PolicyPanel';
import '../storage-settings/storage-settings.css';
import './wechat-settings.css';

export default function WechatSettingsPage({
  client,
  userId,
  platformOperator,
  identityKey,
}: {
  client: ApiClient;
  userId: string;
  platformOperator: boolean;
  identityKey: string;
}) {
  if (!platformOperator)
    return (
      <section className="panel empty-state">
        <ShieldCheck size={30} />
        <h1>仅平台管理员可配置微信小程序</h1>
      </section>
    );
  return <CredentialEditor key={userId + ':' + identityKey} client={client} />;
}

function CredentialEditor({ client }: { client: ApiClient }) {
  const [config, setConfig] = useState<WechatConfiguration | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const appIdField = useRef<HTMLInputElement>(null);
  const secretField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const request = new AbortController();
    readConfiguration(client, request.signal).then(
      (next) => {
        if (!request.signal.aborted) setConfig(next);
      },
      (cause) => {
        if (!request.signal.aborted) setError(failureMessage(cause, false));
      },
    );
    function clearSecret() {
      if (secretField.current) secretField.current.value = '';
    }
    window.addEventListener('pagehide', clearSecret);
    return () => {
      request.abort();
      window.removeEventListener('pagehide', clearSecret);
    };
  }, [client, reload]);

  function reread() {
    if (secretField.current) secretField.current.value = '';
    setConfig(null);
    setSaved(false);
    setError('');
    setReload((n) => n + 1);
  }

  const current = config?.console && { ...config, console: config.console };
  const controls = current && {
    config: current,
    busy: saving,
    reread,
    async send(command: ConsoleCommand) {
      setSaving(true);
      setSaved(false);
      setError('');
      try {
        const next = await postCommand(client, current, command);
        setConfig(next);
        return next;
      } catch (cause) {
        if (cause instanceof ApiError && [401, 403].includes(cause.status)) {
          setConfig(null);
          setError(failureMessage(cause, false));
        }
        throw cause;
      } finally {
        setSaving(false);
      }
    },
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!config?.canSave || saving || !appIdField.current || !secretField.current) return;
    setSaved(false);
    const appId = config.appId ?? appIdField.current.value.trim();
    if (!appIdPattern.test(appId)) {
      setError('请输入以 wx 开头的 18 位小程序 AppID。');
      appIdField.current.focus();
      return;
    }
    const appSecret = secretField.current.value.trim();
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(appSecret)) {
      setError('请从微信公众平台复制完整的 AppSecret。');
      secretField.current.focus();
      return;
    }
    setSaving(true);
    setError('');
    secretField.current.value = '';
    try {
      setConfig(
        await saveConfiguration(client, { appId, appSecret, expectedVersion: config.version }),
      );
      setSaved(true);
    } catch (cause) {
      const retryable =
        cause instanceof ApiError &&
        ([400, 422, 429].includes(cause.status) ||
          cause.apiCode === 'WECHAT_VERIFICATION_UNAVAILABLE');
      if (!retryable) setConfig(null);
      setError(failureMessage(cause, true));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="storage-settings wx-settings">
      <header className="ss-heading">
        <div>
          <h1>微信小程序</h1>
          <p>
            {controls
              ? '配置小程序凭据、注册协议和微信登录方式。'
              : '管理微信登录使用的小程序凭据。'}
          </p>
        </div>
        <span className="ss-scope">
          <ShieldCheck size={16} />
          平台管理员
        </span>
      </header>
      {!config ? (
        <div className="panel ss-state">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button className="button button-secondary" onClick={reread}>
                <RefreshCw size={16} />
                重新读取配置
              </button>
            </>
          ) : (
            <p role="status">正在读取微信小程序配置…</p>
          )}
        </div>
      ) : (
        <div className={controls ? 'ss-columns wx-console' : 'ss-columns'}>
          <form
            className="ss-card"
            onSubmit={save}
            autoComplete="off"
            noValidate
            aria-busy={saving}
          >
            <div className="ss-card-head">
              <h2>
                <KeyRound size={18} />
                小程序凭据
              </h2>
              <span className={config.configured ? 'ss-badge ss-green' : 'ss-badge'}>
                {config.configured ? '已配置' : '未配置'}
              </span>
            </div>
            <div className="ss-card-body">
              {controls && config.configured && (
                <p className="wx-credential-source">
                  密钥来自{config.source === 'ADMIN' ? '管理后台' : '服务器'}
                  {config.updatedAt && (
                    <>
                      {' '}
                      · 最近更新{' '}
                      {new Date(config.updatedAt).toLocaleString('zh-CN', {
                        hour12: false,
                        timeZone: 'Asia/Shanghai',
                      })}
                    </>
                  )}
                </p>
              )}
              {!config.canSave && (
                <div className="ss-warning" role="alert">
                  服务器加密配置不可用或当前环境处于恢复隔离状态，请联系运维人员。
                </div>
              )}
              <fieldset
                disabled={saving || !config.canSave}
                onInput={() => {
                  setSaved(false);
                  setError('');
                }}
              >
                <div className="ss-field">
                  <label htmlFor="wx-app-id">小程序 ID（AppID）</label>
                  <input
                    key={config.appId}
                    ref={appIdField}
                    id="wx-app-id"
                    required
                    readOnly={!!config.appId}
                    defaultValue={config.appId ?? ''}
                    placeholder="请输入以 wx 开头的 AppID"
                    spellCheck={false}
                    autoCapitalize="none"
                    aria-describedby="wx-id-tip"
                  />
                  <p className="ss-hint" id="wx-id-tip">
                    {config.appId
                      ? 'AppID 已锁定，仅可更换同一小程序的密钥。'
                      : '首次保存后将锁定 AppID，请确认与开发者工具一致。'}
                  </p>
                </div>
                <div className="ss-field">
                  <label htmlFor="wx-secret">
                    {config.configured ? '新密钥' : '小程序密钥'}（AppSecret）
                  </label>
                  <input
                    ref={secretField}
                    type="password"
                    id="wx-secret"
                    required
                    placeholder={config.configured ? '仅在更换时输入新密钥' : '请粘贴 AppSecret'}
                    autoComplete="new-password"
                    spellCheck={false}
                    autoCapitalize="none"
                    aria-describedby="wx-secret-tip"
                  />
                  <p className="ss-hint" id="wx-secret-tip">
                    在微信公众平台的「开发管理 → 开发设置」中获取。密钥加密保存，保存后无法查看。
                  </p>
                </div>
              </fieldset>
              {error && (
                <p className="ss-message ss-error" role="alert">
                  <CircleAlert size={16} />
                  {error}
                </p>
              )}
              {saved && (
                <p className="ss-message" role="status">
                  <CircleCheck size={16} />
                  微信核验通过，密钥已保存。
                </p>
              )}
            </div>
            <div className="ss-form-footer">
              <span>
                <LockKeyhole size={15} />
                提交后将向微信核验，核验失败保留原配置。
              </span>
              <button
                className="button button-primary"
                disabled={saving || !config.canSave}
                type="submit"
              >
                {saving ? '正在核验…' : config.configured ? '核验并更换' : '核验并保存'}
              </button>
            </div>
          </form>
          {controls ? (
            <>
              <LoginControls {...controls} />
              <PolicyPanel {...controls} />
            </>
          ) : (
            <aside className="ss-card">
              <div className="ss-card-head">
                <h2>使用状态</h2>
              </div>
              <div className="ss-card-body">
                <dl>
                  <div>
                    <dt>密钥来源</dt>
                    <dd>
                      {{ ADMIN: '管理后台', SERVER: '服务器', NONE: '未配置' }[config.source]}
                    </dd>
                  </div>
                  {config.updatedAt && (
                    <div>
                      <dt>最近更新</dt>
                      <dd>
                        {new Date(config.updatedAt).toLocaleString('zh-CN', {
                          hour12: false,
                          timeZone: 'Asia/Shanghai',
                        })}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>注册协议</dt>
                    <dd>{config.agreementReady ? '已发布' : '未发布'}</dd>
                  </div>
                  <div>
                    <dt>微信登录</dt>
                    <dd>{config.wechatLogin ? '已开启' : '未开启'}</dd>
                  </div>
                  <div>
                    <dt>新用户注册</dt>
                    <dd>{config.canRegister ? '已开启' : '未开启'}</dd>
                  </div>
                </dl>
                <p className="ss-hint">保存密钥不会自动开启微信登录或新用户注册。</p>
              </div>
            </aside>
          )}
        </div>
      )}
    </section>
  );
}
