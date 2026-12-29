import type { Pool, PoolClient } from 'pg';
import type {
  CloudDesk,
  CloudPeer,
  CloudSlot,
} from '../../../packages/contracts/cloud-director.js';
import type { ScoreSource } from './streaming-domain.js';
import { scoreText } from './streaming-domain.js';
import { ApiError } from './errors.js';

export interface Handset extends CloudPeer {
  digest: string;
  expires: number;
  issued: boolean;
}
export interface CloudDocument {
  binding: string;
  room: string;
  owner: string;
  version: number;
  program: CloudSlot;
  invites: { slot: CloudSlot; digest: string; expires: number }[];
  peers: Handset[];
  closed: { slot: CloudSlot; digest: string; expires: number; rejected: boolean }[];
  kicks: string[];
  score: boolean;
  adId: string;
  state: CloudDesk['state'];
  ends: number;
  stream: string;
  agent: string;
  task: string;
  sequence: number;
  applied: string;
  nextProbe: number;
  lastVideo: number;
  samples: number;
  quietSince: number;
  quietMs: number;
  message: string;
  stopSent: boolean;
  forbidden: boolean;
}
export interface Sample {
  match: CloudDesk['match'];
  score: string;
  adId: string;
  ad: string;
  allowed: boolean;
  now: number;
}
export type Save = (doc: CloudDocument) => Promise<void>;
export interface CloudStore {
  run<T>(
    fn: (doc: CloudDocument | undefined, sample: Sample, save: Save) => Promise<T>,
    session?: string,
  ): Promise<T>;
}

export class PgCloudStore implements CloudStore {
  constructor(
    private pool: Pool,
    private org: string,
    private match: string,
  ) {}
  async run<T>(
    fn: (doc: CloudDocument | undefined, sample: Sample, save: Save) => Promise<T>,
    session?: string,
  ) {
    const c = await this.pool.connect();
    let locked = false;
    try {
      // A session lock spans durable intent, cloud I/O and receipt. Never hold a transaction over the network.
      locked = (
        await c.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired', [
          'cloud-director:' + this.match,
        ])
      ).rows[0].acquired;
      if (!locked) throw new ApiError(503, 'CLOUD_BUSY', '云端正在处理，请稍后刷新');
      const params = [this.org, this.match];
      const doc: CloudDocument | undefined = (
        await c.query(
          'SELECT document FROM cloud_director_tests WHERE org_id=$1 AND match_id=$2',
          params,
        )
      ).rows[0]?.document;
      const sample = await this.snapshot(c, doc?.owner || session || '', doc?.adId || '');
      const save: Save = async (value) => {
        await c.query(
          `INSERT INTO cloud_director_tests(org_id,match_id,document) VALUES($1,$2,$3::jsonb)
 ON CONFLICT(org_id,match_id) DO UPDATE SET document=EXCLUDED.document,updated_at=clock_timestamp()`,
          [...params, JSON.stringify(value)],
        );
      };
      return await fn(doc, sample, save);
    } finally {
      // Do not return a possibly locked socket to the pool.
      let broken = false;
      if (locked)
        try {
          await c.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [
            'cloud-director:' + this.match,
          ]);
        } catch {
          broken = true;
        }
      c.release(broken);
    }
  }
  private async snapshot(c: PoolClient, owner: string, adId: string): Promise<Sample> {
    const r = (
      await c.query(
        `SELECT m.id,m.event_id,m.status,m.starts_at,m.court_name,m.home_team_name,m.away_team_name,e.name,
 m.version,to_jsonb(s) AS scoring,clock_timestamp() AS now,ad.id AS ad_id,ad.brand,
 (m.status IN ('SCHEDULED','READY','LIVE') AND o.status='ACTIVE' AND e.status IN ('SCHEDULED','RUNNING')
 AND EXISTS(SELECT 1 FROM sessions se JOIN users u ON u.id=se.user_id
 JOIN organization_memberships om ON om.user_id=u.id AND om.org_id=m.org_id
 WHERE se.token_hash=$3 AND se.revoked_at IS NULL AND se.expires_at>clock_timestamp() AND u.status='ACTIVE'
 AND se.created_at>COALESCE(u.credential_reset_at,'-infinity'::timestamptz) AND om.status='ACTIVE'
 AND (om.role IN ('ORG_ADMIN','ORG_OWNER') OR EXISTS(SELECT 1 FROM event_staff f
 WHERE f.org_id=m.org_id AND f.event_id=m.event_id AND f.user_id=u.id AND f.status='ACTIVE' AND f.role IN ('EVENT_MANAGER','STREAMER'))))) AS allowed
 FROM published_matches m JOIN organizations o ON o.id=m.org_id
 JOIN events e ON e.org_id=m.org_id AND e.id=m.event_id
 LEFT JOIN scoring_states s ON s.org_id=m.org_id AND s.match_id=m.id
 LEFT JOIN LATERAL (
 SELECT p.id,sc.brand FROM sponsorship_campaigns sc JOIN sponsorship_publications p ON p.campaign_id=sc.id AND p.campaign_version=sc.version
 WHERE sc.org_id=m.org_id AND sc.event_id=m.event_id AND sc.status='APPROVED' AND p.revoked_at IS NULL
 AND sc.starts_at<=clock_timestamp() AND sc.ends_at>clock_timestamp() AND ($4='' OR p.id::text=$4)
 ORDER BY sc.ends_at,p.id LIMIT 1
 ) ad ON true WHERE m.org_id=$1 AND m.id=$2`,
        [this.org, this.match, owner, adId],
      )
    ).rows[0];
    if (!r) throw new ApiError(404, 'CLOUD_MATCH', '场次不可用');
    const state: ScoreSource | null = r.scoring,
      now = r.now.getTime();
    let score = '';
    if (state && state.source_version === r.version) {
      try {
        score = scoreText(
          Array.from(String(r.home_team_name)).slice(0, 7).join(''),
          Array.from(String(r.away_team_name)).slice(0, 7).join(''),
          state,
          now,
        ).replace('\n', '  ');
      } catch {
        /* An invalid score cannot block stopping the cloud job. */
      }
    }
    return {
      match: {
        id: r.id,
        eventId: r.event_id,
        status: r.status,
        eventName: r.name,
        startsAt: r.starts_at.toISOString(),
        courtName: r.court_name,
        homeTeamName: r.home_team_name,
        awayTeamName: r.away_team_name,
      },
      allowed: r.allowed === true,
      score,
      adId: r.ad_id || '',
      ad: Array.from(String(r.brand || ''))
        .slice(0, 25)
        .join(''),
      now,
    };
  }
}
