import { randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  checkRosterJersey,
  cropRosterPortrait,
  openRosterDetails,
  openRosterProfile,
  rosterAge,
  sealRosterDetails,
  sealRosterProfile,
  validatePersonalCommand,
  type RosterBinding,
} from './roster-personal-domain.js';

function identity(birthday = '20000229') {
  const prefix = '990000' + birthday + '123';
  const sum = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2].reduce(
    (s, w, i) => s + Number(prefix[i]) * w,
    0,
  );
  return prefix + '10X98765432'[sum % 11];
}
function entry(): RosterBinding {
  return {
    id: randomUUID(),
    user_id: randomUUID(),
    team_id: randomUUID(),
    application_id: randomUUID(),
    org_id: randomUUID(),
    event_id: randomUUID(),
  };
}
const form = {
  version: 0,
  profileVersion: 0,
  registrationConsent: true,
  albumConsent: true,
  playerName: '合成球员',
  position: 'SG',
  heightCm: 181,
  weightKg: 70,
  jerseyNumber: '0',
  kind: 'FOREIGN',
  registeredPlace: '示例户籍',
  ancestralPlace: '示例祖籍',
  workplace: '示例地址',
  hometownScope: 'OTHER' as const,
  remarks: '仅本届',
  identityNumber: identity(),
  imageBase64: randomBytes(96).toString('base64'),
};
const key = randomBytes(32).toString('base64');
describe('private reusable roster profiles', () => {
  it('requires two independent affirmative consents and never defaults to long-term reuse', () => {
    expect(validatePersonalCommand(form).saveProfile).toBe(false);
    expect(validatePersonalCommand({ ...form, saveProfile: true }).saveProfile).toBe(true);
    for (const patch of [
      { registrationConsent: false },
      { albumConsent: false },
      { registrationConsent: 1 },
      { albumConsent: 'true' },
      { saveProfile: 'true' },
      { userId: randomUUID() },
      { profileVersion: -1 },
      { version: null },
    ])
      expect(() => validatePersonalCommand({ ...form, ...patch })).toThrow();
  });
  it('separates a season-specific jersey rule from the legacy season roster', () => {
    checkRosterJersey('0', 'FOREIGN');
    checkRosterJersey('29', 'FOREIGN');
    checkRosterJersey('30', 'REGULAR');
    checkRosterJersey('99', 'REGULAR');
    for (const n of ['00', '01', '30', '100', '13.5', '-1'])
      expect(() => checkRosterJersey(n, 'FOREIGN')).toThrow();
    for (const n of ['0', '29', '00', '100', ''])
      expect(() => checkRosterJersey(n, 'REGULAR')).toThrow();
  });
  it('rejects missing dimensions, malformed roster fields and unmasked IDs in display fields', () => {
    for (const patch of [
      { position: 'PGX' },
      { heightCm: null },
      { weightKg: 24 },
      { heightCm: 178.4 },
      { hometownScope: 'OTHER_REGION' },
      { kind: 'invalid' },
      { registeredPlace: ' ' },
      { workplace: 'abc\u202Etext' },
      { remarks: '示'.repeat(31) },
      { playerName: identity() },
    ]) {
      expect(() => validatePersonalCommand({ ...form, ...patch })).toThrow();
    }
  });
  it('uses event start to calculate age, and checks both processing and event dates for youth', () => {
    expect(rosterAge(identity(), '2027-02-28', '2026-12-19')).toBe(26);
    expect(rosterAge(identity(), '2027-03-01', '2026-12-19')).toBe(27);
    expect(() => rosterAge(identity('20081220'), '2027-03-01', '2026-12-19')).toThrow(/监护/);
    expect(() => rosterAge(identity('20081220'), '2026-12-19', '2027-03-01')).toThrow(/监护/);
    expect(() => rosterAge('4400**********0000', '2027-03-01', '2026-12-19')).toThrow();
  });
  it('binds long-term data to the owner and version without re-enrolling last season details', () => {
    const uid = randomUUID();
    const encrypted = sealRosterProfile(key, uid, 1, form);
    expect(encrypted).not.toContain(form.identityNumber);
    expect(encrypted).not.toContain(form.imageBase64);
    const restored = openRosterProfile(key, uid, 1, encrypted);
    expect(restored).toMatchObject({
      playerName: form.playerName,
      identityNumber: form.identityNumber,
      imageBase64: form.imageBase64,
      hometownScope: form.hometownScope,
    });
    expect(restored).not.toHaveProperty('jerseyNumber');
    expect(restored).not.toHaveProperty('kind');
    expect(restored).not.toHaveProperty('remarks');
    expect(() => openRosterProfile(key, uid, 2, encrypted)).toThrow();
    expect(() => openRosterProfile(key, randomUUID(), 1, encrypted)).toThrow();
    expect(() => openRosterProfile(undefined, uid, 1, encrypted)).toThrow();
  });
  it('keeps frozen private details separate from reusable portrait and scopes them to one entry', () => {
    const b = entry();
    const row = { ...b, payload_ciphertext: sealRosterDetails(key, b, { ...form, age: 26 }) };
    const snapshot = openRosterDetails(key, row);
    expect(snapshot).toMatchObject({
      age: 26,
      remarks: form.remarks,
      identityNumber: form.identityNumber,
    });
    expect(snapshot).not.toHaveProperty('imageBase64');
    for (const name of Object.keys(b))
      expect(() => openRosterDetails(key, { ...row, [name]: randomUUID() })).toThrow();
    expect(() => openRosterDetails(undefined, row)).toThrow();
  });
  it('converts PNG to the roster 3:4 JPEG while dropping EXIF material', async () => {
    const photo = await sharp({
      create: { width: 300, height: 240, channels: 3, background: '#4399da' },
    })
      .withMetadata({ orientation: 6 })
      .png()
      .toBuffer();
    const jpeg = await cropRosterPortrait(photo.toString('base64'));
    const meta = await sharp(jpeg).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 900, height: 1200 });
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });
  it('rejects missing, disguised, oversized and invalid images', async () => {
    const unsupported = await sharp({
      create: { width: 20, height: 20, channels: 3, background: '#ffffff' },
    })
      .webp()
      .toBuffer();
    for (const f of [
      '',
      Buffer.alloc(120).toString('base64'),
      unsupported.toString('base64'),
      'A'.repeat(2_666_669),
    ])
      await expect(cropRosterPortrait(f)).rejects.toThrow();
  });
});
