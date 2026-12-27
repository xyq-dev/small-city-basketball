import type {
  CameraSlot,
  DirectorCommand,
  DirectorPeer,
  DirectorSnapshot,
} from '@small-city-basketball/contracts';
import { ApiError, type ApiClient } from '../api/client';
import { failure, liveTrack, localSdp, pollMs, post, stopCapture } from './camera-rtc';

export type Source = Omit<DirectorPeer, 'offer'> & { stream?: MediaStream };
export type Selection = { program: number; preview: number; monitor?: number };
export type SessionView = { sources: Source[]; ready: boolean; error: string };
export type Action = Omit<DirectorCommand, 'directorId'>;
type Receiver = { pc: RTCPeerConnection; revision: number; stream?: MediaStream; error?: string };

export function liveSlot(controls: Selection, slot: CameraSlot) {
  return controls.program === slot || controls.monitor === slot;
}

export function peerAction(type: Action['type'], peer: Source) {
  const { peerId, revision, slot } = peer;
  return { type, peerId, revision, slot };
}

/** Serializes commands with heartbeats so stale responses cannot restore a replaced camera. */
export class CameraSession {
  private readonly directorId = crypto.randomUUID();
  private readonly receivers = new Map<string, Receiver>();
  private peers: DirectorPeer[] = [];
  private timer?: number;
  private stopped = false;
  private lastSuccess = 0;
  private error = '';
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly client: ApiClient,
    private readonly path: string,
    private readonly selection: () => Selection,
    private readonly update: (next: SessionView) => void,
  ) {}

  async start() {
    await this.send({ type: 'POLL' });
    if (!this.stopped) this.timer = window.setTimeout(() => void this.start(), pollMs);
  }

  close() {
    if (this.stopped) return;
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.clear();
    if (this.lastSuccess) this.releaseLease();
  }

  private releaseLease() {
    void this.client
      .request(this.path, post({ type: 'CLOSE', directorId: this.directorId }, true))
      .catch(() => {
        /* Server lease expires independently on connection loss. */
      });
  }

  send(action: Action) {
    const result = this.queue.then(() => this.dispatch(action));
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async dispatch(action: Action) {
    if (this.stopped) return;
    const { program, preview } = this.selection();
    const payload: DirectorCommand = { directorId: this.directorId, ...action };
    if (action.type === 'POLL') {
      payload.program = program;
      payload.preview = preview;
    }
    if (
      action.slot &&
      ['APPROVE', 'REMOVE', 'INVITE'].includes(action.type) &&
      liveSlot(this.selection(), action.slot)
    )
      throw new Error('请先切走节目机位');
    try {
      const { data } = await this.client.request<DirectorSnapshot>(this.path, post(payload));
      if (this.stopped) {
        if (action.type === 'POLL') this.releaseLease();
        return;
      }
      this.error = '';
      this.lastSuccess = Date.now();
      this.sync(data.peers);
      return data;
    } catch (error) {
      if (this.stopped) return;
      if (
        Date.now() - this.lastSuccess > 12000 ||
        (error instanceof ApiError && [401, 403, 404, 410].includes(error.status)) ||
        (error instanceof ApiError &&
          ['DIRECTOR_BUSY', 'MATCH_CLOSED', 'MATCH_CHANGED'].includes(error.apiCode))
      ) {
        this.clear();
        this.lastSuccess = 0;
      }
      this.error = failure(error);
      this.publish();
      if (action.type !== 'POLL') throw error;
    }
  }

  private release(key: string, receiver: Receiver) {
    this.receivers.delete(key);
    receiver.pc.close();
    stopCapture(receiver.stream);
  }

  private clear() {
    this.peers = [];
    this.receivers.forEach((receiver, key) => this.release(key, receiver));
  }

  private sync(peers: DirectorPeer[]) {
    this.peers = peers;
    for (const [key, receiver] of this.receivers) {
      if (!peers.some((p) => p.peerId === key && p.revision === receiver.revision))
        this.release(key, receiver);
    }
    for (const peer of peers) {
      if (peer.offer && !this.receivers.has(peer.peerId)) void this.answer(peer, peer.offer);
    }
    this.publish();
  }

  private async answer(peer: DirectorPeer, offer: string) {
    const { peerId, revision } = peer;
    const pc = new RTCPeerConnection();
    const receiver: Receiver = { pc, revision };
    this.receivers.set(peerId, receiver);
    const refresh = () => {
      if (this.receivers.get(peerId) === receiver) this.publish();
    };
    pc.onconnectionstatechange = refresh;
    pc.ontrack = ({ track }) => {
      if (track.kind !== 'video' || receiver.stream) return;
      receiver.stream = new MediaStream([track]);
      track.onended = track.onmute = track.onunmute = refresh;
      refresh();
    };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: offer });
      const sdp = await localSdp(pc);
      if (this.receivers.get(peerId) !== receiver) return;
      await this.send({ ...peerAction('ANSWER', peer), sdp });
    } catch {
      if (this.receivers.get(peerId) !== receiver) return;
      receiver.error = '画面接入失败，请确认与手机处于同一局域网';
      pc.close();
      refresh();
    }
  }

  private publish() {
    let error = this.error;
    const sources = this.peers.map(({ peerId, slot, approved, revision, code }) => {
      const receiver = this.receivers.get(peerId);
      const stream =
        receiver?.pc.connectionState === 'connected' && liveTrack(receiver.stream)
          ? receiver.stream
          : undefined;
      if (receiver?.error) error ||= receiver.error;
      return { peerId, slot, approved, revision, code, stream };
    });
    this.update({ sources, ready: !!this.lastSuccess, error });
  }
}
