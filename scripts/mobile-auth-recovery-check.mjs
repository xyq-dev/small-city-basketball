import assert from 'node:assert/strict';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { exactTableRows } from '../ops/recovery/fingerprint-rows.mjs';
import { assertExpansionTarget } from './expansion-recovery-check.mjs';

export const MOBILE_AUTH_EPHEMERAL_TABLES = Object.freeze([
  'mobile_auth_challenges',
  'mobile_reauth_tokens',
]);
const tables = Object.freeze([
  'mobile_auth_configuration',
  'wechat_app_credentials',
  'wechat_login_settings',
  'wechat_policy_publications',
  'mobile_phone_identities',
  'mobile_policy_consents',
  ...MOBILE_AUTH_EPHEMERAL_TABLES,
]);

// Only this isolated checker derives a nonsecret test key from its synthetic
// principals. No production configuration, provider call or key file is involved.
const appId = 'wx0000000000000001';
const appSecret = 'SYNTHETIC_RECOVERY_SECRET';
const fixtureKey = (ids) =>
  createHash('sha256')
    .update('synthetic-wxkey01:' + ids.join(':'))
    .digest();

async function snapshot(readPool, userIds) {
  const { credentialRow, openCredential } =
    await import('../apps/api/dist/wechat-credentials/store.js');
  const c = await readPool.connect();
  try {
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await c.query("SET LOCAL TIME ZONE 'UTC'");
    const row = await credentialRow(c);
    assert.ok(row, 'Missing encrypted WeChat recovery fixture');
    const opened = openCredential(row, fixtureKey(userIds));
    assert.ok(opened.appId === appId && opened.appSecret === appSecret, 'WeChat recovery mismatch');
    const proofs = {};
    let identities;
    for (const t of tables) {
      const rows = await exactTableRows(c, t);
      const hash = createHash('sha256');
      for (const { value } of rows) hash.update(value).update('\n');
      proofs[t] = { rows: rows.length, sha256: hash.digest('hex') };
      if (t === 'mobile_phone_identities') identities = rows.map(({ value }) => JSON.parse(value));
    }
    const principals = (
      await c.query(
        'SELECT id,email,password_hash,login_name,status FROM users WHERE id=ANY($1::uuid[]) ORDER BY id',
        [userIds],
      )
    ).rows;
    const sessions = (
      await c.query(
        `SELECT id,user_id,revoked_at::text FROM sessions WHERE user_id=ANY($1::uuid[]) ORDER BY id`,
        [userIds],
      )
    ).rows;
    await c.query('COMMIT');
    return { proofs, identities, principals, sessions };
  } catch (error) {
    await c.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    c.release();
  }
}

/** Deliberately call the actual authentication service against the guarded isolated
 * runtime database, using injected, purely in-memory provider transports. No flags
 * are changed on the HTTP API and no external SMS/WeChat requests are made. */
