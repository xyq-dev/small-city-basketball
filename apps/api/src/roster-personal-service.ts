import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { ApiError, notFound } from './errors.js';
import { ApplicationService } from './service.js';
import { sealClubDisplays, type ClubAdmission } from './roster-club-display.js';
import { invalid, objectInput, resourceId } from './validation.js';
import {
  assertForeignLimit,
  foreignCount,
  RosterRuleError,
  type RosterKind,
} from './roster-domain.js';
import {
  openRosterDetails,
  openRosterProfile,
  sealRosterDetails,
  sealRosterProfile,
  cropRosterPortrait,
  rosterAge,
  rosterVersion,
  validateCardCommand,
  validatePersonalCommand,
  type RosterBinding,
  type RosterPersonalData,
} from './roster-personal-domain.js';
import {
  participantIdentityNumber,
  participantKey,
  participantKeyId,
  maskParticipantIdentity,
} from './participant-materials-domain.js';
import { assertParticipantKeyConsistency } from './participant-materials-eligibility.js';
import {
  assertRosterOpen,
  rosterClosed,
  rosterDeadline,
  rosterDeadlineLimit,
} from './roster-deadline.js';
import { knownYouthAccount } from './youth-guardians-publication.js';

type State = 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'LOCKED';
interface Application {
  org_id: string;
  team_id: string;
  event_id: string;
  application_id: string;
  user_id: string;
  display_name: string;
  team_name: string;
  event_name: string;
  start_date: string;
  deadline: string | null;
  today: string;
  event_status: string;
  youth: boolean;
  sheet_status: State;
}
interface Entry extends RosterBinding {
  status: State;
  version: number;
  player_name: string;
  position: string;
  jersey_number: string;
  kind: RosterKind;
  kind_confirmed: RosterKind | null;
  height_cm: number | null;
  weight_kg: number | null;
  payload_ciphertext: string | null;
  bytes: Buffer | null;
}
interface Profile {
  version: number;
  payload_ciphertext: string | null;
}
const stale = () =>
  new ApiError(409, 'VERSION_CONFLICT', '个人资料或参赛信息已变更，请重新打开后核对');
const closed = () => new ApiError(409, 'ROSTER_LOCKED', '本届资料已提交或报名已结束，暂不能修改');
const missingPhoto = () => new ApiError(422, 'AVATAR_REQUIRED', '请先选择近期证件照');
const duplicateJersey = () =>
  new ApiError(409, 'JERSEY_TAKEN', '球衣号码已被本队使用，请换一个号码');

function contextRow(a: Application, entryId: string): RosterBinding {
  return {
    id: entryId,
    org_id: a.org_id,
    event_id: a.event_id,
    user_id: a.user_id,
    team_id: a.team_id,
    application_id: a.application_id,
  };
}

async function personalLock(c: PoolClient, userId: string) {
  // Serializes the first profile creation (no row lock yet), replacement and erasure.
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    `roster-profile:${userId}`,
  ]);
}

async function personalStatus(c: PoolClient, userId: string) {
  const row = (
    await c.query<{ version: number; saved: boolean }>(
      'SELECT version,payload_ciphertext IS NOT NULL AS saved FROM roster_personal_profiles WHERE user_id=$1',
      [userId],
    )
  ).rows[0];
  return { hasProfile: row?.saved === true, profileVersion: row?.version ?? 0 };
}

interface Membership {
  id: string;
  name: string;
  membershipId: string;
  official_org_id: string | null;
  official_team_id: string | null;
}

async function memberships(c: PoolClient, user: string) {
  return (
    await c.query<Membership>(
      `SELECT c.id,c.name,g.org_id AS official_org_id,g.team_id AS official_team_id,
      CASE WHEN c.owner_id=$1 THEN c.id ELSE a.id END AS "membershipId"
     FROM clubs c JOIN users u ON u.id=c.owner_id AND u.status='ACTIVE'
     LEFT JOIN team_access_grants g ON g.org_id=c.official_org_id AND g.team_id=c.official_team_id
       AND g.user_id=c.owner_id AND g.status='ACTIVE'
     LEFT JOIN club_applications a ON a.club_id=c.id AND a.user_id=$1 AND a.status='APPROVED'
     WHERE c.owner_id=$1 OR a.id IS NOT NULL ORDER BY c.name,c.id`,
      [user],
    )
  ).rows;
}

