import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { renderRosterWords, type RosterWordInput } from './roster-word.js';

async function example(size: number): Promise<RosterWordInput> {
  const players = await Promise.all(
    Array.from({ length: size }, async (_, i) => ({
      name: '合成' + String(i + 1).padStart(2, '0'),
      identityNumber: `证件仅报名表${i}`,
      age: 22 + i,
      household: '户籍仅报名表',
      ancestry: '祖籍仅报名表',
      workplace: '单位仅报名表',
      jersey: i === 0 ? '0' : i === 1 ? '7' : String(30 + i),
      position: ['PG', 'PF', 'C'][i % 3]!,
      heightCm: 180 + i,
      weightKg: 70 + i,
      foreign: i < 2,
      maoming: i !== 1,
      remark: i === 0 ? '私有备注' : null,
      avatarJpeg: await sharp({
        create: { width: 30, height: 40, channels: 3, background: { r: 10 * i, g: 80, b: 50 } },
      })
        .jpeg()
        .toBuffer(),
    })),
  );
  return {
    title: '合成篮球赛',
    season: '2026—2027年',
    unit: '示例村民委员会',
    leader: '领队甲',
    leaderPhone: '领队号码保密',
    coach: '教练乙',
    assistant: null,
    liaison: '联络丙',
    liaisonPhone: '联络电话示例',
    jerseyColors: '白 / 藏青',
    deadline: '12月22日',
    players,
  };
}

function inspect(bytes: Buffer) {
  const parts = unzipSync(bytes);
  expect(strFromU8(parts['[Content_Types].xml']!)).toContain('wordprocessingml.document.main+xml');
  expect(strFromU8(parts['_rels/.rels']!)).toContain('Target="word/document.xml"');
  return { parts, xml: strFromU8(parts['word/document.xml']!) };
}

describe('editable roster documents', () => {
  it('packs both full Word documents while keeping registration-only data out of the photo sheet', async () => {
    const input = await example(3);
    const { registration, album, bundle } = renderRosterWords(input);
    const zip = unzipSync(bundle);
    expect(Object.keys(zip).sort()).toEqual(['球队报名表.docx', '运动员相册.docx'].sort());
    expect(Buffer.from(zip['球队报名表.docx']!).equals(registration)).toBe(true);
    expect(Buffer.from(zip['运动员相册.docx']!).equals(album)).toBe(true);
    const form = inspect(registration);
    const book = inspect(album);
    expect(form.xml).toContain('w:w="16838" w:h="11906" w:orient="landscape"');
    expect(form.xml.match(/<w:tc>/g)).toHaveLength(13 * 10);
    expect(form.xml).toContain('合成篮球赛报名表');
    expect(form.xml).toContain('（2026—2027年）');
    expect(form.xml).toContain('参赛单位（盖章）：示例村民委员会');
    expect(form.xml).toContain('白 / 藏青');
    expect(form.xml).toContain('报名截止时间为12月22日');
    expect(Object.keys(form.parts).some((k) => k.includes('/media/'))).toBe(false);
    for (const privateField of [
      '证件仅报名表0',
      '户籍仅报名表',
      '祖籍仅报名表',
      '单位仅报名表',
      '领队号码保密',
      '私有备注',
    ]) {
      expect(form.xml).toContain(privateField);
      for (const [file, bytes] of Object.entries(book.parts)) {
        if (!file.endsWith('.jpeg')) expect(strFromU8(bytes)).not.toContain(privateField);
      }
    }
    for (const { xml } of [form, book]) {
      expect(xml).toContain('合成01*');
      expect(xml).toContain('合成02#');
      expect(xml).toContain('合成03</w:t>');
      expect(xml).toContain('联络电话示例');
      expect(xml).not.toContain('★');
      expect(xml).not.toContain('null');
    }
    expect(book.xml).toContain('w:w="11906" w:h="16838" w:orient="portrait"');
    expect(book.xml).toContain('运动员相册');
    expect(book.xml).toContain('0号 / 后卫');
    expect(book.xml).toContain('7号 / 前锋');
    expect(book.xml).toContain('32号 / 中锋');
    expect(book.xml).toContain('180cm / 70kg');
    expect(book.xml.match(/<w:tcBorders>/g)).toHaveLength(12);
    expect(book.xml.match(/<w:drawing>/g)).toHaveLength(3);
  });
  it('maps both guard and forward positions and preserves the two jersey ranges in the supplied style', async () => {
    const input = await example(5);
    input.title = '石鼓镇第三届“小城市·渔网杯”篮球赛';
    input.players[0]!.position = 'SG';
    input.players[1]!.position = 'SF';
    input.players[1]!.jersey = '29';
    input.players[2]!.jersey = '30';
    input.players[4]!.jersey = '99';
    const pair = renderRosterWords(input);
    const form = inspect(pair.registration).xml;
    const book = inspect(pair.album).xml;
    expect(form).toContain(input.title + '报名表');
    expect(form).toContain('报名截止时间为12月22日');
    expect(book).toContain(input.title);
    expect(book).toContain('运动员相册');
    for (const label of ['0号 / 后卫', '29号 / 前锋', '30号 / 中锋', '33号 / 后卫', '99号 / 前锋'])
      expect(book).toContain(label);
    for (const xml of [form, book]) {
      expect(xml).toContain('合成01*');
      expect(xml).toContain('合成02#');
      expect(xml).toContain('合成03</w:t>');
    }
  });
  it.each([1, 12, 13, 24, 25])(
    'orders %i participants and their photo links consistently across pages',
    async (size) => {
      const input = await example(size);
      const pair = renderRosterWords(input);
      const form = inspect(pair.registration);
      const book = inspect(pair.album);
      const pages = Math.ceil(size / 12);
      for (const { xml } of [form, book]) {
        expect(xml.match(/<w:tbl>/g)).toHaveLength(pages);
        expect(xml.match(/<w:pageBreakBefore\/>/g) ?? []).toHaveLength(pages - 1);
        expect(xml.match(/合成\d{2}/g)).toEqual(input.players.map(({ name }) => name));
      }
      const rels = strFromU8(book.parts['word/_rels/document.xml.rels']!);
      expect(rels).not.toContain('TargetMode="External"');
      expect(book.xml.match(/r:embed="photo\d+"/g)).toEqual(
        input.players.map((_, i) => `r:embed="photo${i + 1}"`),
      );
      input.players.forEach(({ avatarJpeg }, i) => {
        const name = `photo${i + 1}`;
        expect(rels).toContain(`Id="${name}"`);
        expect(rels).toContain(`Target="media/${name}.jpeg"`);
        expect(Buffer.from(book.parts[`word/media/${name}.jpeg`]!).equals(avatarJpeg)).toBe(true);
      });
    },
  );
  it('treats unexpected markup, control characters and unusual names as text without adding active content', async () => {
    const input = await example(1);
    input.title = '中文 & <w:instrText>"名字"\x03\ud800𠮷';
    input.deadline = undefined;
    const pair = renderRosterWords(input);
    for (const bytes of [pair.registration, pair.album]) {
      const { xml } = inspect(bytes);
      expect(xml).toContain('中文 &amp; &lt;w:instrText&gt;&quot;名字&quot;  𠮷');
      expect(xml).not.toContain('<w:instrText>');
      expect(xml).not.toContain('12月22日');
    }
  });
});
