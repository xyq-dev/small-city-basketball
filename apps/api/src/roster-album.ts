import sharp from 'sharp';
import { albumPages } from './roster-domain.js';

export interface AlbumPlayer {
  name: string;
  jersey: string;
  position: string;
  heightCm: number | null;
  weightKg: number | null;
  foreign: boolean;
  avatarJpeg: Buffer | null;
}

export interface AlbumHeading {
  title: string;
  group: string;
  unit: string;
  leader: string;
  coach: string;
  assistant: string | null;
  liaison: string;
  foreignCount: number;
}

const WIDTH = 2480;
const HEIGHT = 3508;
const COLS = 4;
const ROWS = 3;

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function cell(player: AlbumPlayer | undefined, x: number, y: number, w: number, h: number): string {
  const frame = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#111" stroke-width="2"/>`;
  if (!player) return frame;
  const photo = player.avatarJpeg
    ? `<image href="data:image/jpeg;base64,${player.avatarJpeg.toString('base64')}" x="${x + 36}" y="${y + 28}" width="${w - 72}" height="${Math.round((w - 72) * 1.25)}" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect x="${x + 36}" y="${y + 28}" width="${w - 72}" height="${Math.round((w - 72) * 1.25)}" fill="#f4f4f4" stroke="#111"/>
       <text x="${x + w / 2}" y="${y + 180}" text-anchor="middle" font-size="28" fill="#666">未授权头像</text>`;
  const star = player.foreign
    ? `<rect x="${x + 40}" y="${y + h - 168}" width="22" height="22" fill="#c4161c"/><text x="${x + 78}" y="${y + h - 148}" font-size="28" fill="#c4161c">★</text>`
    : '';
  const nameX = player.foreign ? x + 110 : x + 40;
  const measure = [
    player.heightCm ? `${player.heightCm}cm` : '身高未填',
    player.weightKg ? `${player.weightKg}kg` : '体重未填',
  ].join(' / ');
  return `${frame}${photo}
    <text x="${nameX}" y="${y + h - 148}" font-size="32" fill="#111">${escape(player.name)}</text>
    ${star}
    <text x="${x + 40}" y="${y + h - 100}" font-size="26" fill="#111">${escape(player.jersey)} ${escape(player.position)}</text>
    <text x="${x + 40}" y="${y + h - 58}" font-size="24" fill="#333">${escape(measure)}</text>`;
}

export function albumSvg(
  page: readonly AlbumPlayer[],
  heading: AlbumHeading,
  total: number,
  pageIndex: number,
  pageCount: number,
): string {
  const margin = 80;
  const tableTop = 280;
  const tableWidth = WIDTH - margin * 2;
  const tableHeight = HEIGHT - tableTop - 160;
  const cellW = tableWidth / COLS;
  const cellH = tableHeight / ROWS;
  const cells: string[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      cells.push(
        cell(page[row * COLS + col], margin + col * cellW, tableTop + row * cellH, cellW, cellH),
      );
    }
  }
  const staff = `领队 ${heading.leader}　教练 ${heading.coach}${heading.assistant ? '　助理 ' + heading.assistant : ''}　联络 ${heading.liaison}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text x="${WIDTH / 2}" y="90" text-anchor="middle" font-size="54" font-family="Noto Sans CJK SC, Source Han Sans SC, WenQuanYi Zen Hei, sans-serif" fill="#111">${escape(heading.title)}</text>
  <text x="${WIDTH / 2}" y="150" text-anchor="middle" font-size="32" font-family="Noto Sans CJK SC, Source Han Sans SC, WenQuanYi Zen Hei, sans-serif" fill="#111">${escape(heading.group)}　${escape(heading.unit)}</text>
  <text x="${WIDTH / 2}" y="210" text-anchor="middle" font-size="28" font-family="Noto Sans CJK SC, Source Han Sans SC, WenQuanYi Zen Hei, sans-serif" fill="#222">${escape(staff)}</text>
  ${cells.join('\n')}
  <text x="${margin}" y="${HEIGHT - 70}" font-size="26" font-family="Noto Sans CJK SC, Source Han Sans SC, WenQuanYi Zen Hei, sans-serif" fill="#c4161c">★ 表示外援球员</text>
  <text x="${WIDTH / 2}" y="${HEIGHT - 70}" text-anchor="middle" font-size="26" font-family="Noto Sans CJK SC, Source Han Sans SC, WenQuanYi Zen Hei, sans-serif" fill="#111">全队 ${total} 人</text>
  <text x="${WIDTH - margin}" y="${HEIGHT - 70}" text-anchor="end" font-size="26" font-family="Noto Sans CJK SC, Source Han Sans SC, WenQuanYi Zen Hei, sans-serif" fill="#111">全队 ${heading.foreignCount} 名外援　第 ${pageIndex + 1} / ${pageCount} 页</text>
</svg>`;
}

