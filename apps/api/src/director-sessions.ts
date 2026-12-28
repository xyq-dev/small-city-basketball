import { randomInt, randomUUID } from 'node:crypto';
import type {
  CameraCommand,
  CameraSlot,
  CameraSnapshot,
  DirectorCommand,
  DirectorInvite,
  DirectorPeer,
  DirectorSnapshot,
} from '../../../packages/contracts/director.js';
import type { StreamingWorkspace } from '../../../packages/contracts/streaming.js';
import { ApiError } from './errors.js';
import { hashToken, newSessionToken } from './security.js';
import { invalid, objectInput, resourceId } from './validation.js';

const INVITE_MS = 120_000;
const LEASE_MS = 20_000;
const DEVICE_MS = 30_000;
const MAX_ROOMS = 128;
const slots = [1, 2, 3, 4] as const;

interface Peer extends DirectorPeer {
  digest: string;
  answer: string | null;
  expires: number;
  pendingUntil: number;
}

interface Room {
  owner: string;
  expires: number;
  eventId: string;
  match: CameraSnapshot['match'];
  invites: Map<CameraSlot, { digest: string; expires: number }>;
  peers: Map<string, Peer>;
  finished: Map<string, { slot: CameraSlot; state: 'ENDED' | 'REJECTED'; expires: number }>;
  program: number;
  preview: number;
}

function description(raw: unknown) {
  if (
    typeof raw !== 'string' ||
    Buffer.byteLength(raw) > 32768 ||
    !/^v=0\r?\n/.test(raw) ||
    raw.includes('\0') ||
    (raw.match(/^m=/gm) ?? []).length !== 1 ||
    !/^m=video /m.test(raw) ||
    /^a=candidate:[^\r\n]*\styp[ \t]+relay\b/im.test(raw)
  )
    invalid('只接受直连的单路视频会话');
  return raw;
}

function slot(raw: unknown): CameraSlot {
  if (raw !== 1 && raw !== 2 && raw !== 3 && raw !== 4) invalid('请选择 01 至 04 号手机机位');
  return raw;
}

export function directorCommand(raw: unknown): DirectorCommand {
  const body = objectInput(raw, [
    'type',
    'directorId',
    'slot',
    'peerId',
    'revision',
    'sdp',
    'program',
    'preview',
  ]);
  const { type, directorId, program, preview, peerId, revision } = body;
  if (typeof directorId !== 'string') invalid('缺少导播标识');
  resourceId(directorId);
  for (const source of [program, preview])
    if (
      source !== undefined &&
      (typeof source !== 'number' || !Number.isInteger(source) || source < 0 || source > 4)
    )
      invalid('机位编号无效');
  switch (type) {
    case 'POLL':
      return {
        type,
        directorId,
        program: program as number | undefined,
        preview: preview as number | undefined,
      };
    case 'CLOSE':
      return { type, directorId };
    case 'INVITE':
    case 'REVOKE':
      return { type, directorId, slot: slot(body.slot) };
    case 'ANSWER':
    case 'APPROVE':
    case 'REJECT':
    case 'REMOVE':
      if (
        typeof peerId !== 'string' ||
        typeof revision !== 'number' ||
        !Number.isSafeInteger(revision) ||
        revision < 1
      )
        invalid('请核对设备和连接版本');
      return {
        type,
        directorId,
        peerId: resourceId(peerId),
        revision,
        slot: body.slot === undefined ? undefined : slot(body.slot),
        sdp: type === 'ANSWER' ? description(body.sdp) : undefined,
      };
    default:
      invalid('不支持此导播操作');
  }
}

function cameraCommand(raw: unknown): CameraCommand {
  const b = objectInput(raw, ['type', 'token', 'revision', 'sdp']);
  const { type, token, revision } = b;
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) invalid('缺少有效的接入凭证');
  switch (type) {
    case 'INSPECT':
    case 'POLL':
    case 'LEAVE':
      return { type, token };
    case 'JOIN':
      return { type, token, sdp: description(b.sdp) };
    case 'OFFER':
      if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)
        invalid('连接版本无效');
      return { type, token, sdp: description(b.sdp), revision };
    default:
      invalid('不支持此手机操作');
  }
}

const changed = () => new ApiError(409, 'PEER_CHANGED', '机位已变化，请重新核对');
const onAir = () => new ApiError(409, 'SLOT_ON_AIR', '该机位正在播出，请先切走并核对节目');

