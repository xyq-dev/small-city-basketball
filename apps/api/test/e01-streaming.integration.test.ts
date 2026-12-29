import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, test, vi } from 'vitest';
import { StreamingService } from '../src/streaming-service.js';
import type { StreamingTargetTemplate } from '../src/streaming-service.js';
import type {
  ArtifactResult,
  LiveExecutor,
  MediaExecutor,
  RelayRun,
} from '../src/live-media-executor.js';
import type { RelayObserved } from '../../../packages/contracts/streaming.js';
import { closeHarness, createScoringHarness, liveMatch, published } from './p05-support.js';
import type { Harness } from './p05-support.js';
import { ORIGIN, eventually } from './support.js';
import { readStreamingClosureBlockers } from '../src/streaming-privacy.js';
class ControlledExecutor implements LiveExecutor, MediaExecutor {
  readonly enabled = true;
  states = new Map<string, RelayObserved>();
  files = new Map<string, string>();
  runs: RelayRun[] = [];
  stopKnown = true;
  starts = 0;
  beforeStop: ((key: string) => Promise<void>) | undefined;
  hold: Promise<void> | undefined;
  async start(run: RelayRun) {
    this.starts++;
    this.runs.push(run);
    await run.readScore();
    if (this.hold) await this.hold;
    this.states.set(run.operationKey, 'CONNECTED');
  }
  async stop(key: string) {
    await this.beforeStop?.(key);
    if (!this.stopKnown || !this.states.has(key)) return false;
    this.states.set(key, 'STOPPED');
    return true;
  }
  async observe(key: string) {
    return this.states.get(key) ?? 'UNKNOWN';
  }
  async record(): Promise<ArtifactResult> {
    throw Error('No synthetic recording result');
  }
  async transform(): Promise<never> {
    throw Error('No synthetic artifact result');
  }
  async probe(): Promise<never> {
    throw Error('No synthetic probe');
  }
  async file(name: string): Promise<string> {
    const path = this.files.get(name);
    if (!path) throw Error('No synthetic file');
    return path;
  }
  async discard() {}
}
describe(
  'E01 durable intent and physical generation fences on isolated real PostgreSQL',
  { concurrent: false },
  () => {
    let h: Harness;
    const services: StreamingService[] = [];
    beforeAll(async () => {
      h = await createScoringHarness();
    }, 60000);
    afterAll(async () => {
      for (const s of services) await s.onModuleDestroy();
      if (h) await closeHarness(h);
    }, 30000);
    async function setup(record = false, dual = false, scoped = false, plain = false) {
      const fixture = await published(h, h.teams.slice(0, 2)),
        match = fixture.matches[0]!.id;
      await h.api.pool.query(
        "INSERT INTO event_staff(org_id,event_id,user_id,role) VALUES($1,$2,$3,'STREAMER')",
        [h.owner.orgId, fixture.event.event.id, h.otherOwner.id],
      );
      const executor = new ControlledExecutor();
      const templates: StreamingTargetTemplate[] = [
        {
          key: 'test',
          protocol: plain ? 'rtmp' : undefined,
          orgId: h.owner.orgId,
          platform: dual || scoped ? 'WECHAT_CHANNELS' : 'BILIBILI',
          publicAccountName: dual ? '合成篮球视频号' : undefined,
          host: 'relay.example.com',
          appPath: 'live',
          accountSlot: randomUUID(),
          verifiedUntil: new Date(Date.now() + 3600000).toISOString(),
          fenPerMinute: 1,
        },
      ];
      if (dual) {
        await liveMatch(h, fixture);
        templates.push({
          ...templates[0]!,
          protocol: 'rtmps',
          key: 'douyin',
          platform: 'DOUYIN',
          publicAccountName: '合成篮球抖音号',
          accountSlot: randomUUID(),
        });
      }
      if (scoped)
        Object.assign(templates[0]!, {
          eventId: fixture.event.event.id,
          finderUserName: 'sphTest1234',
          publicAccountName: '合成主办方',
        });
      let sourceStopped = true;
      const service = new StreamingService(
        h.api.pool,
        { databaseUrl: h.databaseUrl, appOrigin: ORIGIN },
        {
          encryptionKey: Buffer.alloc(32, 7).toString('base64'),
          capabilitiesVerified: true,
          authorizeRecording: async () => true,
          baseFenPerMinute: 1,
          templates,
          ingress: {
            enabled: true,
            lease: (name, at) => ({
              pushUrl: 'rtmp://push.example.com/live/' + name,
              pullUrl: 'https://pull.example.com/live/' + name + '.flv',
              expiresAt: at.toISOString(),
            }),
            revoke: async () => sourceStopped,
          },
          executor,
        },
      );
      services.push(service);
      if (scoped)
        await service.eventProfile(h.owner.cookie, h.owner.orgId, fixture.event.event.id, {
          body: {
            name: '合成主办方',
            finderUserName: 'sphTest1234',
            enabled: true,
            expectedVersion: 0,
            push: {
              matchId: match,
              templateKey: 'test',
              publishKey: 'synthetic-match-key',
              protocol: plain ? 'rtmp' : undefined,
            },
          },
        });
      const channel = scoped
        ? ((
            await h.api.pool.query('SELECT id FROM live_channel_accounts WHERE match_id=$1', [
              match,
            ])
          ).rows[0].id as string)
        : (
            await service.channelCommand(h.owner.cookie, h.owner.orgId, {
              clientRequestId: randomUUID(),
              type: 'CREATE',
              templateKey: 'test',
              label: '合成频道',
              publishKey: 'synthetic-key',
              protocol: plain ? 'rtmp' : undefined,
            })
          ).id;
      const channelIds = [channel];
      if (dual)
        channelIds.push(
          (
            await service.channelCommand(h.owner.cookie, h.owner.orgId, {
              clientRequestId: randomUUID(),
              type: 'CREATE',
              templateKey: 'douyin',
              label: '私有抖音备注',
              publishKey: 'synthetic-private-key',
            })
          ).id,
        );
      const create = {
        clientRequestId: randomUUID(),
        type: 'CREATE',
        channelIds,
        maximumSeconds: 60,
        budgetFen: 20,
        record,
      };
      const first = await service.command(h.otherOwner.cookie, h.owner.orgId, match, create);
      const replay = await service.command(h.otherOwner.cookie, h.owner.orgId, match, create);
      expect(replay.session.id).toBe(first.session.id);
      const approve = await service.command(h.owner.cookie, h.owner.orgId, match, {
        clientRequestId: randomUUID(),
        type: 'APPROVE',
        reason: '合成主办方已核对直播人员、频道与录像用途',
        sessionId: first.session.id,
        expectedVersion: first.session.version,
      });
      const start = {
        clientRequestId: randomUUID(),
        type: 'START',
        sessionId: first.session.id,
        expectedVersion: approve.session.version,
        deviceId: randomUUID(),
      };
      return {
        service,
        executor,
        match,
        start,
        session: first.session.id,
        eventId: fixture.event.event.id,
        channelIds,
        templates,
        setSourceKnown: (v: boolean) => {
          sourceStopped = v;
        },
      };
    }
    test('match-specific WeChat requests require an independent approver even if the submitter is promoted', async () => {
      const f = await setup(false, false, true);
      const { orgId, cookie } = h.owner;
      const submitter = h.otherOwner.cookie;
      const own = await f.service.workspace(submitter, orgId, f.match);
      expect(own.channels.find((c) => c.id === f.channelIds[0])?.matchId).toBe(f.match);
      expect(own.sessions[0]).toMatchObject({ createdByMe: true, approvedByMe: false });
      expect((await f.service.workspace(cookie, orgId, f.match)).sessions[0]).toMatchObject({
        createdByMe: false,
        approvedByMe: true,
      });
      await h.api.pool.query(
        "UPDATE event_staff SET role='EVENT_MANAGER' WHERE org_id=$1 AND event_id=$2 AND user_id=$3",
        [orgId, f.eventId, h.otherOwner.id],
      );
      const approve = {
        type: 'APPROVE',
        clientRequestId: randomUUID(),
        sessionId: f.session,
        expectedVersion: f.start.expectedVersion,
        reason: '复核本场权限与费用',
      };
      await expect(f.service.command(submitter, orgId, f.match, approve)).rejects.toMatchObject({
        code: 'STREAM_APPROVAL_REQUIRED',
      });
      await expect(f.service.command(cookie, orgId, f.match, f.start, true)).rejects.toMatchObject({
        code: 'STREAM_APPROVAL_REQUIRED',
      });
      // Simulate an unstarted draft that was self-approved before this policy.
      await h.api.pool.query('UPDATE broadcast_sessions SET approved_by=created_by WHERE id=$1', [
        f.session,
      ]);
      expect((await f.service.workspace(cookie, orgId, f.match)).sessions[0]?.approved).toBe(false);
      await expect(f.service.command(cookie, orgId, f.match, f.start, true)).rejects.toMatchObject({
        code: 'STREAM_APPROVAL_REQUIRED',
      });
      const updated = await f.service.command(cookie, orgId, f.match, {
        ...approve,
        clientRequestId: randomUUID(),
      });
      const started = await f.service.command(
        submitter,
        orgId,
        f.match,
        { ...f.start, expectedVersion: updated.session.version },
        true,
      );
      expect(started.session).toMatchObject({ desired: 'RUNNING', leaseOwned: true });
    });
    test('scoped target is fenced before START and again at dispatch if the operator rebinds the template', async () => {
      const f = await setup(false, false, true);
      const t = f.templates[0]!;
      t.eventId = randomUUID();
      await expect(
        f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start),
      ).rejects.toMatchObject({ code: 'STREAM_TARGET_UNVERIFIED' });
      t.eventId = f.eventId;
      await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      t.finderUserName = 'sphOther123';
      await f.service.drain();
      expect(f.executor.starts).toBe(0);
      expect(
        (
          await h.api.pool.query(
            "SELECT error_code FROM stream_jobs WHERE session_id=$1 AND kind='START'",
            [f.session],
          )
        ).rows[0],
      ).toMatchObject({ error_code: 'FENCED_BEFORE_DISPATCH' });
    });
    test('publishes scoped plaintext only as requested, without returning a key, and fences protocol changes', async () => {
      const f = await setup(false, false, true, true);
      const workspace = await f.service.workspace(h.otherOwner.cookie, h.owner.orgId, f.match);
      expect(workspace.channels.find((c) => c.id === f.channelIds[0])?.protocol).toBe('rtmp');
      expect(workspace.sessions[0]!.targets[0]?.protocol).toBe('rtmp');
      expect(JSON.stringify(workspace)).not.toMatch(
        /synthetic-match-key|relay\.example|credential_ciphertext/,
      );
      const t = f.templates[0]!;
      for (const changed of [
        { protocol: 'rtmps' as const },
        { appPath: 'another' },
        { host: 'other.example.com' },
      ]) {
        const original = { ...t };
        Object.assign(t, changed);
        await expect(
          f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start),
        ).rejects.toMatchObject({ code: 'STREAM_TARGET_UNVERIFIED' });
        Object.assign(t, original);
      }
      await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      await f.service.drain();
      expect(f.executor.runs[0]?.targetUrl).toBe(
        'rtmp://relay.example.com/live/synthetic-match-key',
      );
      t.protocol = 'rtmps';
      await expect(f.executor.runs[0]!.readScore()).rejects.toMatchObject({
        code: 'STREAM_WORKER_FENCED',
      });
    });
    test('never silently downgrades a queued organization relay', async () => {
      const f = await setup();
      await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      f.templates[0]!.protocol = 'rtmp';
      await f.service.drain();
      expect(f.executor.starts).toBe(0);
    });
    test('approval binds the UUID actor in both recording and non-recording CASE branches', async () => {
      for (const record of [false, true]) {
        const f = await setup(record);
        const row = (
          await h.api.pool.query(
            'SELECT approved_by,recording_approved_by,recording_approved_at FROM broadcast_sessions WHERE id=$1',
            [f.session],
          )
        ).rows[0]!;
        expect(row.approved_by).toBe(h.owner.id);
        expect(row.recording_approved_by).toBe(record ? h.owner.id : null);
        expect(row.recording_approved_at !== null).toBe(record);
      }
    });
    test('a composed program renews only its approved browser session and gates target dispatch on real encoder progress', async () => {
      const { service, executor, start, match, session } = await setup();
      const { orgId } = h.owner;
      const operator = h.otherOwner.cookie;
      const request = { ...start, deviceId: start.clientRequestId };
      await expect(
        service.command(h.owner.cookie, orgId, match, request, true),
      ).rejects.toMatchObject({
        code: 'STREAM_APPROVAL_REQUIRED',
      });
      const live = await service.command(operator, orgId, match, request, true);
      expect(live.session.leaseOwned).toBe(true);
      expect((await service.command(operator, orgId, match, request, true)).source).toBeUndefined();
      await expect(service.command(operator, orgId, match, request)).rejects.toMatchObject({
        code: 'STREAM_REQUEST_CONFLICT',
      });
      const grant = {
        sessionId: session,
        sourceEpoch: live.source!.sourceEpoch,
        leaseToken: live.source!.leaseToken,
      };
      const renew = (progress: boolean, cookie = operator, token = grant) =>
        service.authorizeProgram(cookie, orgId, match, token, progress);
      await expect(renew(true, h.owner.cookie)).rejects.toMatchObject({
        code: 'STREAM_SOURCE_FENCED',
      });
      await expect(
        renew(true, operator, { ...grant, sourceEpoch: grant.sourceEpoch + 1 }),
      ).rejects.toMatchObject({ code: 'STREAM_SOURCE_FENCED' });
      await expect(
        renew(true, operator, { ...grant, leaseToken: 'invalid' }),
      ).rejects.toMatchObject({ code: 'STREAM_SOURCE_FENCED' });
      expect(await renew(false)).toBeGreaterThan(Date.now());
      await service.drain();
      expect(executor.starts).toBe(0);
      await renew(true);
      await eventually(
        async () => {
          await service.drain();
          return executor.starts;
        },
        (starts) => starts === 1,
        'The first encoded frame did not release the target',
      );
      expect(executor.runs[0]?.composed).toBe(true);
      await service.command(operator, orgId, match, {
        type: 'STOP',
        clientRequestId: randomUUID(),
        sessionId: session,
        expectedVersion: live.session.version,
        reason: '合成导播结束直播',
      });
      await expect(renew(false)).rejects.toMatchObject({ code: 'STREAM_SOURCE_FENCED' });
      await service.drain();
      expect(executor.starts).toBe(1);
    }, 15000);
    test('browser recording stays queued through heartbeats and records once after encoded frames arrive', async () => {
      const { service, executor, start, match, session } = await setup(true);
      const { orgId } = h.owner;
      const operator = h.otherOwner.cookie;
      const record = vi.spyOn(executor, 'record').mockResolvedValue({
        fileName: randomUUID() + '.mp4',
        sha256: '1'.repeat(64),
        byteLength: 1024,
        durationMs: 1200,
      });
      const live = await service.command(
        operator,
        orgId,
        match,
        { ...start, deviceId: start.clientRequestId },
        true,
      );
      const grant = {
        sessionId: session,
        sourceEpoch: live.source!.sourceEpoch,
        leaseToken: live.source!.leaseToken,
      };
      const status = async () =>
        (
          await h.api.pool.query(
            "SELECT status FROM live_media_jobs WHERE session_id=$1 AND kind='RECORDING' AND source_epoch=$2",
            [session, grant.sourceEpoch],
          )
        ).rows[0]?.status;
      await service.authorizeProgram(operator, orgId, match, grant, false);
      await service.drain();
      expect(await status()).toBe('QUEUED');
      expect(record).not.toHaveBeenCalled();
      await service.authorizeProgram(operator, orgId, match, grant, true);
      await eventually(
        async () => {
          await service.drain();
          return status();
        },
        (v) => v === 'READY',
        'The first encoded frame did not release the recording',
      );
      await service.authorizeProgram(operator, orgId, match, grant, true);
      await service.drain();
      expect(record).toHaveBeenCalledTimes(1);
      await service.command(operator, orgId, match, {
        type: 'STOP',
        clientRequestId: randomUUID(),
        sessionId: session,
        expectedVersion: live.session.version,
        reason: '合成导播录像验收结束',
      });
      await service.drain();
    }, 15000);
    test('same START receipt returns the same source generation, never duplicates a job or stores raw push credentials', async () => {
      const f = await setup(),
        a = await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start),
        b = await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      expect(b.source).toEqual(a.source);
      expect(a.source?.sourceEpoch).toBe(1);
      const rows = await h.api.pool.query(
        'SELECT result FROM stream_command_receipts WHERE id=$1',
        [f.start.clientRequestId],
      );
      expect(JSON.stringify(rows.rows)).not.toContain('pushUrl');
      await f.service.drain();
      await f.service.drain();
      expect(f.executor.starts).toBe(1);
      expect(
        (await f.service.workspace(h.otherOwner.cookie, h.owner.orgId, f.match)).sessions[0]!
          .targets[0],
      ).toMatchObject({ state: 'CONNECTED', platformState: 'UNKNOWN' });
      await expect(
        f.service.workspace(h.leader.cookie, h.owner.orgId, f.match),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        h.api.pool.query("UPDATE stream_command_receipts SET result='{}' WHERE id=$1", [
          f.start.clientRequestId,
        ]),
      ).rejects.toThrow('append only');
    });
    test('one source fans out independently and only active, manually verified public accounts are exposed', async () => {
      const f = await setup(false, true, false, true);
      const { eventId, service, executor, match, templates } = f;
      const [wx, dy] = f.channelIds as [string, string];
      const org = h.owner.orgId;
      const visible = async (event = eventId, organization = org) => {
        const c = await h.api.pool.connect();
        try {
          await c.query('BEGIN');
          return (
            (await service.publicLiveChannels(c, organization, event, [match])).get(match) ?? []
          );
        } finally {
          await c.query('ROLLBACK');
          c.release();
        }
      };
      const call = (command: object, cookie = h.otherOwner.cookie) =>
        service.command(cookie, org, match, command);
      const first = await call(f.start);
      let version = first.session.version;
      const operation = (type: string, channelId: string) => ({
        type,
        channelId,
        sessionId: f.session,
        expectedVersion: version,
        clientRequestId: randomUUID(),
      });
      const update = async (type: string, channelId: string, cookie = h.otherOwner.cookie) => {
        const cmd = operation(type, channelId);
        const result = await call(cmd, cookie);
        version = result.session.version;
        return cmd;
      };
      expect(first.session).toMatchObject({
        recordEnabled: false,
        approvedByMe: false,
        recordingApproved: false,
      });
      await expect(call(operation('VERIFY_TARGET', wx))).rejects.toMatchObject({
        code: 'STREAM_TARGET_UNAVAILABLE',
      });
      await service.drain();
      expect(executor.runs).toHaveLength(2);
      expect(new Set(executor.runs.map((x) => x.inputUrl)).size).toBe(1);
      expect(new Set(executor.runs.map((x) => x.targetUrl)).size).toBe(2);
      expect(new Set(executor.runs.map((x) => new URL(x.targetUrl).protocol))).toEqual(
        new Set(['rtmp:', 'rtmps:']),
      );
      const workspace = await service.workspace(h.owner.cookie, org, match);
      expect(workspace.match).toMatchObject({
        eventName: expect.any(String),
        homeTeamName: expect.any(String),
        awayTeamName: expect.any(String),
        startsAt: expect.any(String),
        courtName: expect.any(String),
      });
      expect(workspace.sessions[0]).toMatchObject({ approvedByMe: true, recordEnabled: false });
      expect(await visible()).toEqual([]);
      await expect(call(operation('VERIFY_TARGET', wx), h.leader.cookie)).rejects.toMatchObject({
        status: 404,
      });
      const checked = await update('VERIFY_TARGET', wx);
      const replay = await call(checked);
      expect(replay.session.version).toBe(version);
      expect(replay.session.targets.find((x) => x.channelId === wx)).toMatchObject({
        platformState: 'MANUALLY_VERIFIED',
        verifiedAt: expect.any(String),
      });
      await expect(call({ ...checked, clientRequestId: randomUUID() })).rejects.toMatchObject({
        code: 'VERSION_CONFLICT',
      });
      const heartbeat = {
        type: 'HEARTBEAT',
        clientRequestId: randomUUID(),
        sessionId: f.session,
        expectedVersion: version,
        deviceId: f.start.deviceId,
        leaseToken: first.source!.leaseToken,
      };
      await update('VERIFY_TARGET', dy, h.owner.cookie);
      expect((await call(heartbeat)).session.version).toBe(version);
      await expect(
        call({ ...heartbeat, clientRequestId: randomUUID(), deviceId: randomUUID() }),
      ).rejects.toMatchObject({ code: 'STREAM_SOURCE_FENCED' });
      await expect(
        call({ ...heartbeat, clientRequestId: randomUUID(), leaseToken: '0'.repeat(64) }),
      ).rejects.toMatchObject({ code: 'STREAM_SOURCE_FENCED' });
      await expect(
        call({ ...heartbeat, clientRequestId: randomUUID(), expectedVersion: version + 1 }),
      ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
      const wxAccount = {
        platform: 'WECHAT_CHANNELS',
        publicAccountName: '合成篮球视频号',
        verifiedAt: expect.any(String),
      };
      const dyAccount = {
        platform: 'DOUYIN',
        publicAccountName: '合成篮球抖音号',
        verifiedAt: expect.any(String),
      };
      // Exact anonymous projections exclude operator labels, credentials, relay IDs and URLs.
      expect(await visible()).toEqual([wxAccount, dyAccount]);
      expect(await visible(randomUUID())).toEqual([]);
      expect(await visible(eventId, randomUUID())).toEqual([]);
      await update('HIDE_TARGET', wx);
      await call(checked);
      expect(await visible()).toEqual([dyAccount]);
      await update('VERIFY_TARGET', wx);
      const old = await update('VERIFY_TARGET', dy);
      const dyRun = executor.runs.find((run) => run.targetUrl.endsWith('synthetic-private-key'))!;
      executor.states.set(dyRun.operationKey, 'STOPPED');
      await service.drain();
      expect(await visible()).toEqual([wxAccount]);
      await update('RECONNECT_TARGET', dy);
      await service.drain();
      await call(old);
      expect(executor.starts).toBe(3);
      expect(await visible()).toEqual([wxAccount]);
      await update('VERIFY_TARGET', dy);
      expect(await visible()).toEqual([wxAccount, dyAccount]);
      templates[1]!.publicAccountName = '另一授权号';
      expect(await visible()).toEqual([wxAccount]);
      await update('VERIFY_TARGET', dy);
      await service.channelCommand(h.owner.cookie, org, {
        type: 'REVOKE',
        clientRequestId: randomUUID(),
        id: dy,
        expectedVersion: 1,
      });
      expect(await visible()).toEqual([wxAccount]);
      await expect(call(operation('VERIFY_TARGET', dy))).rejects.toMatchObject({
        code: 'STREAM_TARGET_UNAVAILABLE',
      });
      const audit = (
        await h.api.pool.query(
          "SELECT metadata FROM audit_logs WHERE resource_id=$1 AND action='STREAM_VERIFY_TARGET'",
          [f.session],
        )
      ).rows;
      expect(audit.length).toBeGreaterThan(1);
      expect(JSON.stringify(audit)).not.toMatch(/synthetic|private|抖音号|pushUrl|leaseToken/);
      await h.api.pool.query(
        "UPDATE live_relays SET worker_until=clock_timestamp()-interval '1 second' WHERE session_id=$1 AND channel_id=$2",
        [f.session, wx],
      );
      expect(await visible()).toEqual([]);
      await service.drain();
      await call({
        type: 'STOP',
        clientRequestId: randomUUID(),
        expectedVersion: version,
        sessionId: f.session,
        reason: '结束双路测试',
      });
      await expect(call({ ...heartbeat, clientRequestId: randomUUID() })).rejects.toMatchObject({
        code: 'STREAM_SOURCE_FENCED',
      });
      await service.drain();
    });
    test('uncertain relay loss retains its slot and never implicitly republishes a verified channel', async () => {
      const f = await setup(false, true);
      const org = h.owner.orgId;
      const since = await f.service.command(h.otherOwner.cookie, org, f.match, f.start);
      await f.service.drain();
      const target = f.channelIds[1]!;
      const cmd = {
        type: 'VERIFY_TARGET',
        clientRequestId: randomUUID(),
        expectedVersion: since.session.version,
        sessionId: f.session,
        channelId: target,
      };
      const checked = await f.service.command(h.otherOwner.cookie, org, f.match, cmd);
      const running = f.executor.runs.find((x) => x.targetUrl.endsWith('synthetic-private-key'))!;
      f.executor.states.set(running.operationKey, 'UNKNOWN');
      f.executor.stopKnown = false;
      await f.service.drain();
      await f.service.drain();
      const pending = (await f.service.workspace(h.owner.cookie, org, f.match)).sessions[0]!;
      expect(pending.targets.find((x) => x.channelId === target)).toMatchObject({
        platformState: 'UNKNOWN',
        state: 'STOPPING',
      });
      expect(pending.targets.find((x) => x.channelId !== target)?.state).toBe('CONNECTED');
      await expect(
        f.service.command(h.otherOwner.cookie, org, f.match, {
          ...cmd,
          type: 'RECONNECT_TARGET',
          clientRequestId: randomUUID(),
          expectedVersion: checked.session.version,
        }),
      ).rejects.toMatchObject({ code: 'STREAM_STOP_UNCONFIRMED' });
      f.executor.stopKnown = true;
      f.executor.states.set(running.operationKey, 'STOPPED');
      await f.service.drain();
      await h.api.pool.query(
        "UPDATE broadcast_sessions SET approval_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
        [f.session],
      );
      await expect(
        f.service.command(h.otherOwner.cookie, org, f.match, {
          ...cmd,
          channelId: f.channelIds[0],
          clientRequestId: randomUUID(),
          expectedVersion: checked.session.version,
        }),
      ).rejects.toMatchObject({ code: 'STREAM_SOURCE_EXPIRED' });
      await f.service.drain();
    });
    test('STOP is committed while START is in flight; a late successful child is cleaned and cannot revive the terminal intent', async () => {
      const f = await setup();
      let release!: () => void;
      f.executor.hold = new Promise<void>((r) => {
        release = r;
      });
      const started = await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      const drain = f.service.drain();
      await eventually(
        async () => f.executor.starts,
        (n) => n === 1,
        'START did not reach executor',
      );
      const stopped = await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, {
        clientRequestId: randomUUID(),
        type: 'STOP',
        sessionId: f.session,
        expectedVersion: started.session.version,
        reason: '显式结束本场',
      });
      expect(stopped.session.desired).toBe('STOPPED');
      release();
      await drain;
      await f.service.drain();
      const row = (
        await h.api.pool.query(
          'SELECT desired,observed,source_stopped FROM broadcast_sessions WHERE id=$1',
          [f.session],
        )
      ).rows[0];
      expect(row).toMatchObject({ desired: 'STOPPED', observed: 'ENDED', source_stopped: true });
      expect(
        (
          await h.api.pool.query('SELECT slot_held FROM live_relays WHERE session_id=$1', [
            f.session,
          ])
        ).rows[0]!.slot_held,
      ).toBe(false);
      await expect(
        f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, {
          ...f.start,
          clientRequestId: randomUUID(),
          expectedVersion: stopped.session.version,
        }),
      ).rejects.toThrow();
    });
    test('an unknown target stop or unconfirmed remote forbid holds the source and external slot', async () => {
      const f = await setup(),
        started = await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      await f.service.drain();
      f.executor.stopKnown = false;
      f.setSourceKnown(false);
      await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, {
        clientRequestId: randomUUID(),
        type: 'PAUSE',
        sessionId: f.session,
        expectedVersion: started.session.version,
        reason: '断流后核对停止',
      });
      await f.service.drain();
      expect(
        (
          await h.api.pool.query(
            'SELECT source_stopped,observed FROM broadcast_sessions WHERE id=$1',
            [f.session],
          )
        ).rows[0],
      ).toMatchObject({ source_stopped: false, observed: 'STOPPING' });
      expect(
        (
          await h.api.pool.query('SELECT slot_held FROM live_relays WHERE session_id=$1', [
            f.session,
          ])
        ).rows[0]!.slot_held,
      ).toBe(true);
      const c = await h.api.pool.connect();
      try {
        await c.query('BEGIN');
        expect(await readStreamingClosureBlockers(c, h.otherOwner.id)).toEqual(
          expect.arrayContaining([expect.objectContaining({ code: 'STREAMING_STOP_UNCONFIRMED' })]),
        );
      } finally {
        await c.query('ROLLBACK');
        c.release();
      }
      const current = (await f.service.workspace(h.owner.cookie, h.owner.orgId, f.match))
        .sessions[0]!;
      await expect(
        f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, {
          ...f.start,
          clientRequestId: randomUUID(),
          expectedVersion: current.version,
        }),
      ).rejects.toMatchObject({ code: 'STREAM_STOP_UNCONFIRMED' });
    });
    test('revoking an original recording revokes access to an already published transcode in its source chain', async () => {
      const f = await setup(),
        a = randomUUID(),
        b = randomUUID(),
        ja = randomUUID(),
        jb = randomUUID(),
        fileA = randomUUID() + '.mp4',
        fileB = randomUUID() + '.mp4',
        key = 'A'.repeat(32);
      await h.api.pool.query(
        'UPDATE broadcast_sessions SET recording_approved_at=clock_timestamp(),recording_approved_by=$2 WHERE id=$1',
        [f.session, h.owner.id],
      );
      await h.api.pool.query(
        "INSERT INTO live_media_jobs(id,org_id,session_id,created_by,kind,status,source_epoch) VALUES($1,$2,$3,$4,'RECORDING','READY',0)",
        [ja, h.owner.orgId, f.session, h.otherOwner.id],
      );
      await h.api.pool.query(
        'INSERT INTO live_media_artifacts(id,org_id,session_id,job_id,file_name,sha256,byte_length,duration_ms) VALUES($1,$2,$3,$4,$5,$6,100,1000)',
        [a, h.owner.orgId, f.session, ja, fileA, '0'.repeat(64)],
      );
      await h.api.pool.query(
        "INSERT INTO live_media_jobs(id,org_id,session_id,created_by,kind,status,source_epoch,source_artifact_id) VALUES($1,$2,$3,$4,'TRANSCODE','READY',0,$5)",
        [jb, h.owner.orgId, f.session, h.otherOwner.id, a],
      );
      await h.api.pool.query(
        'INSERT INTO live_media_artifacts(id,org_id,session_id,job_id,file_name,sha256,byte_length,duration_ms,public_key,published_by,published_at) VALUES($1,$2,$3,$4,$5,$6,100,1000,$7,$8,clock_timestamp())',
        [b, h.owner.orgId, f.session, jb, fileB, '1'.repeat(64), key, h.owner.id],
      );
      f.executor.files.set(fileB, '/controlled-test-artifact.mp4');
      expect(await f.service.publicArtifact(key)).toMatchObject({
        path: '/controlled-test-artifact.mp4',
      });
      await f.service.mediaCommand(h.owner.cookie, h.owner.orgId, f.session, {
        clientRequestId: randomUUID(),
        type: 'REVOKE',
        artifactId: a,
        expectedVersion: 1,
      });
      await expect(f.service.publicArtifact(key)).rejects.toMatchObject({ status: 404 });
      await expect(
        h.api.pool.query('UPDATE live_media_jobs SET source_artifact_id=$2 WHERE id=$1', [jb, b]),
      ).rejects.toThrow('identity is immutable');
    });
    test('graceful shutdown commits the owning source and target fences before exit, retains unknown proof and leaves another instance alone', async () => {
      const f = await setup(),
        other = await setup();
      const started = await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      await f.service.drain();
      await other.service.command(h.otherOwner.cookie, h.owner.orgId, other.match, other.start);
      await other.service.drain();
      await f.service.drain();
      expect(
        (
          await h.api.pool.query('SELECT state FROM live_relays WHERE session_id=$1', [
            other.session,
          ])
        ).rows[0]!.state,
      ).toBe('CONNECTED');
      f.executor.beforeStop = async (key) => {
        const row = (
          await h.api.pool.query(
            'SELECT s.desired,s.epoch,r.slot_held FROM broadcast_sessions s JOIN live_relays r ON r.session_id=s.id WHERE s.id=$1 AND r.provider_id=$2',
            [f.session, key],
          )
        ).rows[0];
        expect(row).toMatchObject({ desired: 'PAUSED', slot_held: true });
        expect(row.epoch).toBeGreaterThan(started.session.epoch);
        expect(
          (
            await h.api.pool.query(
              "SELECT id FROM stream_jobs WHERE session_id=$1 AND kind IN('STOP','STOP_SOURCE')",
              [f.session],
            )
          ).rowCount,
        ).toBe(2);
      };
      await f.service.onModuleDestroy();
      expect(
        (
          await h.api.pool.query(
            'SELECT desired,observed,source_stopped FROM broadcast_sessions WHERE id=$1',
            [f.session],
          )
        ).rows[0],
      ).toMatchObject({ desired: 'PAUSED', observed: 'INTERRUPTED', source_stopped: true });
      expect(
        (
          await h.api.pool.query('SELECT desired FROM broadcast_sessions WHERE id=$1', [
            other.session,
          ])
        ).rows[0]!.desired,
      ).toBe('RUNNING');
      expect(
        (
          await h.api.pool.query('SELECT slot_held FROM live_relays WHERE session_id=$1', [
            other.session,
          ])
        ).rows[0]!.slot_held,
      ).toBe(true);
      f.executor.beforeStop = undefined;
      other.executor.stopKnown = false;
      other.setSourceKnown(false);
      await other.service.onModuleDestroy();
      expect(
        (
          await h.api.pool.query(
            'SELECT desired,source_stopped,observed FROM broadcast_sessions WHERE id=$1',
            [other.session],
          )
        ).rows[0],
      ).toMatchObject({ desired: 'PAUSED', source_stopped: false, observed: 'UNKNOWN' });
      expect(
        (
          await h.api.pool.query('SELECT slot_held FROM live_relays WHERE session_id=$1', [
            other.session,
          ])
        ).rows[0]!.slot_held,
      ).toBe(true);
    });
    test('a source session belonging to a different active user cannot authorize frames', async () => {
      const f = await setup();
      await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      await f.service.drain();
      const otherSession = (
        await h.api.pool.query(
          'SELECT id FROM sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
          [h.owner.id],
        )
      ).rows[0]!.id;
      await h.api.pool.query('UPDATE broadcast_sessions SET source_session_id=$2 WHERE id=$1', [
        f.session,
        otherSession,
      ]);
      await expect(f.executor.runs[0]!.readScore()).rejects.toMatchObject({
        code: 'STREAM_WORKER_FENCED',
      });
      await f.service.drain();
      expect(
        (await h.api.pool.query('SELECT desired FROM broadcast_sessions WHERE id=$1', [f.session]))
          .rows[0]!.desired,
      ).toBe('PAUSED');
    });
    test('membership revocation invalidates score reads immediately and drain erects a stop barrier', async () => {
      const f = await setup();
      await f.service.command(h.otherOwner.cookie, h.owner.orgId, f.match, f.start);
      await f.service.drain();
      await h.api.pool.query(
        "UPDATE event_staff SET status='DISABLED' WHERE org_id=$1 AND event_id=(SELECT event_id FROM published_matches WHERE id=$2) AND user_id=$3",
        [h.owner.orgId, f.match, h.otherOwner.id],
      );
      await expect(f.executor.runs[0]!.readScore()).rejects.toMatchObject({
        code: 'STREAM_WORKER_FENCED',
      });
      await f.service.drain();
      expect(
        (await h.api.pool.query('SELECT desired FROM broadcast_sessions WHERE id=$1', [f.session]))
          .rows[0]!.desired,
      ).toBe('PAUSED');
    });
  },
);
