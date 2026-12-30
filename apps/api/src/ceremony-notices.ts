import { randomBytes } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import type { Pool, PoolClient } from 'pg';
import { ApiError, forbidden } from './errors.js';
import { EARLY_PUBLIC_SQL } from './early-public.js';
import { expectedVersion } from './registration-validation.js';
import { isAdministrator, type OrgActor } from './service.js';
import { liveFail, streamHash } from './streaming-domain.js';
import { invalid, objectInput } from './validation.js';

const TTL = 8 * 60 * 60 * 1000;
type Authority = { orgId: string; eventId: string; actorId: string };
type Source = {
  event_id: string;
  version: number;
  name: string;
  finder_user_name: string;
  event_name: string;
  event_version: number;
  org_updated: string;
  member_updated: string;
  staff_updated: string | null;
  publication_id: string | null;
  listing_id: string | null;
  notice_id: string | null;
  public_event_id: string | null;
};
type Notice = Authority & {
  version: number;
  expires: number;
  publicEventId: string;
  memberUpdated: string;
  staffUpdated: string | null;
  binding:
    | { draft: true; eventVersion: number; eventName: string; orgUpdated: string }
    | { draft: false; scheduleNotice: true }
    | { draft: false; publicationId: string; listingId: string };
};

// Issuance and reads recheck the exact organization, event, issuer and public
// chain. The draft exception cannot apply to an event with a revoked publication.
async function sources(db: Pool | PoolClient, scopes: Authority[]) {
  return (
    await db.query<Source>(
      `SELECT v.event_id, v.version, v.name, v.finder_user_name, e.name AS event_name,
              e.version AS event_version, o.updated_at::text AS org_updated,
              m.updated_at::text AS member_updated, f.updated_at::text AS staff_updated,
              p.id AS publication_id, l.id AS listing_id, p.public_event_id,
              os.schedule_notice->>'publicEventId' AS notice_id
         FROM unnest($1::uuid[], $2::uuid[], $3::uuid[]) a(org_id,event_id,actor_id)
         JOIN organizations o ON o.id=a.org_id AND o.status='ACTIVE'
         JOIN users u ON u.id=a.actor_id AND u.status='ACTIVE' AND NOT u.password_change_required
         JOIN organization_memberships m ON m.org_id=a.org_id AND m.user_id=u.id AND m.status='ACTIVE'
         JOIN events e ON e.org_id=a.org_id AND e.id=a.event_id
         JOIN event_channel_profiles v ON v.org_id=e.org_id AND v.event_id=e.id AND v.enabled
         LEFT JOIN event_staff f ON f.org_id=e.org_id AND f.event_id=e.id AND f.user_id=u.id
           AND f.role='EVENT_MANAGER' AND f.status='ACTIVE' AND m.role NOT IN ('ORG_OWNER','ORG_ADMIN')
         LEFT JOIN organizer_settings os ON os.org_id=e.org_id AND os.event_id=e.id
           AND ${EARLY_PUBLIC_SQL}
         LEFT JOIN public_event_publications p ON p.org_id=e.org_id AND p.event_id=e.id
           AND p.revoked_at IS NULL AND p.purpose='LIVE'
         LEFT JOIN event_directory_listings l ON l.org_id=e.org_id AND l.event_id=e.id
           AND l.publication_id=p.id AND l.status='ACTIVE'
        WHERE (e.status='DRAFT' AND m.role IN ('ORG_OWNER','ORG_ADMIN')
           AND NOT EXISTS (SELECT 1 FROM public_event_publications h WHERE h.org_id=e.org_id AND h.event_id=e.id))
           OR (os.schedule_notice IS NOT NULL
             AND (m.role IN ('ORG_OWNER','ORG_ADMIN') OR f.user_id IS NOT NULL))
           OR (e.status IN ('SCHEDULED','RUNNING') AND l.id IS NOT NULL
             AND e.format IN ('ROUND_ROBIN','DOUBLE_ROUND_ROBIN','SINGLE_ELIMINATION','GROUP_KNOCKOUT')
             AND (m.role IN ('ORG_OWNER','ORG_ADMIN') OR f.user_id IS NOT NULL))`,
      [scopes.map((s) => s.orgId), scopes.map((s) => s.eventId), scopes.map((s) => s.actorId)],
    )
  ).rows;
}