function unselect(room: Room, peer: Peer) {
  if (!peer.approved) return;
  if (room.program === peer.slot) room.program = 0;
  if (room.preview === peer.slot) room.preview = 0;
}

function end(room: Room, peer: Peer, state: 'REJECTED' | 'ENDED', now: number) {
  room.peers.delete(peer.peerId);
  unselect(room, peer);
  // A single short-lived terminal result lets a polling phone distinguish rejection from exit.
  if (room.finished.size >= 12) room.finished.delete(room.finished.keys().next().value!);
  room.finished.set(peer.digest, { slot: peer.slot, state, expires: now + DEVICE_MS });
}

function cancelInvite(room: Room, target: CameraSlot, now: number) {
  room.invites.delete(target);
  for (const peer of room.peers.values())
    if (!peer.approved && peer.slot === target) end(room, peer, 'REJECTED', now);
}

function cameraView(room: Room, p: Peer): CameraSnapshot {
  const state = !p.approved
    ? 'PENDING'
    : room.program === p.slot
      ? 'PROGRAM'
      : room.preview === p.slot
        ? 'PREVIEW'
        : 'READY';
  return {
    state,
    slot: p.slot,
    match: room.match,
    code: p.code,
    revision: p.revision,
    answer: p.answer,
  };
}

function choose(room: Room, value: number) {
  if (value === 0) return 0;
  // A local card can represent 01 only while no phone occupies that slot.
  if (value === 1 && ![...room.peers.values()].some((p) => p.slot === 1)) return 1;
  for (const p of room.peers.values()) if (p.slot === value && p.approved && p.answer) return value;
  return 0;
}

/**
 * One ephemeral signaling owner per match on one API process. No publishing URLs or
 * media pass through these maps. Expiry is checked synchronously before every mutation;
 * the timer only releases idle memory. A restart invalidates the entire room.
 */
export class DirectorSessions {
  private readonly rooms = new Map<string, Room>();

  clear() {
    this.rooms.clear();
  }

  sweep(now = Date.now()) {
    for (const [key, room] of this.rooms) {
      if (room.expires <= now) {
        this.rooms.delete(key);
        continue;
      }
      for (const [s, inv] of room.invites) if (inv.expires <= now) room.invites.delete(s);
      for (const [digest, result] of room.finished)
        if (result.expires <= now) room.finished.delete(digest);
      for (const p of room.peers.values())
        if (p.expires <= now || (!p.approved && p.pendingUntil <= now)) end(room, p, 'ENDED', now);
    }
  }

  release(key: string, owner: string) {
    if (this.rooms.get(key)?.owner === owner) this.rooms.delete(key);
  }

