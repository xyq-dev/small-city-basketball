import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  applicationInput,
  badInvite,
  clubInput,
  officialInput,
  memberAvatarInput,
  resolveInvite,
  reviewDecision,
  settingsInput,
} from './club-domain.js';
import { ApiError, notFound } from './errors.js';
import { openClubDisplay } from './roster-club-display.js';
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
  conflict('IDEMPOTENCY_CONFLICT', '上次提交的内容不同，请先查看我的球队和申请进度');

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

  // Keep the original detail and invite responses free of avatar data.
  async members(cookie: Cookie, id: string) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await c.query('SELECT id FROM clubs WHERE id=$1 FOR SHARE', [resourceId(id)]);
      const club = await this.one(c, actor.user.id, id);
      const captain = club.role === 'CAPTAIN';
      const { rows } = await c.query<{
        membership_id: string | null;
        member_name: string;
        is_self: boolean;
        avatar_revision: number;
        thumbnail: Buffer | null;
      }>(
        `
        WITH members AS (
          SELECT NULL::uuid AS membership_id,c.owner_id AS user_id, NULL::text AS member_name,
            c.avatar_profile_version,c.avatar_revision,NULL::timestamptz AS decided_at
          FROM clubs c WHERE c.id=$1
          UNION ALL
          SELECT a.id,a.user_id,a.member_name,a.avatar_profile_version,a.avatar_revision,a.decided_at
          FROM club_applications a WHERE a.club_id=$1 AND a.status='APPROVED'
        )
        SELECT m.membership_id,COALESCE(m.member_name,${captainName}) AS member_name,
          m.user_id=$2 AS is_self,m.avatar_revision,
          CASE WHEN p.version=m.avatar_profile_version AND p.avatar_jpeg IS NOT NULL
            THEN p.club_avatar_jpeg END AS thumbnail
        FROM members m JOIN users u ON u.id=m.user_id AND u.status='ACTIVE'
        LEFT JOIN user_display_profiles p ON p.user_id=m.user_id
        ORDER BY m.decided_at NULLS FIRST,m.membership_id`,
        [club.id, actor.user.id],
      );
      const self = rows.find((m) => m.is_self);
      if (!self || rows[0]?.membership_id !== null) throw notFound();
      await this.ensureFreshSession(c, actor);
      return {
        club: { ...club, memberCount: rows.length },
        members: rows.map((m) => ({
          memberName: m.member_name,
          role: m.membership_id === null ? 'CAPTAIN' : 'MEMBER',
          isSelf: m.is_self,
          membershipId: captain ? m.membership_id : null,
          avatar: m.thumbnail ? 'data:image/jpeg;base64,' + m.thumbnail.toString('base64') : null,
        })),
        avatarSharing: {
          enabled: !!self.thumbnail,
          revision: self.avatar_revision,
          membershipId: self.membership_id,
        },
      };
    });
  }

  // This projection is separate from the old display-profile endpoint. Never use
  // avatar_profile_version or a WeChat nickname as evidence of roster consent.
  async rosterMembers(cookie: Cookie, id: string) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await c.query('SELECT id FROM clubs WHERE id=$1 FOR SHARE', [resourceId(id)]);
      const club = await this.one(c, actor.user.id, id);
      const captain = club.role === 'CAPTAIN';
      const { rows } = await c.query<{
        admission: string;
        user_id: string;
        alias: string | null;
        is_self: boolean;
        profile_version: number;
        available: boolean;
        display: string | null;
        protected: boolean;
      }>(
        `
        WITH members AS (
          SELECT c.id AS admission,c.owner_id AS user_id,NULL::text AS alias,NULL::timestamptz AS decided_at
          FROM clubs c WHERE c.id=$1
          UNION ALL
          SELECT a.id,a.user_id,a.member_name,a.decided_at
          FROM club_applications a WHERE a.club_id=$1 AND a.status='APPROVED'
        )
        SELECT m.admission,m.user_id,m.alias,m.user_id=$2 AS is_self,COALESCE(p.version,0) AS profile_version,
          p.payload_ciphertext IS NOT NULL AS available,p.club_displays->>m.admission::text AS display,
          EXISTS(SELECT 1 FROM youth_guardian_preconsents y JOIN youth_event_policies yp
            ON yp.org_id=y.org_id AND yp.event_id=y.event_id AND yp.enabled WHERE y.subject_user_id=m.user_id)
          OR EXISTS(SELECT 1 FROM participant_materials pm JOIN youth_event_policies yp
            ON yp.org_id=pm.org_id AND yp.event_id=pm.event_id AND yp.enabled WHERE pm.user_id=m.user_id) AS protected
        FROM members m JOIN users u ON u.id=m.user_id AND u.status='ACTIVE'
        LEFT JOIN roster_personal_profiles p ON p.user_id=m.user_id
        ORDER BY m.decided_at NULLS FIRST,m.admission`,
        [club.id, actor.user.id],
      );
      const self = rows.find((m) => m.is_self);
      if (!self || rows[0]?.admission !== club.id) throw notFound();
      const members = rows.map((m) => {
        const leader = m.admission === club.id;
        const display =
          m.display && m.available && !m.protected
            ? openClubDisplay(
                this.options.participantDataKey,
                m.user_id,
                m.profile_version,
                { clubId: club.id, membershipId: m.admission },
                m.display,
              )
            : null;
        return {
          memberName: display?.memberName ?? m.alias ?? '球队队长',
          avatar: display?.avatar ?? null,
          role: leader ? 'CAPTAIN' : 'MEMBER',
          isSelf: m.is_self,
          membershipId: captain && !leader ? m.admission : null,
        };
      });
      await this.ensureFreshSession(c, actor);
      return {
        club: { ...club, captainName: members[0]!.memberName, memberCount: members.length },
        members,
        profileSharing: {
          enabled: !!self.display,
          membershipId: self.admission,
          profileVersion: self.profile_version,
          hasProfile: self.available && !self.protected,
        },
      };
    });
  }

  private async prepareAvatar(c: PoolClient, user: string, version: number) {
    // Only the bounded, normalized display avatar is eligible. No roster photo is read.
    const profile = (
      await c.query<{ avatar_jpeg: Buffer; cached: boolean }>(
        `
          SELECT avatar_jpeg,club_avatar_jpeg IS NOT NULL AS cached FROM user_display_profiles
          WHERE user_id=$1 AND version=$2 AND avatar_jpeg IS NOT NULL FOR UPDATE`,
        [user, version],
      )
    ).rows[0];
    if (!profile)
      throw conflict('AVATAR_PROFILE_CHANGED', '个人头像已变化，请重新读取或使用姓名头像');
    if (!profile.cached) {
      const { default: sharp } = await import('sharp');
      const thumb = await sharp(profile.avatar_jpeg)
        .resize(88, 88)
        .jpeg({ quality: 76 })
        .toBuffer();
      if (thumb.length > 8192) throw conflict('AVATAR_TOO_LARGE', '请更换头像后重试');
      await c.query('UPDATE user_display_profiles SET club_avatar_jpeg=$2 WHERE user_id=$1', [
        user,
        thumb,
      ]);
    }
  }

  async memberAvatar(cookie: Cookie, ip: string, id: string, body: unknown) {
    const input = memberAvatarInput(body);
    if (input.visible) await this.limit(cookie, ip, 'avatar', 30);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const user = actor.user.id;
      // Serialize with removal. Bind the command to this exact stint in this club.
      await c.query('SELECT id FROM clubs WHERE id=$1 FOR UPDATE', [resourceId(id)]);
      const club = await this.one(c, user, id);
      const stale = () => conflict('CLUB_AVATAR_CHANGED', '球队成员或头像设置已变更，请重新读取');
      const captain = club.role === 'CAPTAIN';
      if (captain !== (input.membershipId === null)) throw stale();
      const params = [club.id, user, input.expectedRevision, input.profileVersion];
      const updated = captain
        ? await c.query(
            `UPDATE clubs SET avatar_profile_version=$4,avatar_revision=avatar_revision+1
            WHERE id=$1 AND owner_id=$2 AND avatar_revision=$3`,
            params,
          )
        : await c.query(
            `UPDATE club_applications SET avatar_profile_version=$4,avatar_revision=avatar_revision+1
            WHERE club_id=$1 AND user_id=$2 AND avatar_revision=$3 AND id=$5 AND status='APPROVED'`,
            [...params, input.membershipId],
          );
      if (!updated.rowCount) throw stale();
      if (input.profileVersion !== null) await this.prepareAvatar(c, user, input.profileVersion);
      await this.ensureFreshSession(c, actor);
      await this.audit(
        c,
        user,
        null,
        input.visible ? 'club.avatar.share' : 'club.avatar.hide',
        'club',
        club.id,
      );
      return {
        enabled: input.visible,
        revision: input.expectedRevision + 1,
        membershipId: input.membershipId,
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
        INSERT INTO clubs(id,owner_id,client_request_id,request_hash,name,region,tone,avatar_profile_version,avatar_revision)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (owner_id,client_request_id) DO NOTHING RETURNING id`,
        [
          randomUUID(),
          user,
          input.clientRequestId,
          requestHash,
          input.name,
          input.region,
          input.tone,
          input.avatarProfileVersion ?? null,
          input.avatarProfileVersion ? 1 : 0,
        ],
      );
      const inserted = result.rows[0];
      if (inserted) {
        await this.audit(c, user, null, 'club.create', 'club', inserted.id);
        if (input.avatarProfileVersion) {
          await this.prepareAvatar(c, user, input.avatarProfileVersion);
          await this.audit(c, user, null, 'club.avatar.share', 'club', inserted.id);
        }
      }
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
      if (current?.status === 'APPROVED' || current?.status === 'PENDING') {
        // Another device or an earlier timed-out request may have submitted a different choice.
        const sameChoice = await c.query(
          'SELECT 1 FROM club_applications WHERE id=$1 AND avatar_profile_version IS NOT DISTINCT FROM $2::integer',
          [current.id, input.avatarProfileVersion ?? null],
        );
        if (!sameChoice.rowCount)
          throw conflict(
            'CLUB_AVATAR_CHANGED',
            current.status === 'PENDING'
              ? '已有申请使用了不同头像，请刷新后撤回再申请'
              : '你已加入球队，请在球队成员中更换头像',
          );
        return current;
      }
      // A pending choice belongs only to this application. It is read by members() after approval.
      if (input.avatarProfileVersion) await this.prepareAvatar(c, user, input.avatarProfileVersion);
      await this.ensureFreshSession(c, actor);
      const id = randomUUID();
      await c.query(
        `INSERT INTO club_applications(id,club_id,user_id,member_name,client_request_id,request_hash,
          avatar_profile_version,avatar_revision)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          id,
          club.id,
          user,
          input.memberName,
          input.clientRequestId,
          fingerprint,
          input.avatarProfileVersion ?? null,
          input.avatarProfileVersion ? 1 : 0,
        ],
      );
      if (input.avatarProfileVersion)
        await this.audit(c, user, null, 'club.avatar.select', 'club_application', id);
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
