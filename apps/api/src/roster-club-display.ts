import { ApiError } from './errors.js';
import {
  decryptParticipantPayload,
  encryptParticipantPayload,
  participantKey,
  type ParticipantPrivatePayload,
} from './participant-materials-domain.js';
import type { RosterPersonalData } from './roster-personal-domain.js';

export type ClubAdmission = { clubId: string; membershipId: string };
type Display = ParticipantPrivatePayload & { version: number; thumbnail: string };
const terms = 'roster-club-display-v1';
function binding(userId: string, { clubId, membershipId }: ClubAdmission) {
  return {
    orgId: clubId,
    eventId: clubId,
    entryId: membershipId,
    memberId: membershipId,
    userId,
    revisionId: membershipId,
  };
}

// A team receives neither the original portrait nor any other part of the private form.
// Only resize the server-normalized JPEG, once per write, never on a list read.
export async function sealClubDisplays(
  key: string | undefined,
  userId: string,
  version: number,
  data: RosterPersonalData,
) {
  if (!data.teamShares?.length) return null;
  const { default: sharp } = await import('sharp');
  const bytes = await sharp(Buffer.from(data.imageBase64, 'base64'), {
    limitInputPixels: 16_777_216,
  })
    .resize(88, 88, { position: 'centre' })
    .jpeg({ quality: 76 })
    .toBuffer();
  if (bytes.length > 8192)
    throw new ApiError(422, 'AVATAR_TOO_LARGE', '照片缩略图过大，请换一张照片');
  const payload: Display = {
    version,
    thumbnail: bytes.toString('base64'),
    realName: data.playerName,
    identityNumber: null,
    portrait: null,
    insurance: null,
    acceptedTerms: true,
    publicityConsent: false,
    termsVersion: terms,
  };
  const secret = participantKey(key);
  return Object.fromEntries(
    data.teamShares.map((admission) => [
      admission.membershipId,
      encryptParticipantPayload(payload, secret, binding(userId, admission)),
    ]),
  );
}

export function openClubDisplay(
  key: string | undefined,
  userId: string,
  version: number,
  admission: ClubAdmission,
  ciphertext: string,
) {
  const p = decryptParticipantPayload(
    ciphertext,
    participantKey(key),
    binding(userId, admission),
  ) as Display;
  if (
    p.termsVersion !== terms ||
    !p.acceptedTerms ||
    p.version !== version ||
    !p.realName ||
    typeof p.thumbnail !== 'string' ||
    p.thumbnail.length > 10924 ||
    !p.thumbnail.startsWith('/9j/')
  )
    throw new ApiError(503, 'PARTICIPANT_DATA_UNAVAILABLE', '队内资料暂时无法读取');
  return { memberName: p.realName, avatar: 'data:image/jpeg;base64,' + p.thumbnail };
}