  command(
    key: string,
    owner: string,
    m: StreamingWorkspace['match'],
    b: DirectorCommand,
  ): DirectorSnapshot {
    const now = Date.now();
    this.sweep(now);
    let room = this.rooms.get(key);
    if (room && room.owner !== owner)
      throw new ApiError(409, 'DIRECTOR_BUSY', '本场已有导播，等待对方退出或连接超时');
    if (b.type === 'CLOSE') {
      this.release(key, owner);
      return { peers: [] };
    }
    const match = {
      eventName: m.eventName,
      homeTeamName: m.homeTeamName,
      awayTeamName: m.awayTeamName,
      courtName: m.courtName,
    };
    if (
      room &&
      (room.eventId !== m.eventId || JSON.stringify(room.match) !== JSON.stringify(match))
    ) {
      this.release(key, owner);
      throw new ApiError(409, 'MATCH_CHANGED', '场次已变化，请重新核对并接入');
    }
    if (!room) {
      if (b.type !== 'POLL')
        throw new ApiError(410, 'DIRECTOR_EXPIRED', '导播连接已失效，请重新接入');
      if (this.rooms.size >= MAX_ROOMS)
        throw new ApiError(503, 'DIRECTOR_CAPACITY', '导播连接已满，请稍后再试');
      room = {
        owner,
        match,
        eventId: m.eventId,
        expires: now + LEASE_MS,
        invites: new Map(),
        peers: new Map(),
        finished: new Map(),
        program: 0,
        preview: 0,
      };
      this.rooms.set(key, room);
    }
    let invite: DirectorInvite | undefined;
    if (b.type === 'POLL') {
      if (b.program !== undefined) room.program = choose(room, b.program);
      if (b.preview !== undefined) room.preview = choose(room, b.preview);
    } else if (b.type === 'INVITE' || b.type === 'REVOKE') {
      const target = slot(b.slot);
      if (b.type === 'INVITE' && room.program === target) throw onAir();
      cancelInvite(room, target, now);
      if (b.type === 'INVITE') {
        const token = newSessionToken(),
          expires = now + INVITE_MS;
        room.invites.set(target, { digest: hashToken(token), expires });
        invite = { slot: target, expiresAt: new Date(expires).toISOString(), token };
      }
    } else {
      const peer = room.peers.get(b.peerId!);
      if (!peer || peer.revision !== b.revision || (b.slot !== undefined && b.slot !== peer.slot))
        throw changed();
      switch (b.type) {
        case 'ANSWER':
          if (peer.answer && peer.answer !== b.sdp) throw changed();
          peer.answer = b.sdp!;
          peer.offer = null;
          break;
        case 'APPROVE':
          if (peer.approved) break; // Retrying a lost response must not replace another device.
          if (room.program === peer.slot) throw onAir();
          if (!peer.answer) throw new ApiError(409, 'SIGNAL_PENDING', '请先连接并核对新画面');
          for (const old of room.peers.values())
            if (old.approved && old.slot === peer.slot) end(room, old, 'ENDED', now);
          peer.approved = true;
          room.preview = peer.slot;
          break;
        case 'REJECT':
          if (peer.approved) throw changed();
          end(room, peer, 'REJECTED', now);
          break;
        case 'REMOVE':
          if (!peer.approved) throw changed();
          if (room.program === peer.slot) throw onAir();
          cancelInvite(room, peer.slot, now);
          end(room, peer, 'ENDED', now);
          break;
      }
    }
    room.expires = now + LEASE_MS;
    return {
      peers: Array.from(
        room.peers.values(),
        ({ peerId, slot, revision, offer, code, approved }) => ({
          peerId,
          slot,
          revision,
          offer,
          code,
          approved,
        }),
      ),
      ...(invite ? { invite } : {}),
    };
  }

  camera(raw: unknown): CameraSnapshot {
    const b = cameraCommand(raw),
      digest = hashToken(b.token),
      now = Date.now();
    this.sweep(now);
    // A digest, not a caller-supplied match/slot, identifies the only permitted room.
    const joining = b.type === 'INSPECT' || b.type === 'JOIN';
    for (const room of this.rooms.values()) {
      const empty = { match: room.match, answer: null, revision: 0, code: '' };
      if (joining) {
        for (const target of slots) {
          const inv = room.invites.get(target);
          if (inv?.digest !== digest) continue;
          if (room.program === target) throw onAir();
          if (b.type === 'INSPECT') return { ...empty, state: 'INVITED', slot: target };
          const token = newSessionToken();
          const p: Peer = {
            peerId: randomUUID(),
            digest: hashToken(token),
            slot: target,
            code: String(randomInt(1000, 10000)),
            approved: false,
            revision: 1,
            offer: b.sdp!,
            answer: null,
            expires: now + DEVICE_MS,
            pendingUntil: now + INVITE_MS,
          };
          // No awaits between consumption and insertion. A second claim cannot use this invite.
          room.invites.delete(target);
          room.peers.set(p.peerId, p);
          return { ...cameraView(room, p), token };
        }
        continue;
      }
      const result = room.finished.get(digest);
      if (result) return { ...empty, slot: result.slot, state: result.state };
      for (const p of room.peers.values()) {
        if (p.digest !== digest) continue;
        if (b.type === 'LEAVE') {
          end(room, p, 'ENDED', now);
          return { ...empty, state: 'ENDED', slot: p.slot };
        }
        if (b.type === 'OFFER') {
          if (b.revision !== p.revision) throw changed();
          unselect(room, p);
          p.revision++;
          p.offer = b.sdp!;
          p.answer = null;
        }
        p.expires = now + DEVICE_MS;
        return cameraView(room, p);
      }
    }
    if (joining) throw new ApiError(410, 'INVITE_EXPIRED', '接入码已失效，请联系导播重新发码');
    throw new ApiError(410, 'CAMERA_ENDED', '机位连接已结束，请重新扫码');
  }
}
