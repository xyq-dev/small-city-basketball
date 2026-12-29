import { drawPlacement, drawScore, gameClock, Playout } from './playout';

export const cameras = ['', '全场主机位', '左侧篮下', '右侧篮下', '场边特写'];
export function successor(program: number, ready: number[]) {
  return ready.includes(program) ? program : ready.includes(1) ? 1 : 0;
}
type Bus = 'field' | 'mic';
class AudioBus {
  private ctx: AudioContext | null = null;
  private output: MediaStreamAudioDestinationNode | null = null;
  private channels = new Map<
    Bus,
    { source: MediaStreamAudioSourceNode; gain: GainNode; meter: AnalyserNode }
  >();
  private players = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>();
  private current?: HTMLVideoElement;
  private samples = new Float32Array(256);
  level = { field: 0, mic: 0 };
  gains = { field: 0.65, mic: 0.85 };
  enable() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.output = this.ctx.createMediaStreamDestination();
    }
    void this.ctx.resume().catch(() => {});
    return this.output!;
  }
  attach(bus: Bus, stream: MediaStream | null) {
    const old = this.channels.get(bus);
    old?.source.disconnect();
    old?.gain.disconnect();
    old?.meter.disconnect();
    this.channels.delete(bus);
    this.level[bus] = 0;
    if (!stream?.getAudioTracks().length) return;
    const output = this.enable(),
      ctx = this.ctx!;
    const source = ctx.createMediaStreamSource(stream),
      gain = ctx.createGain(),
      meter = ctx.createAnalyser();
    meter.fftSize = 256;
    gain.gain.value = this.gains[bus];
    source.connect(gain).connect(meter).connect(output);
    this.channels.set(bus, { source, gain, meter });
  }
  mix(bus: Bus, v: number) {
    this.gains[bus] = v;
    const c = this.channels.get(bus);
    if (c) c.gain.gain.value = v;
  }
  sample() {
    for (const [bus, { meter }] of this.channels) {
      meter.getFloatTimeDomainData(this.samples);
      let peak = 0;
      for (const n of this.samples) peak = Math.max(peak, Math.abs(n));
      this.level[bus] = Math.min(1, Math.sqrt(peak) * 1.5);
    }
  }
  routeVideo(player?: HTMLVideoElement) {
    if (this.current === player) return;
    if (this.current) this.players.get(this.current)?.disconnect();
    this.current = player;
    if (!player) return;
    const out = this.enable();
    const source = this.players.get(player) ?? this.ctx!.createMediaElementSource(player);
    this.players.set(player, source);
    source.connect(out);
  }
  dispose() {
    this.routeVideo();
    this.attach('mic', null);
    this.attach('field', null);
    this.output?.stream.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.ctx = null;
    this.output = null;
  }
}
export function fit(g: CanvasRenderingContext2D, v: HTMLVideoElement) {
  if (!v.videoWidth || v.readyState < 2) return;
  const scale = Math.min(1920 / v.videoWidth, 1080 / v.videoHeight);
  const w = v.videoWidth * scale,
    h = v.videoHeight * scale;
  g.drawImage(v, (1920 - w) / 2, (1080 - h) / 2, w, h);
}
export class Studio {
  ads = new Playout();
  audio = new AudioBus();
  video = new Map<number, HTMLVideoElement>();
  private freshness = new Map<number, { frame: number; time: number }>();
  private previous: { slot: number; start: number } | null = null;
  private canvas?: HTMLCanvasElement;
  private draw?: CanvasRenderingContext2D;
  ready: number[] = [];
  program = 0;
  preview = 0;
  notice = '';
  live = false;
  replay?: HTMLVideoElement;
  endReplay() {
    if (!this.replay) return;
    this.replay.pause();
    URL.revokeObjectURL(this.replay.src);
    this.replay = undefined;
  }
  private lastSample = 0;
  attachCanvas(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.draw = canvas.getContext('2d', { alpha: false }) ?? undefined;
  }
  capture() {
    if (!this.canvas || !this.draw || !this.program || !this.ready.includes(this.program))
      throw Error('请选择有信号的节目源');
    const out = this.audio.enable();
    return new MediaStream([
      ...this.canvas.captureStream(30).getVideoTracks(),
      ...out.stream.getAudioTracks().map((t) => t.clone()),
    ]);
  }
  bind(id: number, el: HTMLVideoElement, stream: MediaStream) {
    el.srcObject = stream;
    this.video.set(id, el);
    let attached = true;
    void el.play().catch(() => {
      if (!attached) return;
      this.notice = '请允许浏览器自动播放静音视频';
    });
    return () => {
      attached = false;
      this.video.delete(id);
      this.freshness.delete(id);
      el.srcObject = null;
    };
  }
  select(id: number) {
    if (this.ready.includes(id) && this.program !== id) {
      this.preview = id;
      this.notice = '';
    }
  }
  cut(fade = false, target = this.preview) {
    if (!this.ready.includes(target) || this.program === target) return;
    this.endReplay();
    const old = this.program,
      now = performance.now();
    this.previous = fade && old ? { slot: old, start: now } : null;
    this.program = target;
    this.preview = old;
    this.notice = '';
    if (target === 1 && this.ads.slot?.placement === '节间全屏') this.ads.remove();
    this.render(now);
  }
  home() {
    this.endReplay();
    this.ads.remove();
    this.previous = null;
    if (this.ready.includes(1)) {
      this.cut(false, 1);
      this.notice = '';
    } else this.notice = '主机位没有信号，请预选其他画面后切换';
  }
  private sample(now: number) {
    const ready: number[] = [];
    for (const [id, v] of this.video) {
      const track = (v.srcObject as MediaStream | null)?.getVideoTracks()[0];
      if (!track || track.readyState !== 'live' || track.muted || v.readyState < 2 || !v.videoWidth)
        continue;
      const frame = v.getVideoPlaybackQuality?.().totalVideoFrames || v.currentTime;
      const last = this.freshness.get(id);
      if (!last || last.frame !== frame) this.freshness.set(id, { frame, time: now });
      else if (now - last.time > 2500) continue;
      ready.push(id);
    }
    this.ready = ready;
    const next = successor(this.program, ready);
    if (this.program !== next) {
      if (this.program) {
        this.notice =
          cameras[this.program] + '信号中断，' + (next ? '已切回全场' : '请手动切换机位');
        this.ads.remove(now);
      }
      this.endReplay();
      this.program = next;
      this.previous = null;
    }
    if (this.program === this.preview || !ready.includes(this.preview)) this.preview = 0;
    this.audio.sample();
  }
  render(now: number) {
    const g = this.draw;
    if (!g) return;
    if (now - this.lastSample >= 120) {
      this.lastSample = now;
      this.sample(now);
    }
    const a = this.ads;
    a.tick(now, this.live);
    const v = this.video.get(this.program);
    if (!v || !this.program) {
      this.audio.routeVideo();
      blockEmpty(g);
      return;
    }
    g.fillStyle = '#030a12';
    g.fillRect(0, 0, 1920, 1080);
    if (this.replay && a.slot) this.endReplay();
    if (this.replay && this.replay.readyState >= 2) {
      fit(g, this.replay);
      g.fillStyle = '#ff842d';
      g.fillRect(60, 58, 230, 82);
      g.fillStyle = '#07111d';
      g.font = 'bold 42px sans-serif';
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.fillText('精彩回放', 175, 99);
      return;
    }
    const prev = this.previous && this.video.get(this.previous.slot);
    if (this.previous && prev && now - this.previous.start < 500) {
      fit(g, prev);
      g.globalAlpha = Math.max(0, (now - this.previous.start) / 500);
    } else this.previous = null;
    fit(g, v);
    g.globalAlpha = 1;
    const ad = a.slot;
    this.audio.routeVideo(ad?.creative instanceof HTMLVideoElement ? ad.creative : undefined);
    const score = a.score;
    if (a.scoreVisible && score && now - score.at < 4500 && ad?.placement !== '节间全屏') {
      drawScore(g, score.value, gameClock(score, now)?.ms ?? null, ad?.placement === '底部横幅');
    }
    if (ad && drawPlacement(g, ad)) a.painted(now);
  }
  start(canvas: HTMLCanvasElement) {
    this.attachCanvas(canvas);
    const timer = window.setInterval(() => this.render(performance.now()), 1000 / 30);
    return () => {
      clearInterval(timer);
      this.endReplay();
      this.ads.dispose();
      this.audio.dispose();
      this.draw = undefined;
      this.canvas = undefined;
    };
  }
}
function blockEmpty(g: CanvasRenderingContext2D) {
  g.fillStyle = '#0a1624';
  g.fillRect(0, 0, 1920, 1080);
  g.fillStyle = '#94adc4';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 52px "SCB UI SC",sans-serif';
  g.fillText('等待节目视频信号', 960, 540);
}
