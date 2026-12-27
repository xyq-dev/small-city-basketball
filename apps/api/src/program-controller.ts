import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { ApiRequest } from './errors.js';
import { notFound } from './errors.js';
import { liveFail } from './streaming-domain.js';
import { SCB_STREAMING_SERVICE } from './streaming-controller.js';
import { StreamingService } from './streaming-service.js';
import { objectInput, resourceId } from './validation.js';
import { encodeProgram, programTransport } from './program-encoder.js';

const ebml = Buffer.from('1a45dfa3', 'hex');

type Source = {
  prefix?: Buffer;
  org: string;
  match: string;
  sessionId: string;
  sourceEpoch: number;
  leaseToken: string;
  pushUrl: string;
  deadline: number;
  received: number;
  next: number;
  busy: boolean;
  released: boolean;
  encoder?: ReturnType<typeof encodeProgram>;
};

const envelope = <T>(r: ApiRequest, data: T) => ({ data, meta: { requestId: r.requestId } });

/** A grant is opaque, RAM-only, bound to the logged-in HTTP session, and
 * short-lived. Successive chunks require affinity to this API process. */
@Controller('v1/orgs/:orgId/matches/:matchId/program')
export class ProgramController {
  private readonly sources = new Map<string, Source>();
  private readonly watchdog = setInterval(() => {
    for (const [grant, s] of this.sources)
      if (s.deadline <= Date.now() || Date.now() - s.received > 10000 || s.encoder?.stalled)
        this.drop(grant);
  }, 500).unref();
  constructor(@Inject(SCB_STREAMING_SERVICE) private readonly streaming: StreamingService) {}

  private drop(grant: string) {
    const entry = this.sources.get(grant);
    this.sources.delete(grant);
    entry?.encoder?.stop();
  }
  onModuleDestroy() {
    clearInterval(this.watchdog);
    for (const grant of this.sources.keys()) this.drop(grant);
  }

  @Post('start')
  @HttpCode(200)
  async start(
    @Req() r: ApiRequest,
    @Param('orgId') org: string,
    @Param('matchId') match: string,
    @Body() body: unknown,
  ) {
    const b = objectInput(body, ['clientRequestId', 'sessionId', 'expectedVersion']);
    if (typeof b.clientRequestId !== 'string' || typeof b.sessionId !== 'string') throw notFound();
    const id = resourceId(b.clientRequestId);
    const { session, source } = await this.streaming.command(
      r.headers.cookie,
      org,
      match,
      { ...b, type: 'START', deviceId: id },
      true,
    );
    if (!source || !session.leaseOwned) liveFail('PROGRAM_NOT_OWNED', '本场推流尚未取得授权');
    for (const current of this.sources.values()) {
      if (current.sessionId === session.id && current.sourceEpoch === source.sourceEpoch)
        liveFail('PROGRAM_IN_USE', '本场已有节目源，请检查推流状态');
    }
    const grant = randomBytes(32).toString('hex');
    this.sources.set(grant, {
      org,
      match,
      sessionId: session.id,
      sourceEpoch: source.sourceEpoch,
      leaseToken: source.leaseToken,
      pushUrl: source.pushUrl,
      received: Date.now(),
      deadline: Date.parse(source.expiresAt),
      next: 0,
      busy: false,
      released: false,
    });
    return envelope(r, { session, grant });
  }

  @Post('chunk/:index')
  @HttpCode(200)
  async upload(
    @Req() r: ApiRequest,
    @Param('orgId') org: string,
    @Param('matchId') match: string,
    @Param('index') index: string,
  ) {
    const grant = r.header('x-scb-program') ?? '';
    const s = this.sources.get(grant);
    if (!s || s.org !== org || s.match !== match || Date.now() >= s.deadline) throw notFound();
    if (s.busy || String(s.next) !== index)
      liveFail('PROGRAM_SEQUENCE', '节目数据次序不一致，请停止后重新开播');
    const size = Number(r.headers['content-length']);
    if (
      r.headers['content-type'] !== 'application/octet-stream' ||
      r.headers['content-encoding'] ||
      !Number.isInteger(size) ||
      size <= 0 ||
      size > 2 * 1024 * 1024
    )
      liveFail('PROGRAM_CHUNK_INVALID', '请使用有效的节目数据分片', 422);
    s.busy = true;
    const timer = setTimeout(() => r.destroy(), 6000).unref();
    try {
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const bytes of r) {
        total += bytes.length;
        if (total > size) liveFail('PROGRAM_CHUNK_INVALID');
        chunks.push(bytes);
      }
      clearTimeout(timer);
      if (total !== size) liveFail('PROGRAM_CHUNK_INVALID');
      // Under load Chromium can emit 0x1a alone in its first timeslice.
      // Keep at most three validated bytes and pass the full prefix exactly once.
      const bytes = Buffer.concat(s.prefix ? [s.prefix, ...chunks] : chunks);
      if (!s.encoder && !bytes.subarray(0, ebml.length).equals(ebml.subarray(0, bytes.length)))
        liveFail('PROGRAM_INVALID_WEBM', '请选择支持 WebM 的浏览器');
      const release = !s.released && !!s.encoder?.publishing;
      s.deadline = await this.streaming.authorizeProgram(r.headers.cookie, org, match, s, release);
      if (release) s.released = true;
      if (!s.encoder) {
        if (bytes.length < ebml.length) {
          s.prefix = bytes;
          s.received = Date.now();
          s.next++;
          return envelope(r, { next: s.next, publishing: false });
        }
        s.prefix = undefined;
        const transport = await programTransport(s.pushUrl);
        if (!this.sources.has(grant) || Date.now() >= s.deadline) {
          await transport.close();
          throw notFound();
        }
        try {
          s.encoder = encodeProgram(transport, () => this.drop(grant));
        } catch (err) {
          await transport.close();
          throw err;
        }
      }
      if (!this.sources.has(grant) || Date.now() >= s.deadline) throw notFound();
      await s.encoder.write(bytes);
      s.received = Date.now();
      s.next++;
      return envelope(r, { next: s.next, publishing: s.encoder.publishing });
    } catch (err) {
      this.drop(grant);
      throw err;
    } finally {
      clearTimeout(timer);
      s.busy = false;
    }
  }
}