function matches(n: Notice, s: Source | undefined) {
  if (
    !s ||
    n.expires <= Date.now() ||
    n.eventId !== s.event_id ||
    n.version !== s.version ||
    n.memberUpdated !== s.member_updated ||
    n.staffUpdated !== s.staff_updated
  )
    return false;
  const b = n.binding;
  if ('scheduleNotice' in b) return n.publicEventId === s.notice_id;
  return b.draft
    ? !s.publication_id &&
        !s.notice_id &&
        b.eventVersion === s.event_version &&
        b.eventName === s.event_name &&
        b.orgUpdated === s.org_updated
    : b.publicationId === s.publication_id &&
        b.listingId === s.listing_id &&
        n.publicEventId === s.public_event_id;
}

const status = (n?: Notice) => ({
  enabled: !!n,
  expiresAt: n ? new Date(n.expires).toISOString() : null,
});

/** Per API process. No match, scoring, credential or publication records are created. */
export class CeremonyNotices {
  private readonly active = new Map<string, Notice>();

  private readonly readers = new Map<string, { expires: number; count: number }>();
  private pending?: ReturnType<CeremonyNotices['collect']>;

  clear() {
    this.readers.clear();
    this.active.clear();
  }

  private sweep() {
    const now = Date.now();
    for (const [key, n] of this.active) if (n.expires <= now) this.active.delete(key);
  }

  async read(c: PoolClient, orgId: string, eventId: string) {
    this.sweep();
    const key = orgId + ':' + eventId;
    const n = this.active.get(key);
    if (!n) return status();
    const [source] = await sources(c, [n]);
    if (this.active.get(key) !== n) return status();
    if (matches(n, source)) return status(n);
    this.active.delete(key);
    return status();
  }

