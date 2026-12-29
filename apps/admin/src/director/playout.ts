import type { DirectorAd, DirectorAds, OverlayPreviewData } from '@small-city-basketball/contracts';
import { clockLabel, clockRemaining } from '../scoring/clock';

export type Placement = '角标' | '底部横幅' | '节间全屏';
export type Creative = HTMLImageElement | HTMLVideoElement;
type Score = { value: OverlayPreviewData; at: number };
type Plan = {
  id: string;
  placement: Placement;
  seconds: number;
  period: number;
  threshold: number;
};
type Slot = {
  ad: DirectorAd;
  placement: Placement;
  start: number;
  end: number;
  frames: number;
  liveAt: number | null;
  continuous: boolean;
  creative?: Creative;
};
export function gameClock(score: Score | null, now: number) {
  if (!score || now - score.at > 4500 || !score.value.clock) return null;
  const { clock, serverTime } = score.value;
  return {
    period: clock.period,
    ms: clockRemaining(clock, serverTime, now - score.at),
    running: clock.running,
  };
}

export class Playout {
  score: Score | null = null;
  scoreVisible = true;
  items: DirectorAd[] = [];
  private expires = new Map<string, number>();
  private refreshed = -Infinity;
  private previous: ReturnType<typeof gameClock> = null;
  private live = false;
  private assets = new Map<string, { creative: Creative; url: string }>();
  plan: Plan | null = null;
  slot: Slot | null = null;
  log: {
    brand: string;
    placement: Placement;
    seconds: number;
    when: string;
    confirmed: boolean;
  }[] = [];
  notice = '';
  refresh(data: DirectorAds, now: number) {
    const changed = (a: DirectorAd) =>
      data.items.find((next) => next.publicationId === a.publicationId)?.mediaSha256 !==
      a.mediaSha256;
    for (const item of this.items)
      if (changed(item)) {
        const id = item.publicationId;
        if (this.slot?.ad.publicationId === id) this.remove(now);
        if (this.plan?.id === id) this.plan = null;
        const old = this.assets.get(id);
        if (old) {
          URL.revokeObjectURL(old.url);
          this.assets.delete(id);
        }
      }
    this.items = data.items;
    this.refreshed = now;
    this.expires = new Map(
      data.items.map((ad) => [
        ad.publicationId,
        now + Date.parse(ad.endsAt) - Date.parse(data.serverTime),
      ]),
    );
    for (const [id, a] of this.assets)
      if (!this.eligible(id, now)) {
        URL.revokeObjectURL(a.url);
        this.assets.delete(id);
      }
  }
  eligible(id: string, now: number) {
    return now - this.refreshed < 7500 && (this.expires.get(id) ?? 0) > now;
  }
  setAsset(id: string, creative: Creative, url: string) {
    const old = this.assets.get(id);
    if (old) URL.revokeObjectURL(old.url);
    this.assets.set(id, { creative, url });
  }
  asset(id: string) {
    return this.assets.get(id);
  }
  async show(id: string, placement: Placement, seconds: number, now: number) {
    if (this.slot) throw Error('请先撤下当前广告');
    const ad = this.items.find((a) => a.publicationId === id);
    if (!ad || !this.eligible(id, now)) throw Error('素材授权已失效，请刷新');
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 120)
      throw Error('请输入 1 到 120 秒');
    const clock = gameClock(this.score, now);
    if (!clock) throw Error('比赛时钟未同步');
    if (placement === '节间全屏' && (clock.running || clock.ms > 0))
      throw Error('仅在节末停表归零并确认休息后可播全屏');
    const creative = this.assets.get(id)?.creative;
    if (ad.mediaSha256 && !creative) throw Error('请先加载审核通过的本地素材');
    const slot: Slot = {
      ad,
      placement,
      start: now,
      end: now + seconds * 1000,
      frames: 0,
      liveAt: null,
      continuous: true,
      creative,
    };
    this.slot = slot;
    this.notice = '';
    if (creative instanceof HTMLVideoElement) {
      creative.currentTime = 0;
      try {
        await creative.play();
      } catch {
        if (this.slot === slot) this.slot = null;
        throw Error('视频无法播放，请检查格式和权限');
      }
    }
  }
  remove(now = performance.now()) {
    const s = this.slot;
    if (!s) return;
    this.slot = null;
    if (s.creative instanceof HTMLVideoElement) s.creative.pause();
    if (s.frames > 0) {
      this.log.unshift({
        brand: s.ad.brand,
        placement: s.placement,
        when: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
        seconds: Math.max(0, Math.round((now - s.start) / 100) / 10),
        confirmed: s.continuous && s.liveAt !== null && this.live && now > s.liveAt,
      });
      this.log.length = Math.min(this.log.length, 500);
    }
  }
  tick(now: number, live: boolean) {
    const c = gameClock(this.score, now),
      p = this.plan,
      prior = this.previous;
    if (p && (!this.eligible(p.id, now) || (c && c.period > p.period))) {
      this.plan = null;
      this.notice = '广告计划已失效';
    }
    if (this.plan && p && c && c.period === p.period && c.ms <= p.threshold) {
      this.plan = null;
      if (
        prior?.running &&
        prior.period === c.period &&
        prior.ms > p.threshold &&
        c.running &&
        prior.ms - c.ms < 1500 &&
        this.live &&
        live &&
        !this.slot
      ) {
        void this.show(p.id, p.placement, p.seconds, now).catch((e) => {
          this.notice = String(e.message);
        });
      } else this.notice = '计划触发时未满足播出条件，已跳过';
    }
    this.previous = c;
    this.live = live;
    const s = this.slot;
    if (!s) return;
    if (
      !c ||
      !this.eligible(s.ad.publicationId, now) ||
      now >= s.end ||
      (s.placement === '节间全屏' && (c.running || c.ms > 0)) ||
      (s.creative instanceof HTMLVideoElement && (s.creative.ended || s.creative.error))
    ) {
      this.remove(now);
      return;
    }
    if (!live) s.continuous = false;
  }
  painted(now: number) {
    const s = this.slot;
    if (!s) return;
    if (this.live && s.liveAt === null) s.liveAt = now;
    s.frames++;
  }
  dispose() {
    this.remove();
    this.plan = null;
    for (const a of this.assets.values()) URL.revokeObjectURL(a.url);
    this.assets.clear();
  }
}

