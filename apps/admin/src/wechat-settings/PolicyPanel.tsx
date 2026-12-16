import { useEffect, useState } from 'react';
import { FileCheck2, PencilLine } from 'lucide-react';
import { ApiError } from '../api/client';
import { ConsoleDialog, formatTime, type ControlProps } from './ConsoleDialog';
import { failureMessage, type Policy } from './api';

const metadata = [
  ['operatorName', '运营主体', 200, '填写真实的运营主体全称'],
  ['contact', '隐私联系方式', 300, '填写可联系的邮箱或电话'],
  ['version', '协议版本号', 80, '如 2026.12.01'],
  ['effectiveDate', '生效日期', 10, ''],
] as const;
const documents = [
  ['terms', '用户服务协议'],
  ['privacy', '隐私政策'],
] as const;
const fields = [...metadata, ...documents];

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date());
}

function publicationIssue(policy: Policy, current?: string) {
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(policy.version))
    return '请填写新版本号，仅可使用字母、数字、点、下划线和短横线。';
  if (policy.version === current) return '请为新协议设置不同的版本号。';
  if (!policy.effectiveDate || policy.effectiveDate > today())
    return '生效日期不能晚于北京时间今天。';
  if (policy.operatorName.length < 2 || policy.contact.length < 3)
    return '请填写完整的运营主体与隐私联系方式。';
  if (policy.terms.length < 100 || policy.privacy.length < 100)
    return '两份协议正文各需至少 100 字。';
  if (policy.terms === policy.privacy) return '两份协议的正文不能相同。';
  if (
    fields.some(([key]) =>
      /待确认|待补充|占位|TODO|PLACEHOLDER|example\.(test|invalid)/i.test(policy[key]),
    )
  )
    return '请将所有占位内容替换为正式信息。';
}

function Preview({ policy }: { policy: Policy }) {
  return (
    <>
      <dl className="ss-target">
        {metadata.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{policy[key] || '未填写'}</dd>
          </div>
        ))}
      </dl>
      {documents.map(([key, label]) => (
        <section key={key} className="wx-preview">
          <h3>{label}</h3>
          <p>{policy[key] || '未填写'}</p>
        </section>
      ))}
    </>
  );
}

function draftFrom(published: Policy | null): Policy {
  return {
    operatorName: published?.operatorName ?? '',
    contact: published?.contact ?? '',
    version: '',
    effectiveDate: '',
    terms: published?.terms ?? '',
    privacy: published?.privacy ?? '',
  };
}

