import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type {
  StorageCommandResult,
  StorageSettingsSnapshot,
} from '@small-city-basketball/contracts';
import { createApi } from '../src/app.js';
import { bootstrapOwner } from '../src/bootstrap-owner.js';
import { maintainPlatformOperator } from '../src/commerce/platform-operator.js';
import { migrate } from '../src/database/migrate.js';
import { SCB_FAN_MEDIA_SERVICE } from '../src/fan-media-controller.js';
import type { FanMediaService } from '../src/fan-media-service.js';
import { MemoryFanStore } from '../src/fan-media-store.js';
import { hashPassword } from '../src/security.js';
import type { CosObjectLocation, CosObjectStore, TencentCosOptions } from '../src/cos-storage.js';
import { ORIGIN, PASSWORD, call, data, error, login, testDatabaseUrl } from './support.js';
import type { Api, User } from './support.js';

// Production API connects as scb_runtime. The shared integration account is a
// superuser, so this suite owns a separate database and applies the runtime grants.
describe('storage settings under the scb_runtime role', { concurrent: false }, () => {
  const database = `scb_test_cosfix_${randomUUID().replaceAll('-', '')}`;
  const runtimePassword = randomBytes(18).toString('base64url');
  const destination = {
    bucket: 'synthetic-cosfix-12345',
    region: 'ap-guangzhou',
    prefix: 'scb-media/v1',
  };
  const credentials = {
    secretId: 'SYNTHETIC_COSFIX_ID',
    secretKey: 'SYNTHETIC_COSFIX_KEY',
  };
  let admin: Pool;
  let ownerPool: Pool;
  let runtime: Pool;
  let api: Api;
  let owner: User;
  let orgAdmin: User;
  let ordinary: User;
  let createdRole = false;
  const objects = new Map<string, Buffer>();
  let denyProbe = false;
  const factory = (options: TencentCosOptions): CosObjectStore => ({
    bucket: options.bucket,
    region: options.region,
    prefix: options.prefix,
    verifyConfiguration: async () => {
      if (denyProbe) throw new Error('synthetic probe failure');
    },
    put: async (key, body) => {
      objects.set(key, Buffer.from(body));
    },
    get: async ({ key }: CosObjectLocation) => Buffer.from(objects.get(key)!),
    delete: async ({ key }: CosObjectLocation) => {
      objects.delete(key);
    },
  });

  const snapshot = async () =>
    data<StorageSettingsSnapshot>(
      await call(api, 'get', '/v1/platform/storage', { cookie: owner.cookie }),
    );
  const write = (suffix: string, body: object) =>
    call(api, suffix === 'draft' ? 'put' : 'post', `/v1/platform/storage/${suffix}`, {
      cookie: owner.cookie,
      body,
    });

  beforeAll(async () => {
    vi.stubEnv('SCB_STORAGE_CONFIG_KEY', 'c3'.repeat(32));
    vi.stubEnv('SCB_STORAGE_CONFIG_KEY_FILE', undefined);
    const base = new URL(testDatabaseUrl());
    admin = new Pool({ connectionString: base.toString() });
    const role = await admin.query<{ exists: boolean }>(
      "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='scb_runtime') AS exists",
    );
    if (role.rows[0]?.exists) {
      throw new Error(
        'Storage runtime fixture refuses to adopt or alter an existing scb_runtime role',
      );
    }
    const quotedPassword = `'${runtimePassword.replaceAll("'", "''")}'`;
    await admin.query(
      `CREATE ROLE scb_runtime LOGIN PASSWORD ${quotedPassword} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`,
    );
    createdRole = true;
    await admin.query(`CREATE DATABASE "${database}"`);
    const ownerUrl = new URL(base);
    ownerUrl.pathname = `/${database}`;
    ownerPool = new Pool({ connectionString: ownerUrl.toString() });
    const applied = await migrate(ownerPool);
    expect(applied.slice(-15, -11)).toEqual([
      '064_fan_direct_upload.sql',
      '065_roster_personal_words.sql',
      '066_clubs.sql',
      '067_display_profiles.sql',
    ]);
    expect(applied.slice(-11)).toEqual([
      '068_club_member_avatars.sql',
      '069_roster_club_displays.sql',
      '070_fan_media_projects.sql',
      '071_fan_media_trash.sql',
      '072_fan_media_archive.sql',
      '073_event_channel_profiles.sql',
      '074_cloud_director_tests.sql',
      '075_organizer_workbench.sql',
      '076_yuwang02_official_tournament.sql',
      '077_schedule_notice.sql',
      '078_solo_live.sql',
    ]);
    expect(applied).toHaveLength(78);
    await ownerPool.query('REVOKE ALL ON SCHEMA public FROM PUBLIC');
    await ownerPool.query('GRANT USAGE ON SCHEMA public TO scb_runtime');
    await admin.query(`GRANT CONNECT ON DATABASE "${database}" TO scb_runtime`);
    const manifest = JSON.parse(
      await readFile(
        new URL('../../../packages/contracts/runtime-privileges.json', import.meta.url),
        'utf8',
      ),
    ) as {
      tables: Record<
        string,
        { privileges: string[]; updateColumns: string[]; selectColumns?: string[] }
      >;
      functions: Record<string, string[]>;
    };
    for (const [table, rule] of Object.entries(manifest.tables)) {
      await ownerPool.query(`REVOKE ALL ON TABLE public.${table} FROM PUBLIC, scb_runtime`);
      if (rule.privileges.length)
        await ownerPool.query(
          `GRANT ${rule.privileges.join(',')} ON TABLE public.${table} TO scb_runtime`,
        );
      if (rule.selectColumns?.length)
        await ownerPool.query(
          `GRANT SELECT (${rule.selectColumns.join(',')}) ON TABLE public.${table} TO scb_runtime`,
        );
      if (rule.updateColumns.length)
        await ownerPool.query(
          `GRANT UPDATE (${rule.updateColumns.join(',')}) ON TABLE public.${table} TO scb_runtime`,
        );
    }
    await ownerPool.query('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC');
    for (const [signature, privileges] of Object.entries(manifest.functions)) {
      if (privileges.includes('EXECUTE'))
        await ownerPool.query(`GRANT EXECUTE ON FUNCTION public.${signature} TO scb_runtime`);
    }
    const privilege = (
      await ownerPool.query<{
        can_select: boolean;
        table_update: boolean;
        column_update: boolean;
      }>(
        `SELECT has_table_privilege('scb_runtime','platform_operators','SELECT') AS can_select,
                has_table_privilege('scb_runtime','platform_operators','UPDATE') AS table_update,
                has_any_column_privilege('scb_runtime','platform_operators','UPDATE') AS column_update`,
      )
    ).rows[0];
    expect(privilege).toEqual({ can_select: true, table_update: false, column_update: false });

    const email = `cosfix-owner-${randomUUID().slice(0, 8)}@example.test`;
    await bootstrapOwner(ownerPool, {
      email,
      password: PASSWORD,
      displayName: '合成平台管理员',
      organizationName: '合成接收机构',
    });
    await maintainPlatformOperator(ownerPool, {
      email,
      status: 'ACTIVE',
      reason: 'Synthetic COS-FIX runtime fixture',
    });
    const runtimeUrl = new URL(ownerUrl);
    runtimeUrl.username = 'scb_runtime';
    runtimeUrl.password = runtimePassword;
    runtime = new Pool({ connectionString: runtimeUrl.toString() });
    expect((await runtime.query<{ current_user: string }>('SELECT current_user')).rows[0]).toEqual({
      current_user: 'scb_runtime',
    });
    await expect(
      runtime.query("UPDATE platform_operators SET reason=reason WHERE status='ACTIVE'"),
    ).rejects.toMatchObject({ code: '42501' });

    api = await createApi({
      databaseUrl: runtimeUrl.toString(),
      appOrigin: ORIGIN,
      backgroundWorkersEnabled: false,
      storageSettings: { storeFactory: factory },
      fanStore: new MemoryFanStore(),
    });
    const ownerRow = (
      await ownerPool.query<{ id: string; org_id: string }>(
        `SELECT u.id, m.org_id FROM users u JOIN organization_memberships m ON m.user_id=u.id WHERE u.email=$1`,
        [email],
      )
    ).rows[0]!;
    owner = {
      id: ownerRow.id,
      orgId: ownerRow.org_id,
      email,
      cookie: '',
    };
    owner.cookie = await login(api, owner);

    const makeUser = async (label: string, membership: boolean) => {
      const id = randomUUID();
      const userEmail = `cosfix-${label}-${randomUUID().slice(0, 8)}@example.test`;
      await ownerPool.query(
        'INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)',
        [id, userEmail, label, await hashPassword(PASSWORD)],
      );
      if (membership)
        await ownerPool.query(
          `INSERT INTO organization_memberships(org_id,user_id,role,status) VALUES($1,$2,'ORG_ADMIN','ACTIVE')`,
          [owner.orgId, id],
        );
      const user = { id, orgId: owner.orgId, email: userEmail, cookie: '' };
      user.cookie = await login(api, user);
      return user;
    };
    orgAdmin = await makeUser('机构管理员', true);
    ordinary = await makeUser('普通用户', false);
  }, 180_000);

  afterAll(async () => {
    await api?.app.close();
    await api?.pool.end();
    await runtime?.end();
    await ownerPool?.end();
    if (admin) {
      await admin.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()`,
        [database],
      );
      await admin.query(`DROP DATABASE IF EXISTS "${database}"`);
      if (createdRole) await admin.query('DROP ROLE IF EXISTS scb_runtime');
      await admin.end();
    }
    vi.unstubAllEnvs();
  }, 30_000);

  test('an active platform operator reads the empty storage state', async () => {
    const state = await snapshot();
    expect(state).toMatchObject({
      canManage: true,
      version: 0,
      draft: null,
      quarantined: false,
      keyConfigured: true,
    });
    expect(state.active.version).toBeNull();
    expect(JSON.stringify(state)).not.toContain(credentials.secretId);
  });

  test('storage routes reject missing, ordinary, organization and revoked identities', async () => {
    error(await call(api, 'get', '/v1/platform/storage'), 401);
    error(await call(api, 'get', '/v1/platform/storage', { cookie: ordinary.cookie }), 403);
    error(await call(api, 'get', '/v1/platform/storage', { cookie: orgAdmin.cookie }), 403);
    await maintainPlatformOperator(ownerPool, {
      email: owner.email,
      status: 'DISABLED',
      reason: 'Synthetic COS-FIX disable',
    });
    error(await call(api, 'get', '/v1/platform/storage', { cookie: owner.cookie }), 403);
    await maintainPlatformOperator(ownerPool, {
      email: owner.email,
      status: 'ACTIVE',
      reason: 'Synthetic COS-FIX restore',
    });
    const revoked = owner.cookie;
    await call(api, 'post', '/v1/auth/logout', { cookie: revoked });
    error(await call(api, 'get', '/v1/platform/storage', { cookie: revoked }), 401);
    owner.cookie = await login(api, owner);
  });

  test('revoking the operator waits for the user lock and then denies the next read', async () => {
    const holder = await ownerPool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner.id]);
      const pending = call(api, 'get', '/v1/platform/storage', { cookie: owner.cookie });
      await holder.query(
        "UPDATE platform_operators SET status='DISABLED', updated_at=clock_timestamp() WHERE user_id=$1",
        [owner.id],
      );
      await holder.query('COMMIT');
      error(await pending, 403);
    } finally {
      holder.release();
    }
    await maintainPlatformOperator(ownerPool, {
      email: owner.email,
      status: 'ACTIVE',
      reason: 'Synthetic COS-FIX restore after lock',
    });
  });

  test('draft, probe, activation and destination lock work without returning secrets', async () => {
    error(
      await write('draft', {
        commandId: randomUUID(),
        expectedVersion: 0,
        ...destination,
        secretId: credentials.secretId,
      }),
      422,
    );
    const commandId = randomUUID();
    const saved = data<StorageCommandResult>(
      await write('draft', {
        commandId,
        expectedVersion: 0,
        ...destination,
        ...credentials,
      }),
    );
    expect(saved.status).toBe('SUCCEEDED');
    const replay = data<StorageCommandResult>(
      await write('draft', {
        commandId,
        expectedVersion: 0,
        ...destination,
        ...credentials,
      }),
    );
    expect(replay).toEqual(saved);
    error(
      await write('draft', {
        commandId: randomUUID(),
        expectedVersion: 0,
        ...destination,
        ...credentials,
      }),
      409,
    );
    const kept = data<StorageCommandResult>(
      await write('draft', {
        commandId: randomUUID(),
        expectedVersion: 1,
        ...destination,
      }),
    );
    expect(kept.status).toBe('SUCCEEDED');
    const draft = await snapshot();
    expect(draft.draft).toMatchObject({ ...destination, credentialsConfigured: true });
    expect(JSON.stringify(draft)).not.toContain(credentials.secretKey);

    error(
      await write('activation', {
        commandId: randomUUID(),
        expectedVersion: draft.version,
        configVersion: draft.draft!.version,
        testId: randomUUID(),
        privatePolicyConfirmed: true,
      }),
      409,
    );

    denyProbe = true;
    const failed = data<StorageCommandResult>(
      await write('tests', {
        commandId: randomUUID(),
        configVersion: draft.draft!.version,
        confirmCloudTest: true,
      }),
    );
    expect(failed.status).toBe('FAILED');
    denyProbe = false;
    await new Promise((resolve) => setTimeout(resolve, 31_000));
    const tested = data<StorageCommandResult>(
      await write('tests', {
        commandId: randomUUID(),
        configVersion: draft.draft!.version,
        confirmCloudTest: true,
      }),
    );
    expect(tested.status).toBe('SUCCEEDED');
    const ready = await snapshot();
    const activated = data<StorageCommandResult>(
      await write('activation', {
        commandId: randomUUID(),
        expectedVersion: ready.version,
        configVersion: ready.draft!.version,
        testId: tested.testId,
        privatePolicyConfirmed: true,
      }),
    );
    expect(activated.status).toBe('SUCCEEDED');
    const active = await snapshot();
    expect(active.active).toMatchObject({
      provider: 'COS',
      source: 'ADMIN',
      applied: true,
      destination,
    });
    const receipt = data<StorageCommandResult>(
      await call(api, 'get', `/v1/platform/storage/operations/${tested.commandId}`, {
        cookie: owner.cookie,
      }),
    );
    expect(receipt.status).toBe('SUCCEEDED');
    for (const body of [saved, draft, active, receipt]) {
      const text = JSON.stringify(body);
      expect(text).not.toContain(credentials.secretId);
      expect(text).not.toContain(credentials.secretKey);
    }

    const objectId = randomUUID();
    await ownerPool.query(
      `INSERT INTO media_cos_objects(id,org_id,bucket,region,object_key)
       VALUES($1,$2,$3,$4,$5)`,
      [
        objectId,
        owner.orgId,
        destination.bucket,
        destination.region,
        `${destination.prefix}/${owner.orgId}/${objectId}/${randomUUID()}`,
      ],
    );
    const locked = await snapshot();
    expect(locked.destinationLocked).toBe(true);
    error(
      await write('draft', {
        commandId: randomUUID(),
        expectedVersion: locked.version,
        bucket: 'synthetic-other-12345',
        region: destination.region,
        prefix: destination.prefix,
      }),
      409,
    );
  }, 60_000);

  test('missing root key and restore quarantine stay closed', async () => {
    vi.stubEnv('SCB_STORAGE_CONFIG_KEY', undefined);
    const missing = await snapshot();
    expect(missing.keyConfigured).toBe(false);
    error(
      await write('draft', {
        commandId: randomUUID(),
        expectedVersion: missing.version,
        ...destination,
        ...credentials,
      }),
      503,
    );
    vi.stubEnv('SCB_STORAGE_CONFIG_KEY', 'c3'.repeat(32));
    await ownerPool.query(
      `INSERT INTO audit_logs(id,org_id,actor_id,action,resource_type,resource_id,metadata)
       VALUES($1,NULL,$2,'RESTORE_QUARANTINE','restore',$3,'{}'::jsonb)`,
      [randomUUID(), owner.id, randomUUID()],
    );
    const quarantined = await snapshot();
    expect(quarantined.quarantined).toBe(true);
    error(
      await write('draft', {
        commandId: randomUUID(),
        expectedVersion: quarantined.version,
        ...destination,
      }),
      503,
    );
    await ownerPool.query("DELETE FROM audit_logs WHERE action='RESTORE_QUARANTINE'");
  });

  test('intake, library and uploads stay available to the runtime role', async () => {
    const intake = data<{ configured: boolean; canEdit: boolean }>(
      await call(api, 'get', `/v1/orgs/${owner.orgId}/fan-media/intake`, { cookie: owner.cookie }),
    );
    expect(intake.configured).toBe(false);
    expect(intake.canEdit).toBe(true);
    const saved = data<{ orgId: string }>(
      await call(api, 'put', `/v1/orgs/${owner.orgId}/fan-media/intake`, {
        cookie: owner.cookie,
        body: { orgId: owner.orgId, autoWhenSingleOrg: false },
      }),
    );
    expect(saved.orgId).toBe(owner.orgId);
    error(
      await call(api, 'get', `/v1/orgs/${owner.orgId}/fan-media/intake`, {
        cookie: ordinary.cookie,
      }),
      404,
    );

    const otherOrg = randomUUID();
    await ownerPool.query(`INSERT INTO organizations(id,name) VALUES($1,'另一合成机构')`, [
      otherOrg,
    ]);
    error(
      await call(api, 'put', `/v1/orgs/${owner.orgId}/fan-media/intake`, {
        cookie: orgAdmin.cookie,
        body: { orgId: owner.orgId, autoWhenSingleOrg: false },
      }),
      403,
    );

    const photo = await sharp({
      create: { width: 16, height: 12, channels: 3, background: { r: 20, g: 40, b: 80 } },
    })
      .jpeg()
      .toBuffer();
    const video = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypisom'), Buffer.alloc(24, 7)]);
    const upload = async (filename: string, kind: 'image' | 'video', body: Buffer, extra = {}) => {
      const created = data<{ id: string; source: string; eventId: string | null }>(
        await call(api, 'post', '/v1/fan-media/assets', {
          cookie: ordinary.cookie,
          body: {
            clientBatchId: randomUUID(),
            clientAssetId: randomUUID(),
            filename,
            kind,
            byteLength: body.length,
            durationMs: kind === 'video' ? 1200 : null,
            ...extra,
          },
        }),
        201,
      );
      data(
        await call(api, 'put', `/v1/fan-media/assets/${created.id}/parts/1`, {
          cookie: ordinary.cookie,
          headers: {
            'Content-Type': 'application/octet-stream',
            'x-part-sha256': createHash('sha256').update(body).digest('hex'),
          },
          body,
        }),
      );
      const done = data<{ status: string; uploadedAt: string | null }>(
        await call(api, 'post', `/v1/fan-media/assets/${created.id}/complete`, {
          cookie: ordinary.cookie,
        }),
      );
      expect(done.status).toBe('pending_review');
      expect(done.uploadedAt).toEqual(expect.any(String));
      return created;
    };
    const direct = await upload('现场.jpg', 'image', photo);
    expect(direct).toMatchObject({ source: 'DIRECT', eventId: null });
    const clip = await upload('现场.mp4', 'video', video);

    const path = `/v1/orgs/${owner.orgId}/fan-media/projects`;
    const draft = {
      id: randomUUID(),
      name: '选片项目',
      version: 0,
      shots: [{ assetId: direct.id, startMs: 0, endMs: null, note: '现场' }],
    };
    for (const version of [0, 1]) {
      expect(
        data(
          await call(api, 'post', path, {
            headers: { 'X-Project-User': owner.id },
            cookie: owner.cookie,
            body: { ...draft, version },
          }),
        ),
      ).toEqual({ ...draft, version: version + 1 });
    }
    expect(
      data(
        await call(api, 'get', path, {
          headers: { 'X-Project-User': owner.id },
          cookie: owner.cookie,
        }),
      ),
    ).toEqual({
      projects: [{ ...draft, version: 2 }],
    });
    await expect(
      runtime.query('UPDATE fan_media_projects SET user_id=user_id'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(runtime.query('DELETE FROM fan_media_projects')).rejects.toMatchObject({
      code: '42501',
    });

    error(
      await call(api, 'post', '/v1/fan-media/assets', {
        cookie: ordinary.cookie,
        body: {
          clientBatchId: randomUUID(),
          clientAssetId: randomUUID(),
          filename: '赛事.jpg',
          kind: 'image',
          byteLength: photo.length,
          publicEventId: 'A'.repeat(43),
        },
      }),
      404,
    );

    const library = data<{ items: { id: string }[] }>(
      await call(api, 'get', `/v1/orgs/${owner.orgId}/fan-media/library`, { cookie: owner.cookie }),
    );
    expect(library.items.some((item) => item.id === direct.id)).toBe(true);
    error(
      await call(api, 'get', `/v1/orgs/${owner.orgId}/fan-media/items/${direct.id}/preview`, {
        cookie: ordinary.cookie,
      }),
      404,
    );
    const preview = await call(
      api,
      'get',
      `/v1/orgs/${owner.orgId}/fan-media/items/${direct.id}/preview`,
      { cookie: owner.cookie },
    );
    expect(preview.status).toBe(200);

    // FANUI12 must run as the production runtime role, not only a migration owner.
    const media = `/v1/orgs/${owner.orgId}/fan-media`;
    const change = (route: string, body: object) =>
      call(api, 'post', media + route, { cookie: owner.cookie, body });
    const read = (route: string) => call(api, 'get', media + route, { cookie: owner.cookie });
    const ids = [clip.id];
    data(
      await change('/archive', {
        action: 'edit',
        ids,
        name: '新片名',
        note: '开幕式',
        tags: ['开场'],
      }),
    );
    data(
      await change('/archive', {
        action: 'assign',
        ids,
        eventId: null,
        matchId: null,
        day: '2026-12-31',
      }),
    );
    const catalog = data<{ items: { id: string; inUse: boolean }[] }>(await read('/archive'));
    expect(catalog.items.find((item) => item.id === clip.id)).toMatchObject({
      archiveName: '新片名',
      day: '2026-12-31',
      inUse: false,
    });
    expect(catalog.items.find((item) => item.id === direct.id)?.inUse).toBe(true);
    error(await change('/trash', { action: 'trash', ids: [direct.id] }), 409);
    data(await change('/trash', { action: 'trash', ids }));
    data(await change('/trash', { action: 'restore', ids }));
    data(await change('/trash', { action: 'trash', ids }));
    const bin = data<{ items: { trashedAt: string }[] }>(await read('/trash'));
    expect(bin.items).toHaveLength(1);
    data(
      await change('/trash', {
        action: 'purge',
        ids,
        confirm: '永久删除',
        trashedAt: bin.items[0]!.trashedAt,
      }),
    );
    const worker = api.app.get<FanMediaService>(SCB_FAN_MEDIA_SERVICE);
    expect(await worker.sweepTrash()).toEqual({ purged: 1, failed: 0 });
    expect(data(await read('/trash'))).toMatchObject({ total: 0, items: [] });
    const history = data<{ items: { action: string }[] }>(await read('/archive/history'));
    expect(history.items[0]?.action).toBe('永久清理');
    await expect(runtime.query('DELETE FROM fan_media_assets')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(
      runtime.query('UPDATE fan_media_operations SET reason=reason'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(runtime.query('DELETE FROM fan_media_operations')).rejects.toMatchObject({
      code: '42501',
    });
  });
});
