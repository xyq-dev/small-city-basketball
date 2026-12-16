import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  R6_DOMAINS,
  r6Inventory,
  r6TablesFromSql,
  assertR6QuarantineSnapshot,
  assertR6QuarantineCounts,
  captureR6,
} from './r6-recovery-check.mjs';
import {
  assertMobileAuthQuarantine,
  captureMobileAuthRecovery,
} from './mobile-auth-recovery-check.mjs';

test('043–048 inventory assigns every one of the 45 new tables and exact migration checksums', async () => {
  const inventory = await r6Inventory();
  assert.equal(inventory.tables.length, 45);
  assert.equal(inventory.migrations.length, 6);
  for (const migration of inventory.migrations) assert.match(migration.checksum, /^[a-f0-9]{64}$/);
  assert.ok(inventory.tables.includes('sponsor_beneficiaries'));
  assert.ok(inventory.tables.includes('r6_trade_refund_bindings'));
});
test('new or omitted recovery tables fail instead of silently accepting an empty fixture', () => {
  const sql = Object.values(R6_DOMAINS)
    .flat()
    .map((t) => `CREATE TABLE ${t} (id uuid);`)
    .join('\n');
  assert.equal(r6TablesFromSql([sql]).length, 45);
  assert.throws(() => r6TablesFromSql([sql + '\nCREATE TABLE unreviewed_money (id uuid);']));
  assert.throws(() =>
    r6TablesFromSql([sql.replace('CREATE TABLE training_consumptions (id uuid);', '')]),
  );
  assert.throws(() => r6TablesFromSql([sql, sql]));
});
test('quarantine retains immutable row identities and may only append reconciliation evidence', () => {
  const before = {
    schema: { sha256: 'schema' },
    tables: {
      dispatch_offers: { rows: 1, identitySha256: 'quote-immutable' },
      insurance_reconciliation_cases: { rows: 1, rowHashes: ['unknown-case'] },
    },
  };
  const after = structuredClone(before);
  after.tables.insurance_reconciliation_cases = {
    rows: 2,
    rowHashes: ['unknown-case', 'new-case'],
  };
  assert.doesNotThrow(() => assertR6QuarantineSnapshot(before, after));
  const quote = structuredClone(after);
  quote.tables.dispatch_offers.identitySha256 = 'new-amount';
  assert.throws(() => assertR6QuarantineSnapshot(before, quote));
  const erased = structuredClone(after);
  erased.tables.insurance_reconciliation_cases.rowHashes = ['other', 'new-case'];
  assert.throws(() => assertR6QuarantineSnapshot(before, erased));
  const deleted = structuredClone(after);
  deleted.tables.dispatch_offers.rows = 0;
  assert.throws(() => assertR6QuarantineSnapshot(before, deleted));
  const schema = structuredClone(after);
  schema.schema.sha256 = 'altered';
  assert.throws(() => assertR6QuarantineSnapshot(before, schema));
});
test('R6 count rules preserve every earlier expansion and completion invariant', () => {
  const before = Object.fromEntries(
    Object.values(R6_DOMAINS)
      .flat()
      .map((t) => [t, 1]),
  );
  Object.assign(before, { insurance_policy_facts: 2, poster_exports: 3 });
  const after = { ...before, insurance_reconciliation_cases: 2 };
  assertR6QuarantineCounts(before, after);
  assert.throws(() => assertR6QuarantineCounts(before, { ...after, insurance_policy_facts: 0 }));
  assert.throws(() => assertR6QuarantineCounts(before, { ...after, poster_exports: 4 }));
  assert.throws(() => assertR6QuarantineCounts(before, { ...after, sponsor_refund_plans: 0 }));
  assert.throws(() => assertR6QuarantineCounts({ ...before, training_attendance: 0 }, after));
});
test('mobile recovery count exceptions are precisely the two transient tables', () => {
  const before = Object.fromEntries(
    Object.values(R6_DOMAINS)
      .flat()
      .map((t) => [t, 1]),
  );
  Object.assign(before, {
    mobile_auth_challenges: 6,
    mobile_reauth_tokens: 2,
    mobile_auth_configuration: 1,
    wechat_app_credentials: 1,
    wechat_login_settings: 1,
    wechat_policy_publications: 1,
    mobile_policy_consents: 2,
    mobile_phone_identities: 2,
  });
  const after = { ...before, mobile_auth_challenges: 0, mobile_reauth_tokens: 0 };
  assertR6QuarantineCounts(before, after);
  for (const table of ['mobile_auth_challenges', 'mobile_reauth_tokens'])
    assert.throws(() => assertR6QuarantineCounts(before, { ...after, [table]: 1 }));
  for (const table of [
    'mobile_auth_configuration',
    'wechat_app_credentials',
    'wechat_login_settings',
    'wechat_policy_publications',
    'mobile_policy_consents',
    'mobile_phone_identities',
  ])
    assert.throws(() => assertR6QuarantineCounts(before, { ...after, [table]: 0 }));
  assert.throws(() => assertR6QuarantineCounts({ ...before, mobile_reauth_tokens: 0 }, after));
  const missing = { ...after };
  delete missing.mobile_auth_challenges;
  assert.throws(() => assertR6QuarantineCounts(before, missing));
});
test('mobile quarantine retains policy, key and phone ownership but revokes mobile credentials', () => {
  const before = {
    proofs: {
      mobile_auth_challenges: { rows: 6, sha256: 'challenges' },
      mobile_reauth_tokens: { rows: 2, sha256: 'reauth' },
      mobile_auth_configuration: { rows: 1, sha256: 'key' },
      wechat_app_credentials: { rows: 1, sha256: 'encrypted-app-secret' },
      wechat_login_settings: { rows: 1, sha256: 'settings' },
      wechat_policy_publications: { rows: 1, sha256: 'policies' },
      mobile_policy_consents: { rows: 2, sha256: 'consent' },
      mobile_phone_identities: { rows: 1, sha256: 'active' },
    },
    principals: [{ id: 'user', email: null, password_hash: null }],
    sessions: [{ id: 'session', user_id: 'user', revoked_at: null }],
    identities: [
      {
        id: 'phone',
        user_id: 'user',
        phone_hash: 'hmac',
        phone_last4: '1234',
        status: 'ACTIVE',
        version: 1,
        revoked_at: null,
        updated_at: 'before',
        created_at: 'before',
      },
    ],
  };
  const after = structuredClone(before);
  for (const t of ['mobile_auth_challenges', 'mobile_reauth_tokens'])
    after.proofs[t] = { rows: 0, sha256: 'empty' };
  after.proofs.mobile_phone_identities.sha256 = 'revoked';
  after.sessions[0].revoked_at = 'now';
  Object.assign(after.identities[0], {
    status: 'REVOKED',
    version: 2,
    revoked_at: 'now',
    updated_at: 'now',
  });
  assert.doesNotThrow(() => assertMobileAuthQuarantine(before, after));
  for (const [table, patch] of [
    ['mobile_phone_identities', { rows: 0 }],
    ['mobile_policy_consents', { sha256: 'tampered-consent' }],
    ['mobile_auth_configuration', { sha256: 'rotated-key' }],
    ['wechat_app_credentials', { sha256: 'changed-ciphertext' }],
    ['wechat_login_settings', { sha256: 'changed-switch' }],
    ['wechat_policy_publications', { sha256: 'changed-policy' }],
    ['mobile_reauth_tokens', { rows: 1 }],
  ]) {
    const bad = structuredClone(after);
    Object.assign(bad.proofs[table], patch);
    assert.throws(() => assertMobileAuthQuarantine(before, bad));
  }
  for (const [field, value] of [
    ['user_id', 'other-user'],
    ['phone_hash', 'new-hmac'],
    ['status', 'ACTIVE'],
    ['version', 1],
    ['revoked_at', null],
  ]) {
    const bad = structuredClone(after);
    bad.identities[0][field] = value;
    assert.throws(() => assertMobileAuthQuarantine(before, bad));
  }
  const liveSession = structuredClone(after);
  liveSession.sessions[0].revoked_at = null;
  assert.throws(() => assertMobileAuthQuarantine(before, liveSession));
});
test('mobile fixture rejects production and restore targets before DB access or provider initialization', async () => {
  const pool = {
    query() {
      assert.fail('unsafe capture must never query');
    },
  };
  for (const name of ['production', 'scb_restore_invalid'])
    await assert.rejects(
      captureMobileAuthRecovery({
        runtimePool: pool,
        readPool: pool,
        databaseUrl: 'postgresql://scb_runtime:synthetic@127.0.0.1/' + name,
        appOrigin: 'http://127.0.0.1:5173',
      }),
    );
});
test('R6 capture rejects production and restored targets before any DB writes or driver imports', async () => {
  const pool = {
    query() {
      assert.fail('unsafe capture must never query');
    },
  };
  for (const name of ['production', 'scb_restore_invalid'])
    await assert.rejects(
      captureR6({
        runtimePool: pool,
        readPool: pool,
        databaseUrl: 'postgresql://scb_runtime:synthetic@127.0.0.1/' + name,
        appOrigin: 'http://127.0.0.1:5173',
      }),
    );
});
