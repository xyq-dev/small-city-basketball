import type { CameraSnapshot } from '@small-city-basketball/contracts';
import { ApiError } from '../api/client';
import { failure, localSdp, pollMs, sendCamera } from './camera-rtc';

function leave(token: string) {
  void sendCamera({ type: 'LEAVE', token }).catch(() => {
    // If the device is offline the director still expires it by heartbeat.
  });
}

/** One explicitly submitted camera. No connection or SDP before consent. */
export class CameraCall {
  private connection?: RTCPeerConnection;
  private token?: string;
  private revision = 0;
  private closed = false;
  private timer?: number;
  private disconnectedAt = Date.now();
  private lastResponse = Date.now();
  private failures = 0;

  constructor(
    private readonly source: MediaStream,
    private readonly status: (message: string, snapshot?: CameraSnapshot) => void,
    private readonly end: (message: string) => void,
  ) {}

  close() {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.timer);
    this.connection?.close();
    if (this.token) leave(this.token);
  }

  private async offer(invite?: string) {
    this.connection?.close();
    const pc = new RTCPeerConnection();
    this.connection = pc;
    this.disconnectedAt = Date.now();
    this.status(invite ? '正在提交画面' : '信号中断，正在重连');
    pc.addTransceiver(this.source.getVideoTracks()[0], {
      direction: 'sendonly',
      streams: [this.source],
    });
    const sdp = await localSdp(pc);
    if (this.closed) return;
    const snapshot = await sendCamera(
      invite
        ? { type: 'JOIN', token: invite, sdp }
        : { type: 'OFFER', token: this.token!, revision: this.revision, sdp },
    );
    if (invite) {
      if (!snapshot.token) throw new Error('设备令牌缺失');
      this.token = snapshot.token;
      if (this.closed) leave(this.token);
    }
    return snapshot;
  }

  async run(invite?: string) {
    if (this.closed) return;
    try {
      const pc = this.connection;
      const recover =
        pc &&
        (pc.connectionState === 'failed' ||
          (pc.connectionState !== 'connected' && Date.now() - this.disconnectedAt > 13000));
      if (recover && ++this.failures > 3) {
        this.end('机位无法连接，请确认与导播在同一局域网后重新扫码');
        return;
      }
      const snapshot =
        invite || recover
          ? await this.offer(invite)
          : await sendCamera({ type: 'POLL', token: this.token! });
      if (!snapshot || this.closed) return;
      this.lastResponse = Date.now();
      if (snapshot.state === 'ENDED' || snapshot.state === 'REJECTED') {
        this.end(snapshot.state === 'REJECTED' ? '导播已拒绝申请' : '本次机位连接已结束');
        return;
      }
      this.revision = snapshot.revision;
      const current = this.connection!;
      if (snapshot.answer && !current.remoteDescription) {
        await current.setRemoteDescription({ type: 'answer', sdp: snapshot.answer });
      }
      if (this.closed) return;
      const connected = current.connectionState === 'connected';
      if (connected) {
        this.disconnectedAt = Date.now();
        this.failures = 0;
      }
      this.status(connected ? '' : this.failures ? '正在重连' : '正在连接导播', snapshot);
    } catch (error) {
      if (this.closed) return;
      if (!this.token || (error instanceof ApiError && error.status >= 400 && error.status < 500)) {
        this.end(failure(error));
        return;
      }
      if (Date.now() - this.lastResponse > 15000) {
        this.end('与导播失去联系，已停止发送画面');
        return;
      }
      this.status('网络中断，正在重试');
    }
    if (!this.closed) this.timer = window.setTimeout(() => void this.run(), pollMs);
  }
}
