import type { PoolClient } from 'pg';
import sharp from 'sharp';
import {
  assertRosterOpen,
  readRosterWindow,
  rosterDeadline,
  rosterDeadlineLimit,
} from './roster-deadline.js';
import { ApiError, notFound } from './errors.js';
import { maskParticipantIdentity } from './participant-materials-domain.js';
import {
  checkRosterJersey,
  openRosterDetails,
  type RosterBinding,
} from './roster-personal-domain.js';
import { renderRosterWords, type RosterWordPlayer } from './roster-word.js';
import type { RosterKind } from './roster-domain.js';

export type TeamEvent = [orgId: string, teamId: string, eventId: string];

const incomplete = (message: string) => new ApiError(422, 'ROSTER_INCOMPLETE', message);
const sameSheet = 'org_id=$1 AND team_id=$2 AND event_id=$3';

export async function editableSheet(c: PoolClient, ids: TeamEvent) {
  const result = await c.query<{ status: string }>(
    `SELECT status FROM roster_sheets WHERE ${sameSheet} FOR UPDATE`,
    ids,
  );
  const status = result.rows[0]?.status;
  if (status === 'SUBMITTED' || status === 'LOCKED')
    throw new ApiError(409, 'ROSTER_LOCKED', '球队名单已提交或锁定，请先由主办方退回');
}

// This cutoff applies to player intake only. Keep review, lock and export
// available to managers once submissions have closed.
export async function editablePlayerSheet(c: PoolClient, ids: TeamEvent, legacyEntry = false) {
  await editableSheet(c, ids);
  const window = await readRosterWindow(c, ids);
  assertRosterOpen(window);
  if (legacyEntry && rosterDeadlineLimit(window))
    throw new ApiError(409, 'ROSTER_PERSONAL_REQUIRED', '本届须填写完整报名资料并确认近期一寸照片');
}

export async function previousPlayers(c: PoolClient, ids: TeamEvent) {
  // The source is never a global profile. Expose only prior application display names,
  // not an account key, registered name, picture or jersey. Ignore players who reapplied.
  const results = await c.query<{ entryId: string; displayName: string; selected: boolean }>(
    `
 WITH last_season AS (
   SELECT s.event_id FROM roster_sheets s
   JOIN events past ON past.org_id=s.org_id AND past.id=s.event_id
   JOIN events current_event ON current_event.org_id=s.org_id AND current_event.id=$3
   WHERE s.org_id=$1 AND s.team_id=$2 AND s.event_id<>$3 AND s.status='LOCKED'
     AND past.start_date<=current_event.start_date
   ORDER BY past.start_date DESC,s.locked_at DESC,s.event_id LIMIT 1
 )
 SELECT e.id AS "entryId",a.display_name AS "displayName",COALESCE(e.id=ANY(s.candidate_entry_ids),false) AS selected
 FROM roster_entries e JOIN last_season l ON l.event_id=e.event_id
 JOIN roster_applications a ON a.id=e.application_id AND a.applicant_id=e.user_id
 LEFT JOIN roster_sheets s ON s.org_id=e.org_id AND s.team_id=e.team_id AND s.event_id=$3
 WHERE e.org_id=$1 AND e.team_id=$2 AND e.status='LOCKED'
   AND NOT EXISTS (SELECT 1 FROM roster_applications ours WHERE ours.org_id=$1 AND ours.team_id=$2
     AND ours.event_id=$3 AND ours.applicant_id=e.user_id AND ours.status IN ('PENDING','APPROVED'))
 ORDER BY e.jersey_number::int,e.id LIMIT 60`,
    ids,
  );
  return results.rows;
}

interface Member extends RosterBinding {
  player_name: string;
  jersey_number: string;
  position: string;
  height_cm: number | null;
  weight_kg: number | null;
  kind: RosterKind;
  kind_confirmed: RosterKind | null;
  status: string;
  album_consent: boolean;
  bytes: Buffer | null;
  payload_ciphertext: string | null;
}

export async function readMembers(c: PoolClient, ids: TeamEvent) {
  return (
    await c.query<Member>(
      `SELECT e.id,e.org_id,e.team_id,e.event_id,e.user_id,e.application_id,
 e.player_name,e.jersey_number,e.position,e.height_cm,e.weight_kg,e.kind,e.kind_confirmed,e.status,e.album_consent,
 a.bytes,d.payload_ciphertext FROM roster_entries e
 LEFT JOIN roster_entry_details d ON d.entry_id=e.id
 LEFT JOIN roster_avatars a ON a.entry_id=e.id AND e.album_consent AND d.entry_id IS NOT NULL AND e.status IN ('SUBMITTED','LOCKED')
 WHERE e.org_id=$1 AND e.team_id=$2 AND e.event_id=$3 AND e.withdrawn_at IS NULL ORDER BY e.jersey_number::int,e.jersey_number,e.id`,
      ids,
    )
  ).rows;
}

export async function previewMember(row: Member, key: string | undefined) {
  const { org_id, team_id, event_id, payload_ciphertext, bytes, ...basic } = row;
  const details =
    payload_ciphertext && (row.status === 'SUBMITTED' || row.status === 'LOCKED')
      ? openRosterDetails(key, { ...row, payload_ciphertext })
      : null;
  const marker =
    details && (row.kind_confirmed ?? row.kind) === 'FOREIGN'
      ? details.hometownScope === 'MAOMING'
        ? '*'
        : '#'
      : '';
  const thumbnail = bytes
    ? (await sharp(bytes).resize(132, 176).jpeg({ quality: 75 }).toBuffer()).toString('base64')
    : '';
  return {
    ...basic,
    has_details: Boolean(payload_ciphertext),
    has_photo: !!bytes,
    thumbnail,
    marker,
    age: details?.age ?? null,
    identity_masked: details ? maskParticipantIdentity(details.identityNumber) : '',
  };
}

