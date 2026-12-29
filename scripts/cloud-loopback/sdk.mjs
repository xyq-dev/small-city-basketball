const EVENT = new Proxy({}, { get: (_, k) => k }),
  TYPE = {
    STREAM_TYPE_MAIN: 'main',
    ROLE_ANCHOR: 'phone',
    ROLE_AUDIENCE: 'watch',
    SCENE_LIVE: 'live',
  };
const channel = new BroadcastChannel('loopback');
class Link {
  handlers = {};
  streams = {};
  on(event, cb) {
    this.handlers[event] = cb;
  }
  async enterRoom({ userId, role }) {
    this.id = userId;
    if (role === 'watch')
      channel.onmessage = async (e) => {
        const { id, jpg } = e.data;
        let src = this.streams[id];
        if (!src) {
          const canvas = document.createElement('canvas');
          canvas.width = 576;
          canvas.height = 324;
          src = this.streams[id] = { canvas, stream: canvas.captureStream(10) };
          this.handlers.REMOTE_VIDEO_AVAILABLE({ userId: id, streamType: 'main' });
        }
        const b = await createImageBitmap(jpg);
        src.canvas.getContext('2d').drawImage(b, 0, 0);
        b.close();
      };
  }
  async startLocalVideo({ option }) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([option.videoTrack]);
    await video.play();
    const canvas = document.createElement('canvas');
    canvas.width = 576;
    canvas.height = 324;
    const c = canvas.getContext('2d');
    this.timer = setInterval(() => {
      c.drawImage(video, 0, 0, 576, 324);
      c.fillStyle = ['#007184', '#0a585a', '#ae4512', '#2457c3'][+this.id[3] - 1];
      c.fillRect(15, 25, 110, 48);
      c.fillStyle = '#FFFFFF';
      c.font = 'bold 22px sans-serif';
      c.fillText('CAM 0' + this.id[3], 21, 54);
      canvas.toBlob(
        (jpg) => {
          channel.postMessage({ id: this.id, jpg });
          fetch('/qaMedia/' + this.id, { method: 'POST', body: jpg }).catch(() => {});
        },
        'image/jpeg',
        0.8,
      );
    }, 100);
    this.handlers.PUBLISH_STATE_CHANGED({ mediaType: 'video', state: 'started' });
  }
  async startRemoteVideo() {}
  async stopRemoteVideo() {}
  getVideoTrack({ userId }) {
    return this.streams[userId].stream.getVideoTracks()[0];
  }
  async startLocalAudio() {}
  async exitRoom() {
    clearInterval(this.timer);
  }
  destroy() {}
}
export default { EVENT, TYPE, setLogLevel() {}, create: () => new Link() };
