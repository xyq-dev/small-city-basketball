import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  albumDocument,
  ALBUM_HEIGHT,
  ALBUM_WIDTH,
  renderAlbum,
  type AlbumPlayer,
} from './roster-album.js';

const heading = {
  title: '合成邀请赛',
  group: 'A组',
  unit: '合成单位',
  leader: '领队甲',
  coach: '教练乙',
  assistant: null,
  liaison: '联络丙',
  foreignCount: 1,
};

function player(index: number, foreign = false): AlbumPlayer {
  return {
    name: index === 2 ? '很长很长的合成球员名字' : `球员${index}`,
    jersey: index === 1 ? '00' : String(index),
    position: 'PG',
    heightCm: index === 3 ? null : 180 + index,
    weightKg: index === 4 ? null : 70,
    foreign,
    avatarJpeg: null,
  };
}

describe('roster album pages', () => {
  it('paginates 0, 1, 4, 12, 13, 24 and 25 players and marks foreign players', () => {
    expect(albumDocument([], heading)).toHaveLength(1);
    for (const size of [1, 4, 12, 13, 24, 25]) {
      const pages = albumDocument(
        Array.from({ length: size }, (_, index) => player(index, index === 0)),
        heading,
      );
      expect(pages).toHaveLength(Math.ceil(size / 12));
      expect(pages[0]).toContain('球员0');
      expect(pages[0]).toContain('控卫');
      expect(pages[0]).toContain('★');
      expect(pages[0]).not.toContain('width="22" height="22" fill="#c4161c"');
      expect(pages[0]).toContain('★ 表示外援球员');
      expect(pages.join('\n')).not.toContain('联络电话');
      expect(pages[0]).toContain(`第 1 / ${pages.length} 页`);
    }
    const crossed = albumDocument(
      Array.from({ length: 13 }, (_, index) => player(index, index === 12)),
      { ...heading, foreignCount: 1 },
    );
    expect(crossed[1]).toContain('球员12');
    expect(crossed[1]).toContain('★');
    expect(crossed[0]).toContain('00');
    expect(crossed[0]).toContain('身高未填');
  });

  it('rasterizes an A4 page without a fake portrait', async () => {
    const rendered = await renderAlbum([player(0, true)], heading);
    expect(rendered.pngs).toHaveLength(1);
    const meta = await sharp(rendered.pngs[0]).metadata();
    expect(meta.width).toBe(ALBUM_WIDTH);
    expect(meta.height).toBe(ALBUM_HEIGHT);
    expect(meta.format).toBe('png');
    expect(rendered.pngs[0]!.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(rendered.pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const empty = await renderAlbum([], heading);
    expect(empty.pngs).toHaveLength(1);
  });
});
