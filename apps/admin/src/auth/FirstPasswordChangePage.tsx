import { useState } from 'react';
import { LogOut, ShieldCheck, Trophy } from 'lucide-react';
import type { ApiClient } from '../api/client';
import { AccountSecurityForm } from './AccountSecurityForm';
import './first-password-change.css';

export function FirstPasswordChangePage({
  client,
  email,
  signingOut,
  error,
  onLogout,
  onPasswordChanged,
}: {
  client: ApiClient;
  email: string;
  signingOut: boolean;
  error: string;
  onLogout: () => void;
  onPasswordChanged: () => void;
}) {
  const [passwordBusy, setPasswordBusy] = useState(false);
  return (
    <div className="runtime-first-password">
      <aside className="runtime-first-password-intro">
        <span className="runtime-auth-brand">
          <Trophy size={28} aria-hidden="true" />
          小城市篮球
        </span>
        <div className="runtime-first-password-story">
          <span className="runtime-kicker">YOUR NEXT HOME COURT</span>
          <h2>
            先守护账号，
            <br />
            再走上主场。
          </h2>
          <p>用你自己的密码，开启接下来的每一场比赛。</p>
        </div>
        <span className="runtime-auth-foot">机构赛事工作台 · 账号安全</span>
      </aside>
      <main className="runtime-first-password-main">
        <div className="runtime-first-password-card">
          <span className="runtime-first-password-step">
            <ShieldCheck size={16} aria-hidden="true" />
            首次登录 · 账号安全
          </span>
          <h1 id="first-password-title">设置你的新密码</h1>
          <p className="runtime-first-password-description">
            临时密码仅用于首次验证，修改后才能进入工作台
          </p>
          <AccountSecurityForm
            client={client}
            email={email}
            firstLogin
            disabled={signingOut}
            onBusyChange={setPasswordBusy}
            onPasswordChanged={onPasswordChanged}
          />
          <p className="runtime-first-password-note">
            <ShieldCheck size={16} aria-hidden="true" />
            修改成功后，所有设备都需使用新密码重新登录。
          </p>
          {error && (
            <p className="runtime-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="runtime-first-password-logout"
            disabled={passwordBusy || signingOut}
            onClick={onLogout}
          >
            <LogOut size={15} aria-hidden="true" />
            {signingOut ? '正在退出…' : '退出登录'}
          </button>
        </div>
      </main>
    </div>
  );
}
