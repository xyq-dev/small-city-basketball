import { describe, expect, test } from 'vitest';
import { parseChangePasswordInput } from './change-password-service.js';

describe('change-password input boundary', () => {
  const valid = {
    currentPassword: 'Synthetic current password 2026',
    newPassword: ' Synthetic new password 2026 ',
    confirmPassword: ' Synthetic new password 2026 ',
  };
  test('preserves whitespace and password-manager supplied Unicode', () => {
    expect(parseChangePasswordInput(valid)).toEqual(valid);
    const currentPassword = ' Ab 密🔒 ';
    expect(parseChangePasswordInput({ ...valid, currentPassword }).currentPassword).toBe(
      currentPassword,
    );
    expect(
      parseChangePasswordInput({
        ...valid,
        newPassword: 'Ab' + '🏀'.repeat(4),
        confirmPassword: 'Ab' + '🏀'.repeat(4),
      }).newPassword.length,
    ).toBe(10);
    expect(
      parseChangePasswordInput({ ...valid, newPassword: 'Abcdef', confirmPassword: 'Abcdef' }),
    ).toMatchObject({ newPassword: 'Abcdef', confirmPassword: 'Abcdef' });
  });
  test('rejects mismatched confirmation, missing inputs and arbitrary account targets', () => {
    for (const input of [
      { ...valid, confirmPassword: 'Synthetic different confirmation' },
      { ...valid, currentPassword: '' },
      { ...valid, currentPassword: 'x'.repeat(129) },
      { ...valid, newPassword: 'short-pass1', confirmPassword: 'short-pass1' },
      { ...valid, newPassword: 'x'.repeat(129) },
      { ...valid, userId: 'cannot-target-another-user' },
      { ...valid, loginName: 'cannot-change-login' },
      {},
      null,
    ])
      expect(() => parseChangePasswordInput(input)).toThrow();
  });
});
