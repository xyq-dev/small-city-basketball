import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  applicationInput,
  badInvite,
  clubInput,
  officialInput,
  resolveInvite,
  reviewDecision,
  settingsInput,
} from './club-domain.js';
import { ApiError, notFound } from './errors.js';
import { hashToken } from './security.js';
import { ApplicationService } from './service.js';
import type { Actor } from './service.js';
import { expectedVersionInput, newLinkToken } from './team-membership-domain.js';
import { objectInput, resourceId } from './validation.js';

type Cookie = string | undefined;
type Club = {
  id: string;
  name: string;
  region: string;
  tone: 'navy' | 'green' | 'red';
  captainName: string;
  version: number;
  role: 'CAPTAIN' | 'MEMBER';
  memberCount: number;
  pendingCount: number;
  activeInviteUntil: Date | null;
  official: { orgId: string; teamId: string; teamName: string } | null;
};
type Application = {
  id: string;
  clubId: string;
  clubName: string;
  memberName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'REMOVED';
  createdAt: Date;
};
const applicationFields = `a.id,a.club_id AS "clubId",c.name AS "clubName",a.member_name AS "memberName",
  a.status,a.created_at AS "createdAt"`;
const captainName = `COALESCE(NULLIF(p.nickname,''),'篮球爱好者')`;
const memberCount = `1+(SELECT count(*)::int FROM club_applications m JOIN users u ON u.id=m.user_id
  WHERE m.club_id=c.id AND m.status='APPROVED' AND u.status='ACTIVE')`;
const conflict = (code: string, message: string) => new ApiError(409, code, message);
const replayConflict = () =>
  conflict('IDEMPOTENCY_CONFLICT', '请求编号已用于其他内容，请刷新后重试');

export class ClubService extends ApplicationService {
  // Reserve outside the business transaction so an invalid/replayed token cannot roll it back.
  private async limit(cookie: Cookie, ip: string, scope: string, maximum: number) {
    const actor = await this.transaction((c) => this.lockActor(c, cookie));
    await this.rateLimit('club:' + scope + ':ip:' + hashToken(ip), Math.max(120, maximum * 10), 60);
    await this.rateLimit('club:' + scope + ':user:' + actor.user.id, maximum, 60);
  }

  // The official shortcut is visible only to a captain who still has a live TEAM_MANAGER grant.
  // It never modifies team_access_grants, team_members, roster_entries, or an event snapshot.
  private async visible(c: PoolClient, user: string, id?: string) {
    return (
      await c.query<Club>(
        `
      SELECT c.id,c.name,c.region,c.tone,c.version,${captainName} AS "captainName",
        CASE WHEN c.owner_id=$1 THEN 'CAPTAIN' ELSE 'MEMBER' END AS role,
        ${memberCount} AS "memberCount",
        CASE WHEN c.owner_id=$1 THEN (SELECT count(*)::int FROM club_applications a
          JOIN users u ON u.id=a.user_id WHERE a.club_id=c.id AND a.status='PENDING' AND u.status='ACTIVE') ELSE 0 END AS "pendingCount",
        CASE WHEN c.owner_id=$1 AND c.invite_expires_at>clock_timestamp() THEN c.invite_expires_at END AS "activeInviteUntil",
        CASE WHEN c.owner_id=$1 THEN (SELECT json_build_object('orgId',t.org_id,'teamId',t.id,'teamName',t.name)
          FROM teams t JOIN organizations o ON o.id=t.org_id AND o.status='ACTIVE'
          JOIN team_access_grants g ON g.org_id=t.org_id AND g.team_id=t.id
          WHERE t.org_id=c.official_org_id AND t.id=c.official_team_id AND g.user_id=$1 AND g.status='ACTIVE') END AS official
      FROM clubs c JOIN users captain ON captain.id=c.owner_id AND captain.status='ACTIVE'
      LEFT JOIN user_display_profiles p ON p.user_id=c.owner_id
      WHERE ($2::uuid IS NULL OR c.id=$2) AND (c.owner_id=$1 OR EXISTS(
        SELECT 1 FROM club_applications a WHERE a.club_id=c.id AND a.user_id=$1 AND a.status='APPROVED'))
      ORDER BY c.created_at DESC,c.id`,
        [user, id ?? null],
      )
    ).rows;
  }

  private async one(c: PoolClient, user: string, id: string) {
    const club = (await this.visible(c, user, id))[0];
    if (!club) throw notFound();
    return club;
  }

