import { useEffect, useState } from 'react';
import { Activity, LogIn } from 'lucide-react';
import { ConsoleDialog, formatTime, type ControlProps } from './ConsoleDialog';
import { failureMessage } from './api';

const settings = {
  wechatLogin: '微信登录',
  canRegister: '新用户自动注册',
};
type Setting = keyof typeof settings;
const guidance = {
  wechatLogin: {
    enable:
      '已绑定微信的用户可登录。首次开启会同时关闭原个人邮箱自助注册入口，停用微信登录后也不会自动恢复。后台密码登录不受影响。',
    disable:
      '将同时关闭新用户自动注册。仅使用微信登录的用户将无法再次登录，请先确认有其他可用的登录方式。',
  },
  canRegister: {
    enable:
      '首次使用微信登录并同意协议的用户将创建普通个人账号。系统不会自动合并旧账号，也不会授予机构或平台管理权限。',
    disable: '已绑定微信的用户仍可登录。新的微信用户将无法创建个人账号。',
  },
};

export function LoginControls({ config, send, busy, reread }: ControlProps) {
  const { console: options, canSave, wechatLogin, canRegister } = config;
  const { checkFresh, checkStatus, checkedAt } = options;
  const [confirmation, setConfirmation] = useState<Setting>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setNotice('');
    setError('');
  }, [config.version]);

  useEffect(() => {
    const duration = 30 * 60 * 1000;
    const remaining = checkedAt
      ? Math.min(duration, Date.parse(checkedAt) + duration - Date.now())
      : 0;
    setExpired(remaining <= 0);
    if (remaining > 0) {
      const timer = setTimeout(() => setExpired(true), remaining);
      return () => clearTimeout(timer);
    }
  }, [checkedAt]);

  const connected = checkFresh && checkStatus === 'OK' && !expired;
  const checkLabel =
    checkStatus === 'OK'
      ? connected
        ? '检测通过'
        : '请重新检测'
      : checkStatus === 'REJECTED'
        ? '凭据未通过核验'
        : checkStatus === 'UNAVAILABLE'
          ? '暂时无法连接微信'
          : '尚未检测';
  const saved = config.source === 'ADMIN';
  const readiness = !canSave
    ? '服务器加密配置不可用，请联系运维人员。'
    : !saved
      ? '请先核验并保存小程序凭据。'
      : !options.published
        ? '请先发布下方的注册协议。'
        : !connected
          ? '开启前需要最近 30 分钟内的成功检测记录。'
          : '';
  const unavailable = {
    wechatLogin: !wechatLogin && !!readiness,
    canRegister: !canRegister && (!wechatLogin || !!readiness || !options.registrationAllowed),
  };
  const enabled = confirmation && !config[confirmation];
  const title = confirmation && (enabled ? '开启' : '关闭') + settings[confirmation];
  async function check() {
    setError('');
    setNotice('');
    setChecking(true);
    try {
      await send({ action: 'check' });
    } catch (cause) {
      setError(failureMessage(cause, true));
    } finally {
      setChecking(false);
    }
  }
  async function change() {
    if (!confirmation || unavailable[confirmation]) return;
    setError('');
    setNotice('');
    try {
      const next = await send({
        action: 'switches',
        wechatLogin: confirmation === 'wechatLogin' ? !wechatLogin : wechatLogin,
        canRegister: confirmation === 'canRegister' ? !canRegister : false,
      });
      setNotice(settings[confirmation] + (next[confirmation] ? '已开启。' : '已关闭。'));
    } catch (cause) {
      setError(failureMessage(cause, true));
    } finally {
      setConfirmation(undefined);
    }
  }

  return (
    <aside className="ss-card wx-usage">
      <div className="ss-card-head">
        <h2>
          <LogIn size={18} />
          登录与注册
        </h2>
        <span className={options.published ? 'ss-badge ss-green' : 'ss-badge'}>
          {options.published ? '协议已发布' : '协议未发布'}
        </span>
      </div>
      <div className="ss-card-body">
        <div className="wx-connection">
          <div className="wx-control">
            <div aria-live="polite">
              <strong>
                <Activity size={17} />
                微信连接
              </strong>
              <p
                className={
                  'ss-hint ' +
                  (connected ? 'wx-good' : checkStatus && checkStatus !== 'OK' ? 'wx-bad' : '')
                }
              >
                {checking ? '正在连接微信…' : checkLabel}
                {!checking && checkedAt && <> · {formatTime(checkedAt)}</>}
              </p>
            </div>
            <button
              className="button button-secondary"
              disabled={!canSave || !saved || busy}
              onClick={check}
            >
              {checking ? '检测中…' : '检测连接'}
            </button>
          </div>
          <p className="ss-hint">
            {checkStatus === 'UNAVAILABLE'
              ? '请检查服务器网络和微信 IP 白名单。'
              : checkStatus === 'REJECTED'
                ? '请核对 AppID 和已保存的密钥。'
                : '仅核验已保存的凭据。微信登录仍需在真机上验证。'}
          </p>
        </div>
        {(['wechatLogin', 'canRegister'] as const).map((field) => (
          <div className="wx-control wx-row" key={field}>
            <div>
              <strong>
                {settings[field]}
                <small className={config[field] ? 'wx-on' : ''}>
                  {config[field] ? '已开启' : '未开启'}
                </small>
              </strong>
              <p className="ss-hint" id={'wx-' + field}>
                {field === 'wechatLogin'
                  ? '允许已绑定微信的用户在小程序登录。'
                  : !options.registrationAllowed
                    ? '服务器未开放个人账号注册。'
                    : wechatLogin
                      ? '首次登录并同意协议后，创建普通个人账号。'
                      : '需先开启微信登录。'}
              </p>
            </div>
            <button
              role="switch"
              aria-label={settings[field]}
              aria-checked={config[field]}
              aria-describedby={'wx-' + field}
              className="wx-switch"
              disabled={busy || unavailable[field]}
              onClick={() => setConfirmation(field)}
            >
              <span />
            </button>
          </div>
        ))}
        {readiness && (!wechatLogin || (!canRegister && options.registrationAllowed)) && (
          <p className="wx-next">{readiness}</p>
        )}
        {notice && (
          <p className="ss-message" role="status">
            {notice}
          </p>
        )}
        {error && (
          <div className="ss-message ss-error" role="alert">
            {error}
            <button className="ss-text-button" disabled={busy} onClick={reread}>
              重新读取配置
            </button>
          </div>
        )}
      </div>
      {confirmation && title && (
        <ConsoleDialog
          title={title}
          close={() => setConfirmation(undefined)}
          busy={busy}
          actions={
            <>
              <button
                className="button button-secondary"
                disabled={busy}
                onClick={() => setConfirmation(undefined)}
              >
                取消
              </button>
              <button
                className="button button-primary"
                disabled={busy || unavailable[confirmation]}
                onClick={change}
              >
                {busy ? '提交中…' : enabled ? '确认开启' : '确认关闭'}
              </button>
            </>
          }
        >
          <p>{guidance[confirmation][enabled ? 'enable' : 'disable']}</p>
          {unavailable[confirmation] && <p role="alert">{readiness}</p>}
        </ConsoleDialog>
      )}
    </aside>
  );
}
