import { createHash } from 'node:crypto';
import type { ClubAdmission } from './roster-club-display.js';
import { ApiError } from './errors.js';
import { invalid, objectInput, resourceId, text } from './validation.js';
import { ageOn, identityBirthDate } from './youth-guardians-domain.js';
import {
  decryptParticipantPayload,
  encryptParticipantPayload,
  participantKey,
  PARTICIPANT_MAX_PIXELS,
  type ParticipantPrivatePayload,
  type ParticipantResource,
  type StoredParticipantFile,
} from './participant-materials-domain.js';
import {
  jerseyNumber,
  rosterPosition,
  rosterKind,
  RosterRuleError,
  type RosterKind,
} from './roster-domain.js';

type Scope = 'MAOMING' | 'OTHER';
type Address = {
  registeredPlace: string;
  ancestralPlace: string;
  workplace: string;
  hometownScope: Scope;
};
export type RosterDetails = Address & { identityNumber: string; age: number; remarks: string };
export type ClubChoice = {
  clubId: string;
  membershipId: string;
  kind: RosterKind;
  jerseyNumber: string;
};
export type RosterPersonalData = Address & {
  identityNumber: string;
  playerName: string;
  position: string;
  heightCm: number;
  weightKg: number;
  imageBase64: string;
  clubChoices?: ClubChoice[];
  teamShares?: ClubAdmission[];
};
export interface RosterBinding {
  id: string;
  user_id: string;
  team_id: string;
  event_id: string;
  org_id: string;
  application_id: string;
}
function rosterText(value: unknown, field: string, max: number, min = 1) {
  const s = text(value, field, min, max);
  if (/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff\ufffe\uffff]/u.test(s))
    return invalid('请去除文字中的控制符');
  if (/[0-9]{17}[0-9Xx]/.test(s)) return invalid('请只在证件号码栏填写身份证号码');
  return s;
}
export function rosterVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    return invalid('请重新读取后再确认资料');
  return value;
}

export function checkRosterJersey(jersey: string, kind: RosterKind) {
  if (!/^(0|[1-9]\d?)$/.test(jersey))
    throw new ApiError(422, 'JERSEY_INVALID', '请填写 0 至 99 号球衣号码');
  if (kind === 'REGULAR' ? Number(jersey) < 30 : Number(jersey) > 29)
    throw new ApiError(422, 'JERSEY_RANGE', '本土球员限 30 至 99 号，外聘球员限 0 至 29 号');
}
function validatePerson(b: Record<string, unknown>) {
  const measure = (v: unknown, lo: number, hi: number) => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi)
      throw new ApiError(
        422,
        'MEASURE_INVALID',
        '身高应为 120 至 250 厘米，体重应为 30 至 200 公斤，均填整数',
      );
    return v;
  };
  const name = rosterText(b.playerName, 'playerName', 40);
  if (name === '待填写') invalid('请填写本人姓名');
  const scope = b.hometownScope;
  if (scope !== 'MAOMING' && scope !== 'OTHER') invalid('请选择户籍地是否在茂名市内');
  if (typeof b.identityNumber !== 'string' || b.identityNumber.length > 18)
    invalid('请核对身份证号码');
  if (typeof b.imageBase64 !== 'string' || b.imageBase64.length > 2_666_668)
    invalid('照片不得超过 2 MB');
  try {
    return {
      playerName: name,
      profileVersion: rosterVersion(b.profileVersion),
      position: rosterPosition(b.position),
      heightCm: measure(b.heightCm, 120, 250),
      weightKg: measure(b.weightKg, 30, 200),
      registeredPlace: rosterText(b.registeredPlace, 'registeredPlace', 40),
      ancestralPlace: rosterText(b.ancestralPlace, 'ancestralPlace', 40),
      workplace: rosterText(b.workplace, 'workplace', 60),
      hometownScope: scope as Scope,
      imageBase64: b.imageBase64,
      identityNumber: b.identityNumber,
    };
  } catch (error) {
    if (error instanceof RosterRuleError) throw new ApiError(422, error.code, error.message);
    throw error;
  }
}

function uniform(b: Record<string, unknown>) {
  try {
    const kind = rosterKind(b.kind),
      number = jerseyNumber(b.jerseyNumber);
    checkRosterJersey(number, kind);
    return { kind, jerseyNumber: number };
  } catch (error) {
    if (error instanceof RosterRuleError) throw new ApiError(422, error.code, error.message);
    throw error;
  }
}