const white = '#f7faff',
  orange = '#ff842d';
function block(
  g: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
function text(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  w: number,
  size: number,
  color = white,
) {
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold ' + size + 'px "SCB UI SC", "Noto Sans CJK SC", sans-serif';
  g.fillText(s, x, y, w);
}
export function drawScore(
  g: CanvasRenderingContext2D,
  data: OverlayPreviewData,
  ms: number | null,
  banner: boolean,
) {
  if (!data.score) return;
  const y = banner ? 726 : 886;
  block(g, '#091525ee', 260, y, 550, 138);
  block(g, '#20416aee', 810, y, 300, 138);
  block(g, white, 1110, y, 550, 138);
  block(g, orange, 260, y, 16, 138);
  block(g, '#579bff', 1644, y, 16, 138);
  text(g, data.home.teamName, 466, y + 69, 335, 53);
  text(g, String(data.score.home), 713, y + 69, 154, 80);
  text(g, data.away.teamName, 1454, y + 69, 335, 53, '#091525');
  text(g, String(data.score.away), 1207, y + 69, 154, 80, '#091525');
  text(g, data.clock ? '第' + data.clock.period + '节' : '比分', 960, y + 34, 256, 37);
  text(g, ms === null ? '—' : clockLabel(ms), 960, y + 94, 267, 64);
}
export function drawPlacement(g: CanvasRenderingContext2D, slot: Slot) {
  const { ad, placement, creative } = slot;
  const full = placement === '节间全屏',
    corner = placement === '角标';
  const [x, y, w, h] = full
    ? [0, 0, 1920, 1080]
    : corner
      ? [1440, 40, 442, 106]
      : [150, 896, 1620, 148];
  block(g, '#081425f8', x, y, w, h);
  if (creative) {
    const vid = creative instanceof HTMLVideoElement;
    const width = vid ? creative.videoWidth : creative.naturalWidth,
      height = vid ? creative.videoHeight : creative.naturalHeight;
    if (width && height && (!vid || creative.readyState >= 2)) {
      const scale = Math.min(w / width, h / height);
      g.drawImage(
        creative,
        x + (w - width * scale) / 2,
        y + (h - height * scale) / 2,
        width * scale,
        height * scale,
      );
    } else return false;
  } else {
    block(g, orange, x, y, 15, h);
    if (full) {
      text(g, ad.brand, 960, 435, 1600, 126, orange);
      text(g, ad.title, 960, 633, 1640, 76);
    } else if (corner) text(g, ad.brand, x + w / 2 + 23, y + h / 2, 331, 46);
    else {
      text(g, ad.brand, x + 316, y + h / 2, 411, 58, orange);
      text(g, ad.title, x + 1054, y + h / 2, 996, 51);
    }
  }
  block(g, '#091525dc', x + 12, y + 7, 66, 38);
  text(g, '广告', x + 45, y + 26, 61, 24);
  return true;
}