// Match the specific admission, never a club name, another team or a previous admission.
function choiceFor(person: RosterPersonalData | null, club: Membership) {
  return person?.clubChoices?.find(
    (x) => x.clubId === club.id && x.membershipId === club.membershipId,
  );
}

function sharesWith(person: RosterPersonalData | null, club: Membership) {
  return !!person?.teamShares?.some(
    (s) => s.clubId === club.id && s.membershipId === club.membershipId,
  );
}

// A photo/name change must never silently publish its replacement in another club.
// Only a deliberate choice for a current admission can add a new recipient.
function teamShares(
  person: RosterPersonalData | null,
  active: Membership[],
  next: Pick<RosterPersonalData, 'playerName' | 'imageBase64'>,
  selected?: ClubAdmission,
  visible?: boolean,
) {
  const unchanged =
    person?.playerName === next.playerName && person.imageBase64 === next.imageBase64;
  return active
    .filter((club) => {
      if (
        visible !== undefined &&
        selected?.clubId === club.id &&
        selected.membershipId === club.membershipId
      )
        return visible;
      return unchanged && sharesWith(person, club);
    })
    .map((club) => ({ clubId: club.id, membershipId: club.membershipId }));
}

async function profileRecord(c: PoolClient, user: string) {
  return (
    await c.query<Profile>(
      'SELECT version,payload_ciphertext FROM roster_personal_profiles WHERE user_id=$1',
      [user],
    )
  ).rows[0];
}

async function personalCard(c: PoolClient, user: string, key: string | undefined) {
  const record = await profileRecord(c, user);
  return {
    profileVersion: record?.version ?? 0,
    person: record?.payload_ciphertext
      ? openRosterProfile(key, user, record.version, record.payload_ciphertext)
      : null,
  };
}

async function cardDate(c: PoolClient, user: string) {
  if (await knownYouthAccount(c, user))
    throw new ApiError(403, 'ROSTER_GUARDIAN_REQUIRED', '请通过赛事监护人授权流程办理');
  return (
    await c.query<{ today: string }>(
      "SELECT (clock_timestamp() AT TIME ZONE 'Asia/Shanghai')::date::text AS today",
    )
  ).rows[0]!.today;
}

async function application(c: PoolClient, userId: string, applicationId: string, write: boolean) {
  const row = (
    await c.query<Application>(
      `SELECT a.id AS application_id,a.applicant_id AS user_id,a.org_id,a.team_id,a.event_id,a.display_name,
       t.name AS team_name,e.name AS event_name,e.start_date::text,e.status AS event_status,
       (clock_timestamp() AT TIME ZONE 'Asia/Shanghai')::date::text AS today,
       COALESCE(y.enabled,false) AS youth, s.status AS sheet_status,s.deadline::text
     FROM roster_applications a
     JOIN organizations o ON o.id=a.org_id AND o.status='ACTIVE'
     JOIN teams t ON t.org_id=a.org_id AND t.id=a.team_id
     JOIN events e ON e.org_id=a.org_id AND e.id=a.event_id
     JOIN roster_sheets s ON s.org_id=a.org_id AND s.team_id=a.team_id AND s.event_id=a.event_id
     LEFT JOIN youth_event_policies y ON y.org_id=a.org_id AND y.event_id=a.event_id
     WHERE a.id=$1 AND a.applicant_id=$2 AND a.status='APPROVED'
     ${write ? 'FOR SHARE OF a,e FOR UPDATE OF s' : ''}`,
      [applicationId, userId],
    )
  ).rows[0];
  if (!row) throw notFound();
  // A season invite is not a guardian consent or an independent qualification decision.
  if (row.youth || (await knownYouthAccount(c, userId)))
    throw new ApiError(403, 'ROSTER_GUARDIAN_REQUIRED', '请通过赛事监护人授权流程办理');
  if (write) assertRosterOpen(row);
  if (write && !['DRAFT', 'RETURNED'].includes(row.sheet_status)) throw closed();
  return row;
}
async function ownEntry(c: PoolClient, a: Application, write: boolean) {
  const row = (
    await c.query<Entry>(
      `SELECT e.id,e.org_id,e.team_id,e.event_id,e.application_id,e.user_id,e.status,e.version,
       e.player_name,e.position,e.jersey_number,e.kind,e.kind_confirmed,e.height_cm,e.weight_kg,
       d.payload_ciphertext,v.bytes
     FROM roster_entries e
     LEFT JOIN roster_entry_details d ON d.entry_id=e.id
     LEFT JOIN roster_avatars v ON v.entry_id=e.id AND e.album_consent
     WHERE e.application_id=$1 AND e.user_id=$2 AND e.org_id=$3 AND e.team_id=$4 AND e.event_id=$5
     ${write ? 'FOR UPDATE OF e' : ''}`,
      [a.application_id, a.user_id, a.org_id, a.team_id, a.event_id],
    )
  ).rows[0];
  if (write) {
    if (row && !['DRAFT', 'RETURNED'].includes(row.status)) throw closed();
    if (
      !['DRAFT', 'REGISTRATION_OPEN'].includes(a.event_status) &&
      !(a.event_status === 'REGISTRATION_CLOSED' && row?.status === 'RETURNED')
    )
      throw closed();
  }
  return row;
}

