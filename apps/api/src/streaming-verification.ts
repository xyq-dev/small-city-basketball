import type { PoolClient } from 'pg';
import type { StreamingTargetTemplate } from './streaming-service.js';
import { liveFail, streamHash, validPublicAccountName } from './streaming-domain.js';

type Row = Record<string, any>;
export interface PublicLiveChannel {
  platform: 'DOUYIN' | 'WECHAT_CHANNELS';
  publicAccountName: string;
  verifiedAt: string;
}

// The account slot and event binding must still match when a queued job
// is dispatched, its lease renews, and a verified account is published.
export const accountFields = `a.template_key, a.platform, a.slot_key AS account_slot_key,
  a.event_id AS channel_event, a.match_id AS channel_match,
  (SELECT p.finder_user_name FROM event_channel_profiles p
    WHERE p.org_id=a.org_id AND p.event_id=a.event_id) AS channel_finder`;

export function boundTemplate(
  templates: StreamingTargetTemplate[] | undefined,
  session: Row,
  channel: Row,
) {
  const t = templates?.find((x) => x.orgId === session.org_id && x.key === channel.template_key);
  if (
    !t ||
    t.platform !== channel.platform ||
    streamHash(t.platform + ':' + t.accountSlot) !== channel.account_slot_key ||
    !(Date.parse(t.verifiedUntil) > Date.now()) ||
    (t.eventId ?? null) !== channel.channel_event ||
    (t.eventId &&
      (t.eventId !== session.event_id ||
        channel.channel_match !== session.match_id ||
        !channel.channel_finder ||
        t.finderUserName !== channel.channel_finder))
  )
    return undefined;
  return t;
}

export function publicAccount(
  templates: StreamingTargetTemplate[] | undefined,
  session: Row,
  channel: Row,
) {
  const template = boundTemplate(templates, session, channel);
  if (
    !template?.publicAccountName ||
    (template.platform !== 'DOUYIN' && template.platform !== 'WECHAT_CHANNELS') ||
    !validPublicAccountName(template.platform, template.publicAccountName) ||
    channel.revoked_at ||
    !(new Date(channel.verified_until).getTime() > Date.now())
  )
    return undefined;
  return template.publicAccountName;
}

// A decision belongs to a particular stream, approval, channel binding and relay incarnation.
// Other targets changing the session version do not invalidate this channel's verification.
function binding(r: Row, account: string) {
  return {
    channelId: r.channel_id,
    channelVersion: r.channel_version,
    epoch: r.session_epoch,
    sourceEpoch: r.source_epoch,
    targetEpoch: r.epoch,
    approval: new Date(r.approved_at).toISOString(),
    accountHash: streamHash(JSON.stringify([r.platform, r.template_key, account])),
  };
}

const selection = `
  SELECT r.channel_id, r.epoch, r.session_id, s.org_id, s.event_id, s.match_id, s.epoch AS session_epoch,
         s.source_epoch, s.approved_at, ${accountFields}, a.version AS channel_version, a.revoked_at, a.verified_until
    FROM broadcast_sessions s
    JOIN live_relays r ON r.org_id=s.org_id AND r.session_id=s.id
    JOIN live_channel_accounts a ON a.org_id=r.org_id AND a.id=r.channel_id AND a.slot_key=r.slot_key
`;
const currentlyConnected = `
  AND s.desired='RUNNING' AND NOT s.source_stopped AND s.rights_revoked_at IS NULL
  AND s.approved_at IS NOT NULL AND s.approved_by<>s.source_owner_id
  AND s.approval_expires_at>clock_timestamp() AND s.source_expires_at>clock_timestamp()
  AND s.started_at+s.maximum_seconds*interval '1 second'>clock_timestamp()
  AND r.desired='RUNNING' AND r.state='CONNECTED' AND r.slot_held
  AND r.worker_token IS NOT NULL AND r.worker_until>clock_timestamp() AND r.provider_id IS NOT NULL
  AND a.revoked_at IS NULL AND a.verified_until>clock_timestamp()
`;

export async function targetDecision(
  c: PoolClient,
  templates: StreamingTargetTemplate[] | undefined,
  session: Row,
  channelId: string,
  action: 'VERIFY_TARGET' | 'HIDE_TARGET',
) {
  const verify = action === 'VERIFY_TARGET';
  const target = (
    await c.query<Row>(
      selection +
        ' WHERE s.org_id=$1 AND s.id=$2 AND r.channel_id=$3 ' +
        (verify ? currentlyConnected : '') +
        ' FOR UPDATE OF r FOR SHARE OF a',
      [session.org_id, session.id, channelId],
    )
  ).rows[0];
  if (!target) liveFail('STREAM_TARGET_UNAVAILABLE', '请核对当前推送状态及频道授权');
  const name = publicAccount(templates, session, target);
  if (verify && !name) liveFail('STREAM_TARGET_UNVERIFIED', '该频道没有有效的公开账号配置');
  // Withdrawing must remain possible even when the former account has expired or disappeared.
  return { action, ...binding(target, name ?? ''), version: session.version + 1 };
}

// Receipts are immutable. Select the latest decision BEFORE checking its binding. Otherwise an
// older verification could resurface after a withdrawal or after a publisher changes their name.
export async function verifiedTargets(
  c: PoolClient,
  templates: StreamingTargetTemplate[] | undefined,
  orgId: string,
  sessionIds: string[],
) {
  const out = new Map<string, PublicLiveChannel & { matchId: string }>();
  if (!sessionIds.length) return out;
  const rows = (
    await c.query<Row>(
      `WITH latest AS (
         SELECT DISTINCT ON (session_id, result->>'channelId') session_id, result, created_at
         FROM stream_command_receipts
         WHERE org_id=$1 AND session_id=ANY($2::uuid[])
           AND result->>'action' IN ('VERIFY_TARGET','HIDE_TARGET')
         ORDER BY session_id, result->>'channelId', (result->>'version')::int DESC
       )
       SELECT connected.*, latest.result, latest.created_at
       FROM (${selection} WHERE s.org_id=$1 AND s.id=ANY($2::uuid[]) ${currentlyConnected}) connected
       JOIN latest ON latest.session_id=connected.session_id
            AND latest.result->>'channelId'=connected.channel_id::text
       WHERE latest.result->>'action'='VERIFY_TARGET'
       ORDER BY connected.platform DESC, connected.channel_id`,
      [orgId, sessionIds],
    )
  ).rows;
  for (const r of rows) {
    const publicAccountName = publicAccount(templates, r, r);
    if (
      !publicAccountName ||
      !Object.entries(binding(r, publicAccountName)).every(
        ([key, value]) => r.result[key] === value,
      )
    )
      continue;
    out.set(r.channel_id, {
      matchId: r.match_id,
      platform: r.platform,
      publicAccountName,
      verifiedAt: new Date(r.created_at).toISOString(),
    });
  }
  return out;
}