export async function captureMobileAuthRecovery(context) {
  await assertExpansionTarget(context);
  const { MobileAuthService } = await import('../apps/api/dist/mobile-auth-service.js');
  const { validateMobilePolicy } = await import('../apps/api/dist/mobile-policy.js');
  const document = {
    approved: true,
    version: 'synthetic-recovery-v6',
    effectiveDate: '2020-01-01',
    operatorName: '隔离恢复验收合成主体',
    contact: 'fixture-privacy@scb.invalid',
    terms: '仅用于隔离数据库恢复验收的合成服务协议。'.repeat(10),
    privacy: '仅用于隔离数据库恢复验收的合成隐私政策。'.repeat(10),
  };
  const policy = validateMobilePolicy(document);
  const openid = 'synthetic-' + randomUUID();
  const codes = new Set();
  const sent = new Map();
  const service = new MobileAuthService(
    context.runtimePool,
    {
      databaseUrl: context.databaseUrl,
      appOrigin: context.appOrigin,
      participantRegistrationEnabled: true,
      backgroundWorkersEnabled: false,
    },
    {
      wechatEnabled: true,
      phoneEnabled: true,
      registrationEnabled: true,
      policy,
      // This deliberately nonsecret key matches mobile-auth-v6.integration.test.ts,
      // whose isolated acceptance database may already have pinned its fingerprint.
      // Never replace an existing fingerprint or load a production key here.
      hmacKey: Buffer.alloc(32, 17),
      wechatConfiguration: { enabled: true, appId, appSecret },
      exchange: {
        async exchange(code) {
          assert.ok(codes.delete(code), 'Only synthetic one-time WeChat codes can be exchanged');
          return { appId, openid };
        },
      },
      sms: {
        async send(phone, otp) {
          assert.ok(!sent.has(phone));
          sent.set(phone, otp);
        },
      },
    },
  );
  await service.assertConfiguration();
  const ip = 'isolated-mobile-recovery:' + randomUUID();
  const agreement = { version: policy.version, digest: policy.digest, consent: true };
  const challenge = (method, purpose, extra, cookie) =>
    service.challenge(cookie, { method, purpose, consent: true, ...extra }, ip);
  const verify = ({ challengeId, state }, code, cookie, phone) =>
    service.verify(cookie, { challengeId, state, code, ...(phone ? { phone } : {}) }, ip);
  const wechatCode = () => {
    const code = 'synthetic_' + randomUUID();
    codes.add(code);
    return code;
  };
  const nextPhone = () => '+86199' + String(randomInt(10000000, 100000000));
  const wx = await verify(await challenge('WECHAT', 'LOGIN', { agreement }), wechatCode());
  assert.equal(wx.kind, 'LOGIN');
  assert.equal(wx.session.user.email, null);
  const cookie = 'scb.sid=' + wx.token;
  const proof = await verify(
    await challenge('WECHAT', 'REAUTH', { action: 'BIND' }, cookie),
    wechatCode(),
    cookie,
  );
  assert.equal(proof.kind, 'REAUTH');
  const boundPhone = nextPhone();
  const bind = await challenge(
    'PHONE',
    'BIND',
    { phone: boundPhone, reauthToken: proof.reauthToken },
    cookie,
  );
  const bound = await verify(bind, sent.get(boundPhone), cookie, boundPhone);
  assert.equal(bound.kind, 'BIND');
  assert.equal(bound.status.phoneBound, true);
  assert.equal(bound.status.wechatBound, true);

  // A separate phone-only principal exercises registration without fake credentials.
  let phone = nextPhone();
  while (phone === boundPhone) phone = nextPhone();
  const phoneLogin = await challenge('PHONE', 'LOGIN', { agreement, phone });
  const authenticated = await verify(phoneLogin, sent.get(phone), undefined, phone);
  assert.equal(authenticated.kind, 'LOGIN');
  assert.equal(authenticated.session.user.email, null);

  // Retain an unconsumed step-up proof and a pending challenge so quarantine
  // must invalidate live credentials as well as completed historical attempts.
  const stepUp = await verify(
    await challenge('WECHAT', 'REAUTH', { action: 'CLOSE_REQUEST' }, cookie),
    wechatCode(),
    cookie,
  );
  assert.equal(stepUp.kind, 'REAUTH');
  await challenge('WECHAT', 'LOGIN', { agreement });
  const userIds = [wx.session.user.id, authenticated.session.user.id].sort();
  const { seal } = await import('../apps/api/dist/wechat-credentials/store.js');
  const { ciphertext, nonce, tag } = seal(appId, appSecret, 1, fixtureKey(userIds));
  await context.runtimePool.query(
    'INSERT INTO wechat_app_credentials(app_id,version,ciphertext,nonce,tag) VALUES($1,1,$2,$3,$4)',
    [appId, ciphertext, nonce, tag],
  );
  await context.runtimePool.query(
    'INSERT INTO wechat_policy_publications(version,policy,digest) VALUES($1,$2,$3)',
    [policy.version, document, policy.digest],
  );
  await context.runtimePool.query(
    'UPDATE wechat_login_settings SET revision=revision+1,published_version=$1 WHERE singleton',
    [policy.version],
  );
  const saved = await snapshot(context.readPool, userIds);
  for (const t of tables) assert.ok(saved.proofs[t].rows > 0, t + ' requires real acceptance rows');
  assert.equal(saved.principals.length, 2);
  for (const principal of saved.principals) {
    assert.equal(principal.email, null);
    assert.equal(principal.password_hash, null);
    assert.equal(principal.login_name, null);
    assert.equal(principal.status, 'ACTIVE');
  }
  assert.equal(saved.sessions.length, 2);
  for (const session of saved.sessions) assert.equal(session.revoked_at, null);
  assert.equal(
    saved.identities.filter(
      ({ user_id, status }) => userIds.includes(user_id) && status === 'ACTIVE',
    ).length,
    2,
  );
  return { userIds, ...saved };
}

export function assertMobileAuthQuarantine(before, after) {
  assert.deepEqual(Object.keys(after.proofs).sort(), Object.keys(before.proofs).sort());
  for (const t of tables) {
    assert.ok(before.proofs[t].rows > 0, t + ' needs a real acceptance fixture');
    if (MOBILE_AUTH_EPHEMERAL_TABLES.includes(t))
      assert.equal(after.proofs[t].rows, 0, t + ' must be invalidated after restore');
    else if (t === 'mobile_phone_identities')
      assert.equal(after.proofs[t].rows, before.proofs[t].rows);
    else
      assert.deepEqual(after.proofs[t], before.proofs[t], t + ' immutable evidence must survive');
  }
  assert.deepEqual(after.principals, before.principals);
  assert.equal(after.sessions.length, before.sessions.length);
  for (const prior of before.sessions) {
    const current = after.sessions.find(({ id }) => id === prior.id);
    assert.ok(current?.revoked_at, 'Restored mobile session must be revoked');
    assert.equal(current.user_id, prior.user_id);
    if (prior.revoked_at !== null) assert.equal(current.revoked_at, prior.revoked_at);
  }
  assert.equal(after.identities.length, before.identities.length);
  for (const prior of before.identities) {
    const current = after.identities.find(({ id }) => id === prior.id);
    assert.ok(current, 'Phone ownership tombstone must survive');
    if (prior.status === 'REVOKED') {
      assert.deepEqual(current, prior);
    } else {
      assert.equal(current.status, 'REVOKED');
      assert.equal(current.version, prior.version + 1);
      assert.ok(current.revoked_at);
      assert.equal(current.updated_at, current.revoked_at);
      // Only the explicit revocation fields may change.
      const immutable = ({ status, version, revoked_at, updated_at, ...rest }) => rest;
      assert.deepEqual(immutable(current), immutable(prior));
    }
  }
}

export async function verifyMobileAuthRecovery({ readPool, saved, quarantined = false }) {
  const { userIds, ...before } = saved;
  const after = await snapshot(readPool, userIds);
  if (quarantined) assertMobileAuthQuarantine(before, after);
  else assert.deepEqual(after, before, 'All mobile-auth rows must survive restart/backup exactly');
}
