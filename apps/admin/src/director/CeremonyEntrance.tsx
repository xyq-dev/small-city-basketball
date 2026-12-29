import { useCallback, useEffect, useRef, useState } from 'react';
import { channelProfile, type ChannelProfile } from '../api/channelProfile';
import { ApiError, type ApiClient } from '../api/client';
import type { EventRecord } from '../domain/types';

type Status = { enabled: boolean; expiresAt: string | null };
type Profile = Pick<ChannelProfile, 'name' | 'finderUserName' | 'version' | 'enabled'>;
type Entry = { status: Status; profile: Profile };

function expiry(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Shanghai',
  });
}

export function CeremonyEntrance({
  client,
  orgId,
  event,
}: {
  client: ApiClient;
  orgId: string;
  event: EventRecord;
}) {
  const [entry, setEntry] = useState<Entry>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const sync = useCallback(
    async (change?: Entry) => {
      if (writing.current || (pending.current && !change)) return;
      pending.current?.abort();
      const controller = new AbortController();
      const signal = controller.signal;
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      pending.current = controller;
      if (change) {
        writing.current = true;
        setBusy(true);
        setError('');
      }
      const path =
        '/v1/orgs/' +
        encodeURIComponent(orgId) +
        '/events/' +
        encodeURIComponent(event.id) +
        '/ceremony';
      const enabled = change ? !change.status.enabled : undefined;
      async function request(openingOnly = false) {
        const { data } = await client.request<Status>(
          path,
          change
            ? {
                method: 'POST',
                signal,
                body: JSON.stringify({
                  enabled,
                  expectedVersion: change.profile.version,
                  ...(openingOnly && { openingOnly, expectedEventVersion: event.version }),
                }),
              }
            : { signal },
        );
        if (
          !data ||
          typeof data.enabled !== 'boolean' ||
          (change && data.enabled !== enabled) ||
          (data.enabled
            ? typeof data.expiresAt !== 'string' || !Number.isFinite(Date.parse(data.expiresAt))
            : data.expiresAt !== null)
        )
          throw Error();
        return data;
      }
      try {
        let result: Entry;
        if (change) {
          const { profile } = change;
          let status: Status;
          try {
            status = await request();
          } catch (cause) {
            if (
              pending.current !== controller ||
              !enabled ||
              !(cause instanceof ApiError) ||
              cause.status !== 409 ||
              cause.apiCode !== 'CEREMONY_DRAFT_CONFIRM'
            )
              throw cause;
            if (
              !window.confirm(
                '未排程，是否仅公开「' +
                  event.name +
                  '」的开幕式及视频号 ' +
                  profile.name +
                  '（' +
                  profile.finderUserName +
                  '），最长 8 小时？赛程和其他资料不会公开。',
              )
            )
              return;
            status = await request(true);
          }
          result = { profile, status };
        } else {
          const [status, { name, finderUserName, version, enabled }] = await Promise.all([
            request(),
            channelProfile(client, orgId, event.id, signal),
          ]);
          result = { status, profile: { name, finderUserName, version, enabled } };
        }
        if (pending.current !== controller) return;
        setEntry(result);
        setError('');
      } catch (cause) {
        if (pending.current !== controller) return;
        setEntry(undefined);
        const status = cause instanceof ApiError ? cause.status : 0;
        setError(
          [401, 403, 404].includes(status)
            ? '无法操作，请核对本届管理权限。'
            : status === 409 || status === 422
              ? '请核对已保存的视频号和赛事公开状态。赛事有变更时请重新进入导播台。'
              : '入口状态未确认，请重新读取。',
        );
      } finally {
        window.clearTimeout(timeout);
        if (pending.current === controller) {
          pending.current = null;
          writing.current = false;
          setBusy(false);
        }
      }
    },
    [client, orgId, event.id, event.name, event.version],
  );
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void sync();
    };
    void sync();
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      pending.current?.abort();
      pending.current = null;
      writing.current = false;
    };
  }, [sync]);
  const profile = entry?.profile;
  const active = entry?.status.enabled;
  return (
    <section className="sd-box ceremony-panel">
      <header>
        <strong>小程序开幕式入口</strong>
        <span role="status" className={active ? 'sd-green' : ''}>
          {entry ? (active ? '已开启' : '已关闭') : '待核对'}
        </span>
      </header>
      {error ? (
        <p role="alert" className="sd-orange">
          {error}
        </p>
      ) : (
        profile && (
          <p className="ceremony-account">
            {profile.enabled
              ? profile.name + ' · ' + profile.finderUserName
              : '请先保存视频号并开启「展示直播入口」，可先彩排。'}
          </p>
        )
      )}
      {active && entry.status.expiresAt ? (
        <p>请在结束后关闭入口。最晚 {expiry(entry.status.expiresAt)} 到期，API 重启即失效。</p>
      ) : (
        <p>
          视频号开播后再开启。赛事需公开并列入目录，未排程草稿可由机构管理员确认仅公开开幕式。最长 8
          小时，API 重启即失效。
        </p>
      )}
      <div className="sd-line">
        <button
          className="sd-main"
          disabled={busy || !entry || (!active && !profile?.enabled)}
          onClick={() => void sync(entry)}
        >
          {active ? '关闭小程序入口' : '开启小程序入口'}
        </button>
        <button className="sd-outline" disabled={busy} onClick={() => void sync()}>
          重新读取
        </button>
      </div>
    </section>
  );
}
