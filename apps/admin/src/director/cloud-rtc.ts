import type { CloudPeer, TrtcTicket } from '@small-city-basketball/contracts';
import type TRTC from 'trtc-sdk-v5';
import { cameraNames } from './camera-rtc';

export const labels = { 1: '全场主机位', ...cameraNames };
export const slots = [1, 2, 3, 4] as const;
export type Tracks = Record<string, MediaStream | undefined>;

type Config = { disconnected: () => void } & (
  | { source: MediaStream; onAir: (online: boolean) => void }
  | { onTrack: (userId: string, stream?: MediaStream) => void }
);

/** A tab owns only its SDK connection. Closing the viewer never stops a cloud job. */
export class CloudRoom {
  private client?: TRTC;
  private inputs: MediaStreamTrack[] = [];
  private closed = false;
  private allowed = new Set<string>();
  private available = new Set<string>();
  private subscribed = new Set<string>();
  private subscribe?: (userId: string) => void;

  constructor(private readonly config: Config) {}

  watch(peers: CloudPeer[]) {
    this.allowed = new Set(peers.filter((p) => p.state !== 'PENDING').map((p) => p.userId));
    for (const userId of this.subscribed) {
      if (!this.allowed.has(userId)) {
        this.remove(userId);
        void this.client?.stopRemoteVideo({ userId }).catch(() => {});
      }
    }
    for (const userId of this.available) this.subscribe?.(userId);
  }

  private remove(userId: string) {
    if (this.subscribed.delete(userId) && !this.closed && 'onTrack' in this.config)
      this.config.onTrack(userId);
  }

  async connect(ticket: TrtcTicket) {
    const { default: SDK } = await import('trtc-sdk-v5');
    if (this.closed) return;
    SDK.setLogLevel(5, false);
    const rtc = (this.client = SDK.create());
    const config = this.config;
    const streamType = SDK.TYPE.STREAM_TYPE_MAIN;
    const failed = () => {
      if (!this.closed) config.disconnected();
    };
    let publishing = false;
    rtc.on(SDK.EVENT.KICKED_OUT, failed);
    rtc.on(SDK.EVENT.CONNECTION_STATE_CHANGED, ({ state, isReconnecting }) => {
      if (this.closed) return;
      if (state === 'DISCONNECTED' && !isReconnecting) failed();
      else if ('onAir' in config) {
        if (state === 'RECONNECTING' || state === 'DISCONNECTED') config.onAir(false);
        if (state === 'RECONNECTED' && publishing) config.onAir(true);
      }
    });
    if ('onTrack' in config) {
      const attach = (userId: string, track: MediaStreamTrack | null) => {
        if (
          !this.closed &&
          this.subscribed.has(userId) &&
          track?.kind === 'video' &&
          track.readyState === 'live'
        )
          config.onTrack(userId, new MediaStream([track]));
      };
      this.subscribe = (userId) => {
        if (this.closed || !this.allowed.has(userId) || this.subscribed.has(userId)) return;
        this.subscribed.add(userId);
        void rtc
          .startRemoteVideo({ userId, streamType, view: null })
          .then(() => {
            if (!this.closed) attach(userId, rtc.getVideoTrack({ userId, streamType }));
          })
          .catch(() => this.remove(userId));
      };
      rtc.on(SDK.EVENT.REMOTE_VIDEO_AVAILABLE, (e) => {
        if (e.streamType !== streamType) return;
        this.available.add(e.userId);
        this.subscribe?.(e.userId);
      });
      rtc.on(SDK.EVENT.TRACK, (e) => {
        if (e.streamType === streamType) attach(e.userId, e.track);
      });
      const gone = (id: string) => {
        this.available.delete(id);
        this.remove(id);
      };
      rtc.on(SDK.EVENT.REMOTE_VIDEO_UNAVAILABLE, (e) => {
        if (e.streamType === streamType) gone(e.userId);
      });
      rtc.on(SDK.EVENT.REMOTE_USER_EXIT, (e) => gone(e.userId));
    } else {
      rtc.on(SDK.EVENT.PUBLISH_STATE_CHANGED, (e) => {
        if (this.closed || e.mediaType !== 'video') return;
        publishing = e.state === 'started';
        if (e.state === 'stopped' && e.reason === 'error') failed();
        else config.onAir(publishing);
      });
    }
    const { sdkAppId, userId, userSig, privateMapKey, strRoomId } = ticket;
    await rtc.enterRoom({
      sdkAppId,
      userId,
      userSig,
      privateMapKey,
      strRoomId,
      scene: SDK.TYPE.SCENE_LIVE,
      role: 'source' in config ? SDK.TYPE.ROLE_ANCHOR : SDK.TYPE.ROLE_AUDIENCE,
      autoReceiveAudio: false,
      autoReceiveVideo: false,
      enableAutoPlayDialog: false,
    });
    if (this.closed || !('source' in config)) return;
    const videoTrack = config.source.getVideoTracks()[0]?.clone();
    const audioTrack = config.source.getAudioTracks()[0]?.clone();
    if (videoTrack) this.inputs.push(videoTrack);
    if (audioTrack) this.inputs.push(audioTrack);
    if (videoTrack?.readyState !== 'live') throw Error('camera offline');
    // Never let the SDK open a second device or publish a track the user did not preview.
    await rtc.startLocalVideo({
      view: null,
      publish: true,
      option: {
        videoTrack,
        mirror: false,
        profile: { width: 1920, height: 1080, frameRate: 30, bitrate: 3200 },
      },
    });
    if (!this.closed && audioTrack?.readyState === 'live')
      await rtc.startLocalAudio({ publish: true, option: { audioTrack } });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.subscribe = undefined;
    this.inputs.forEach((t) => t.stop());
    this.inputs = [];
    const rtc = this.client;
    if (!rtc) return;
    this.client = undefined;
    void rtc
      .exitRoom()
      .catch(() => {})
      .finally(() => rtc.destroy());
  }
}