export function validateCardCommand(body: unknown) {
  const b = objectInput(body, [
    'profileVersion',
    'playerName',
    'position',
    'heightCm',
    'weightKg',
    'identityNumber',
    'registeredPlace',
    'ancestralPlace',
    'workplace',
    'hometownScope',
    'imageBase64',
    'profileConsent',
    'club',
  ]);
  if (b.profileConsent !== true)
    throw new ApiError(422, 'ROSTER_CONSENT_REQUIRED', '请确认保存本人资料和证件照');
  let club: ClubChoice | undefined;
  let showInTeam: boolean | undefined;
  if (b.club !== undefined) {
    const v = objectInput(b.club, ['clubId', 'membershipId', 'kind', 'jerseyNumber', 'showInTeam']);
    if (v.showInTeam !== undefined && typeof v.showInTeam !== 'boolean')
      invalid('请确认是否在本队展示姓名和照片');
    showInTeam = v.showInTeam;
    if (typeof v.clubId !== 'string' || typeof v.membershipId !== 'string')
      invalid('请重新选择球队');
    club = {
      clubId: resourceId(v.clubId),
      membershipId: resourceId(v.membershipId),
      ...uniform(v),
    };
  }
  return { ...validatePerson(b), club, showInTeam };
}

export function validatePersonalCommand(body: unknown) {
  const b = objectInput(body, [
    'version',
    'profileVersion',
    'playerName',
    'jerseyNumber',
    'position',
    'kind',
    'heightCm',
    'weightKg',
    'identityNumber',
    'registeredPlace',
    'ancestralPlace',
    'workplace',
    'hometownScope',
    'remarks',
    'imageBase64',
    'registrationConsent',
    'albumConsent',
    'saveProfile',
  ]);
  if (b.registrationConsent !== true || b.albumConsent !== true)
    throw new ApiError(422, 'ROSTER_CONSENT_REQUIRED', '请分别确认本届报名资料和相册照片用途');
  if (b.saveProfile !== undefined && typeof b.saveProfile !== 'boolean')
    invalid('请核对是否保存个人档案');
  return {
    ...validatePerson(b),
    ...uniform(b),
    version: rosterVersion(b.version),
    remarks: b.remarks === undefined ? '' : rosterText(b.remarks, 'remarks', 30, 0),
    saveProfile: b.saveProfile === true,
  };
}

export function rosterAge(identity: string, startDate: string, today: string) {
  const dob = identityBirthDate(identity, today);
  if (ageOn(dob, today) < 18 || ageOn(dob, startDate) < 18)
    throw new ApiError(422, 'ROSTER_GUARDIAN_REQUIRED', '未成年球员请通过赛事监护人授权流程办理');
  return ageOn(dob, startDate);
}