export async function checkComplete(c: PoolClient, ids: TeamEvent) {
  const window = await readRosterWindow(c, ids);
  const header = (
    await c.query(
      `SELECT leader_phone,liaison_phone,jersey_colors FROM roster_sheets WHERE ${sameSheet}`,
      ids,
    )
  ).rows[0];
  const people = (
    await c.query(
      `SELECT a.status AS applicant,e.status,e.kind_confirmed,e.jersey_number,e.album_consent,
    e.height_cm,e.weight_kg,d.entry_id IS NOT NULL AS personal,v.entry_id IS NOT NULL AS photo
    FROM roster_applications a LEFT JOIN roster_entries e ON e.application_id=a.id
    LEFT JOIN roster_entry_details d ON d.entry_id=e.id LEFT JOIN roster_avatars v ON v.entry_id=e.id
    WHERE a.org_id=$1 AND a.team_id=$2 AND a.event_id=$3 AND a.status IN ('PENDING','APPROVED')`,
      ids,
    )
  ).rows;
  if ((await previousPlayers(c, ids)).some((p) => p.selected))
    throw incomplete('还有上届候选人未申请，请提醒或取消勾选');
  // Existing PNG-only registrations stay valid. Do not allow downgrading a team
  // with personal submissions, or sealing a mixed or incomplete Word roster.
  if (
    !rosterDeadlineLimit(window) &&
    !header?.leader_phone &&
    !header?.jersey_colors &&
    !people.some((p) => p.personal)
  )
    return window.deadline;
  if (!header?.leader_phone || !header.liaison_phone || !header.jersey_colors)
    throw incomplete('请补齐两位联系人的电话和两套球衣颜色');
  if (!people.length) throw incomplete('请先收齐本届报名资料');
  for (const p of people) {
    if (p.applicant !== 'APPROVED' || p.status !== 'SUBMITTED')
      throw incomplete('仍有申请待审核或球员尚未确认');
    if (!p.personal || !p.album_consent || !p.photo || !p.height_cm || !p.weight_kg)
      throw incomplete('请退回未补齐资料的球员，重新确认本届报名及近期照片');
    if (!p.kind_confirmed) throw incomplete('请先核定所有球员的本土或外聘类别');
    checkRosterJersey(p.jersey_number, p.kind_confirmed);
  }
  return rosterDeadline(window);
}

export type WordFormat = 'registration' | 'album' | 'bundle';
export async function lockedDocuments(
  c: PoolClient,
  ids: TeamEvent,
  key: string | undefined,
  format: WordFormat,
) {
  const sheet = (
    await c.query(
      `SELECT status,unit_name,leader_name,coach_name,assistant_name,liaison_name,
  leader_phone,liaison_phone,jersey_colors,word_event_name,word_season,to_char(deadline,'FMMM月FMDD日') AS deadline
  FROM roster_sheets WHERE ${sameSheet} FOR SHARE`,
      ids,
    )
  ).rows[0];
  if (sheet?.status !== 'LOCKED')
    throw new ApiError(409, 'ROSTER_UNLOCKED', '主办方锁定名单后才能下载');
  if (!sheet.word_event_name || !sheet.leader_phone || !sheet.liaison_phone || !sheet.jersey_colors)
    throw incomplete('普通名册缺少制表资料，请使用原高清相册');
  const rows = await readMembers(c, ids);
  if (!rows.length) throw notFound();
  const players: RosterWordPlayer[] = rows.map((row) => {
    const { payload_ciphertext } = row;
    if (
      row.status !== 'LOCKED' ||
      !row.kind_confirmed ||
      !row.height_cm ||
      !row.weight_kg ||
      !row.album_consent ||
      !row.bytes ||
      !payload_ciphertext
    )
      throw incomplete('部分球员未确认资料或照片，无法生成两表');
    checkRosterJersey(row.jersey_number, row.kind_confirmed);
    const d = openRosterDetails(key, { ...row, payload_ciphertext });
    return {
      name: row.player_name,
      identityNumber: d.identityNumber,
      age: d.age,
      household: d.registeredPlace,
      ancestry: d.ancestralPlace,
      workplace: d.workplace,
      jersey: row.jersey_number,
      position: row.position,
      heightCm: row.height_cm,
      weightKg: row.weight_kg,
      foreign: row.kind_confirmed === 'FOREIGN',
      maoming: d.hometownScope === 'MAOMING',
      remark: d.remarks,
      avatarJpeg: row.bytes,
    };
  });
  const words = renderRosterWords({
    title: sheet.word_event_name,
    season: sheet.word_season,
    unit: sheet.unit_name,
    leader: sheet.leader_name,
    leaderPhone: sheet.leader_phone,
    coach: sheet.coach_name,
    assistant: sheet.assistant_name,
    liaison: sheet.liaison_name,
    liaisonPhone: sheet.liaison_phone,
    jerseyColors: sheet.jersey_colors,
    deadline: sheet.deadline ?? undefined,
    players,
  });
  const fileName = {
    bundle: '球队报名材料.zip',
    registration: '球队报名表.docx',
    album: '运动员相册.docx',
  }[format];
  return { fileName, base64: words[format].toString('base64') };
}
