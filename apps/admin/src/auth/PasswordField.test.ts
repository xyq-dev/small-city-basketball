import { describe, expect, it } from 'vitest';
import { validNewPassword } from './PasswordField';

describe('new-password policy', () => {
  it.each([
    'Abcdef',
    'ABCDef',
    ' Abcd ',
    'Aa😀😀😀😀',
    'Aa' + '😀'.repeat(126),
    'Aa' + '汉'.repeat(126),
    'Aa' + 'e\u0301'.repeat(63),
  ])('accepts 6–128 Unicode code points with ASCII uppercase and lowercase: %s', (password) => {
    expect(validNewPassword(password)).toBe(true);
  });

  it.each([
    '',
    'Abcde',
    'abcdef',
    'ABCDEF',
    '123456',
    '😀'.repeat(6),
    'Éé汉汉汉汉',
    'Aé汉汉汉汉',
    'Ａa汉汉汉汉',
    'Aa' + '😀'.repeat(127),
    'Aa' + 'x'.repeat(127),
  ])('rejects a short, overlong or missing-ASCII-case password: %s', (password) => {
    expect(validNewPassword(password)).toBe(false);
  });
});
