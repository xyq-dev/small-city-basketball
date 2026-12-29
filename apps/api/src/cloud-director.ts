import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type {
  CloudAction,
  CloudCameraCommand,
  CloudCamera,
  CloudDesk,
  CloudSlot,
  CloudPeer,
} from '../../../packages/contracts/cloud-director.js';
import type { CloudPort, CloudMix } from './cloud-port.js';
import type { CloudDocument as Doc, CloudStore, Handset, Sample, Save } from './cloud-store.js';
import { ApiError, forbidden } from './errors.js';
import { hashToken, newSessionToken } from './security.js';

export interface CloudTest {
  org: string;
  match: string;
  binding: string;
  target: string;
  until: number;
  maxSeconds: number;
  port: CloudPort;
  push(stream: string, expires: number): Promise<string>;
  receiving(stream: string): Promise<boolean>;
  revoke(stream: string): Promise<boolean>;
}
type View = CloudDesk['match'];
const conflict = (msg: string): never => {
  throw new ApiError(409, 'CLOUD_CONFLICT', msg);
};
const expired = () => new ApiError(410, 'CLOUD_EXPIRED', '机位邀请已失效，请重新扫码');
const key = (prefix: string) => prefix + randomBytes(12).toString('hex');
const active = (d: Doc) => d.state !== 'IDLE' && d.state !== 'STOPPED';
const online = (d: Doc, s: CloudSlot) => d.peers.find((p) => p.slot === s && p.state === 'ONLINE');
function remove(d: Doc, p: Handset, at: number, rejected = false) {
  d.peers = d.peers.filter((x) => x !== p);
  d.closed.push({ digest: p.digest, slot: p.slot, rejected, expires: at + 30000 });
  d.closed = d.closed.slice(-16);
  if (p.issued) d.kicks.push(p.userId);
  d.version++;
}
function create(test: CloudTest, owner: string, version = 1): Doc {
  return {
    binding: test.binding,
    owner,
    room: key('scb_'),
    agent: key('mcu_'),
    invites: [],
    peers: [],
    closed: [],
    kicks: [],
    score: true,
    adId: '',
    state: 'IDLE',
    ends: 0,
    stream: '',
    task: '',
    version,
    program: 1,
    sequence: 0,
    applied: '',
    message: '',
    nextProbe: 0,
    lastVideo: 0,
    samples: 0,
    quietSince: 0,
    quietMs: 0,
    stopSent: false,
    forbidden: false,
  };
}
function view(match: View, d?: Doc, s?: Sample, test?: CloudTest): CloudDesk {
  return {
    match,
    enabled: !!test && !!s && s.now < test.until,
    version: d?.version ?? 1,
    program: d?.program ?? 1,
    score: d?.score ?? true,
    ad: !!d?.adId,
    scoreText: s?.score ?? '',
    adText: s?.ad ?? '',
    state: d?.state ?? 'IDLE',
    endsAt: d?.ends ? new Date(d.ends).toISOString() : null,
    target: test?.target ?? '',
    maxSeconds: test?.maxSeconds ?? 0,
    evidence: d && {
      lastVideoAt: d.lastVideo ? new Date(d.lastVideo).toISOString() : null,
      samples: d.samples,
      quietSeconds: Math.floor(d.quietMs / 1000),
    },
    message:
      d?.message ||
      (!test ? '尚未配置本场腾讯云测试环境' : s && s.now >= test.until ? '本场测试授权已过期' : ''),
    peers: (d?.peers ?? []).map(({ slot, peerId, code, userId, state, audio }): CloudPeer => ({
      slot,
      peerId,
      code,
      userId,
      state,
      audio,
    })),
  };
}

function program(d: Doc, s: Sample): CloudMix {
  const video = online(d, d.program),
    main = online(d, 1);
  if (!video || !main) return conflict('需要 01 主机位及节目机位回传正常');
  return {
    room: d.room,
    agent: d.agent,
    video: video.userId,
    audio: main.userId,
    score: d.score ? s.score : '',
    ad: d.adId === s.adId ? s.ad : '',
  };
}

/** One dedicated rehearsal, owned by the server. A page has no lease or release beacon. */
export class CloudDirector {
  private timer?: ReturnType<typeof setInterval>;
  private inFlight = false;
  private lastError = false;
  private queue = Promise.resolve();
  private waiting = 0;
  constructor(
    private readonly store: CloudStore,
    private readonly test?: CloudTest,
  ) {}

