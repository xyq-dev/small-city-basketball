import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import {
  applicationInput,
  clubInput,
  officialInput,
  resolveInvite,
  reviewDecision,
  settingsInput,
} from './club-domain.js';
import { newLinkToken } from './team-membership-domain.js';

describe('independent club commands', () => {
  const clientRequestId = randomUUID();
  const name = '石鼓镇黄坡队';
  test('team name is the only user input required for creation', () => {
    expect(clubInput({ name: '  ' + name + '  ', clientRequestId })).toEqual({
      name,
      region: '',
      tone: 'navy',
      clientRequestId,
    });
    expect(settingsInput({ name, version: 1, tone: 'green', region: '  石鼓镇  ' })).toMatchObject({
      tone: 'green',
      region: '石鼓镇',
    });
  });
  test('rejects concealed marks, blank, excessive or impersonating input', () => {
    for (const patch of [
      { name: ' ' },
      { name: '球\n队' },
      { name: '球\u202e队' },
      { name: '球'.repeat(21) },
      { region: '镇'.repeat(25) },
      { tone: 'blue' },
      { ownerId: randomUUID() },
      { officialTeamId: randomUUID() },
      { clientRequestId: null },
    ])
      expect(() => clubInput({ name, clientRequestId, ...patch })).toThrow();
    expect(() => settingsInput({ name, version: 0 })).toThrow();
  });
  test('invite scene fits the mini program and rejects extra identity fields', () => {
    const token = newLinkToken();
    expect(token).toMatch(/^[a-zA-Z0-9_-]{22}$/);
    expect(resolveInvite({ token })).toBe(token);
    expect(() => resolveInvite({ token, ownerId: 'x' })).toThrow();
    for (const value of [null, '', token + '/', token + 'x', token.slice(1)])
      expect(() => resolveInvite({ token: value })).toThrowError(
        expect.objectContaining({ code: 'CLUB_INVITE_INVALID' }),
      );
  });
  test('avatar choice is optional, versioned and specific to create and apply', () => {
    const token = newLinkToken();
    for (const parse of [
      (fields: object) => clubInput({ name, clientRequestId, ...fields }),
      (fields: object) => applicationInput({ token, memberName: name, clientRequestId, ...fields }),
    ]) {
      expect(parse({})).not.toHaveProperty('avatarProfileVersion');
      expect(parse({ avatarProfileVersion: 2 }).avatarProfileVersion).toBe(2);
      for (const avatarProfileVersion of [0, 1.5, '1', null, true, 2147483648])
        expect(() => parse({ avatarProfileVersion })).toThrow();
      expect(() => parse({ avatar: 'photo' })).toThrow();
    }
    expect(() => settingsInput({ name, version: 1, avatarProfileVersion: 1 })).toThrow();
    expect(() => reviewDecision({ decision: 'APPROVE', avatarProfileVersion: 1 })).toThrow();
  });
  test('application never accepts player documents', () => {
    const cmd = { token: newLinkToken(), clientRequestId, memberName: ' 阿杰 ' };
    expect(applicationInput(cmd).memberName).toEqual('阿杰');
    for (const extra of [
      { userId: randomUUID() },
      { memberName: 'a'.repeat(17) },
      { role: 'CAPTAIN' },
      { identityNumber: '***' },
      { memberName: ' ' },
    ])
      expect(() => applicationInput({ ...cmd, ...extra })).toThrow();
  });
  test('captain cannot supply a membership identity or event authority', () => {
    expect(reviewDecision({ decision: 'APPROVE' })).toBe('APPROVED');
    expect(reviewDecision({ decision: 'REJECT' })).toBe('REJECTED');
    expect(() => reviewDecision({ decision: 'WITHDRAWN' })).toThrow();
    expect(() => reviewDecision({ decision: 'APPROVE', role: 'CAPTAIN' })).toThrow();
    const cmd = { version: 1, orgId: randomUUID(), teamId: randomUUID() };
    expect(officialInput(cmd)).toEqual(cmd);
    expect(() => officialInput({ ...cmd, eventId: randomUUID() })).toThrow();
  });
});