async function existingData(
  c: PoolClient,
  a: Application,
  row: Entry | undefined,
  key: string | undefined,
) {
  // A previously confirmed event is always self-contained, even after updating or
  // forgetting the account profile. Do not attach a later profile to historical results.
  if (row?.payload_ciphertext) {
    const details = openRosterDetails(key, { ...row, payload_ciphertext: row.payload_ciphertext });
    return {
      ...(await personalStatus(c, a.user_id)),
      source: 'ENTRY' as const,
      identityNumber: details.identityNumber,
      registeredPlace: details.registeredPlace,
      ancestralPlace: details.ancestralPlace,
      workplace: details.workplace,
      hometownScope: details.hometownScope,
      remarks: details.remarks,
      age: details.age,
      imageBase64: row.bytes?.toString('base64') ?? '',
      personal: null,
    };
  }
  const profile = await profileRecord(c, a.user_id);
  const version = profile?.version ?? 0;
  const personal =
    profile?.payload_ciphertext && (!row || ['DRAFT', 'RETURNED'].includes(row.status))
      ? openRosterProfile(key, a.user_id, version, profile.payload_ciphertext)
      : null;
  return {
    hasProfile: Boolean(profile?.payload_ciphertext),
    profileVersion: version,
    source: personal ? ('PROFILE' as const) : row ? ('ENTRY' as const) : ('NEW' as const),
    identityNumber: personal?.identityNumber ?? '',
    registeredPlace: personal?.registeredPlace ?? '',
    ancestralPlace: personal?.ancestralPlace ?? '',
    workplace: personal?.workplace ?? '',
    hometownScope: personal?.hometownScope ?? '',
    remarks: '',
    age: personal ? rosterAge(personal.identityNumber, a.start_date, a.today) : null,
    imageBase64: row?.bytes?.toString('base64') ?? personal?.imageBase64 ?? '',
    personal,
  };
}