type Mode = 'live' | 'edit' | 'preview';
export function PolicyPanel({ config, send, busy, reread }: ControlProps) {
  const { draft, published, publishedAt } = config.console;
  const initial = draft ?? draftFrom(published);
  const [form, setForm] = useState(initial);
  const [mode, setMode] = useState<Mode>();
  const [approved, setApproved] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const dirty = !!mode && mode !== 'live' && fields.some(([key]) => form[key] !== initial[key]);
  const issue = publicationIssue(form, published?.version);
  const allowPublish = !!draft && !issue && !dirty && !stale && config.canSave;
  const disabled = busy || !config.canSave || stale;

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function open(next: Mode) {
    setForm(initial);
    setApproved(false);
    setMode(next);
    setMessage('');
    setError('');
  }
  function close(refresh = false) {
    if (dirty && !window.confirm('本次编辑尚未保存，确定放弃修改吗？')) return;
    setMode(undefined);
    setMessage('');
    if (refresh || stale) reread();
  }
  function edit(field: keyof Policy, value: string) {
    setForm({ ...form, [field]: value });
    setError('');
    setMessage('');
    setApproved(false);
  }
  async function submit(publish: boolean) {
    if (disabled || (publish ? !approved || !allowPublish : !dirty)) return;
    setError('');
    setMessage('');
    try {
      if (publish) {
        await send({ action: 'publish', approved: true });
        setMode(undefined);
        setMessage('注册协议已发布，登录与注册开关保持不变。');
      } else {
        const policy = { ...form };
        for (const [field] of fields) policy[field] = form[field].trim();
        const result = await send({ action: 'draft', policy });
        setForm(result.console.draft ?? policy);
        setMessage('草稿已保存，用户看不到未发布的修改。');
      }
    } catch (cause) {
      const invalid = cause instanceof ApiError && cause.status === 400;
      setError(invalid ? '请检查协议字段及格式，移除无效字符。' : failureMessage(cause, true));
      if (
        !(cause instanceof ApiError) ||
        cause.apiCode === 'WECHAT_CONFIG_CHANGED' ||
        cause.status === 0 ||
        cause.status >= 500 ||
        cause.apiCode === 'INVALID_RESPONSE'
      )
        setStale(true);
    }
  }

  return (
    <section className="ss-card wx-policy">
      <div className="ss-card-head">
        <h2>
          <FileCheck2 size={18} />
          注册协议
        </h2>
        <span className={published ? 'ss-badge ss-green' : 'ss-badge'}>
          {published ? '已发布' : '未发布'}
        </span>
      </div>
      <div className="ss-card-body">
        <div className="wx-control">
          <div>
            <strong>
              {published ? '当前版本 ' + published.version : '用户服务协议与隐私政策'}
            </strong>
            <p className="ss-hint">
              {published
                ? published.operatorName +
                  ' · ' +
                  published.effectiveDate +
                  ' 生效' +
                  (publishedAt ? ' · ' + formatTime(publishedAt) + ' 发布' : '')
                : '填写两份协议，保存草稿并审核发布后，才能开启微信登录。'}
            </p>
          </div>
          <div className="wx-actions">
            {published && (
              <button
                className="button button-secondary"
                disabled={busy}
                onClick={() => open('live')}
              >
                查看已发布版本
              </button>
            )}
            {!draft && (
              <button
                className="button button-primary"
                disabled={disabled}
                onClick={() => open('edit')}
              >
                <PencilLine size={16} />
                {published ? '起草新版本' : '编辑协议'}
              </button>
            )}
          </div>
        </div>
        {draft && (
          <div className="wx-control wx-row">
            <div>
              <strong>草稿 {draft.version || '（未填写版本号）'}</strong>
              <p className="ss-hint">
                {publicationIssue(draft, published?.version) ||
                  '仅平台管理员可见。请核对完整内容后发布。'}
              </p>
            </div>
            <div className="wx-actions">
              <button
                className="button button-secondary"
                disabled={disabled}
                onClick={() => open('edit')}
              >
                继续编辑
              </button>
              <button
                className="button button-primary"
                disabled={disabled}
                onClick={() => open('preview')}
              >
                预览并发布
              </button>
            </div>
          </div>
        )}
        {!mode && message && (
          <p className="ss-message" role="status">
            {message}
          </p>
        )}
      </div>

      {mode && (
        <ConsoleDialog
          wide
          title={
            mode === 'live' ? '已发布的注册协议' : mode === 'edit' ? '编辑注册协议' : '预览注册协议'
          }
          busy={busy}
          close={() => close()}
          actions={
            <>
              {mode === 'live' ? (
                <button className="button button-secondary" onClick={() => close()}>
                  关闭
                </button>
              ) : stale ? (
                <button className="button button-secondary" onClick={() => close(true)}>
                  重新读取配置
                </button>
              ) : mode === 'edit' ? (
                <>
                  <button
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => close()}
                  >
                    取消
                  </button>
                  <button
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => {
                      setMode('preview');
                      setMessage('');
                    }}
                  >
                    {allowPublish ? '预览并发布' : '预览'}
                  </button>
                  <button
                    className="button button-primary"
                    disabled={disabled || !dirty}
                    onClick={() => submit(false)}
                  >
                    {busy ? '保存中…' : '保存草稿'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => {
                      setMode('edit');
                      setApproved(false);
                      setError('');
                    }}
                  >
                    返回编辑
                  </button>
                  <button
                    className="button button-primary"
                    disabled={disabled || !allowPublish || !approved}
                    onClick={() => submit(true)}
                  >
                    {busy ? '发布中…' : '确认发布'}
                  </button>
                </>
              )}
            </>
          }
        >
          {mode === 'live' && published ? (
            <Preview policy={published} />
          ) : mode === 'edit' ? (
            <fieldset disabled={busy} className="ss-field-grid">
              {metadata.map(([key, label, max, placeholder]) => (
                <div className="ss-field" key={key}>
                  <label htmlFor={'wx-' + key}>{label}</label>
                  <input
                    id={'wx-' + key}
                    type={key === 'effectiveDate' ? 'date' : 'text'}
                    placeholder={placeholder}
                    maxLength={max}
                    max={key === 'effectiveDate' ? today() : undefined}
                    readOnly={stale}
                    value={form[key]}
                    onChange={(e) => edit(key, e.target.value)}
                  />
                </div>
              ))}
              {documents.map(([key, label]) => (
                <div className="ss-field" key={key}>
                  <label htmlFor={'wx-' + key}>
                    {label}
                    <small aria-hidden="true">{form[key].length} / 60000</small>
                  </label>
                  <textarea
                    id={'wx-' + key}
                    maxLength={60000}
                    value={form[key]}
                    readOnly={stale}
                    onChange={(e) => edit(key, e.target.value)}
                    rows={8}
                    placeholder={'请粘贴经审核的' + label + '全文，至少 100 字'}
                  />
                </div>
              ))}
            </fieldset>
          ) : (
            <>
              <Preview policy={form} />
              {allowPublish && (
                <label className="ss-private-confirm">
                  <input
                    type="checkbox"
                    checked={approved}
                    disabled={busy}
                    onChange={(event) => setApproved(event.target.checked)}
                  />
                  我已审核上述两份协议及运营信息，确认发布此版本并向用户展示。
                </label>
              )}
            </>
          )}
          {message && (
            <p role="status" className="ss-message">
              {message}
            </p>
          )}
          {mode !== 'live' && !stale && (
            <p className="ss-hint">
              {issue ??
                (dirty || !draft
                  ? '发布前请先保存草稿。'
                  : '新版本发布后立即生效，用户需按新版本确认协议。')}
            </p>
          )}
          {error && (
            <p role="alert" className="ss-message ss-error">
              {error}
              {stale && ' 请复制需要保留的修改后重新读取配置。'}
            </p>
          )}
        </ConsoleDialog>
      )}
    </section>
  );
}