/** New uploads are decoded once, re-oriented, cropped to 3:4 and stripped of metadata. */
export async function cropRosterPortrait(encoded: string): Promise<Buffer> {
  if (encoded.length > 2_666_668) return invalid('照片不得超过 2 MB');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length < 32 || bytes.length > 2_000_000 || bytes.toString('base64') !== encoded)
    return invalid('证件照内容无效，请重新选择');
  const jpegHeader = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const pngHeader = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  if (!jpegHeader && !pngHeader) return invalid('请选择 JPEG 或 PNG 证件照');
  try {
    const { default: sharp } = await import('sharp');
    const img = sharp(bytes, {
      failOn: 'warning',
      limitInputPixels: PARTICIPANT_MAX_PIXELS,
      animated: false,
    });
    const meta = await img.metadata();
    if (
      !['jpeg', 'png'].includes(meta.format) ||
      !meta.width ||
      !meta.height ||
      Math.max(meta.width, meta.height) > 8192 ||
      (meta.pages ?? 1) !== 1
    )
      throw new Error('Invalid portrait');
    const jpeg = await img
      .rotate()
      .resize(900, 1200, { fit: 'cover', position: 'centre' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
    if (jpeg.length > 1_500_000) throw new Error('Portrait too large');
    return jpeg;
  } catch {
    throw new ApiError(422, 'AVATAR_INVALID', '请选择清晰可读的 JPEG 或 PNG 证件照');
  }
}

// The existing private material envelope validates its common fields on open.
// Separate consent versions and resource bindings prevent reuse as participation proof.
type RosterEnvelope = ParticipantPrivatePayload & {
  address: Address;
  player?: {
    position: string;
    heightCm: number;
    weightKg: number;
    clubChoices?: ClubChoice[];
    teamShares?: ClubAdmission[];
    version: number;
  };
  registration?: { age: number; remarks: string };
};
const personalTerms = 'roster-personal-v1',
  entryTerms = 'roster-registration-v1';
const unavailable = () =>
  new ApiError(503, 'PARTICIPANT_DATA_UNAVAILABLE', '个人资料暂时无法读取，请联系管理员');
function address(p: Address): Address {
  return {
    registeredPlace: p.registeredPlace,
    ancestralPlace: p.ancestralPlace,
    workplace: p.workplace,
    hometownScope: p.hometownScope,
  };
}
function envelope(
  termsVersion: string,
  data: Address & { identityNumber: string },
): RosterEnvelope {
  return {
    realName: null,
    identityNumber: data.identityNumber,
    portrait: null,
    insurance: null,
    acceptedTerms: true,
    termsVersion,
    publicityConsent: false,
    address: address(data),
  };
}
function open(
  rawKey: string | undefined,
  encrypted: string,
  binding: ParticipantResource,
  terms: string,
) {
  const payload = decryptParticipantPayload(
    encrypted,
    participantKey(rawKey),
    binding,
  ) as RosterEnvelope;
  const a = payload.address;
  if (
    !payload.acceptedTerms ||
    payload.termsVersion !== terms ||
    !payload.identityNumber ||
    !a ||
    ![a.ancestralPlace, a.registeredPlace, a.workplace].every((v) => typeof v === 'string' && v) ||
    !['MAOMING', 'OTHER'].includes(a.hometownScope)
  )
    throw unavailable();
  return payload;
}

function entryBinding(row: RosterBinding): ParticipantResource {
  return {
    orgId: row.org_id,
    eventId: row.event_id,
    entryId: row.id,
    memberId: row.team_id,
    userId: row.user_id,
    revisionId: row.application_id,
  };
}
export function sealRosterDetails(
  rawKey: string | undefined,
  row: RosterBinding,
  data: RosterDetails,
) {
  const payload = envelope(entryTerms, data);
  payload.registration = { age: data.age, remarks: data.remarks };
  return encryptParticipantPayload(payload, participantKey(rawKey), entryBinding(row));
}
export function openRosterDetails(
  rawKey: string | undefined,
  row: RosterBinding & { payload_ciphertext: string },
): RosterDetails {
  const p = open(rawKey, row.payload_ciphertext, entryBinding(row), entryTerms);
  if (
    !p.registration ||
    !Number.isInteger(p.registration.age) ||
    typeof p.registration.remarks !== 'string'
  )
    throw unavailable();
  return {
    ...address(p.address),
    identityNumber: p.identityNumber!,
    age: p.registration.age,
    remarks: p.registration.remarks,
  };
}

// A reusable profile belongs only to its account, never to an organization, team, or year.
function personalBinding(userId: string): ParticipantResource {
  return {
    orgId: userId,
    eventId: userId,
    entryId: userId,
    memberId: userId,
    userId,
    revisionId: userId,
  };
}
export function sealRosterProfile(
  rawKey: string | undefined,
  userId: string,
  version: number,
  data: RosterPersonalData,
) {
  const payload = envelope(personalTerms, data);
  const jpeg = Buffer.from(data.imageBase64, 'base64');
  const portrait: StoredParticipantFile = {
    fileName: 'portrait.jpg',
    contentType: 'image/jpeg',
    base64: data.imageBase64,
    byteLength: jpeg.length,
    sha256: createHash('sha256').update(jpeg).digest('hex'),
  };
  payload.player = {
    position: data.position,
    heightCm: data.heightCm,
    weightKg: data.weightKg,
    ...(data.teamShares?.length ? { teamShares: data.teamShares } : {}),
    ...(data.clubChoices?.length ? { clubChoices: data.clubChoices } : {}),
    version,
  };
  payload.realName = data.playerName;
  payload.portrait = portrait;
  return encryptParticipantPayload(payload, participantKey(rawKey), personalBinding(userId));
}
export function openRosterProfile(
  rawKey: string | undefined,
  userId: string,
  version: number,
  encrypted: string,
): RosterPersonalData {
  const p = open(rawKey, encrypted, personalBinding(userId), personalTerms);
  if (
    !p.player ||
    p.player.version !== version ||
    !p.realName ||
    !p.portrait ||
    p.portrait.contentType !== 'image/jpeg'
  )
    throw unavailable();
  return {
    ...address(p.address),
    identityNumber: p.identityNumber!,
    playerName: p.realName,
    position: p.player.position,
    heightCm: p.player.heightCm,
    weightKg: p.player.weightKg,
    ...(p.player.teamShares?.length ? { teamShares: p.player.teamShares } : {}),
    ...(p.player.clubChoices?.length ? { clubChoices: p.player.clubChoices } : {}),
    imageBase64: p.portrait.base64,
  };
}
