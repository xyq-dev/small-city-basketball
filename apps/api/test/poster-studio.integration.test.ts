import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { functionSql, loadManifest } from '../../../ops/db/privileges.mjs';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { call, error, ORIGIN, testDatabaseUrl } from './support.js';

const path = '/v1/platform/poster-studio/images';
const body = { prompt: '合成篮球海报', quality: 'medium' };
const syntheticKey = 'sk-synthetic-test-only';

describe(
  'platform poster studio HTTP permissions and multi-instance concurrency',
  { concurrent: false },
  () => {
    const schema = `scb_poster_${randomUUID().replaceAll('-', '')}`;
    let admin: Pool;
    let pool: Pool;
    let api: Awaited<ReturnType<typeof createApi>>;
    let second: Awaited<ReturnType<typeof createApi>>;
    let cookie: string;
    let operatorId: string;
    let otherCookie: string;
    let ownerCookie: string;
    let revokedCookie: string;
    let expiredCookie: string;
    let png: Buffer;
    let configured = true;
    let timeoutMs = 240_000;
    const transport = vi.fn<typeof fetch>();
    const response = () => Response.json({ data: [{ b64_json: png.toString('base64') }] });

    beforeAll(async () => {
      png = await sharp({ create: { width: 2, height: 3, channels: 3, background: '#ff9900' } })
        .png()
        .toBuffer();
      const url = new URL(testDatabaseUrl());
      admin = new Pool({ connectionString: url.toString() });
      await admin.query(`CREATE SCHEMA "${schema}"`);
      url.searchParams.set('options', `-c search_path=${schema}`);
      const databaseUrl = url.toString();
      pool = new Pool({ connectionString: databaseUrl, max: 4 });
      await migrate(pool);
      const user = async (platform: boolean) => {
        const id = randomUUID();
        const session = randomUUID();
        const token = randomBytes(32).toString('base64url');
        await pool.query(
          'INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)',
          [id, `${id}@example.test`, 'Synthetic fixture', 'x'.repeat(100)],
        );
        await pool.query(
          "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '1 hour')",
          [session, id, createHash('sha256').update(token).digest('hex')],
        );
        if (platform)
          await pool.query(
            "INSERT INTO platform_operators(user_id,status,maintenance_actor_id,reason) VALUES($1,'ACTIVE',$2,'Synthetic fixture')",
            [id, randomUUID()],
          );
        return { id, session, cookie: `scb.sid=${token}` };
      };
      const operator = await user(true);
      cookie = operator.cookie;
      operatorId = operator.id;
      otherCookie = (await user(true)).cookie;
      const owner = await user(false);
      ownerCookie = owner.cookie;
      const org = randomUUID();
      await pool.query('INSERT INTO organizations(id,name) VALUES($1,$2)', [org, 'Synthetic org']);
      await pool.query(
        "INSERT INTO organization_memberships(org_id,user_id,role) VALUES($1,$2,'ORG_OWNER')",
        [org, owner.id],
      );
      const revoked = await user(true);
      revokedCookie = revoked.cookie;
      await pool.query('UPDATE sessions SET revoked_at=clock_timestamp() WHERE id=$1', [
        revoked.session,
      ]);
      const expired = await user(true);
      expiredCookie = expired.cookie;
      await pool.query(
        "UPDATE sessions SET created_at=clock_timestamp()-interval '1 hour',expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
        [expired.session],
      );
      const settings = {
        databaseUrl,
        appOrigin: ORIGIN,
        backgroundWorkersEnabled: false,
        posterStudio: {
          config: () => (configured ? { apiKey: syntheticKey } : {}),
          transport,
          get timeoutMs() {
            return timeoutMs;
          },
        },
      };
      api = await createApi(settings);
      second = await createApi(settings);
      transport.mockImplementation(async () => response());
    });

    afterEach(() => {
      configured = true;
      timeoutMs = 240_000;
      transport.mockReset().mockImplementation(async () => response());
    });
    afterAll(async () => {
      for (const instance of [api, second])
        if (instance) {
          await instance.app.close();
          await instance.pool.end();
        }
      await pool?.end();
      if (admin) {
        await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
        await admin.end();
      }
    });

    it('requires a live SCB Cookie platform operator; hosting headers and ORG_OWNER grant nothing', async () => {
      for (const method of ['get', 'post'] as const) {
        for (const denied of [undefined, revokedCookie, expiredCookie]) {
          const result = await call(api, method, path, {
            cookie: denied,
            body: method === 'post' ? body : undefined,
            headers: { 'oai-authenticated-user-id': operatorId },
          });
          error(result, 401);
        }
        error(
          await call(api, method, path, {
            cookie: ownerCookie,
            body: method === 'post' ? body : undefined,
            headers: { 'oai-authenticated-user-id': operatorId },
          }),
          403,
        );
      }
      expect(transport).not.toHaveBeenCalled();
    });

    it('status is local, raw JSON, masked and unconfigured operation never calls upstream', async () => {
      const result = await call(api, 'get', path, { cookie });
      expect(result.status).toBe(200);
      expect(result.body).toEqual({ configured: true, size: '1152x2048' });
      expect(result.headers['cache-control']).toBe('no-store');
      expect(JSON.stringify(result.body)).not.toContain(syntheticKey);
      configured = false;
      expect((await call(api, 'get', path, { cookie })).body).toEqual({
        configured: false,
        size: '1152x2048',
      });
      const denied = await call(api, 'post', path, { cookie, body });
      error(denied, 503);
      expect(denied.body.error.code).toBe('NOT_CONFIGURED');
      expect(transport).not.toHaveBeenCalled();
    });

    it('works through a real least-privilege runtime connection without UPDATE on platform operators', async () => {
      const role = `scb_poster_runtime_${randomUUID().replaceAll('-', '')}`;
      const password = randomBytes(32).toString('hex'); // Synthetic, isolated test login only.
      const manifest = await loadManifest();
      let runtime: Awaited<ReturnType<typeof createApi>> | undefined;
      await pool.query(
        `CREATE ROLE "${role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '${password}'`,
      );
      try {
        await pool.query(`GRANT USAGE ON SCHEMA "${schema}" TO "${role}"`);
        for (const [table, rule] of Object.entries(manifest.tables)) {
          const name = `"${schema}"."${table}"`;
          if (rule.privileges.length)
            await pool.query(`GRANT ${rule.privileges.join(',')} ON TABLE ${name} TO "${role}"`);
          if (rule.selectColumns?.length)
            await pool.query(
              `GRANT SELECT (${rule.selectColumns.map((column) => `"${column}"`).join(',')}) ON TABLE ${name} TO "${role}"`,
            );
          if (rule.updateColumns.length)
            await pool.query(
              `GRANT UPDATE (${rule.updateColumns.map((column) => `"${column}"`).join(',')}) ON TABLE ${name} TO "${role}"`,
            );
        }
        await pool.query(
          `REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA "${schema}" FROM PUBLIC`,
        );
        for (const [signature, privileges] of Object.entries(manifest.functions)) {
          if (privileges.includes('EXECUTE'))
            await pool.query(
              `GRANT EXECUTE ON FUNCTION ${functionSql(signature).replace(/^public\./, `"${schema}".`)} TO "${role}"`,
            );
        }
        const url = new URL(pool.options.connectionString!);
        url.username = role;
        url.password = password;
        runtime = await createApi({
          databaseUrl: url.toString(),
          appOrigin: ORIGIN,
          backgroundWorkersEnabled: false,
          posterStudio: { config: () => ({ apiKey: syntheticKey }), transport },
        });
        expect(
          (await runtime.pool.query('SELECT current_user AS role,session_user AS login')).rows[0],
        ).toEqual({ role, login: role });
        expect(
          (
            await runtime.pool.query(
              "SELECT has_table_privilege(current_user,'platform_operators','UPDATE') AS table_update,has_any_column_privilege(current_user,'platform_operators','UPDATE') AS column_update",
            )
          ).rows[0],
        ).toEqual({ table_update: false, column_update: false });
        await expect(
          runtime.pool.query(
            "SELECT user_id FROM platform_operators WHERE status='ACTIVE' FOR SHARE",
          ),
        ).rejects.toMatchObject({ code: '42501' });
        const status = await call(runtime, 'get', path, { cookie });
        expect(status.status).toBe(200);
        expect(status.body).toEqual({ configured: true, size: '1152x2048' });
        const generated = await call(runtime, 'post', path, { cookie, body });
        expect(generated.status).toBe(200);
        expect(generated.body).toEqual(png);
        for (const method of ['get', 'post'] as const)
          error(
            await call(runtime, method, path, {
              cookie: ownerCookie,
              body: method === 'post' ? body : undefined,
            }),
            403,
          );
        expect(transport).toHaveBeenCalledTimes(1);
      } finally {
        if (runtime) {
          await runtime.app.close();
          await runtime.pool.end();
        }
        await pool.query(`DROP OWNED BY "${role}"`);
        await pool.query(`DROP ROLE "${role}"`);
      }
    });

    it('uses the existing strict Origin guard including missing Origin with a valid Cookie', async () => {
      for (const origin of [null, 'https://hostile.example', ORIGIN + '.hostile.example']) {
        const result = await call(api, 'post', path, { cookie, body, origin });
        error(result, 403);
        expect(result.body.error.code).toBe('ORIGIN_REJECTED');
      }
      expect(transport).not.toHaveBeenCalled();
    });

    it('returns actual PNG bytes and bounded, safe errors through HTTP without retry', async () => {
      const result = await call(api, 'post', path, { cookie, body });
      expect(result.status).toBe(200);
      expect(result.headers['content-type']).toContain('image/png');
      expect(result.headers['x-content-type-options']).toBe('nosniff');
      expect(result.body).toEqual(png);
      expect(transport).toHaveBeenCalledTimes(1);
      transport
        .mockClear()
        .mockImplementation(async () =>
          Response.json({ error: { message: syntheticKey } }, { status: 401 }),
        );
      const failure = await call(api, 'post', path, { cookie, body });
      error(failure, 503);
      expect(failure.body.error.code).toBe('INVALID_API_KEY');
      expect(JSON.stringify(failure.body)).not.toContain(syntheticKey);
      expect(transport).toHaveBeenCalledTimes(1);
    });

    it('rejects bad content, JSON, JPEG and oversized bodies before any upstream request', async () => {
      error(
        await call(api, 'post', path, {
          cookie,
          body: 'raw',
          headers: { 'Content-Type': 'text/plain' },
        }),
        415,
      );
      error(
        await call(api, 'post', path, {
          cookie,
          body: '{oops',
          headers: { 'Content-Type': 'application/json' },
        }),
        400,
      );
      error(
        await call(api, 'post', path, {
          cookie,
          body: { ...body, backgroundImage: 'data:image/jpeg;base64,/9j/' },
        }),
        400,
      );
      error(
        await call(api, 'post', path, {
          cookie,
          body: { ...body, backgroundImage: 'a'.repeat(1_100_000) },
        }),
        413,
      );
      expect(transport).not.toHaveBeenCalled();
    });

    it('releases the distributed lock after upstream failure and timeout so another instance can generate', async () => {
      for (const mode of ['failure', 'timeout']) {
        transport.mockReset();
        if (mode === 'failure') {
          transport.mockImplementation(async () =>
            Response.json({ error: { message: syntheticKey } }, { status: 500 }),
          );
        } else {
          timeoutMs = 20;
          transport.mockImplementation(
            async (_url, init) =>
              new Promise<Response>((_resolve, reject) => {
                init?.signal?.addEventListener(
                  'abort',
                  () => reject(new Error('Synthetic aborted upstream')),
                  { once: true },
                );
              }),
          );
        }
        const failure = await call(api, 'post', path, { cookie, body });
        error(failure, mode === 'failure' ? 502 : 504);
        expect(failure.body.error.code).toBe(
          mode === 'failure' ? 'UPSTREAM_ERROR' : 'GENERATION_TIMEOUT',
        );
        expect(transport).toHaveBeenCalledTimes(1);
        timeoutMs = 240_000;
        transport.mockImplementation(async () => response());
        expect((await call(second, 'post', path, { cookie: otherCookie, body })).status).toBe(200);
        expect(transport).toHaveBeenCalledTimes(2);
      }
    });

    it('enforces one generation across users/instances, releases its lock and does not hold auth rows', async () => {
      let finish!: (response: Response) => void;
      let started!: () => void;
      const ready = new Promise<void>((resolve) => {
        started = resolve;
      });
      transport.mockImplementation(async () => {
        started();
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      });
      const first = call(api, 'post', path, { cookie, body });
      await ready;
      try {
        const duplicate = await call(api, 'post', path, { cookie, body });
        error(duplicate, 409);
        expect(duplicate.body.error.code).toBe('ALREADY_GENERATING');
        const crossUser = await call(second, 'post', path, { cookie: otherCookie, body });
        error(crossUser, 429);
        expect(crossUser.body.error.code).toBe('GENERATION_BUSY');
        expect(transport).toHaveBeenCalledTimes(1);
        // Revocation must finish while the external request is still pending.
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL statement_timeout='1s'");
          await client.query("UPDATE platform_operators SET status='DISABLED' WHERE user_id=$1", [
            operatorId,
          ]);
          await client.query('COMMIT');
        } catch (failure) {
          await client.query('ROLLBACK');
          throw failure;
        } finally {
          client.release();
        }
        error(await call(second, 'post', path, { cookie, body }), 403);
        error(await call(second, 'get', path, { cookie }), 403);
      } finally {
        finish(response());
        expect((await first).status).toBe(200);
        await pool.query("UPDATE platform_operators SET status='ACTIVE' WHERE user_id=$1", [
          operatorId,
        ]);
      }
      transport.mockImplementation(async () => response());
      expect((await call(second, 'post', path, { cookie: otherCookie, body })).status).toBe(200);
    });

    it('restore quarantine blocks both running and restarted instances even with configured image dependencies', async () => {
      const id = randomUUID();
      let restored: Awaited<ReturnType<typeof createApi>> | undefined;
      await pool.query(
        "INSERT INTO audit_logs(id,actor_id,action,resource_type,resource_id) VALUES($1,$2,'RESTORE_QUARANTINE','restore',$3)",
        [id, operatorId, randomUUID()],
      );
      try {
        expect((await call(api, 'get', path, { cookie })).body).toEqual({
          configured: false,
          size: '1152x2048',
        });
        const denied = await call(api, 'post', path, { cookie, body });
        error(denied, 503);
        expect(denied.body.error.code).toBe('POSTER_QUARANTINED');
        restored = await createApi({
          databaseUrl: pool.options.connectionString!,
          appOrigin: ORIGIN,
          backgroundWorkersEnabled: false,
          posterStudio: { config: () => ({ apiKey: syntheticKey }), transport },
        });
        expect((await call(restored, 'get', path, { cookie })).body.configured).toBe(false);
        error(await call(restored, 'post', path, { cookie, body }), 503);
        expect(transport).not.toHaveBeenCalled();
      } finally {
        if (restored) {
          await restored.app.close();
          await restored.pool.end();
        }
        await pool.query('DELETE FROM audit_logs WHERE id=$1', [id]);
      }
    });
  },
);