async function checkSeats(
  c: PoolClient,
  a: Application,
  entryId: string,
  kind: RosterKind,
  jersey: string,
) {
  const scope = [a.org_id, a.team_id, a.event_id, entryId];
  if (kind === 'FOREIGN') {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `roster-foreign:${a.org_id}:${a.event_id}:${a.team_id}`,
    ]);
  }
  const peers = (
    await c.query<{
      jersey_number: string;
      kind: RosterKind;
      kind_confirmed: RosterKind | null;
      status: State;
    }>(
      `SELECT jersey_number,kind,kind_confirmed,status FROM roster_entries
    WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND id<>$4 AND status<>'RETURNED'`,
      scope,
    )
  ).rows;
  if (peers.some((p) => p.jersey_number === jersey)) throw duplicateJersey();
  if (kind !== 'FOREIGN') return;
  const limit = (
    await c.query<{ max_foreign_players: number }>(
      'SELECT max_foreign_players FROM event_roster_rules WHERE org_id=$1 AND event_id=$2 FOR SHARE',
      [a.org_id, a.event_id],
    )
  ).rows[0];
  try {
    assertForeignLimit(
      foreignCount(
        peers
          .filter((p) => p.status !== 'DRAFT')
          .map((p) => ({ kind: p.kind, kindConfirmed: p.kind_confirmed, status: p.status })),
        kind,
      ),
      limit?.max_foreign_players ?? null,
    );
  } catch (error) {
    if (error instanceof RosterRuleError) throw new ApiError(422, error.code, error.message);
    throw error;
  }
}
// Supersede the legacy avatar for this admission, including a stale old-client
// command that was opened before the user made their new choice.
async function retireDisplayAvatar(c: PoolClient, user: string, admission: ClubAdmission) {
  if (admission.membershipId === admission.clubId) {
    await c.query(
      `UPDATE clubs SET avatar_profile_version=NULL,avatar_revision=avatar_revision+1
      WHERE id=$1 AND owner_id=$2`,
      [admission.clubId, user],
    );
  } else {
    await c.query(
      `UPDATE club_applications SET avatar_profile_version=NULL,avatar_revision=avatar_revision+1
      WHERE id=$1 AND user_id=$2 AND club_id=$3 AND status='APPROVED'`,
      [admission.membershipId, user, admission.clubId],
    );
  }
}

async function saveProfile(
  c: PoolClient,
  userId: string,
  prior: number,
  key: string | undefined,
  keyId: string,
  data: RosterPersonalData,
  displayOnly = false,
) {
  const displays = await sealClubDisplays(key, userId, prior + 1, data);
  const ciphertext = sealRosterProfile(key, userId, prior + 1, data);
  await c.query(
    `INSERT INTO roster_personal_profiles(user_id,version,key_id,payload_ciphertext,consent_at,club_displays)
    VALUES($1,$2,$3,$4,clock_timestamp(),$5)
    ON CONFLICT(user_id) DO UPDATE SET version=EXCLUDED.version,key_id=EXCLUDED.key_id,
    payload_ciphertext=EXCLUDED.payload_ciphertext,club_displays=EXCLUDED.club_displays,consent_at=CASE WHEN $6 THEN roster_personal_profiles.consent_at ELSE EXCLUDED.consent_at END,updated_at=clock_timestamp()`,
    [userId, prior + 1, keyId, ciphertext, displays, displayOnly],
  );
}