  async mine(cookie: Cookie) {
    return this.transaction(async (c) => {
      const { user } = await this.lockActor(c, cookie);
      const clubs = await this.visible(c, user.id);
      const applications = (
        await c.query<Application>(
          `
        SELECT * FROM (
          SELECT DISTINCT ON (a.club_id) ${applicationFields}
          FROM club_applications a JOIN clubs c ON c.id=a.club_id JOIN users u ON u.id=c.owner_id AND u.status='ACTIVE'
          WHERE a.user_id=$1 ORDER BY a.club_id,a.created_at DESC,a.id DESC
        ) latest ORDER BY "createdAt" DESC,id`,
          [user.id],
        )
      ).rows;
      return { clubs, applications };
    });
  }

  async detail(cookie: Cookie, id: string) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const { user } = actor;
      // Approval, removal and invite rotation lock the same club. Check membership after
      // acquiring this lock so a removed member cannot observe a subsequent roster change.
      await c.query('SELECT id FROM clubs WHERE id=$1 FOR SHARE', [resourceId(id)]);
      const club = await this.one(c, user.id, id);
      await this.ensureFreshSession(c, actor);
      const captain = club.role === 'CAPTAIN';
      const rows = (
        await c.query<{ memberName: string; isSelf: boolean; membershipId: string | null }>(
          `
        SELECT a.member_name AS "memberName",a.user_id=$2 AS "isSelf", CASE WHEN $3::boolean THEN a.id END AS "membershipId" FROM club_applications a
        JOIN users u ON u.id=a.user_id AND u.status='ACTIVE'
        WHERE a.club_id=$1 AND a.status='APPROVED' ORDER BY a.decided_at,a.id`,
          [club.id, user.id, captain],
        )
      ).rows;
      const members = [
        { memberName: club.captainName, role: 'CAPTAIN', isSelf: captain, membershipId: null },
        ...rows.map((m) => ({ ...m, role: 'MEMBER' })),
      ];
      const applications = captain
        ? (
            await c.query<Application>(
              `
        SELECT ${applicationFields} FROM club_applications a JOIN clubs c ON c.id=a.club_id
        JOIN users u ON u.id=a.user_id AND u.status='ACTIVE'
        WHERE c.id=$1 AND a.status='PENDING' ORDER BY a.created_at,a.id`,
              [club.id],
            )
          ).rows
        : [];
      return {
        club: { ...club, memberCount: members.length, pendingCount: applications.length },
        members,
        applications,
      };
    });
  }

  async create(cookie: Cookie, ip: string, body: unknown) {
    await this.limit(cookie, ip, 'create', 10);
    const input = clubInput(body);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const user = actor.user.id;
      const requestHash = hashToken(JSON.stringify(input));
      const result = await c.query<{ id: string }>(
        `
        INSERT INTO clubs(id,owner_id,client_request_id,request_hash,name,region,tone)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (owner_id,client_request_id) DO NOTHING RETURNING id`,
        [
          randomUUID(),
          user,
          input.clientRequestId,
          requestHash,
          input.name,
          input.region,
          input.tone,
        ],
      );
      const inserted = result.rows[0];
      if (inserted) await this.audit(c, user, null, 'club.create', 'club', inserted.id);
      const saved =
        inserted ??
        (
          await c.query<{ id: string }>(
            'SELECT id FROM clubs WHERE owner_id=$1 AND client_request_id=$2 AND request_hash=$3',
            [user, input.clientRequestId, requestHash],
          )
        ).rows[0];
      if (!saved) throw replayConflict();
      await this.ensureFreshSession(c, actor);
      return this.one(c, user, saved.id);
    });
  }

  private async lockCaptain(c: PoolClient, actor: Actor, id: string, version: number) {
    const row = (
      await c.query<{ version: number }>(
        'SELECT version FROM clubs WHERE id=$1 AND owner_id=$2 FOR UPDATE',
        [resourceId(id), actor.user.id],
      )
    ).rows[0];
    if (!row) throw notFound();
    if (row.version !== version)
      throw conflict('VERSION_CONFLICT', '球队资料有变动，请刷新后再操作');
    await this.ensureFreshSession(c, actor);
  }

  async settings(cookie: Cookie, id: string, body: unknown) {
    const input = settingsInput(body);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.lockCaptain(c, actor, id, input.version);
      await c.query(
        `UPDATE clubs SET name=$2,region=$3,tone=$4,version=version+1,updated_at=clock_timestamp() WHERE id=$1`,
        [id, input.name, input.region, input.tone],
      );
      await this.audit(c, actor.user.id, null, 'club.settings', 'club', id);
      return this.one(c, actor.user.id, id);
    });
  }

  async link(cookie: Cookie, id: string, body: unknown) {
    const input = officialInput(body);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.lockCaptain(c, actor, id, input.version);
      const allowed = await c.query(
        `
        SELECT 1 FROM organizations o JOIN teams t ON t.org_id=o.id
        JOIN team_access_grants g ON g.org_id=t.org_id AND g.team_id=t.id
        WHERE o.id=$1 AND o.status='ACTIVE' AND t.id=$2 AND g.user_id=$3 AND g.status='ACTIVE'
        FOR SHARE OF o,t,g`,
        [input.orgId, input.teamId, actor.user.id],
      );
      if (!allowed.rowCount) throw notFound();
      await this.ensureFreshSession(c, actor);
      await c.query(
        `UPDATE clubs SET official_org_id=$2,official_team_id=$3,version=version+1,updated_at=clock_timestamp() WHERE id=$1`,
        [id, input.orgId, input.teamId],
      );
      await this.audit(c, actor.user.id, null, 'club.link', 'club', id);
      return this.one(c, actor.user.id, id);
    });
  }

  async invite(cookie: Cookie, ip: string, id: string, body: unknown) {
    await this.limit(cookie, ip, 'rotate', 12);
    const version = expectedVersionInput(objectInput(body, ['version']).version);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.lockCaptain(c, actor, id, version);
      const token = newLinkToken();
      const result = await c.query<{ expiresAt: Date; version: number }>(
        `
        UPDATE clubs SET invite_hash=$2,invite_expires_at=clock_timestamp()+interval '168 hours',
        version=version+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING invite_expires_at AS "expiresAt",version`,
        [id, hashToken(token)],
      );
      await this.audit(c, actor.user.id, null, 'club.invite.rotate', 'club', id);
      return { token, ...result.rows[0]! };
    });
  }

  private async invited(c: PoolClient, token: string, writing: boolean) {
    // Lock the owner first (also serializes with closure) and the club next. Check expiry
    // and the hash again *after* any wait for a rotation or another application.
    const digest = hashToken(token);
    const candidate = (
      await c.query<{ id: string }>(
        `
      SELECT c.id FROM clubs c JOIN users captain ON captain.id=c.owner_id
      WHERE c.invite_hash=$1 AND captain.status='ACTIVE' FOR SHARE OF captain`,
        [digest],
      )
    ).rows[0];
    if (!candidate) throw badInvite();
    await c.query('SELECT id FROM clubs WHERE id=$1 FOR ' + (writing ? 'UPDATE' : 'SHARE'), [
      candidate.id,
    ]);
    const club = (
      await c.query<
        Pick<Club, 'id' | 'name' | 'region' | 'tone' | 'captainName' | 'memberCount'> & {
          owner_id: string;
          expiresAt: Date;
        }
      >(
        `
      SELECT c.id,c.owner_id,c.name,c.region,c.tone,${captainName} AS "captainName",${memberCount} AS "memberCount",
        c.invite_expires_at AS "expiresAt" FROM clubs c LEFT JOIN user_display_profiles p ON p.user_id=c.owner_id
      WHERE c.id=$1 AND c.invite_hash=$2 AND c.invite_expires_at>clock_timestamp()`,
        [candidate.id, digest],
      )
    ).rows[0];
    if (!club) throw badInvite();
    return club;
  }

  private async latest(c: PoolClient, user: string, id: string) {
    return (
      (
        await c.query<Application>(
          `SELECT ${applicationFields} FROM club_applications a
      JOIN clubs c ON c.id=a.club_id WHERE a.user_id=$1 AND a.club_id=$2 ORDER BY a.created_at DESC,a.id DESC LIMIT 1`,
          [user, id],
        )
      ).rows[0] ?? null
    );
  }

  async resolve(cookie: Cookie, ip: string, body: unknown) {
    await this.limit(cookie, ip, 'resolve', 30);
    const token = resolveInvite(body);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const { owner_id, ...club } = await this.invited(c, token, false);
      const application = await this.latest(c, actor.user.id, club.id);
      await this.ensureFreshSession(c, actor);
      return {
        ...club,
        role:
          owner_id === actor.user.id
            ? 'CAPTAIN'
            : application?.status === 'APPROVED'
              ? 'MEMBER'
              : null,
        application,
      };
    });
  }

  async apply(cookie: Cookie, ip: string, body: unknown) {
    await this.limit(cookie, ip, 'apply', 15);
    const input = applicationInput(body);
    const fingerprint = hashToken(JSON.stringify(input));
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const user = actor.user.id;
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        'club-application:' + user,
      ]);
      const prior = (
        await c.query<Application & { request_hash: string }>(
          `
        SELECT ${applicationFields},a.request_hash FROM club_applications a JOIN clubs c ON c.id=a.club_id
        JOIN users u ON u.id=c.owner_id AND u.status='ACTIVE' WHERE a.user_id=$1 AND a.client_request_id=$2`,
          [user, input.clientRequestId],
        )
      ).rows[0];
      if (prior) {
        const { request_hash, ...application } = prior;
        if (request_hash !== fingerprint) throw replayConflict();
        return application;
      }
      const club = await this.invited(c, input.token, true);
      if (club.owner_id === user) throw conflict('CLUB_CAPTAIN', '你已是该球队的队长');
      const current = await this.latest(c, user, club.id);
      if (current?.status === 'APPROVED' || current?.status === 'PENDING') return current;
      await this.ensureFreshSession(c, actor);
      const id = randomUUID();
      await c.query(
        `INSERT INTO club_applications(id,club_id,user_id,member_name,client_request_id,request_hash)
        VALUES($1,$2,$3,$4,$5,$6)`,
        [id, club.id, user, input.memberName, input.clientRequestId, fingerprint],
      );
      await this.audit(c, user, null, 'club.apply', 'club_application', id);
      return (await this.latest(c, user, club.id))!;
    });
  }

  async withdraw(cookie: Cookie, id: string, body: unknown) {
    objectInput(body, []);
    return this.decide(cookie, id, 'WITHDRAWN');
  }

  async review(cookie: Cookie, id: string, body: unknown) {
    return this.decide(cookie, id, reviewDecision(body));
  }

  async remove(cookie: Cookie, clubId: string, membershipId: string, body: unknown) {
    objectInput(body, []);
    return this.decide(cookie, membershipId, 'REMOVED', resourceId(clubId));
  }

  private async decide(
    cookie: Cookie,
    id: string,
    decision: Exclude<Application['status'], 'PENDING'>,
    clubId?: string,
  ) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const user = actor.user.id;
      const own = decision === 'WITHDRAWN';
      const row = (
        await c.query<{ club_id: string }>(
          `
        SELECT a.club_id FROM club_applications a JOIN clubs c ON c.id=a.club_id
        JOIN users u ON u.id=a.user_id AND u.status='ACTIVE'
        JOIN users captain ON captain.id=c.owner_id AND captain.status='ACTIVE'
        WHERE a.id=$1 AND ($4::uuid IS NULL OR a.club_id=$4) AND CASE WHEN $2::boolean THEN a.user_id=$3 ELSE c.owner_id=$3 END
        FOR SHARE OF u,captain`,
          [resourceId(id), own, user, clubId ?? null],
        )
      ).rows[0];
      if (!row) throw notFound();
      await c.query('SELECT id FROM clubs WHERE id=$1 FOR UPDATE', [row.club_id]);
      const a = (
        await c.query<Application>(
          `
        SELECT ${applicationFields} FROM club_applications a JOIN clubs c ON c.id=a.club_id
        WHERE a.id=$1 FOR UPDATE OF a`,
          [id],
        )
      ).rows[0];
      if (!a) throw notFound();
      if (a.status === decision) return a;
      if (a.status !== (decision === 'REMOVED' ? 'APPROVED' : 'PENDING'))
        throw conflict('CLUB_APPLICATION_CLOSED', '申请已处理，请刷新后查看结果');
      await this.ensureFreshSession(c, actor);
      await c.query(
        'UPDATE club_applications SET status=$2,decided_at=clock_timestamp() WHERE id=$1',
        [id, decision],
      );
      await this.audit(
        c,
        user,
        null,
        'club.application.' + decision.toLowerCase(),
        'club_application',
        a.id,
      );
      return { ...a, status: decision };
    });
  }
}
