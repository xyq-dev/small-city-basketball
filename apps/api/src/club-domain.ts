import { ApiError } from './errors.js';
import {
  clientRequestIdInput,
  expectedVersionInput,
  LINK_TOKEN_PATTERN,
} from './team-membership-domain.js';
import { invalid, objectInput, resourceId, text } from './validation.js';

export const badInvite = () =>
  new ApiError(404, 'CLUB_INVITE_INVALID', '队码不存在或已失效，请向队长索取新队码');

function inviteToken(value: unknown) {
  if (typeof value !== 'string' || !LINK_TOKEN_PATTERN.test(value)) throw badInvite();
  return value;
}

// Omit the key for name avatars so legacy request fingerprints stay identical.
function avatarChoice(value: unknown) {
  return value === undefined ? {} : { avatarProfileVersion: expectedVersionInput(value) };
}

export function clubInput(body: unknown) {
  const b = objectInput(body, [
    'name',
    'region',
    'tone',
    'clientRequestId',
    'avatarProfileVersion',
  ]);
  return {
    ...clubFields(b),
    clientRequestId: clientRequestIdInput(b.clientRequestId),
    ...avatarChoice(b.avatarProfileVersion),
  };
}

function label(value: unknown, field: string, min: number, max: number) {
  const normalized = text(value, field, min, max);
  if (/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(normalized))
    invalid('请删除控制字符或换行符');
  return normalized;
}

function clubFields(b: Record<string, unknown>) {
  const tone = b.tone === undefined ? 'navy' : b.tone;
  if (tone !== 'navy' && tone !== 'green' && tone !== 'red') invalid('请选择支持的队徽颜色');
  return {
    name: label(b.name, 'name', 1, 20),
    region: label(b.region === undefined ? '' : b.region, 'region', 0, 24),
    tone,
  };
}

export function settingsInput(body: unknown) {
  const b = objectInput(body, ['name', 'region', 'tone', 'version']);
  return { ...clubFields(b), version: expectedVersionInput(b.version) };
}

export function officialInput(body: unknown) {
  const b = objectInput(body, ['orgId', 'teamId', 'version']);
  if (typeof b.orgId !== 'string' || typeof b.teamId !== 'string')
    invalid('请选择已获授权的正式球队');
  return {
    orgId: resourceId(b.orgId),
    teamId: resourceId(b.teamId),
    version: expectedVersionInput(b.version),
  };
}

export function resolveInvite(body: unknown) {
  return inviteToken(objectInput(body, ['token']).token);
}

export function applicationInput(body: unknown) {
  const b = objectInput(body, ['token', 'memberName', 'clientRequestId', 'avatarProfileVersion']);
  return {
    token: inviteToken(b.token),
    memberName: label(b.memberName, 'memberName', 1, 16),
    clientRequestId: clientRequestIdInput(b.clientRequestId),
    ...avatarChoice(b.avatarProfileVersion),
  };
}

export function reviewDecision(body: unknown) {
  const { decision } = objectInput(body, ['decision']);
  if (decision !== 'APPROVE' && decision !== 'REJECT') invalid('请选择审核结果');
  return decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
}

export function memberAvatarInput(body: unknown) {
  const { visible, membershipId, expectedRevision, profileVersion } = objectInput(body, [
    'visible',
    'membershipId',
    'expectedRevision',
    'profileVersion',
  ]);
  if (
    typeof visible !== 'boolean' ||
    (membershipId !== null && typeof membershipId !== 'string') ||
    typeof expectedRevision !== 'number' ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 0 ||
    expectedRevision >= 2147483647 ||
    (!visible && profileVersion !== null)
  )
    invalid('请重新读取球队头像设置');
  return {
    visible,
    membershipId: membershipId === null ? null : resourceId(membershipId),
    expectedRevision,
    profileVersion: visible ? expectedVersionInput(profileVersion) : null,
  };
}
