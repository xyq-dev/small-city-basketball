import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  EventChannelProfileData,
  UpdateEventChannelProfile,
} from '../../../packages/contracts/streaming.js';
import type { OrgActor } from './service.js';
import type { StreamingTargetTemplate } from './streaming-service.js';
import { invalid, objectInput, resourceId, text } from './validation.js';
import { notFound } from './errors.js';
import {
  channelEndpoint,
  liveFail,
  sealStreamSecret,
  streamHash,
  validPublicAccountName,
} from './streaming-domain.js';

function parseUpdate(raw: unknown): UpdateEventChannelProfile {
  const b = objectInput(raw, ['expectedVersion', 'name', 'finderUserName', 'enabled', 'push']);
  const name = text(b.name, 'name', 1, 40);
  const finderUserName = text(b.finderUserName, 'finderUserName', 8, 67);
  if (
    !validPublicAccountName('WECHAT_CHANNELS', name) ||
    !/^sph[A-Za-z0-9]{5,64}$/.test(finderUserName)
  )
    invalid('请检查视频号名称和 ID');
  if (
    typeof b.enabled !== 'boolean' ||
    typeof b.expectedVersion !== 'number' ||
    !Number.isSafeInteger(b.expectedVersion) ||
    b.expectedVersion < 0
  )
    invalid('请检查展示设置和版本');
  const update: UpdateEventChannelProfile = {
    name,
    finderUserName,
    enabled: b.enabled,
    expectedVersion: b.expectedVersion,
  };
  if (b.push !== undefined) {
    const p = objectInput(b.push, ['matchId', 'templateKey', 'publishKey', 'clear', 'protocol']);
    if (typeof p.matchId !== 'string') invalid('请选择本届比赛');
    const matchId = resourceId(p.matchId);
    if (p.clear === true) {
      if (p.templateKey !== undefined || p.publishKey !== undefined || p.protocol !== undefined)
        invalid('清除时不得提交密钥');
      update.push = { matchId, clear: true };
    } else {
      if (p.clear !== undefined) invalid('请检查推流操作');
      const publishKey = text(p.publishKey, 'publishKey', 1, 1024);
      if (
        publishKey !== p.publishKey ||
        /[\u0000-\u0020\\#]/.test(publishKey) ||
        publishKey.includes('://')
      )
        invalid('推流密钥格式有误');
      if (p.protocol !== undefined && p.protocol !== 'rtmp' && p.protocol !== 'rtmps')
        invalid('请核对推流协议');
      update.push = {
        matchId,
        templateKey: text(p.templateKey, 'templateKey', 1, 60),
        publishKey,
        protocol: p.protocol,
      };
    }
  }
  return update;
}

interface Scope {
  ctx: OrgActor;
  eventId: string;
  status: string;
  key: Buffer | null;
  templates: StreamingTargetTemplate[];
}

// The caller holds the authenticated organization, event and current staff locks.
// With the event write lock, an absent row (version 0) is safe to create once.
export async function channelProfile(
  c: PoolClient,
  scope: Scope,
  write?: { body: unknown },
): Promise<EventChannelProfileData> {
  const { ctx, eventId, key, status } = scope;
  const org = ctx.orgId;
  const templates = scope.templates.filter(
    (t) =>
      key &&
      t.orgId === org &&
      t.eventId === eventId &&
      t.platform === 'WECHAT_CHANNELS' &&
      Date.parse(t.verifiedUntil) > Date.now(),
  );
  const current = (
    await c.query<{ version: number; name: string; finder_user_name: string; enabled: boolean }>(
      'SELECT version,name,finder_user_name,enabled FROM event_channel_profiles WHERE org_id=$1 AND event_id=$2',
      [org, eventId],
    )
  ).rows[0];
  const version = current?.version ?? 0;
  const update = write ? parseUpdate(write.body) : undefined;
  if (update) {
    if (update.expectedVersion !== version)
      liveFail('VERSION_CONFLICT', '视频号配置已更新，请刷新');
    if (
      current &&
      current.finder_user_name !== update.finderUserName &&
      (
        await c.query(
          'SELECT 1 FROM live_channel_accounts WHERE org_id=$1 AND event_id=$2 AND revoked_at IS NULL LIMIT 1',
          [org, eventId],
        )
      ).rowCount
    )
      liveFail('CHANNEL_ACCOUNT_IN_USE', '请先清除本届原视频号的各场推流配置');
    if (update.push) await configurePush(c, scope, templates, update.push, update.finderUserName);
    await c.query(
      `INSERT INTO event_channel_profiles (org_id,event_id,name,finder_user_name,enabled)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT(org_id,event_id) DO UPDATE
        SET name=EXCLUDED.name,finder_user_name=EXCLUDED.finder_user_name,enabled=EXCLUDED.enabled,
        version=event_channel_profiles.version+1,updated_at=clock_timestamp()`,
      [org, eventId, update.name, update.finderUserName, update.enabled],
    );
  }
  const matches = await c.query<{
    id: string;
    home_team_name: string;
    away_team_name: string;
    starts_at: Date;
    court_name: string;
    status: string;
    home_score: number | null;
    away_score: number | null;
    configured: boolean;
  }>(
    `SELECT m.id,m.home_team_name,m.away_team_name,m.starts_at,m.court_name,m.status,
            s.home_score,s.away_score, a.id IS NOT NULL AS configured
     FROM published_matches m LEFT JOIN scoring_states s
       ON (s.org_id,s.event_id,s.match_id)=(m.org_id,m.event_id,m.id)
     LEFT JOIN live_channel_accounts a
       ON (a.org_id,a.event_id,a.match_id)=(m.org_id,m.event_id,m.id) AND a.revoked_at IS NULL
     WHERE m.org_id=$1 AND m.event_id=$2 ORDER BY (m.status='LIVE') DESC,m.starts_at,m.id`,
    [org, eventId],
  );
  return {
    eventId,
    version: version + (update ? 1 : 0),
    name: update?.name ?? current?.name ?? '',
    finderUserName: update?.finderUserName ?? current?.finder_user_name ?? '',
    enabled: update?.enabled ?? current?.enabled ?? false,
    matches: matches.rows.map((m) => ({
      id: m.id,
      homeTeamName: m.home_team_name,
      awayTeamName: m.away_team_name,
      startsAt: m.starts_at.toISOString(),
      courtName: m.court_name,
      status: m.status,
      score:
        m.home_score === null || m.away_score === null
          ? null
          : { home: m.home_score, away: m.away_score },
      pushConfigured: m.configured,
    })),
    templates: ['SCHEDULED', 'RUNNING'].includes(status)
      ? templates.map((t) => ({
          key: t.key,
          label: t.publicAccountName || t.key,
          protocol: t.protocol ?? 'rtmps',
        }))
      : [],
  };
}

async function configurePush(
  c: PoolClient,
  scope: Scope,
  templates: StreamingTargetTemplate[],
  push: NonNullable<UpdateEventChannelProfile['push']>,
  finder: string,
) {
  const { ctx, eventId, key, status } = scope;
  const ids = [ctx.orgId, eventId, push.matchId];
  const match = (
    await c.query<{ status: string }>(
      'SELECT status FROM published_matches WHERE org_id=$1 AND event_id=$2 AND id=$3 FOR UPDATE',
      ids,
    )
  ).rows[0];
  if (!match) throw notFound();
  if (
    (
      await c.query(
        `SELECT 1 FROM broadcast_sessions WHERE org_id=$1 AND event_id=$2 AND match_id=$3 AND observed<>'ENDED'`,
        ids,
      )
    ).rowCount
  )
    liveFail('STREAM_MATCH_OCCUPIED', '请先结束当前场次的直播任务');
  await c.query(
    `UPDATE live_channel_accounts SET revoked_at=clock_timestamp(),version=version+1
    WHERE org_id=$1 AND event_id=$2 AND match_id=$3 AND revoked_at IS NULL`,
    ids,
  );
  if ('clear' in push) return;
  if (
    !['SCHEDULED', 'RUNNING'].includes(status) ||
    !['SCHEDULED', 'READY', 'LIVE'].includes(match.status)
  )
    liveFail('STREAM_EVENT_CLOSED', '当前场次不可设置推流');
  const target = templates.find((t) => t.key === push.templateKey && t.finderUserName === finder);
  if (!target || !key || (push.protocol ?? 'rtmps') !== (target.protocol ?? 'rtmps'))
    liveFail('STREAM_TARGET_UNVERIFIED', '请选择本届已核验且与视频号 ID 一致的渠道', 422);
  const id = randomUUID();
  const endpoint = channelEndpoint(target.host, target.appPath, push.publishKey, target.protocol);
  await c.query(
    `INSERT INTO live_channel_accounts
 (org_id,event_id,match_id,id,template_key,platform,label,slot_key,credential_ciphertext,verified_until,created_by)
 VALUES($1,$2,$3,$4,$5,'WECHAT_CHANNELS',$6,$7,$8,$9,$10)`,
    [
      ...ids,
      id,
      target.key,
      target.publicAccountName || '本场视频号',
      streamHash('WECHAT_CHANNELS:' + target.accountSlot),
      sealStreamSecret(key, id, endpoint.toString()),
      target.verifiedUntil,
      ctx.user.id,
    ],
  );
}