  // Hold the event write lock through the audit. Publish only after COMMIT.
  async prepare(c: PoolClient, ctx: OrgActor, eventId: string, raw: unknown) {
    const input = objectInput(raw, [
      'enabled',
      'expectedVersion',
      'openingOnly',
      'expectedEventVersion',
    ]);
    if (
      typeof input.enabled !== 'boolean' ||
      (input.expectedEventVersion !== undefined && !input.openingOnly) ||
      (input.openingOnly !== undefined && (input.openingOnly !== true || !input.enabled))
    )
      invalid('请核对开幕式展示设置');
    if (input.openingOnly && !isAdministrator(ctx.role)) throw forbidden();
    const { orgId } = ctx;
    const version = expectedVersion(input.expectedVersion);
    const profile = (
      await c.query<{ version: number; enabled: boolean }>(
        'SELECT version,enabled FROM event_channel_profiles WHERE org_id=$1 AND event_id=$2',
        [orgId, eventId],
      )
    ).rows[0];
    if (profile?.version !== version) liveFail('VERSION_CONFLICT', '视频号配置已更新，请刷新');
    let notice: Notice | undefined;
    if (input.enabled) {
      if (!profile.enabled) liveFail('CHANNEL_PROFILE_DISABLED', '请先启用本届赛事的视频号展示');
      const scope = { orgId, eventId, actorId: ctx.user.id };
      const [s] = await sources(c, [scope]);
      if (!s || s.version !== version)
        liveFail('CEREMONY_NOT_PUBLIC', '请先发布赛程、开启实时公开观赛并列入公开目录');
      const common = {
        ...scope,
        version,
        expires: Date.now() + TTL,
        memberUpdated: s.member_updated,
        staffUpdated: s.staff_updated,
      };
      if (s.notice_id) {
        // A published early timetable is an explicit listing. Replacing it,
        // withdrawing it or promoting it invalidates this ceremony binding.
        if (input.openingOnly) liveFail('CEREMONY_NOT_PUBLIC', '公开设置已变更，请刷新后重新确认');
        notice = {
          ...common,
          publicEventId: s.notice_id,
          binding: { draft: false, scheduleNotice: true },
        };
      } else if (!s.publication_id) {
        if (input.openingOnly !== true)
          liveFail(
            'CEREMONY_DRAFT_CONFIRM',
            '本届尚未发布。请确认仅公开赛事名称和视频号入口，有效期 8 小时',
          );
        if (expectedVersion(input.expectedEventVersion) !== s.event_version)
          liveFail('VERSION_CONFLICT', '赛事信息已变更，请刷新后重新确认');
        notice = {
          ...common,
          publicEventId: randomBytes(32).toString('base64url'),
          binding: {
            draft: true,
            eventVersion: s.event_version,
            eventName: s.event_name,
            orgUpdated: s.org_updated,
          },
        };
      } else {
        if (input.openingOnly || !s.listing_id || !s.public_event_id)
          liveFail('CEREMONY_NOT_PUBLIC', '公开设置已变更，请刷新后重新确认');
        notice = {
          ...common,
          publicEventId: s.public_event_id,
          binding: { draft: false, publicationId: s.publication_id, listingId: s.listing_id },
        };
      }
    }
    return {
      version,
      openingOnly: notice?.binding.draft ?? false,
      state: status(notice),
      apply: () => {
        this.sweep();
        const key = orgId + ':' + eventId;
        if (notice) this.active.set(key, notice);
        else this.active.delete(key);
      },
    };
  }

  // Shared arena Wi-Fi: keep a bounded, endpoint-local budget without updating
  // one database row on every spectator poll. Entries expire in insertion order.
  private checkBudget(ip: string) {
    const now = Date.now();
    for (const [key, entry] of this.readers) {
      if (entry.expires > now) break;
      this.readers.delete(key);
    }
    const key = streamHash(ip);
    const reader = this.readers.get(key);
    if ((!reader && this.readers.size >= 10_000) || (reader && reader.count >= 1800))
      throw new ApiError(429, 'RATE_LIMITED', '请求过于频繁，请稍后重试', {
        retryAfter: reader ? Math.ceil((reader.expires - now) / 1000) : 60,
      });
    if (reader) reader.count++;
    else this.readers.set(key, { expires: now + 60_000, count: 1 });
  }

  async list(pool: Pool, ip: string) {
    this.checkBudget(ip);
    // Batch only requests received BEFORE the query starts. A new request after
    // a revocation must never inherit an earlier query or a cached result.
    this.pending ??= setImmediate().then(() => {
      this.pending = undefined;
      return this.collect(pool);
    });
    return this.pending;
  }

  private async collect(pool: Pool) {
    this.sweep();
    // Bound the anonymous query even when many organizations have announced an opening.
    const snapshot = [...this.active].sort(([, a], [, b]) => b.expires - a.expires).slice(0, 20);
    if (!snapshot.length) return [];
    const rows = await sources(
      pool,
      snapshot.map(([, n]) => n),
    );
    const byId = new Map(rows.map((s) => [s.event_id, s]));
    return snapshot.flatMap(([key, n]) => {
      // A concurrent stop or replacement wins over an in-flight public read.
      if (this.active.get(key) !== n) return [];
      const s = byId.get(n.eventId);
      if (!s || !matches(n, s)) {
        this.active.delete(key);
        return [];
      }
      return [
        {
          publicEventId: n.publicEventId,
          eventName: s.event_name,
          name: s.name,
          finderUserName: s.finder_user_name,
          expiresAt: new Date(n.expires).toISOString(),
        },
      ];
    });
  }
}