  private async serial<T>(fn: () => Promise<T>) {
    if (this.waiting >= 24) throw new ApiError(503, 'CLOUD_BUSY', '请稍后重试');
    this.waiting++;
    const next = this.queue.then(fn);
    this.queue = next.then(
      () => {},
      () => {},
    );
    try {
      return await next;
    } finally {
      this.waiting--;
    }
  }
  onModuleInit() {
    if (!this.test || this.timer) return;
    this.timer = setInterval(() => {
      if (this.inFlight) return;
      this.inFlight = true;
      this.tick()
        .then(
          () => {
            this.lastError = false;
          },
          () => {
            if (!this.lastError)
              console.error(
                'Cloud test supervision unavailable. Verify the test task and stop if necessary.',
              );
            this.lastError = true;
          },
        )
        .finally(() => {
          this.inFlight = false;
        });
    }, 1000).unref();
  }
  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.queue;
  }
  async tick() {
    const t = this.test;
    if (!t) return;
    await this.serial(() =>
      this.store.run(async (d, s, save) => {
        if (!d) return;
        if (d.binding !== t.binding) {
          if (active(d)) throw Error('CLOUD_BINDING_CHANGED');
          return;
        }
        const previous = JSON.stringify(d);
        await this.maintain(d, s, t, save);
        if (previous !== JSON.stringify(d)) await save(d);
      }),
    );
  }
  private async drain(d: Doc, t: CloudTest) {
    for (const user of [...d.kicks]) {
      try {
        await t.port.kick(d.room, user);
        d.kicks = d.kicks.filter((id) => id !== user);
      } catch {
        d.message = '尚有机位待移出，后台将重试';
      }
    }
  }
  private async stop(d: Doc, s: Sample, t: CloudTest, save: Save) {
    if (d.state === 'STOPPED') return;
    if (d.state !== 'STOPPING') {
      d.version++;
      d.nextProbe = 0;
    }
    d.state = 'STOPPING';
    d.invites = [];
    for (const p of [...d.peers]) remove(d, p, s.now);
    d.nextProbe = s.now + 10000;
    await save(d);
    // Failure of either path must not prevent the other one. Preserve intent across restarts.
    if (!d.stopSent && d.task) {
      try {
        await t.port.stop(d.task);
        d.stopSent = true;
      } catch {
        d.message = '云端停止回执未确认，后台将重试';
      }
      await save(d);
    }
    if (!d.forbidden && d.stream) {
      try {
        d.forbidden = await t.revoke(d.stream);
      } catch {
        d.forbidden = false;
      }
      await save(d);
    }
    await this.drain(d, t);
    if (d.stopSent && d.forbidden && !d.kicks.length) {
      d.state = 'STOPPED';
      d.message = '云任务已停，测试流已禁推';
      d.version++;
    } else if (!d.task) d.message = '未取得云任务编号，已请求隔离测试流，请在腾讯云核查原任务';
    else if (!d.forbidden) d.message = '测试地址禁推未确认，后台将重试';
    await save(d);
  }
  private async sync(d: Doc, s: Sample, t: CloudTest, save: Save) {
    const mix = program(d, s);
    const signature = hashToken(JSON.stringify(mix));
    if (d.applied === signature) return;
    // Reserve the sequence and block replay after a crash between request and receipt.
    const previous = d.state;
    d.sequence++;
    d.state = 'UNKNOWN';
    await save(d);
    try {
      await t.port.update(d.task, d.sequence, mix);
      d.applied = signature;
      d.state = previous;
      d.message = '';
    } catch {
      d.message = '云端更新回执未知，请停止测试核查';
    }
    await save(d);
  }
  private async maintain(d: Doc, s: Sample, t: CloudTest, save: Save) {
    const now = s.now;
    d.closed = d.closed.filter((x) => x.expires > now);
    const valid = s.allowed && now < t.until;
    d.invites = d.invites.filter((x) => valid && x.expires > now);
    for (const p of [...d.peers]) if (!valid || p.expires <= now) remove(d, p, now);
    if (d.state === 'STOPPING') {
      if (now >= d.nextProbe) await this.stop(d, s, t, save);
      return;
    }
    if (d.state === 'STARTING') {
      d.state = 'UNKNOWN';
      d.message = '未收到启动回执，请停止测试并核查云任务';
    }
    if (d.adId && d.adId !== s.adId) {
      d.adId = '';
      d.version++;
    }
    if (active(d)) {
      if (!valid || now >= d.ends || !online(d, 1) || d.state === 'UNKNOWN') {
        await this.stop(d, s, t, save);
        return;
      }
      const fallback = !online(d, d.program);
      if (fallback) {
        d.program = 1;
        d.version++;
      }
      await this.sync(d, s, t, save);
      if (!['ACCEPTED', 'RECEIVING'].includes(d.state)) return;
      if (now >= d.nextProbe) {
        d.nextProbe = now + 10000;
        try {
          const ok = await t.receiving(d.stream);
          // Count only adjacent successful probes. A silent browser is not proof of a closed tab.
          if (ok) {
            if (!d.quietSince || now - d.lastVideo > 16000) d.quietSince = now;
            d.lastVideo = now;
            d.samples++;
            d.quietMs = Math.max(d.quietMs, now - d.quietSince);
          } else d.quietSince = 0;
          d.state = ok ? 'RECEIVING' : 'ACCEPTED';
          d.message = ok ? '' : '云端已受理，等待测试地址收流';
        } catch {
          d.state = 'ACCEPTED';
          d.quietSince = 0;
          d.message = '暂未核实测试地址收流';
        }
      }
      if (fallback) d.message = '节目机位中断，已切回 01';
    }
    if (d.kicks.length) await this.drain(d, t);
  }
  async desk(org: string, match: View, owner: string, a: CloudAction): Promise<CloudDesk> {
    const t = this.test;
    if (!t || org !== t.org || match.id !== t.match) {
      if (a.type === 'POLL') return view(match);
      throw forbidden();
    }
    return this.serial(() =>
      this.store.run(async (stored, s, save) => {
        let d = stored ?? create(t, owner);
        if (d.binding !== t.binding) {
          if (active(d) || d.peers.length || d.kicks.length)
            return conflict('原任务尚未清理，需先恢复原测试配置');
          d = create(t, owner, d.version + 1);
        }
        const now = s.now;
        if (d.quietSince) {
          d.quietSince = 0;
          await save(d);
        }
        if (a.type === 'POLL') return view(match, d, s, t);
        if ('version' in a && a.version !== d.version) return conflict('导播台状态已变更，请刷新');
        if (a.type === 'STOP') {
          if (!active(d)) return conflict('当前没有运行中的云端任务');
          await this.stop(d, s, t, save);
          return view(match, d, s, t);
        }
        if (!active(d) && !d.peers.length && !d.invites.length && d.owner !== owner) {
          d.owner = owner;
          await save(d);
          return conflict('已更新导播身份，请刷新后操作');
        }
        if (d.owner !== owner) throw forbidden();
        if (!s.allowed || now >= t.until) throw forbidden();
        if (['STARTING', 'STOPPING', 'UNKNOWN'].includes(d.state))
          return conflict('请先核查原云端任务');
        if (d.state === 'STOPPED') return conflict('本次测试已完成，请使用新的测试授权');
        for (const p of [...d.peers]) if (p.expires <= now) remove(d, p, now);
        const ttl = Math.min(300, Math.floor((t.until - now) / 1000));
        if (ttl < 1) throw expired();
        if (a.type === 'WATCH') {
          const ticket = t.port.ticket(d.room, key('view_'), 'watch', ttl);
          await save(d);
          return { ...view(match, d, s, t), ticket };
        }
        if (a.type === 'INVITE' || a.type === 'REVOKE') {
          d.invites = d.invites.filter((x) => x.slot !== a.slot);
          if (a.type === 'INVITE') {
            if (d.peers.some((p) => p.slot === a.slot) || d.kicks.length >= 4)
              return conflict('请先移除旧机位或等候云端释放');
            const token = newSessionToken(),
              expires = Math.min(now + 120000, t.until);
            d.invites.push({ slot: a.slot, digest: hashToken(token), expires });
            await save(d);
            return {
              ...view(match, d, s, t),
              invite: { slot: a.slot, token, expiresAt: new Date(expires).toISOString() },
            };
          }
        } else if (a.type === 'APPROVE' || a.type === 'REJECT' || a.type === 'REMOVE') {
          const p = d.peers.find((x) => x.peerId === a.peerId);
          if (!p) return conflict('机位已离开');
          if (a.type === 'REMOVE') {
            if (active(d) && (p.slot === d.program || p.slot === 1))
              return conflict('请先切走节目机位或停流');
            remove(d, p, now);
          } else {
            if (p.state !== 'PENDING') return conflict('申请已处理');
            if (a.type === 'REJECT') remove(d, p, now, true);
            else {
              p.state = 'APPROVED';
              p.expires = now + 30000;
              d.version++;
            }
          }
        } else if (a.type === 'START') {
          if (d.state !== 'IDLE' || d.stream) return conflict('该场测试已提交');
          const mix = program(d, s);
          d.ends = Math.min(t.until, now + t.maxSeconds * 1000);
          if (d.ends - now < 30000) return conflict('剩余授权不足 30 秒');
          d.stream = 'scb-' + randomUUID() + '-1';
          const url = await t.push(d.stream, d.ends);
          d.state = 'STARTING';
          d.version++;
          await save(d);
          try {
            d.task = await t.port.start(mix, url);
            if (!d.task) throw Error();
            d.state = 'ACCEPTED';
            d.applied = hashToken(JSON.stringify(mix));
            d.message = '云端已受理，等待测试地址收流';
          } catch {
            d.state = 'UNKNOWN';
            d.message = '启动结果未确认，禁止重复启动，请核查云任务';
          }
        } else if (a.type === 'CUT' || a.type === 'LAYERS') {
          if (a.type === 'CUT') {
            if (!online(d, a.slot)) return conflict('请先接入在线机位');
            d.program = a.slot;
          } else {
            if (a.ad && !s.adId) return conflict('暂无有效的本场广告');
            d.score = a.score;
            d.adId = a.ad ? s.adId : '';
          }
          d.version++;
          if (active(d)) await this.sync(d, s, t, save);
        }
        await save(d);
        return view(match, d, s, t);
      }, owner),
    );
  }
  async camera(a: CloudCameraCommand): Promise<CloudCamera> {
    const t = this.test;
    if (!t) throw expired();
    const digest = hashToken(a.token);
    return this.serial(() =>
      this.store.run(async (d, s, save) => {
        if (!d || d.binding !== t.binding) throw expired();
        const { eventName, homeTeamName, awayTeamName, courtName } = s.match,
          match = { eventName, homeTeamName, awayTeamName, courtName };
        const now = s.now,
          closed = d.closed.find((x) => x.digest === digest && x.expires > now);
        if (closed)
          return {
            match,
            slot: closed.slot,
            state: closed.rejected ? 'REJECTED' : 'ENDED',
            code: '',
            program: false,
          };
        if (now >= t.until || !s.allowed || ['STOPPING', 'STOPPED', 'UNKNOWN'].includes(d.state))
          throw expired();
        if (a.type === 'JOIN' || a.type === 'INSPECT') {
          const inv = d.invites.find((i) => i.digest === digest && i.expires > now);
          if (!inv || d.peers.some((p) => p.slot === inv.slot)) throw expired();
          const slot = inv.slot;
          if (a.type === 'INSPECT')
            return { match, slot, state: 'INVITED', code: '', program: false };
          const token = newSessionToken(),
            code = String(randomInt(100000, 1000000));
          d.invites = d.invites.filter((i) => i !== inv);
          d.peers.push({
            slot,
            peerId: randomUUID(),
            userId: key('cam' + slot + '_'),
            code,
            digest: hashToken(token),
            state: 'PENDING',
            audio: false,
            issued: false,
            expires: now + 120000,
          });
          d.version++;
          await save(d);
          return { token, match, slot, state: 'PENDING', code, program: false };
        }
        const p = d.peers.find((x) => x.digest === digest && x.expires > now);
        if (!p) throw expired();
        let ticket;
        if (a.type === 'LEAVE') remove(d, p, now);
        else if (p.state === 'PENDING') {
          if (a.type !== 'POLL') throw forbidden();
        } else {
          p.expires = now + 25000;
          if (a.type === 'TICKET') {
            ticket = t.port.ticket(
              d.room,
              p.userId,
              p.slot === 1 ? 'main' : 'camera',
              Math.max(1, Math.min(180, Math.floor((t.until - now) / 1000))),
            );
            p.issued = true;
          }
          if (a.type === 'PUBLISH') {
            if (!p.issued || (a.audio && p.slot !== 1)) throw forbidden();
            if (p.state !== 'ONLINE' || p.audio !== a.audio) d.version++;
            p.state = 'ONLINE';
            p.audio = a.audio;
          } else if (a.type === 'POLL' && a.publishing === false && p.state === 'ONLINE') {
            p.state = 'APPROVED';
            p.audio = false;
            d.version++;
          }
        }
        await save(d);
        return {
          match,
          slot: p.slot,
          state: a.type === 'LEAVE' ? 'ENDED' : p.state,
          code: p.code,
          ticket,
          program: active(d) && d.program === p.slot && p.state === 'ONLINE' && a.type !== 'LEAVE',
        };
      }),
    );
  }
}
