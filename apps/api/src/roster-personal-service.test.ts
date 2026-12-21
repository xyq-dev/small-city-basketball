import { randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { RosterPersonalService } from './roster-personal-service.js';
import { validateCardCommand } from './roster-personal-domain.js';

const prefix = '99000020001225123';
const total = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2].reduce(
  (s, w, i) => s + w * Number(prefix[i]),
  0,
);
const identityNumber = prefix + '10X98765432'[total % 11];
const player = {
  playerName: '合成甲',
  heightCm: 181,
  weightKg: 76,
  position: 'SG',
  hometownScope: 'MAOMING',
  ancestralPlace: '示例祖籍',
  registeredPlace: '示例户籍',
  workplace: '示例单位',
  identityNumber,
  imageBase64: '',
};
const form = { ...player, profileVersion: 0, profileConsent: true };
const portrait = async () =>
  (
    await sharp({ create: { width: 64, height: 96, channels: 3, background: 'white' } })
      .png()
      .toBuffer()
  ).toString('base64');

// Isolate the DB and session only. Exercise validation, portrait transform,
// protected storage, versioning, full read projection and application prefill.
function fixture() {
  const user = randomUUID();
  const application = {
    application_id: randomUUID(),
    user_id: user,
    org_id: randomUUID(),
    event_id: randomUUID(),
    team_id: randomUUID(),
    team_name: '正式队',
    event_name: '石鼓镇第三届“小城市·渔网杯”篮球赛',
    start_date: '2026-12-31',
    deadline: null,
    today: '2026-12-22',
    event_status: 'REGISTRATION_OPEN',
    sheet_status: 'DRAFT',
    youth: false,
    display_name: '示例昵称',
  };
  const a = {
    id: randomUUID(),
    name: '甲队',
    membershipId: randomUUID(),
    official_team_id: application.team_id,
    official_org_id: application.org_id,
  };
  const b = {
    ...a,
    id: randomUUID(),
    name: '乙队',
    membershipId: randomUUID(),
    official_team_id: randomUUID(),
  };
  const state = {
    clubs: [a, b],
    today: application.today,
    youth: false,
    records: new Map<string, { version: number; payload_ciphertext: string }>(),
    calls: [] as string[],
  };
  const db = {
    async query(sql: string, args: unknown[] = []) {
      state.calls.push(sql);
      const result = (...rows: unknown[]) => ({ rows, rowCount: rows.length });
      if (sql.includes('AS known')) return result({ known: state.youth });
      if (sql.startsWith('SELECT (clock_timestamp()')) return result({ today: state.today });
      if (sql.includes('FROM clubs c JOIN users')) return result(...state.clubs);
      if (sql.startsWith('SELECT version,payload_ciphertext FROM roster_personal_profiles')) {
        const row = state.records.get(String(args[0]));
        return row ? result(row) : result();
      }
      if (sql.startsWith('INSERT INTO roster_personal_profiles')) {
        state.records.set(String(args[0]), {
          version: Number(args[1]),
          payload_ciphertext: String(args[3]),
        });
        return result();
      }
      if (sql.includes('FROM roster_applications a')) return result(application);
      if (
        sql.includes('FROM roster_entries') ||
        sql.includes('pg_advisory_xact_lock') ||
        sql.includes('FROM participant_material_revisions') ||
        sql.startsWith('SELECT id FROM clubs')
      )
        return result();
      throw new Error('Unexpected query ' + sql);
    },
  };
  const service = Object.create(RosterPersonalService.prototype) as RosterPersonalService;
  const audit = vi.fn();
  Object.assign(service, {
    options: { participantDataKey: randomBytes(32).toString('base64') },
    audit,
    ensureFreshSession: vi.fn(),
    transaction: (run: (c: typeof db) => unknown) => run(db),
    lockActor: async () => ({ user: { id: user } }),
  });
  const club = { clubId: a.id, membershipId: a.membershipId, kind: 'FOREIGN', jerseyNumber: '0' };
  return { service, club, a, b, state, user, audit, application };
}
describe('ROSTER04 private player intake', () => {
  it('does not accept invented age, proxy consent, missing type or cross-scope fields', () => {
    const { club } = fixture();
    expect(validateCardCommand(form).club).toBeUndefined();
    for (const patch of [
      { age: 25 },
      { userId: randomUUID() },
      { profileConsent: false },
      { profileConsent: 1 },
      { albumConsent: true },
      { club: { ...club, kind: '' } },
      { club: { ...club, jerseyNumber: '30' } },
      { club: { ...club, membershipId: 'x' } },
      { club: { ...club, showInTeam: 'true' } },
      { showInTeam: true },
      { club: { ...club, teamId: randomUUID() } },
    ])
      expect(() => validateCardCommand({ ...form, ...patch })).toThrow();
  });
  it('separates clubs, masks identity, avoids registration and requires a current admission', async () => {
    const { service, club, b, state, user, audit, application } = fixture();
    const imageBase64 = await portrait();
    const saved = await service.saveCard('', { ...form, club, imageBase64 });
    expect(saved).toMatchObject({ profileSaved: true, age: 25, profileVersion: 1 });
    expect(state.records.get(user)!.payload_ciphertext).not.toContain(identityNumber);
    expect(JSON.stringify(audit.mock.calls)).not.toContain(identityNumber);
    const initial = await service.card('');
    expect(initial.identityMasked).toContain('*');
    expect(JSON.stringify(initial)).not.toContain(identityNumber);
    expect(await sharp(Buffer.from(initial.imageBase64, 'base64')).metadata()).toMatchObject({
      width: 900,
      height: 1200,
      format: 'jpeg',
    });
    expect(initial.clubs.map((c) => c.jerseyNumber)).toEqual(['0', '']);
    const next = {
      ...form,
      identityNumber: '',
      profileVersion: 1,
      club: { clubId: b.id, membershipId: b.membershipId, kind: 'REGULAR', jerseyNumber: '99' },
    };
    await service.saveCard('', next);
    expect((await service.card('')).clubs.map((c) => c.jerseyNumber)).toEqual(['0', '99']);
    await expect(service.saveCard('', next)).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    const entry = await service.read('', application.application_id);
    expect(entry).toMatchObject({
      age: 26,
      source: 'PROFILE',
      jerseyNumber: '0',
      kind: 'FOREIGN',
      deadline: '2026-12-22',
      deadlinePassed: false,
      legacyAllowed: false,
    });
    expect(entry).not.toHaveProperty('clubChoices');
    expect(entry).not.toHaveProperty('identityNumber');
    expect(entry).not.toHaveProperty('clubs');
    b.official_team_id = application.team_id;
    expect((await service.read('', application.application_id)).jerseyNumber).toBe('');
    state.clubs = [{ ...state.clubs[0]!, membershipId: randomUUID() }];
    expect((await service.card('')).clubs[0]?.jerseyNumber).toBe('');
    await expect(service.saveCard('', { ...next, profileVersion: 2, club })).rejects.toMatchObject({
      code: 'CLUB_MEMBERSHIP_CHANGED',
    });
    expect(state.calls.some((sql) => sql.includes('INSERT INTO roster_entries'))).toBe(false);
  });
  it('blocks youth accounts and missing photos before storing any personal record', async () => {
    const { service, state } = fixture();
    await expect(service.saveCard('', form)).rejects.toMatchObject({ code: 'AVATAR_REQUIRED' });
    state.youth = true;
    await expect(service.card('')).rejects.toMatchObject({ code: 'ROSTER_GUARDIAN_REQUIRED' });
    await expect(service.saveCard('', form)).rejects.toMatchObject({
      code: 'ROSTER_GUARDIAN_REQUIRED',
    });
    expect(state.records.size).toBe(0);
  });
  it('rechecks the date after waiting to save and never commits a late submission', async () => {
    const { service, state, application } = fixture();
    state.today = '2026-12-23';
    const body = {
      ...player,
      profileVersion: 0,
      version: 0,
      registrationConsent: true,
      albumConsent: true,
      kind: 'REGULAR',
      jerseyNumber: '30',
      imageBase64: await portrait(),
    };
    await expect(service.submit('', application.application_id, body)).rejects.toMatchObject({
      code: 'ROSTER_DEADLINE_PASSED',
    });
    expect(state.calls.some((sql) => sql.includes('INSERT INTO roster_entries'))).toBe(false);
  });
});