export class RosterPersonalService extends ApplicationService {
  async summary(cookie: string | undefined) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      return personalStatus(c, actor.user.id);
    });
  }

  async card(cookie: string | undefined) {
    return this.transaction(async (c) => {
      const user = (await this.lockActor(c, cookie)).user.id;
      const today = await cardDate(c, user);
      participantKey(this.options.participantDataKey);
      const { person, profileVersion } = await personalCard(
        c,
        user,
        this.options.participantDataKey,
      );
      const clubs = (await memberships(c, user)).map((club) => {
        const choice = choiceFor(person, club);
        return {
          id: club.id,
          name: club.name,
          membershipId: club.membershipId,
          showInTeam: sharesWith(person, club),
          kind: choice?.kind ?? null,
          jerseyNumber: choice?.jerseyNumber ?? '',
        };
      });
      return {
        clubs,
        profileVersion,
        hasProfile: !!person,
        ageAsOf: today,
        playerName: person?.playerName ?? '',
        identityMasked: person ? maskParticipantIdentity(person.identityNumber) : '',
        age: person ? rosterAge(person.identityNumber, today, today) : null,
        registeredPlace: person?.registeredPlace ?? '',
        ancestralPlace: person?.ancestralPlace ?? '',
        workplace: person?.workplace ?? '',
        hometownScope: person?.hometownScope ?? '',
        position: person?.position ?? '',
        heightCm: person?.heightCm ?? null,
        weightKg: person?.weightKg ?? null,
        imageBase64: person?.imageBase64 ?? '',
      };
    });
  }

  async saveCard(cookie: string | undefined, body: unknown) {
    const key = this.options.participantDataKey;
    const { user, input } = await this.transaction(async (c) => {
      const user = (await this.lockActor(c, cookie)).user.id;
      const input = validateCardCommand(body);
      participantKey(key);
      const today = await cardDate(c, user);
      if (input.identityNumber) rosterAge(input.identityNumber, today, today);
      return { user, input };
    });
    const uploaded = input.imageBase64 ? await cropRosterPortrait(input.imageBase64) : null;
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      if (actor.user.id !== user) throw stale();
      await personalLock(c, user);
      const { club, showInTeam, ...fields } = input;
      // Membership changes serialize on the club row. Recheck admission after taking that lock.
      if (club) await c.query('SELECT id FROM clubs WHERE id=$1 FOR UPDATE', [club.clubId]);
      const active = await memberships(c, user);
      if (club && !active.some((x) => x.id === club.clubId && x.membershipId === club.membershipId))
        throw new ApiError(409, 'CLUB_MEMBERSHIP_CHANGED', '球队成员身份已变化，请重新进入球队');
      const today = await cardDate(c, user);
      const { person, profileVersion } = await personalCard(c, user, key);
      if (profileVersion !== input.profileVersion) throw stale();
      const identityNumber = participantIdentityNumber(
        input.identityNumber || person?.identityNumber || '',
        today,
      );
      const age = rosterAge(identityNumber, today, today);
      const imageBase64 = uploaded?.toString('base64') || person?.imageBase64;
      if (!imageBase64) throw missingPhoto();
      const clubChoices = active.flatMap((x) => {
        const choice = x.id === club?.clubId ? club : choiceFor(person, x);
        return choice ? [choice] : [];
      });
      const keyId = participantKeyId(participantKey(key));
      await assertParticipantKeyConsistency(c, keyId, true);
      await saveProfile(c, user, profileVersion, key, keyId, {
        ...fields,
        identityNumber,
        imageBase64,
        clubChoices,
        teamShares: teamShares(
          person,
          active,
          { playerName: fields.playerName, imageBase64 },
          club,
          showInTeam,
        ),
      });
      if (club && showInTeam !== undefined) {
        await retireDisplayAvatar(c, user, club);
        await this.audit(
          c,
          user,
          null,
          showInTeam ? 'club.roster.share' : 'club.roster.hide',
          'club',
          club.clubId,
        );
      }
      await this.ensureFreshSession(c, actor);
      await this.audit(c, user, null, 'roster.profile.save', 'roster_personal_profile', user);
      return { profileSaved: true, profileVersion: profileVersion + 1, age };
    });
  }

  async teamDisplay(cookie: string | undefined, body: unknown) {
    const { clubId, membershipId, profileVersion, visible } = objectInput(body, [
      'clubId',
      'membershipId',
      'profileVersion',
      'visible',
    ]);
    if (
      typeof clubId !== 'string' ||
      typeof membershipId !== 'string' ||
      typeof visible !== 'boolean'
    )
      invalid('请重新进入球队成员页');
    const selected = { clubId: resourceId(clubId), membershipId: resourceId(membershipId) };
    const expected = rosterVersion(profileVersion);
    const key = this.options.participantDataKey;
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const user = actor.user.id;
      await personalLock(c, user);
      await c.query('SELECT id FROM clubs WHERE id=$1 FOR UPDATE', [selected.clubId]);
      const active = await memberships(c, user);
      const admission = active.find(
        (x) => x.id === selected.clubId && x.membershipId === selected.membershipId,
      );
      if (!admission) throw notFound();
      if (visible) await cardDate(c, user);
      const { person, profileVersion: current } = await personalCard(c, user, key);
      if (!person || current !== expected || sharesWith(person, admission) === visible)
        throw stale();
      const keyId = participantKeyId(participantKey(key));
      await assertParticipantKeyConsistency(c, keyId, true);
      await saveProfile(
        c,
        user,
        current,
        key,
        keyId,
        {
          ...person,
          teamShares: teamShares(person, active, person, selected, visible),
        },
        true,
      );
      await retireDisplayAvatar(c, user, selected);
      await this.ensureFreshSession(c, actor);
      await this.audit(
        c,
        user,
        null,
        visible ? 'club.roster.share' : 'club.roster.hide',
        'club',
        selected.clubId,
      );
      return { enabled: visible, profileVersion: current + 1 };
    });
  }

  async forget(cookie: string | undefined, body: unknown) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const version = rosterVersion(objectInput(body, ['profileVersion']).profileVersion);
      await personalLock(c, actor.user.id);
      const result = await c.query(
        `UPDATE roster_personal_profiles SET payload_ciphertext=NULL,club_displays=NULL,key_id=NULL,consent_at=NULL,
         version=version+1,updated_at=clock_timestamp()
         WHERE user_id=$1 AND version=$2 AND payload_ciphertext IS NOT NULL`,
        [actor.user.id, version],
      );
      if (!result.rowCount) throw stale();
      await this.audit(
        c,
        actor.user.id,
        null,
        'roster.profile.forget',
        'roster_personal_profile',
        actor.user.id,
      );
      return { forgotten: true };
    });
  }

  async read(cookie: string | undefined, id: string) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const a = await application(c, actor.user.id, resourceId(id), false);
      const key = this.options.participantDataKey;
      if (!key && rosterDeadlineLimit(a))
        throw new ApiError(
          503,
          'ROSTER_PERSONAL_REQUIRED',
          '本届需要完整资料，请联系管理员启用报名资料服务',
        );
      participantKey(key);
      const row = await ownEntry(c, a, false);
      const prior = await existingData(c, a, row, key);
      const { identityNumber, personal, ...safe } = prior;
      const linked =
        !row && personal?.clubChoices?.length
          ? (await memberships(c, a.user_id)).filter(
              (x) => x.official_org_id === a.org_id && x.official_team_id === a.team_id,
            )
          : [];
      const choice = linked.length === 1 ? choiceFor(personal, linked[0]!) : undefined;
      return {
        ...safe,
        applicationId: a.application_id,
        teamName: a.team_name,
        eventName: a.event_name,
        startDate: a.start_date,
        deadline: rosterDeadline(a),
        deadlinePassed: rosterClosed(a),
        ageAsOf: a.start_date,
        legacyAllowed: !rosterDeadlineLimit(a) && !row?.payload_ciphertext,
        entryId: row?.id ?? null,
        version: row?.version ?? 0,
        status: row?.status ?? 'DRAFT',
        playerName: row?.player_name ?? personal?.playerName ?? a.display_name,
        jerseyNumber: row?.jersey_number ?? choice?.jerseyNumber ?? '',
        position: row?.position ?? personal?.position ?? 'PG',
        kind: row?.kind_confirmed ?? row?.kind ?? choice?.kind ?? 'REGULAR',
        heightCm: row?.height_cm ?? personal?.heightCm ?? null,
        weightKg: row?.weight_kg ?? personal?.weightKg ?? null,
        identityMasked: maskParticipantIdentity(identityNumber) || '',
      };
    });
  }

  async submit(cookie: string | undefined, id: string, body: unknown) {
    const applicationId = resourceId(id);
    // Authorize before image decoding. Do not hold pool/row locks during a decoder call.
    const input = await this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const a = await application(c, actor.user.id, applicationId, false);
      assertRosterOpen(a);
      const form = validatePersonalCommand(body);
      participantKey(this.options.participantDataKey);
      if (form.identityNumber) rosterAge(form.identityNumber, a.start_date, a.today);
      return form;
    });
    const uploaded = input.imageBase64 ? await cropRosterPortrait(input.imageBase64) : null;
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const user = actor.user.id;
      await personalLock(c, user);
      const a = await application(c, user, applicationId, true);
      const entry = await ownEntry(c, a, true);
      const key = this.options.participantDataKey,
        keyId = participantKeyId(participantKey(key));
      const prior = await existingData(c, a, entry, key);
      if ((entry?.version ?? 0) !== input.version || prior.profileVersion !== input.profileVersion)
        throw stale();
      const identityNumber = participantIdentityNumber(
        input.identityNumber || prior.identityNumber,
        a.today,
      );
      const age = rosterAge(identityNumber, a.start_date, a.today);
      const jpeg = uploaded ?? Buffer.from(prior.imageBase64, 'base64');
      if (jpeg.length < 32) throw missingPhoto();
      const entryId = entry?.id ?? randomUUID();
      await checkSeats(c, a, entryId, input.kind, input.jerseyNumber);
      await assertParticipantKeyConsistency(c, keyId, true);
      // The image decoder and queue for the sheet may span midnight.
      const current = await c.query<{ today: string }>(
        "SELECT (clock_timestamp() AT TIME ZONE 'Asia/Shanghai')::date::text AS today",
      );
      assertRosterOpen({ ...a, today: current.rows[0]!.today });
      // Returned submissions can differ in identity or household. An earlier
      // decision must never qualify the replacement without a fresh review.
      if (entry)
        await c.query(
          `UPDATE roster_local_qualifications SET status='REVOKED',
         revoked_at=clock_timestamp(),revoked_by=$2,basis='球员重新提交本届资料，须重新核验'
         WHERE entry_id=$1 AND status='APPROVED'`,
          [entry.id, user],
        );
      const binding = contextRow(a, entryId);
      const sealed = sealRosterDetails(key, binding, { ...input, identityNumber, age });
      const personal = [
        input.playerName,
        input.jerseyNumber,
        input.position,
        input.heightCm,
        input.weightKg,
        input.kind,
      ];
      try {
        if (entry) {
          await c.query(
            `UPDATE roster_entries SET player_name=$2,jersey_number=$3,position=$4,height_cm=$5,weight_kg=$6,
             kind=$7,kind_confirmed=NULL,confirm_reason=NULL,album_consent=true,status='SUBMITTED',
             version=version+1,updated_at=clock_timestamp() WHERE id=$1`,
            [entryId, ...personal],
          );
        } else {
          await c.query(
            `INSERT INTO roster_entries(id,application_id,org_id,team_id,event_id,user_id,player_name,
             jersey_number,position,height_cm,weight_kg,kind,album_consent,status)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,'SUBMITTED')`,
            [entryId, applicationId, a.org_id, a.team_id, a.event_id, user, ...personal],
          );
        }
      } catch (error) {
        if ((error as { constraint?: string }).constraint === 'roster_entries_jersey')
          throw duplicateJersey();
        throw error;
      }
      await c.query(
        `INSERT INTO roster_avatars(entry_id,content_type,bytes) VALUES($1,'image/jpeg',$2)
         ON CONFLICT(entry_id) DO UPDATE SET bytes=EXCLUDED.bytes,updated_at=clock_timestamp()`,
        [entryId, jpeg],
      );
      await c.query(
        `INSERT INTO roster_entry_details(entry_id,key_id,payload_ciphertext,consent_at)
         VALUES($1,$2,$3,clock_timestamp())
         ON CONFLICT(entry_id) DO UPDATE SET key_id=EXCLUDED.key_id,payload_ciphertext=EXCLUDED.payload_ciphertext,
          consent_at=EXCLUDED.consent_at,updated_at=clock_timestamp()`,
        [entryId, keyId, sealed],
      );
      if (input.saveProfile) {
        const original = prior.personal ?? (await personalCard(c, user, key)).person;
        const imageBase64 = jpeg.toString('base64');
        await saveProfile(c, user, input.profileVersion, key, keyId, {
          ...input,
          clubChoices: original?.clubChoices,
          teamShares: original?.teamShares?.length
            ? teamShares(original, await memberships(c, user), {
                playerName: input.playerName,
                imageBase64,
              })
            : [],
          identityNumber,
          imageBase64,
        });
        await this.audit(c, user, null, 'roster.profile.save', 'roster_personal_profile', user);
      }
      await this.audit(c, user, a.org_id, 'roster.personal.submit', 'roster_entry', entryId, {
        registrationConsent: true,
        albumConsent: true,
      });
      return { id: entryId, status: 'SUBMITTED', profileSaved: input.saveProfile };
    });
  }
}
