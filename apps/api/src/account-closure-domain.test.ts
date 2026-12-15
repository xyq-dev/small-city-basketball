import { describe, expect, test } from 'vitest';
import {
  closureBlockers,
  closureCancelInput,
  closureDecision,
  closureHash,
  closureRequestInput,
  closureSecurityFingerprint,
} from './account-closure-domain.js';
const id = '00000000-0000-4000-8000-000000000001';
const password = 'Synthetic closure password 2026';
const security = { password_hash: 'salted synthetic hash', credential_reset_at: null };
const identity = { id, app_id: 'wx0123456789abcdef', status: 'ACTIVE', version: 1 };
describe('explicit self-service closure choices and authorization', () => {
  test('default zero days is preserved and every user choice through seven days is accepted', () => {
    expect(closureRequestInput({ clientRequestId: id, password }).coolingOffDays).toBe(0);
    for (let days = 0; days <= 7; days++)
      expect(
        closureRequestInput({ clientRequestId: id, password, coolingOffDays: days }).coolingOffDays,
      ).toBe(days);
  });
  test.each([-1, 8, 1.5, '0', null, true])(
    'rejects malformed delay without coercion: %j',
    (value) => {
      expect(() =>
        closureRequestInput({ clientRequestId: id, password, coolingOffDays: value }),
      ).toThrow();
    },
  );
  test('checks an existing short password unchanged and rejects empty or overlong values', () => {
    const shortPassword = ' Ab 密🔒 ';
    expect(closureRequestInput({ clientRequestId: id, password: shortPassword }).password).toBe(
      shortPassword,
    );
    expect(
      closureCancelInput({
        clientRequestId: id,
        requestId: id,
        expectedVersion: 1,
        password: shortPassword,
      }).password,
    ).toBe(shortPassword);
    for (const value of ['', 'x'.repeat(129), null, 12]) {
      expect(() => closureRequestInput({ clientRequestId: id, password: value })).toThrow(
        expect.objectContaining({
          details: { fieldErrors: { password: '密码需为1–128个字符' } },
        }),
      );
      expect(() =>
        closureCancelInput({
          clientRequestId: id,
          requestId: id,
          expectedVersion: 1,
          password: value,
        }),
      ).toThrow(
        expect.objectContaining({
          details: { fieldErrors: { password: '密码需为1–128个字符' } },
        }),
      );
    }
  });
  test('rejects client user/roles and requires password for cancellation', () => {
    expect(() => closureRequestInput({ clientRequestId: id, password, userId: id })).toThrow();
    expect(() =>
      closureCancelInput({ clientRequestId: id, requestId: id, expectedVersion: 1 }),
    ).toThrow();
  });
  test('requires exactly one proof and supports mobile closure without an application password', () => {
    const reauthToken = 'x'.repeat(43);
    const request = { clientRequestId: id, reauthToken };
    const cancel = { ...request, requestId: id, expectedVersion: 1 };
    expect(closureRequestInput(request)).toEqual({ ...request, coolingOffDays: 0 });
    expect(closureCancelInput(cancel)).toEqual(cancel);
    for (const invalid of ['', 'x'.repeat(42), 'x'.repeat(44), '/'.repeat(43), null, {}]) {
      expect(() => closureRequestInput({ ...request, reauthToken: invalid })).toThrow();
      expect(() => closureCancelInput({ ...cancel, reauthToken: invalid })).toThrow();
    }
    expect(() => closureRequestInput({ ...request, password })).toThrow();
    expect(() => closureCancelInput({ ...cancel, password })).toThrow();
  });
  test('retains legacy fingerprints while exact phone identity/version changes expire prior proof', () => {
    expect(closureSecurityFingerprint(security, [identity], [])).toBe(
      closureHash({
        version: 1,
        credential: security.password_hash,
        reset: security.credential_reset_at,
        identities: [{ id, appId: identity.app_id, status: identity.status, version: 1 }],
      }),
    );
    const mobileSecurity = { ...security, password_hash: null };
    const phone = { id, version: 1, status: 'ACTIVE' };
    const fp = closureSecurityFingerprint(mobileSecurity, [], [phone]);
    expect(closureSecurityFingerprint(mobileSecurity, [], [])).not.toBe(fp);
    expect(
      closureSecurityFingerprint(mobileSecurity, [], [{ ...phone, status: 'REVOKED', version: 2 }]),
    ).not.toBe(fp);
    const other = { ...phone, id: '00000000-0000-4000-8000-000000000002' };
    expect(closureSecurityFingerprint(mobileSecurity, [], [phone, other])).toBe(
      closureSecurityFingerprint(mobileSecurity, [], [other, phone]),
    );
  });
  test('credential reset and WeChat binding version/status changes invalidate delayed authorization', () => {
    const fp = closureSecurityFingerprint(security, [identity]);
    expect(
      closureSecurityFingerprint({ ...security, password_hash: 'other' }, [identity]),
    ).not.toBe(fp);
    expect(
      closureSecurityFingerprint({ ...security, credential_reset_at: '2026-10-31T00:00:00Z' }, [
        identity,
      ]),
    ).not.toBe(fp);
    expect(
      closureSecurityFingerprint(security, [{ ...identity, version: 2, status: 'REVOKED' }]),
    ).not.toBe(fp);
    expect(closureSecurityFingerprint(security, [])).not.toBe(fp);
  });
  test('binding query order does not create artificial security changes', () => {
    const other = { ...identity, id: '00000000-0000-4000-8000-000000000002' };
    expect(closureSecurityFingerprint(security, [identity, other])).toBe(
      closureSecurityFingerprint(security, [other, identity]),
    );
  });
  const base = {
    status: 'PENDING' as const,
    executeAfter: '2026-11-01T00:00:00Z',
    now: '2026-10-31T00:00:00Z',
    storedFingerprint: 'a',
    currentFingerprint: 'a',
    blockers: [],
  };
  test('does not close early; exact due time may close and unresolved money blocks', () => {
    expect(closureDecision(base)).toBe('PENDING');
    expect(closureDecision({ ...base, now: base.executeAfter })).toBe('CLOSED');
    expect(
      closureDecision({ ...base, now: base.executeAfter, blockers: ['MONEY_UNRESOLVED'] }),
    ).toBe('BLOCKED');
  });
  test('a security change expires authorization before its due time', () => {
    expect(closureDecision({ ...base, currentFingerprint: 'b' })).toBe('EXPIRED_AUTH');
  });
  test.each(['CANCELLED', 'EXPIRED_AUTH', 'CLOSED'] as const)(
    'terminal %s cannot revive',
    (status) => {
      expect(closureDecision({ ...base, status, now: base.executeAfter })).toBe(status);
    },
  );
  test('blocker facts contain bounded public codes only and no hidden resource or personal data', () => {
    expect(
      closureBlockers(['OWNER_TRANSFER_REQUIRED', 'MONEY_UNRESOLVED', 'MONEY_UNRESOLVED']),
    ).toEqual(['MONEY_UNRESOLVED', 'OWNER_TRANSFER_REQUIRED']);
    expect(() => closureBlockers(['person@example.test'])).toThrow();
    expect(() => closureBlockers(Array(33).fill('MONEY_UNRESOLVED'))).toThrow();
  });
});