export function albumDocument(players: readonly AlbumPlayer[], heading: AlbumHeading): string[] {
  const pages = albumPages(players);
  return pages.map((page, index) => albumSvg(page, heading, players.length, index, pages.length));
}

export async function renderAlbum(
  players: readonly AlbumPlayer[],
  heading: AlbumHeading,
): Promise<{ pngs: Buffer[]; pdf: Buffer }> {
  const svgs = albumDocument(players, heading);
  const pngs = await Promise.all(svgs.map((svg) => sharp(Buffer.from(svg)).png().toBuffer()));
  const jpegs = await Promise.all(pngs.map((png) => sharp(png).jpeg({ quality: 90 }).toBuffer()));
  return { pngs, pdf: pdfFromJpegs(jpegs) };
}

function pdfFromJpegs(images: Buffer[]): Buffer {
  const kids: string[] = [];
  let next = 3;
  const pageObjects: { id: number; body: string }[] = [];
  const imageObjects: { id: number; body: Buffer }[] = [];
  for (const image of images) {
    const imageId = next++;
    const pageId = next++;
    const contentId = next++;
    kids.push(`${pageId} 0 R`);
    const content = `q\n${WIDTH} 0 0 ${HEIGHT} 0 0 cm\n/Im${imageId} Do\nQ\n`;
    pageObjects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /XObject << /Im${imageId} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
    imageObjects.push({
      id: imageId,
      body: Buffer.concat([
        Buffer.from(
          `<< /Type /XObject /Subtype /Image /Width ${WIDTH} /Height ${HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`,
        ),
        image,
        Buffer.from('\nendstream'),
      ]),
    });
    pageObjects.push({
      id: contentId,
      body: `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
    });
  }
  const catalog = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const pages = `2 0 obj\n<< /Type /Pages /Count ${images.length} /Kids [${kids.join(' ')}] >>\nendobj\n`;
  let body = `%PDF-1.4\n${catalog}${pages}`;
  const offsets = [0, body.indexOf('1 0 obj'), body.indexOf('2 0 obj')];
  const chunks: Buffer[] = [Buffer.from(body)];
  const all = [
    ...imageObjects.map((item) => ({ id: item.id, bytes: item.body })),
    ...pageObjects.map((item) => ({ id: item.id, bytes: Buffer.from(item.body) })),
  ].sort((a, b) => a.id - b.id);
  for (const item of all) {
    offsets[item.id] = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    chunks.push(Buffer.from(`${item.id} 0 obj\n`), item.bytes, Buffer.from('\nendobj\n'));
  }
  const start = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  let xref = `xref\n0 ${next}\n0000000000 65535 f \n`;
  for (let id = 1; id < next; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  chunks.push(
    Buffer.from(`${xref}trailer\n<< /Size ${next} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`),
  );
  return Buffer.concat(chunks);
}

export const ALBUM_WIDTH = WIDTH;
export const ALBUM_HEIGHT = HEIGHT;

export function packAlbum(pngs: readonly Buffer[]): Buffer {
  const parts: Buffer[] = [Buffer.from('SCBP')];
  const count = Buffer.alloc(4);
  count.writeUInt32BE(pngs.length, 0);
  parts.push(count);
  for (const png of pngs) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(png.length, 0);
    parts.push(length, png);
  }
  return Buffer.concat(parts);
}

export function unpackAlbum(packed: Buffer): Buffer[] {
  if (packed.subarray(0, 4).toString() !== 'SCBP') throw new Error('名册文件无效');
  const count = packed.readUInt32BE(4);
  const pages: Buffer[] = [];
  let offset = 8;
  for (let index = 0; index < count; index++) {
    const length = packed.readUInt32BE(offset);
    offset += 4;
    pages.push(packed.subarray(offset, offset + length));
    offset += length;
  }
  return pages;
}
