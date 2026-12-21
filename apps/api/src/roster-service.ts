import {
  checkComplete,
  editableSheet,
  editablePlayerSheet,
  previousPlayers,
  readMembers,
  previewMember,
  lockedDocuments,
  type TeamEvent,
} from './roster-sheet-details.js';
import {
  assertRosterOpen,
  readRosterWindow,
  rosterClosed,
  rosterDeadline,
  rosterDeadlineLimit,
  rosterWindowColumns,
  type RosterWindow,
} from './roster-deadline.js';
import { checkRosterJersey } from './roster-personal-domain.js';
import { randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import sharp from 'sharp';
import { ApiError, forbidden, notFound } from './errors.js';
import { ApplicationService, isAdministrator } from './service.js';
import type { Actor } from './service.js';
import { hashToken } from './security.js';
import type { OrgRole } from '@small-city-basketball/contracts';
import { objectInput, resourceId, text } from './validation.js';
import {
  albumPages,
  assertForeignLimit,
  effectiveKind,
  foreignCount,
  jerseyNumber,
  rosterKind,
  rosterPosition,
  seatAvailable,
  type RosterKind,
} from './roster-domain.js';
import { packAlbum, renderAlbum, unpackAlbum, type AlbumPlayer } from './roster-album.js';

const conflict = (code: string, message: string) => new ApiError(409, code, message);
const rule = (code: string, message: string) => new ApiError(422, code, message);

interface OrgCtx extends Actor {
  orgId: string;
  admin: boolean;
}

export class RosterService extends ApplicationService {
  private async org(client: PoolClient, cookie: string | undefined, org: string): Promise<OrgCtx> {
    const actor = await this.lockActor(client, cookie);
    const orgId = resourceId(org);
    const found = await client.query(
      "SELECT 1 FROM organizations WHERE id=$1 AND status='ACTIVE'",
      [orgId],
    );
    if (!found.rowCount) throw notFound();
    const membership = await client.query<{ role: string; status: string }>(
      'SELECT role,status FROM organization_memberships WHERE org_id=$1 AND user_id=$2',
      [orgId, actor.user.id],
    );
    const active = membership.rows[0]?.status === 'ACTIVE' ? membership.rows[0].role : null;
    return { ...actor, orgId, admin: active !== null && isAdministrator(active as OrgRole) };
  }

  private async manages(client: PoolClient, ctx: OrgCtx, teamId: string): Promise<boolean> {
    if (ctx.admin) return true;
    const grant = await client.query(
      "SELECT 1 FROM team_access_grants WHERE org_id=$1 AND team_id=$2 AND user_id=$3 AND status='ACTIVE'",
      [ctx.orgId, teamId, ctx.user.id],
    );
    return Boolean(grant.rowCount);
  }

  async setForeignLimit(cookie: string | undefined, org: string, eventId: string, body: unknown) {
    const input = objectInput(body, ['maxForeignPlayers', 'localPolicy']);
    const limit = input.maxForeignPlayers;
    if (!Number.isInteger(limit) || (limit as number) < 0 || (limit as number) > 60)
      throw rule('FOREIGN_LIMIT_UNSET', '本届外援上限无效');
    const policyProvided = Object.prototype.hasOwnProperty.call(input, 'localPolicy');
    const policy = policyProvided ? localPolicy(input.localPolicy) : null;
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      if (!ctx.admin) throw forbidden();
      const event = resourceId(eventId);
      const exists = await client.query('SELECT 1 FROM events WHERE org_id=$1 AND id=$2', [
        ctx.orgId,
        event,
      ]);
      if (!exists.rowCount) throw notFound();
      await client.query(
        `INSERT INTO event_roster_rules(org_id,event_id,max_foreign_players,local_policy,updated_by)
         VALUES($1,$2,$3,$4,$5)
         ON CONFLICT (org_id,event_id) DO UPDATE SET
           max_foreign_players=EXCLUDED.max_foreign_players,
           local_policy=CASE WHEN $6 THEN EXCLUDED.local_policy ELSE event_roster_rules.local_policy END,
           updated_at=clock_timestamp(),
           updated_by=EXCLUDED.updated_by`,
        [ctx.orgId, event, limit, policy, ctx.user.id, policyProvided],
      );
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.rule', 'event', event, {
        maxForeignPlayers: limit,
        ...(policyProvided ? { localPolicy: policy } : {}),
      });
      return {
        eventId: event,
        maxForeignPlayers: limit,
        ...(policyProvided ? { localPolicy: policy } : {}),
      };
    });
  }

  async setLineup(cookie: string | undefined, org: string, eventId: string, body: unknown) {
    const input = objectInput(body, ['onCourtForeignMax', 'onCourtLocalMin']);
    const foreignMax = input.onCourtForeignMax;
    const localMin = input.onCourtLocalMin;
    if (!Number.isInteger(foreignMax) || (foreignMax as number) < 0 || (foreignMax as number) > 5)
      throw rule('LINEUP_INVALID', '场上外援人数无效');
    if (!Number.isInteger(localMin) || (localMin as number) < 0 || (localMin as number) > 5)
      throw rule('LINEUP_INVALID', '场上本土人数无效');
    if ((foreignMax as number) + (localMin as number) > 5)
      throw rule('LINEUP_INVALID', '场上外援与本土人数之和不能超过 5，这不是整队报名上限');
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      if (!ctx.admin) throw forbidden();
      const event = resourceId(eventId);
      const exists = await client.query('SELECT 1 FROM events WHERE org_id=$1 AND id=$2', [
        ctx.orgId,
        event,
      ]);
      if (!exists.rowCount) throw notFound();
      await client.query(
        `INSERT INTO event_lineup_constraints(org_id,event_id,on_court_foreign_max,on_court_local_min,updated_by)
         VALUES($1,$2,$3,$4,$5)
         ON CONFLICT (org_id,event_id) DO UPDATE SET
           on_court_foreign_max=$3,on_court_local_min=$4,updated_at=clock_timestamp(),updated_by=$5`,
        [ctx.orgId, event, foreignMax, localMin, ctx.user.id],
      );
      return { eventId: event, onCourtForeignMax: foreignMax, onCourtLocalMin: localMin };
    });
  }

  async recordLocalQualification(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    entryId: string,
    body: unknown,
  ) {
    const input = objectInput(body, ['decision', 'basis']);
    const decision =
      input.decision === 'APPROVED' || input.decision === 'REVOKED' ? input.decision : null;
    if (!decision) throw rule('LOCAL_INVALID', '本土资格结论无效');
    const basis = words(input.basis, 2, 200);
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      if (!ctx.admin) throw forbidden();
      const entry = await client.query<{ id: string; user_id: string; status: string }>(
        'SELECT id,user_id,status FROM roster_entries WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id=$4 AND withdrawn_at IS NULL FOR UPDATE',
        [ctx.orgId, resourceId(teamId), resourceId(eventId), resourceId(entryId)],
      );
      const row = entry.rows[0];
      if (!row || row.user_id === ctx.user.id) throw notFound();
      if (decision === 'REVOKED') {
        const revoked = await client.query(
          `UPDATE roster_local_qualifications
           SET status='REVOKED',basis=$2,revoked_at=clock_timestamp(),revoked_by=$3
           WHERE entry_id=$1 AND status='APPROVED' AND reviewer_id<>user_id
           RETURNING id`,
          [row.id, basis, ctx.user.id],
        );
        if (!revoked.rowCount) throw notFound();
        return { entryId: row.id, status: 'REVOKED' };
      }
      try {
        await client.query(
          `INSERT INTO roster_local_qualifications
           (id,org_id,team_id,event_id,entry_id,user_id,status,basis,reviewer_id)
           VALUES($1,$2,$3,$4,$5,$6,'APPROVED',$7,$8)`,
          [
            randomUUID(),
            ctx.orgId,
            resourceId(teamId),
            resourceId(eventId),
            row.id,
            row.user_id,
            basis,
            ctx.user.id,
          ],
        );
      } catch (error) {
        if ((error as { code?: string }).code === '23505')
          throw conflict('LOCAL_EXISTS', '已有有效的本土资格记录');
        throw error;
      }
      return { entryId: row.id, status: 'APPROVED' };
    });
  }

  async issueInvite(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    body: unknown,
  ) {
    const input = objectInput(body, ['maxUses', 'expiresInHours', 'revokeInviteId']);
    const maxUses = input.maxUses;
    const hours = input.expiresInHours ?? 168;
    if (!Number.isInteger(maxUses) || (maxUses as number) < 1 || (maxUses as number) > 60)
      throw rule('INVITE_INVALID', '可通过人数无效');
    if (!Number.isInteger(hours) || (hours as number) < 1 || (hours as number) > 720)
      throw rule('INVITE_INVALID', '邀请有效期无效');
    const token = randomBytes(32).toString('base64url');
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      assertRosterOpen(await readRosterWindow(client, [ctx.orgId, team, event]));
      if (input.revokeInviteId) {
        const replaced = await client.query(
          `UPDATE roster_invites SET revoked_at=clock_timestamp(),revoked_by=$4
           WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id=$5 AND revoked_at IS NULL
           RETURNING id`,
          [ctx.orgId, team, event, ctx.user.id, resourceId(String(input.revokeInviteId))],
        );
        if (!replaced.rowCount) throw notFound();
      }
      const id = randomUUID();
      const expiresAt = new Date(Date.now() + (hours as number) * 3_600_000);
      await client.query(
        `INSERT INTO roster_invites(id,org_id,team_id,event_id,token_hash,created_by,max_uses,expires_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, ctx.orgId, team, event, hashToken(token), ctx.user.id, maxUses, expiresAt],
      );
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.invite', 'roster_invite', id, {});
      return { inviteId: id, token, maxUses, expiresInHours: hours };
    });
  }

  async revokeInvite(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    inviteId: string,
  ) {
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      const updated = await client.query(
        `UPDATE roster_invites SET revoked_at=clock_timestamp(),revoked_by=$5
         WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id=$4 AND revoked_at IS NULL
         RETURNING id`,
        [ctx.orgId, team, resourceId(eventId), resourceId(inviteId), ctx.user.id],
      );
      if (!updated.rowCount) throw notFound();
      await this.audit(
        client,
        ctx.user.id,
        ctx.orgId,
        'roster.revoke',
        'roster_invite',
        inviteId,
        {},
      );
      return { inviteId, revoked: true };
    });
  }

  // The grant must have been live at the lock and remain uninterrupted.
  // A new (or reinstated) manager cannot inherit another season's ID numbers
  // or portraits. Pre-065 ordinary albums keep their existing access model.
  private async seasonManager(client: PoolClient, ctx: OrgCtx, team: string, event: string) {
    const grant = await client.query(
      `SELECT 1 FROM team_access_grants g
      LEFT JOIN roster_sheets s ON s.org_id=g.org_id AND s.team_id=g.team_id AND s.event_id=$4
      WHERE g.org_id=$1 AND g.team_id=$2 AND g.user_id=$3 AND g.status='ACTIVE'
      AND (s.word_leader_ids IS NULL OR (g.user_id=ANY(s.word_leader_ids) AND g.updated_at<=s.locked_at))
      FOR SHARE OF g`,
      [ctx.orgId, team, ctx.user.id, event],
    );
    return Boolean(grant.rowCount);
  }

  async workbench(cookie: string | undefined, org: string, teamId: string, eventId: string) {
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      const teamManager = await this.seasonManager(client, ctx, team, event);
      const manager = teamManager || ctx.admin;
      const ids: TeamEvent = [ctx.orgId, team, event];
      const meta = await readRosterWindow(client, ids);
      const dates = {
        deadline: rosterDeadline(meta),
        deadlinePassed: rosterClosed(meta),
        deadlineLimit: rosterDeadlineLimit(meta),
      };
      if (!manager) {
        const own = await client.query(
          `SELECT a.id,a.status,a.display_name,a.review_reason,e.id AS entry_id,e.status AS entry_status,e.kind,e.kind_confirmed
           FROM roster_applications a
           LEFT JOIN roster_entries e ON e.application_id=a.id
           WHERE a.org_id=$1 AND a.team_id=$2 AND a.event_id=$3 AND a.applicant_id=$4`,
          [ctx.orgId, team, event, ctx.user.id],
        );
        if (!own.rowCount) throw notFound();
        return {
          role: 'PLAYER',
          ...dates,
          capabilities: { manageTeam: false, reviewEvent: false },
          applications: own.rows,
          invites: [],
        };
      }
      const pending = await client.query(
        `SELECT id,display_name,status,review_reason,version,created_at FROM roster_applications
         WHERE org_id=$1 AND team_id=$2 AND event_id=$3 ORDER BY created_at`,
        [ctx.orgId, team, event],
      );
      const invites = await client.query(
        `SELECT id,max_uses,use_count,expires_at,revoked_at FROM roster_invites
         WHERE org_id=$1 AND team_id=$2 AND event_id=$3 ORDER BY created_at DESC`,
        [ctx.orgId, team, event],
      );
      const sheet = await client.query(
        'SELECT unit_name,leader_name,leader_phone,coach_name,assistant_name,liaison_name,liaison_phone,jersey_colors,deadline::text,status FROM roster_sheets WHERE org_id=$1 AND team_id=$2 AND event_id=$3',
        ids,
      );
      const members = await readMembers(client, ids);
      const entries = await Promise.all(
        members.map((row) => previewMember(row, this.options.participantDataKey)),
      );
      const limit = await this.foreignLimit(client, ctx.orgId, event);
      const foreigners = entries.filter(
        (row) =>
          effectiveKind({ kind: row.kind, kindConfirmed: row.kind_confirmed }) === 'FOREIGN' &&
          row.status !== 'RETURNED',
      ).length;
      return {
        role: ctx.admin ? 'ORGANIZER' : 'CAPTAIN',
        capabilities: { manageTeam: true, reviewEvent: ctx.admin, exportWords: teamManager },
        legacyAllowed:
          !dates.deadlineLimit &&
          (!this.options.participantDataKey || entries.some((row) => !row.has_details)),
        teamName: meta.team_name,
        eventName: meta.event_name,
        ...dates,
        previousPlayers:
          sheet.rows[0]?.status === 'LOCKED' ? [] : await previousPlayers(client, ids),
        maxForeignPlayers: limit,
        foreignPlayers: foreigners,
        applications: pending.rows,
        entries,
        invites: invites.rows,
        sheet: sheet.rows[0] ?? null,
      };
    });
  }

  async saveCandidates(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    body: unknown,
  ) {
    const { entryIds } = objectInput(body, ['entryIds']);
    if (
      !Array.isArray(entryIds) ||
      entryIds.length > 60 ||
      entryIds.some((id) => typeof id !== 'string')
    )
      throw rule('CANDIDATES_INVALID', '候选名单无效');
    const chosen = entryIds.map((id) => resourceId(id));
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org),
        team = resourceId(teamId),
        event = resourceId(eventId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      const ids: TeamEvent = [ctx.orgId, team, event];
      const eligible = await previousPlayers(client, ids);
      if (!eligible.length && chosen.length) throw notFound();
      if (!chosen.length && !eligible.length) return { selected: 0 };
      await client.query(
        `INSERT INTO roster_sheets(org_id,team_id,event_id,unit_name,leader_name,coach_name,liaison_name,status)
           VALUES($1,$2,$3,'待填写','待填写','待填写','待填写','DRAFT') ON CONFLICT DO NOTHING`,
        ids,
      );
      await editableSheet(client, ids);
      const current = await previousPlayers(client, ids);
      const allowed = new Set(current.map((p) => p.entryId));
      if (chosen.some((id) => !current.some((person) => person.selected && person.entryId === id)))
        assertRosterOpen(await readRosterWindow(client, ids));
      if (chosen.some((id) => !allowed.has(id)) || new Set(chosen).size !== chosen.length)
        throw conflict('CANDIDATES_CHANGED', '可选名单已变化，请重新载入');
      await client.query(
        `UPDATE roster_sheets SET candidate_entry_ids=$4, version=version+1,updated_at=clock_timestamp()
       WHERE org_id=$1 AND team_id=$2 AND event_id=$3`,
        [...ids, chosen],
      );
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.candidates', 'roster_sheet', event, {
        team,
        count: chosen.length,
      });
      return { selected: chosen.length };
    });
  }

  async withdraw(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    applicationId: string,
  ) {
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org),
        team = resourceId(teamId),
        event = resourceId(eventId),
        id = resourceId(applicationId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      const args = [ctx.orgId, team, event, id];
      const app = (
        await client.query(
          `SELECT applicant_id,status FROM roster_applications
       WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id=$4 FOR UPDATE`,
          args,
        )
      ).rows[0];
      if (!app || app.status !== 'APPROVED') throw notFound();
      await editableSheet(client, [ctx.orgId, team, event]);
      const entry = (
        await client.query(
          `SELECT id,status FROM roster_entries WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND application_id=$4 FOR UPDATE`,
          args,
        )
      ).rows[0];
      if (entry) {
        if (!['DRAFT', 'RETURNED'].includes(entry.status))
          throw conflict('ROSTER_LOCKED', '请先退回球员资料');
        await client.query(
          `UPDATE roster_entries SET status='RETURNED',withdrawn_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE id=$1`,
          [entry.id],
        );
      }
      await client.query(
        `UPDATE roster_applications SET status='WITHDRAWN',review_reason=NULL,reviewer_id=NULL,reviewed_at=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=$1`,
        [id],
      );
      await client.query(
        `UPDATE roster_sheets s SET candidate_entry_ids=array_remove(s.candidate_entry_ids,e.id)
       FROM roster_entries e WHERE s.org_id=$1 AND s.team_id=$2 AND s.event_id=$3 AND e.org_id=s.org_id AND e.team_id=s.team_id AND e.user_id=$4 AND e.id=ANY(s.candidate_entry_ids)`,
        [ctx.orgId, team, event, app.applicant_id],
      );
      await this.audit(
        client,
        ctx.user.id,
        ctx.orgId,
        'roster.withdraw',
        'roster_application',
        id,
        { team, event },
      );
      return { id, status: 'WITHDRAWN' };
    });
  }

  async returnEntry(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    entryId: string,
  ) {
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org),
        team = resourceId(teamId),
        event = resourceId(eventId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      const ids: TeamEvent = [ctx.orgId, team, event];
      await editableSheet(client, ids);
      const id = resourceId(entryId);
      const window = await readRosterWindow(client, ids);
      // After cutoff, allow cleanup of incomplete legacy rows, never invalidate a
      // complete player who could no longer resubmit.
      if (rosterClosed(window)) {
        const details = await client.query(
          'SELECT 1 FROM roster_entry_details d JOIN roster_entries e ON d.entry_id=e.id WHERE e.org_id=$1 AND e.team_id=$2 AND e.event_id=$3 AND e.id=$4',
          [...ids, id],
        );
        if (details.rowCount) assertRosterOpen(window);
      }
      const res = await client.query(
        `UPDATE roster_entries SET status='RETURNED',kind_confirmed=NULL,confirm_reason=NULL,
       version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id=$4 AND status='SUBMITTED' AND withdrawn_at IS NULL`,
        [ctx.orgId, team, event, id],
      );
      if (!res.rowCount) throw notFound();
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.entry.return', 'roster_entry', id, {
        team,
        event,
      });
      return { id, status: 'RETURNED' };
    });
  }

  async exportWords(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    body: unknown,
  ) {
    const { format } = objectInput(body, ['format']);
    if (format !== 'bundle' && format !== 'registration' && format !== 'album')
      throw rule('WORD_FORMAT', '请选择两份打包、报名表或相册');
    const actorId = await this.transaction(async (c) => (await this.lockActor(c, cookie)).user.id);
    await this.rateLimit(`roster-word:${actorId}`, 12, 60);
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org),
        team = resourceId(teamId),
        event = resourceId(eventId);
      // Full ID numbers are scoped more tightly than the organizer's review screen.
      if (!(await this.seasonManager(client, ctx, team, event))) throw notFound();
      const file = await lockedDocuments(
        client,
        [ctx.orgId, team, event],
        this.options.participantDataKey,
        format,
      );
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.words', 'roster_sheet', event, {
        team,
        format,
      });
      return file;
    });
  }

  async resolveInvite(cookie: string | undefined, body: unknown) {
    const token = words(objectInput(body, ['token']).token, 8, 80);
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      const row = await client.query<
        RosterWindow & {
          team_name: string;
          expires_at: Date;
          revoked_at: Date | null;
          use_count: number;
          max_uses: number;
          created_by: string;
          org_id: string;
          team_id: string;
          event_id: string;
        }
      >(
        `SELECT t.name AS team_name,${rosterWindowColumns},i.expires_at,i.revoked_at,i.use_count,i.max_uses,i.created_by,i.org_id,i.team_id,i.event_id
         FROM roster_invites i
         JOIN teams t ON t.org_id=i.org_id AND t.id=i.team_id
         JOIN events e ON e.org_id=i.org_id AND e.id=i.event_id
         LEFT JOIN roster_sheets s ON s.org_id=i.org_id AND s.team_id=i.team_id AND s.event_id=i.event_id
         WHERE i.token_hash=$1`,
        [hashToken(token)],
      );
      const invite = row.rows[0];
      if (!invite) throw notFound();
      const deadlinePassed = rosterClosed(invite);
      const open =
        !deadlinePassed &&
        !invite.revoked_at &&
        invite.expires_at.getTime() > Date.now() &&
        invite.use_count < invite.max_uses &&
        (await this.issuerActive(client, invite.org_id, invite.team_id, invite.created_by));
      const own = await client.query<{
        id: string;
        status: string;
        review_reason: string | null;
      }>(
        `SELECT id, status, review_reason FROM roster_applications
         WHERE applicant_id=$1 AND org_id=$2 AND team_id=$3 AND event_id=$4
         ORDER BY created_at DESC LIMIT 1`,
        [actor.user.id, invite.org_id, invite.team_id, invite.event_id],
      );
      const found = own.rows[0];
      return {
        teamName: invite.team_name,
        eventName: invite.event_name,
        deadline: rosterDeadline(invite),
        deadlinePassed,
        open,
        application: found
          ? { id: found.id, status: found.status, reviewReason: found.review_reason }
          : null,
      };
    });
  }

  private async issuerActive(client: PoolClient, orgId: string, teamId: string, userId: string) {
    const admin = await client.query(
      "SELECT 1 FROM organization_memberships WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE' AND role IN ('ORG_OWNER','ORG_ADMIN')",
      [orgId, userId],
    );
    if (admin.rowCount) return true;
    const grant = await client.query(
      "SELECT 1 FROM team_access_grants WHERE org_id=$1 AND team_id=$2 AND user_id=$3 AND status='ACTIVE'",
      [orgId, teamId, userId],
    );
    return Boolean(grant.rowCount);
  }

  async apply(cookie: string | undefined, ip: string, body: unknown) {
    const input = objectInput(body, ['token', 'displayName', 'clientRequestId']);
    const token = words(input.token, 8, 80);
    const displayName = words(input.displayName, 1, 40);
    const clientRequestId = resourceId(String(input.clientRequestId ?? ''));
    await this.rateLimit(`roster-apply:${ip}`, 20, 600);
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      await this.rateLimit(`roster-apply-user:${actor.user.id}`, 8, 600);
      const existing = await client.query(
        'SELECT id,status,version FROM roster_applications WHERE applicant_id=$1 AND client_request_id=$2',
        [actor.user.id, clientRequestId],
      );
      if (existing.rows[0]) return { created: false, application: existing.rows[0] };
      const invite = await client.query<{
        id: string;
        org_id: string;
        team_id: string;
        event_id: string;
        created_by: string;
        revoked_at: Date | null;
        expires_at: Date;
        max_uses: number;
      }>(
        'SELECT id,org_id,team_id,event_id,created_by,revoked_at,expires_at,max_uses FROM roster_invites WHERE token_hash=$1 FOR UPDATE',
        [hashToken(token)],
      );
      const row = invite.rows[0];
      if (!row || row.revoked_at || row.expires_at.getTime() <= Date.now()) throw notFound();
      if (!(await this.issuerActive(client, row.org_id, row.team_id, row.created_by)))
        throw notFound();
      await editablePlayerSheet(client, [row.org_id, row.team_id, row.event_id]);
      const open = await client.query(
        "SELECT 1 FROM roster_applications WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND applicant_id=$4 AND status IN ('PENDING','APPROVED')",
        [row.org_id, row.team_id, row.event_id, actor.user.id],
      );
      if (open.rowCount) throw conflict('ROSTER_OPEN', '已有待处理的入队申请');
      await this.rejectCrossTeam(client, row.org_id, row.event_id, row.team_id, actor.user.id);
      const id = randomUUID();
      await client.query(
        `INSERT INTO roster_applications(id,org_id,team_id,event_id,invite_id,applicant_id,client_request_id,display_name,status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,'PENDING')`,
        [
          id,
          row.org_id,
          row.team_id,
          row.event_id,
          row.id,
          actor.user.id,
          clientRequestId,
          displayName,
        ],
      );
      await this.audit(
        client,
        actor.user.id,
        row.org_id,
        'roster.apply',
        'roster_application',
        id,
        {},
      );
      return { created: true, application: { id, status: 'PENDING', version: 1 } };
    });
  }

  async listOwn(cookie: string | undefined) {
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      const rows = await client.query<
        RosterWindow & {
          id: string;
          status: string;
          review_reason: string | null;
          display_name: string;
          team_name: string;
          entry_id: string | null;
          entry_status: string | null;
        }
      >(
        `SELECT a.id,a.status,a.review_reason,a.display_name,t.name AS team_name,${rosterWindowColumns},en.id AS entry_id,en.status AS entry_status
         FROM roster_applications a
         JOIN teams t ON t.org_id=a.org_id AND t.id=a.team_id
         JOIN events e ON e.org_id=a.org_id AND e.id=a.event_id
         LEFT JOIN roster_entries en ON en.application_id=a.id
         LEFT JOIN roster_sheets s ON s.org_id=a.org_id AND s.team_id=a.team_id AND s.event_id=a.event_id
         WHERE a.applicant_id=$1
         ORDER BY a.created_at DESC
         LIMIT 20`,
        [actor.user.id],
      );
      return rows.rows.map((row) => ({
        id: row.id,
        status: row.status,
        reviewReason: row.review_reason,
        displayName: row.display_name,
        teamName: row.team_name,
        eventName: row.event_name,
        deadline: rosterDeadline(row),
        deadlinePassed: rosterClosed(row),
        entryId: row.entry_id,
        entryStatus: row.entry_status,
      }));
    });
  }

  async ownApplication(cookie: string | undefined, applicationId: string) {
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      const found = await client.query<{
        id: string;
        status: string;
        review_reason: string | null;
        entry_id: string | null;
        album_consent: boolean | null;
      }>(
        `SELECT a.id,a.status,a.review_reason,e.id AS entry_id,e.album_consent
         FROM roster_applications a
         LEFT JOIN roster_entries e ON e.application_id=a.id
         WHERE a.id=$1 AND a.applicant_id=$2`,
        [resourceId(applicationId), actor.user.id],
      );
      const row = found.rows[0];
      if (!row) throw notFound();
      return {
        id: row.id,
        status: row.status,
        reviewReason: row.review_reason,
        entryId: row.entry_id,
        albumConsent: row.album_consent,
      };
    });
  }

  async review(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    applicationId: string,
    body: unknown,
  ) {
    const input = objectInput(body, ['decision', 'reason', 'expectedVersion']);
    const decision =
      input.decision === 'APPROVED' || input.decision === 'REJECTED' ? input.decision : null;
    if (!decision) throw rule('REVIEW_INVALID', '审核结果无效');
    const reason = words(input.reason, 2, 200);
    const expected = input.expectedVersion;
    if (!Number.isInteger(expected)) throw rule('VERSION_CONFLICT', '请重新读取后再操作');
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      const application = await client.query<{
        id: string;
        status: string;
        version: number;
        applicant_id: string;
        invite_id: string;
      }>(
        'SELECT id,status,version,applicant_id,invite_id FROM roster_applications WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id=$4 FOR UPDATE',
        [ctx.orgId, team, event, resourceId(applicationId)],
      );
      const row = application.rows[0];
      if (!row || row.applicant_id === ctx.user.id) throw notFound();
      if (row.version !== expected)
        throw conflict('VERSION_CONFLICT', '记录已更新，请重新读取后再操作');
      if (row.status !== 'PENDING') throw conflict('ROSTER_CLOSED', '该申请已处理');
      if (decision === 'APPROVED') {
        await this.rejectCrossTeam(client, ctx.orgId, event, team, row.applicant_id);
        const invite = await client.query<{
          max_uses: number;
          revoked_at: Date | null;
          expires_at: Date;
        }>('SELECT max_uses,revoked_at,expires_at FROM roster_invites WHERE id=$1 FOR UPDATE', [
          row.invite_id,
        ]);
        await client.query(
          "SELECT id FROM roster_applications WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND status='APPROVED' FOR UPDATE",
          [ctx.orgId, team, event],
        );
        await editablePlayerSheet(client, [ctx.orgId, team, event]);
        const approved = await client.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM roster_applications WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND status='APPROVED'",
          [ctx.orgId, team, event],
        );
        const cap = invite.rows[0];
        if (
          !cap ||
          cap.revoked_at ||
          cap.expires_at.getTime() <= Date.now() ||
          !seatAvailable(approved.rows[0]!.n, cap.max_uses)
        )
          throw conflict('ROSTER_FULL', '可通过名额已满或邀请已停用');
        const consumed = await client.query(
          'UPDATE roster_invites SET use_count=use_count+1 WHERE id=$1 AND use_count<max_uses RETURNING use_count',
          [row.invite_id],
        );
        if (!consumed.rowCount) throw conflict('ROSTER_FULL', '可通过名额已满或邀请已停用');
      }
      await client.query(
        `UPDATE roster_applications SET status=$2,review_reason=$3,reviewer_id=$4,reviewed_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp()
         WHERE id=$1`,
        [row.id, decision, reason, ctx.user.id],
      );
      if (decision === 'APPROVED') {
        await client.query(
          `INSERT INTO roster_sheets(org_id,team_id,event_id,unit_name,leader_name,coach_name,liaison_name,status)
           VALUES($1,$2,$3,'待填写','待填写','待填写','待填写','DRAFT')
           ON CONFLICT DO NOTHING`,
          [ctx.orgId, team, event],
        );
      }
      await this.audit(
        client,
        ctx.user.id,
        ctx.orgId,
        'roster.review',
        'roster_application',
        row.id,
        { decision },
      );
      return { id: row.id, status: decision };
    });
  }

  async saveEntry(cookie: string | undefined, body: unknown) {
    const input = objectInput(body, [
      'applicationId',
      'playerName',
      'jerseyNumber',
      'position',
      'heightCm',
      'weightKg',
      'kind',
      'albumConsent',
    ]);
    const jersey = jerseyNumber(input.jerseyNumber);
    const position = rosterPosition(input.position);
    const kind = rosterKind(input.kind);
    const name = words(input.playerName, 1, 40);
    const height = optionalInt(input.heightCm, 120, 250);
    const weight = optionalInt(input.weightKg, 30, 200);
    const consent = input.albumConsent === true;
    const applicationId = resourceId(String(input.applicationId ?? ''));
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      const application = await client.query<{
        org_id: string;
        team_id: string;
        event_id: string;
        status: string;
      }>(
        'SELECT org_id,team_id,event_id,status FROM roster_applications WHERE id=$1 AND applicant_id=$2 FOR UPDATE',
        [applicationId, actor.user.id],
      );
      const approved = application.rows[0];
      if (!approved || approved.status !== 'APPROVED') throw notFound();
      await editablePlayerSheet(
        client,
        [approved.org_id, approved.team_id, approved.event_id],
        true,
      );
      const existing = await client.query<{ id: string; status: string }>(
        'SELECT id,status FROM roster_entries WHERE application_id=$1 FOR UPDATE',
        [applicationId],
      );
      if (existing.rows[0]) await this.assertLegacyEntry(client, existing.rows[0].id);
      if (existing.rows[0] && !['DRAFT', 'RETURNED'].includes(existing.rows[0].status))
        throw conflict('ROSTER_LOCKED', '当前状态不能修改资料');
      const numbers = await client.query<{ jersey_number: string }>(
        "SELECT jersey_number FROM roster_entries WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND application_id<>$4 AND status<>'RETURNED'",
        [approved.org_id, approved.team_id, approved.event_id, applicationId],
      );
      if (numbers.rows.some((row) => row.jersey_number === jersey))
        throw conflict('JERSEY_TAKEN', '球衣号码与队友冲突');
      if (!existing.rows[0]) {
        const id = randomUUID();
        await client.query(
          `INSERT INTO roster_entries(id,application_id,org_id,team_id,event_id,user_id,player_name,jersey_number,position,height_cm,weight_kg,kind,album_consent,status)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'DRAFT')`,
          [
            id,
            applicationId,
            approved.org_id,
            approved.team_id,
            approved.event_id,
            actor.user.id,
            name,
            jersey,
            position,
            height,
            weight,
            kind,
            consent,
          ],
        );
        return { id, status: 'DRAFT' };
      }
      await client.query(
        `UPDATE roster_entries SET player_name=$2,jersey_number=$3,position=$4,height_cm=$5,weight_kg=$6,kind=$7,album_consent=$8,status='DRAFT',version=version+1,updated_at=clock_timestamp()
         WHERE id=$1`,
        [existing.rows[0].id, name, jersey, position, height, weight, kind, consent],
      );
      return { id: existing.rows[0].id, status: 'DRAFT' };
    });
  }

  async uploadAvatar(cookie: string | undefined, entryId: string, body: unknown) {
    const encoded = words(objectInput(body, ['imageBase64']).imageBase64, 16, 2_800_000);
    await this.transaction(async (client) => {
      await this.editableAvatar(client, cookie, entryId);
    });
    const raw = Buffer.from(encoded, 'base64');
    if (raw.length < 32 || raw.length > 2_000_000) throw rule('AVATAR_INVALID', '头像文件无效');
    const jpeg = await sharp(raw, { failOn: 'error' })
      .rotate()
      .resize(900, 1200, { fit: 'cover' })
      .jpeg({ quality: 85 })
      .toBuffer();
    return this.transaction(async (client) => {
      const entry = await this.editableAvatar(client, cookie, entryId);
      await client.query(
        `INSERT INTO roster_avatars(entry_id,content_type,bytes) VALUES($1,'image/jpeg',$2)
         ON CONFLICT (entry_id) DO UPDATE SET bytes=$2,updated_at=clock_timestamp()`,
        [entry.id, jpeg],
      );
      return { id: entry.id, bytes: jpeg.length };
    });
  }

  async submitEntry(cookie: string | undefined, entryId: string) {
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      const entry = await this.ownEntry(client, actor.user.id, entryId);
      if (!['DRAFT', 'RETURNED'].includes(entry.status))
        throw conflict('ROSTER_LOCKED', '当前状态不能重新提交');
      if (entry.player_name === '待填写') throw rule('PROFILE_INCOMPLETE', '请先填写本人资料');
      if (entry.kind === 'FOREIGN')
        await this.lockForeignSeats(client, entry.org_id, entry.event_id, entry.team_id);
      const limit = await this.foreignLimit(client, entry.org_id, entry.event_id);
      const peers = await client.query<{
        kind: RosterKind;
        kind_confirmed: RosterKind | null;
        status: string;
      }>(
        'SELECT kind,kind_confirmed,status FROM roster_entries WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id<>$4',
        [entry.org_id, entry.team_id, entry.event_id, entry.id],
      );
      if (entry.kind === 'FOREIGN') {
        try {
          assertForeignLimit(
            foreignCount(
              peers.rows
                .filter((row) => row.status !== 'DRAFT')
                .map((row) => ({
                  kind: row.kind,
                  kindConfirmed: row.kind_confirmed,
                  status: row.status,
                })),
              'FOREIGN',
            ),
            limit,
          );
        } catch (error) {
          throw rule(
            (error as { code?: string }).code || 'FOREIGN_LIMIT',
            (error as Error).message,
          );
        }
      }
      await client.query(
        "UPDATE roster_entries SET status='SUBMITTED',version=version+1,updated_at=clock_timestamp() WHERE id=$1",
        [entry.id],
      );
      return { id: entry.id, status: 'SUBMITTED' };
    });
  }

  async confirmKind(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    entryId: string,
    body: unknown,
  ) {
    const input = objectInput(body, ['kind', 'reason']);
    const kind = rosterKind(input.kind);
    const reason = words(input.reason, 2, 200);
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      await editableSheet(client, [ctx.orgId, team, resourceId(eventId)]);
      const entry = await client.query<{
        id: string;
        org_id: string;
        team_id: string;
        event_id: string;
        user_id: string;
        status: string;
        jersey_number: string;
      }>(
        'SELECT id,org_id,team_id,event_id,user_id,status,jersey_number FROM roster_entries WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id=$4 FOR UPDATE',
        [ctx.orgId, team, resourceId(eventId), resourceId(entryId)],
      );
      const row = entry.rows[0];
      if (!row || row.status === 'LOCKED') throw notFound();
      if (
        (await client.query('SELECT 1 FROM roster_entry_details WHERE entry_id=$1', [row.id]))
          .rowCount
      ) {
        if (row.status !== 'SUBMITTED') throw conflict('ENTRY_UNCONFIRMED', '请等球员确认后再核定');
        checkRosterJersey(row.jersey_number, kind);
      }
      if (kind === 'FOREIGN')
        await this.lockForeignSeats(client, row.org_id, row.event_id, row.team_id);
      const limit = await this.foreignLimit(client, row.org_id, row.event_id);
      const peers = await client.query<{
        kind: RosterKind;
        kind_confirmed: RosterKind | null;
        status: string;
      }>(
        'SELECT kind,kind_confirmed,status FROM roster_entries WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id<>$4',
        [row.org_id, row.team_id, row.event_id, row.id],
      );
      if (kind === 'FOREIGN') {
        guardForeign(
          foreignCount(
            peers.rows
              .filter((item) => item.status !== 'DRAFT')
              .map((item) => ({
                kind: item.kind,
                kindConfirmed: item.kind_confirmed,
                status: item.status,
              })),
            'FOREIGN',
          ),
          limit,
        );
      }
      await client.query(
        'UPDATE roster_entries SET kind_confirmed=$2,confirm_reason=$3,version=version+1,updated_at=clock_timestamp() WHERE id=$1',
        [row.id, kind, reason],
      );
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.kind', 'roster_entry', row.id, {
        kind,
      });
      return { id: row.id, kindConfirmed: kind };
    });
  }

  async saveSheet(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    body: unknown,
  ) {
    const input = objectInput(body, [
      'unitName',
      'leaderName',
      'coachName',
      'assistantName',
      'liaisonName',
      'liaisonPhone',
      'leaderPhone',
      'jerseyColors',
      'deadline',
    ]);
    const unit = words(input.unitName, 1, 80);
    const leader = words(input.leaderName, 1, 40);
    const coach = words(input.coachName, 1, 40);
    const liaison = words(input.liaisonName, 1, 40);
    const assistant = input.assistantName ? words(input.assistantName, 1, 40) : null;
    const phone = input.liaisonPhone ? words(input.liaisonPhone, 6, 20) : null;
    if (phone && !/^[0-9+ -]{6,20}$/.test(phone)) throw rule('PHONE_INVALID', '联络电话无效');
    const leaderPhone = input.leaderPhone ? words(input.leaderPhone, 6, 20) : null;
    if (leaderPhone && !/^[0-9+ -]{6,20}$/.test(leaderPhone))
      throw rule('PHONE_INVALID', '领队电话无效');
    const colors = input.jerseyColors ? words(input.jerseyColors, 2, 60) : null;
    if (colors) {
      const parts = colors.split(/[/／、]/).map((c) => c.trim());
      if (parts.length !== 2 || !parts[0] || !parts[1] || parts[0] === parts[1])
        throw rule('TEAM_COLORS', '请填写两套不同球衣颜色');
    }
    const deadline = input.deadline ? words(input.deadline, 10, 10) : null;
    if (
      deadline &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
        !Number.isFinite(Date.parse(deadline)) ||
        new Date(deadline).toISOString().slice(0, 10) !== deadline)
    )
      throw rule('DEADLINE_INVALID', '请核对报名截止日期');
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      const sheet = await client.query<{ status: string }>(
        'SELECT status FROM roster_sheets WHERE org_id=$1 AND team_id=$2 AND event_id=$3 FOR UPDATE',
        [ctx.orgId, team, event],
      );
      if (sheet.rows[0] && !['DRAFT', 'RETURNED'].includes(sheet.rows[0].status))
        throw conflict('ROSTER_LOCKED', '名单已提交或锁定');

      const window = await readRosterWindow(client, [ctx.orgId, team, event]);
      const limit = rosterDeadlineLimit(window);
      if (
        Object.hasOwn(input, 'deadline') &&
        rosterClosed(window) &&
        (deadline ?? limit) !== rosterDeadline(window)
      )
        throw conflict('ROSTER_DEADLINE_PASSED', '报名已截止，不能更改截止日');
      if (limit && deadline && deadline > limit)
        throw rule('DEADLINE_INVALID', '截止日期不能晚于本届赛事规定的 ' + limit);
      await client.query(
        `INSERT INTO roster_sheets(org_id,team_id,event_id,unit_name,leader_name,coach_name,assistant_name,liaison_name,liaison_phone,status,submitted_by,leader_phone,jersey_colors,deadline)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'DRAFT',$10,$11,$12,$13)
         ON CONFLICT (org_id,team_id,event_id) DO UPDATE SET unit_name=$4,leader_name=$5,coach_name=$6,assistant_name=$7,liaison_name=$8,liaison_phone=$9,leader_phone=CASE WHEN $14 THEN $11 ELSE roster_sheets.leader_phone END,
         jersey_colors=CASE WHEN $15 THEN $12 ELSE roster_sheets.jersey_colors END,
         deadline=CASE WHEN $16 THEN $13 ELSE roster_sheets.deadline END,status='DRAFT',version=roster_sheets.version+1,updated_at=clock_timestamp()`,
        [
          ctx.orgId,
          team,
          event,
          unit,
          leader,
          coach,
          assistant,
          liaison,
          phone,
          ctx.user.id,
          leaderPhone,
          colors,
          deadline ?? limit,
          Object.hasOwn(input, 'leaderPhone'),
          Object.hasOwn(input, 'jerseyColors'),
          Object.hasOwn(input, 'deadline'),
        ],
      );
      return { status: 'DRAFT' };
    });
  }

  async submitSheet(cookie: string | undefined, org: string, teamId: string, eventId: string) {
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      if (!(await this.manages(client, ctx, team))) throw notFound();
      const sheet = await client.query<{ status: string; unit_name: string }>(
        'SELECT status,unit_name FROM roster_sheets WHERE org_id=$1 AND team_id=$2 AND event_id=$3 FOR UPDATE',
        [ctx.orgId, team, event],
      );
      if (!sheet.rows[0] || sheet.rows[0].unit_name === '待填写')
        throw rule('SHEET_INCOMPLETE', '请先填写领队、教练和联络人');
      if (sheet.rows[0].status === 'LOCKED') throw conflict('ROSTER_LOCKED', '名单已锁定');
      if (sheet.rows[0].status === 'SUBMITTED') throw conflict('ROSTER_LOCKED', '名单已提交');
      await checkComplete(client, [ctx.orgId, team, event]);
      await client.query(
        "UPDATE roster_sheets SET status='SUBMITTED',submitted_by=$4,version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND team_id=$2 AND event_id=$3",
        [ctx.orgId, team, event, ctx.user.id],
      );
      return { status: 'SUBMITTED' };
    });
  }

  async returnSheet(
    cookie: string | undefined,
    org: string,
    teamId: string,
    eventId: string,
    body: unknown,
  ) {
    const reason = words(objectInput(body, ['reason']).reason, 2, 200);
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      if (!ctx.admin) throw forbidden();
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      const sheet = await client.query<{ submitted_by: string | null; status: string }>(
        'SELECT submitted_by,status FROM roster_sheets WHERE org_id=$1 AND team_id=$2 AND event_id=$3 FOR UPDATE',
        [ctx.orgId, team, event],
      );
      if (!sheet.rows[0] || sheet.rows[0].status === 'LOCKED') throw notFound();
      if (sheet.rows[0].submitted_by === ctx.user.id) throw forbidden();
      // Header corrections after cutoff must not require players to submit again.
      const window = await readRosterWindow(client, [ctx.orgId, team, event]);
      if (!rosterClosed(window)) {
        await client.query(
          "UPDATE roster_entries SET status='RETURNED',version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND status='SUBMITTED'",
          [ctx.orgId, team, event],
        );
      }
      await client.query(
        "UPDATE roster_sheets SET status='RETURNED',version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND team_id=$2 AND event_id=$3",
        [ctx.orgId, team, event],
      );
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.return', 'roster_sheet', event, {
        reason,
      });
      return { status: 'RETURNED' };
    });
  }

  async lock(cookie: string | undefined, org: string, teamId: string, eventId: string) {
    return this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      if (!ctx.admin) throw forbidden();
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      const sheet = await client.query<{ submitted_by: string | null; status: string }>(
        'SELECT submitted_by,status FROM roster_sheets WHERE org_id=$1 AND team_id=$2 AND event_id=$3 FOR UPDATE',
        [ctx.orgId, team, event],
      );
      const current = sheet.rows[0];
      if (!current || current.status !== 'SUBMITTED') throw notFound();
      if (current.submitted_by === ctx.user.id) throw forbidden();
      const deadline = await checkComplete(client, [ctx.orgId, team, event]);
      await this.lockForeignSeats(client, ctx.orgId, event, team);
      const entries = await client.query(
        "SELECT id,kind,kind_confirmed,status,player_name,jersey_number,position,height_cm,weight_kg,album_consent FROM roster_entries WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND status='SUBMITTED' FOR UPDATE",
        [ctx.orgId, team, event],
      );
      if (!entries.rowCount) throw rule('ROSTER_EMPTY', '没有可锁定的已提交名单');
      const limit = await this.foreignLimit(client, ctx.orgId, event);
      guardForeign(
        foreignCount(
          entries.rows.map((row) => ({
            kind: row.kind,
            kindConfirmed: row.kind_confirmed,
            status: row.status,
          })),
        ),
        limit,
      );
      for (const row of entries.rows) {
        if (!row.kind_confirmed) throw rule('KIND_UNCONFIRMED', '外援或普通球员尚未由领队核定');
        await client.query(
          "UPDATE roster_entries SET status='LOCKED',locked_snapshot=$2::jsonb,version=version+1,updated_at=clock_timestamp() WHERE id=$1",
          [
            row.id,
            JSON.stringify({
              name: row.player_name,
              jersey: row.jersey_number,
              kind: row.kind_confirmed,
            }),
          ],
        );
      }
      await client.query(
        `UPDATE roster_sheets s SET status='LOCKED',locked_by=$4,locked_at=clock_timestamp(),version=s.version+1,updated_at=clock_timestamp(),
        word_leader_ids=CASE WHEN s.leader_phone IS NOT NULL THEN
          ARRAY(SELECT g.user_id FROM team_access_grants g WHERE g.org_id=s.org_id AND g.team_id=s.team_id AND g.status='ACTIVE') END,
        deadline=$5::date,word_event_name=ev.name,word_season=CASE WHEN EXTRACT(year FROM ev.start_date)=EXTRACT(year FROM ev.end_date)
          THEN to_char(ev.start_date,'YYYY年') ELSE to_char(ev.start_date,'YYYY')||'—'||to_char(ev.end_date,'YYYY年') END
        FROM events ev WHERE s.org_id=$1 AND s.team_id=$2 AND s.event_id=$3 AND ev.org_id=s.org_id AND ev.id=s.event_id`,
        [ctx.orgId, team, event, ctx.user.id, deadline],
      );
      await client.query(
        'UPDATE roster_export_tokens SET revoked_at=clock_timestamp() WHERE revoked_at IS NULL AND export_id IN (SELECT id FROM roster_exports WHERE org_id=$1 AND team_id=$2 AND event_id=$3)',
        [ctx.orgId, team, event],
      );
      await this.audit(client, ctx.user.id, ctx.orgId, 'roster.lock', 'roster_sheet', event, {
        team,
      });
      return { status: 'LOCKED', players: entries.rowCount };
    });
  }

  async exportAlbum(cookie: string | undefined, org: string, teamId: string, eventId: string) {
    const loaded = await this.transaction(async (client) => {
      const ctx = await this.org(client, cookie, org);
      const team = resourceId(teamId);
      const event = resourceId(eventId);
      if (!ctx.admin && !(await this.seasonManager(client, ctx, team, event))) throw notFound();
      const sheet = await client.query<{
        status: string;
        unit_name: string;
        leader_name: string;
        coach_name: string;
        assistant_name: string | null;
        liaison_name: string;
      }>(
        'SELECT status,unit_name,leader_name,coach_name,assistant_name,liaison_name FROM roster_sheets WHERE org_id=$1 AND team_id=$2 AND event_id=$3',
        [ctx.orgId, team, event],
      );
      if (sheet.rows[0]?.status !== 'LOCKED')
        throw conflict('ROSTER_UNLOCKED', '名单锁定后才能导出名册');
      const eventName = await client.query<{ name: string }>(
        'SELECT name FROM events WHERE org_id=$1 AND id=$2',
        [ctx.orgId, event],
      );
      const entries = await client.query<{
        id: string;
        player_name: string;
        jersey_number: string;
        position: string;
        height_cm: number | null;
        weight_kg: number | null;
        kind_confirmed: RosterKind | null;
        kind: RosterKind;
        album_consent: boolean;
        bytes: Buffer | null;
      }>(
        `SELECT e.id,e.player_name,e.jersey_number,e.position,e.height_cm,e.weight_kg,e.kind_confirmed,e.kind,e.album_consent,a.bytes
         FROM roster_entries e LEFT JOIN roster_avatars a ON a.entry_id=e.id
         WHERE e.org_id=$1 AND e.team_id=$2 AND e.event_id=$3 AND e.status='LOCKED'
         ORDER BY e.jersey_number,e.id`,
        [ctx.orgId, team, event],
      );
      return {
        ctx,
        team,
        event,
        sheet: sheet.rows[0]!,
        eventName: eventName.rows[0]?.name || '赛事',
        entries: entries.rows,
      };
    });
    const players: AlbumPlayer[] = loaded.entries.map((entry) => ({
      name: entry.player_name,
      jersey: entry.jersey_number,
      position: entry.position,
      heightCm: entry.height_cm,
      weightKg: entry.weight_kg,
      foreign:
        effectiveKind({ kind: entry.kind, kindConfirmed: entry.kind_confirmed }) === 'FOREIGN',
      avatarJpeg: entry.album_consent ? entry.bytes : null,
    }));
    const jerseyKey = (value: string) => (/^\d+$/.test(value) ? value.padStart(4, '0') : value);
    players.sort(
      (left, right) =>
        jerseyKey(left.jersey).localeCompare(jerseyKey(right.jersey)) ||
        left.name.localeCompare(right.name, 'zh'),
    );
    const foreignPlayers = players.filter((player) => player.foreign).length;
    const rendered = await renderAlbum(players, {
      title: loaded.eventName,
      group: '参赛名单',
      unit: loaded.sheet.unit_name,
      leader: loaded.sheet.leader_name,
      coach: loaded.sheet.coach_name,
      assistant: loaded.sheet.assistant_name,
      liaison: loaded.sheet.liaison_name,
      foreignCount: foreignPlayers,
    });
    const token = randomBytes(32).toString('base64url');
    const png = packAlbum(rendered.pngs);
    return this.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `roster-export:${loaded.ctx.orgId}:${loaded.team}:${loaded.event}`,
      ]);
      const locked = await client.query<{ status: string }>(
        'SELECT status FROM roster_sheets WHERE org_id=$1 AND team_id=$2 AND event_id=$3 FOR UPDATE',
        [loaded.ctx.orgId, loaded.team, loaded.event],
      );
      if (locked.rows[0]?.status !== 'LOCKED')
        throw conflict('ROSTER_UNLOCKED', '名单锁定后才能导出名册');
      const version = await client.query<{ n: number }>(
        'SELECT coalesce(max(version),0)::int AS n FROM roster_exports WHERE org_id=$1 AND team_id=$2 AND event_id=$3',
        [loaded.ctx.orgId, loaded.team, loaded.event],
      );
      const id = randomUUID();
      const next = version.rows[0]!.n + 1;
      await client.query(
        'UPDATE roster_exports SET revoked_at=clock_timestamp() WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND revoked_at IS NULL',
        [loaded.ctx.orgId, loaded.team, loaded.event],
      );
      await client.query(
        'UPDATE roster_export_tokens SET revoked_at=clock_timestamp() WHERE revoked_at IS NULL AND export_id IN (SELECT id FROM roster_exports WHERE org_id=$1 AND team_id=$2 AND event_id=$3)',
        [loaded.ctx.orgId, loaded.team, loaded.event],
      );
      await client.query(
        'INSERT INTO roster_exports(id,org_id,team_id,event_id,version,page_count,png,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
        [
          id,
          loaded.ctx.orgId,
          loaded.team,
          loaded.event,
          next,
          albumPages(players).length,
          png,
          loaded.ctx.user.id,
        ],
      );
      await client.query(
        "INSERT INTO roster_export_tokens(id,export_id,token_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '10 minutes')",
        [randomUUID(), id, hashToken(token)],
      );
      return { token, pageCount: albumPages(players).length, version: next };
    });
  }

  async download(cookie: string | undefined, body: unknown) {
    const input = objectInput(body, ['token', 'page']);
    const token = words(input.token, 8, 80);
    const page = input.page === undefined ? 0 : input.page;
    if (!Number.isInteger(page) || (page as number) < 0) throw rule('PAGE_INVALID', '页码无效');
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      const row = await client.query<{
        png: Buffer;
        org_id: string;
        team_id: string;
        event_id: string;
        revoked_at: Date | null;
        token_revoked: Date | null;
        expires_at: Date;
        export_revoked: Date | null;
      }>(
        `SELECT x.png,x.org_id,x.team_id,x.event_id,x.revoked_at AS export_revoked,t.revoked_at AS token_revoked,t.expires_at
         FROM roster_export_tokens t JOIN roster_exports x ON x.id=t.export_id
         WHERE t.token_hash=$1`,
        [hashToken(token)],
      );
      const found = row.rows[0];
      if (
        !found ||
        found.token_revoked ||
        found.export_revoked ||
        found.expires_at.getTime() <= Date.now()
      )
        throw notFound();
      const ctx = await this.org(client, cookie, found.org_id);
      if (ctx.user.id !== actor.user.id) throw notFound();
      if (!ctx.admin && !(await this.seasonManager(client, ctx, found.team_id, found.event_id)))
        throw notFound();
      const pages = unpackAlbum(found.png);
      const selected = pages[page as number];
      if (!selected) throw notFound();
      return {
        page: page as number,
        pageCount: pages.length,
        pngBase64: Buffer.from(selected).toString('base64'),
      };
    });
  }

  private async editableAvatar(client: PoolClient, cookie: string | undefined, entryId: string) {
    const actor = await this.lockActor(client, cookie);
    const entry = await this.ownEntry(client, actor.user.id, entryId);
    if (!entry.album_consent) throw rule('AVATAR_CONSENT', '请先同意将头像用于本届相册');
    if (!['DRAFT', 'RETURNED'].includes(entry.status))
      throw conflict('ROSTER_LOCKED', '当前状态不能修改头像');
    return entry;
  }

  private async assertLegacyEntry(client: PoolClient, id: string) {
    if ((await client.query('SELECT 1 FROM roster_entry_details WHERE entry_id=$1', [id])).rowCount)
      throw conflict('PERSONAL_CONFIRMATION_REQUIRED', '请在本届报名页重新确认资料和照片');
  }

  private async ownEntry(client: PoolClient, userId: string, entryId: string) {
    const scope = (
      await client.query(
        'SELECT org_id,team_id,event_id FROM roster_entries WHERE id=$1 AND user_id=$2',
        [resourceId(entryId), userId],
      )
    ).rows[0];
    if (!scope) throw notFound();
    await editablePlayerSheet(client, [scope.org_id, scope.team_id, scope.event_id], true);
    const found = await client.query<{
      id: string;
      org_id: string;
      team_id: string;
      event_id: string;
      status: string;
      player_name: string;
      kind: RosterKind;
      album_consent: boolean;
    }>(
      'SELECT id,org_id,team_id,event_id,status,player_name,kind,album_consent FROM roster_entries WHERE id=$1 AND user_id=$2 AND withdrawn_at IS NULL FOR UPDATE',
      [resourceId(entryId), userId],
    );
    if (!found.rows[0]) throw notFound();
    await this.assertLegacyEntry(client, found.rows[0].id);
    return found.rows[0];
  }

  private async lockForeignSeats(
    client: PoolClient,
    orgId: string,
    eventId: string,
    teamId: string,
  ) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `roster-foreign:${orgId}:${eventId}:${teamId}`,
    ]);
  }

  private async rejectCrossTeam(
    client: PoolClient,
    orgId: string,
    eventId: string,
    teamId: string,
    userId: string,
  ) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `roster-season-user:${orgId}:${eventId}:${userId}`,
    ]);
    const cross = await client.query(
      `SELECT 1 FROM roster_applications
       WHERE org_id=$1 AND event_id=$2 AND team_id<>$3 AND applicant_id=$4 AND status IN ('PENDING','APPROVED')
       UNION ALL
       SELECT 1 FROM roster_entries
       WHERE org_id=$1 AND event_id=$2 AND team_id<>$3 AND user_id=$4 AND status<>'RETURNED'`,
      [orgId, eventId, teamId, userId],
    );
    if (cross.rowCount) throw conflict('ROSTER_CROSS_TEAM', '同一届已有其他球队的报名或名册');
  }

  private async foreignLimit(client: PoolClient, orgId: string, eventId: string) {
    const ruleRow = await client.query<{ max_foreign_players: number }>(
      'SELECT max_foreign_players FROM event_roster_rules WHERE org_id=$1 AND event_id=$2',
      [orgId, eventId],
    );
    return ruleRow.rows[0]?.max_foreign_players ?? null;
  }
}

function words(value: unknown, minimum: number, maximum: number) {
  return text(value, 'value', minimum, maximum);
}

function localPolicy(value: unknown) {
  if (value === null) return null;
  if (value === 'NOT_REQUIRED' || value === 'REQUIRED') return value;
  throw rule('LOCAL_POLICY_INVALID', '本土资格规则无效');
}

function guardForeign(count: number, limit: number | null) {
  try {
    assertForeignLimit(count, limit);
  } catch (error) {
    const coded = error as { code?: string; message: string };
    throw rule(coded.code || 'FOREIGN_LIMIT', coded.message);
  }
}

function optionalInt(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max)
    throw rule('MEASURE_INVALID', '身高或体重超出可填写范围');
  return value as number;
}
