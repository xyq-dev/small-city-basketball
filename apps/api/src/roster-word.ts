import { strToU8, zipSync, type Zippable } from 'fflate';
import { albumPages } from './roster-domain.js';

export interface RosterWordPlayer {
  name: string;
  identityNumber: string;
  age: number;
  household: string;
  ancestry: string;
  workplace: string;
  jersey: string;
  position: string;
  heightCm: number;
  weightKg: number;
  foreign: boolean;
  maoming: boolean;
  remark?: string | null;
  /** Approved, metadata-stripped portrait produced by the roster photo service. */
  avatarJpeg: Buffer;
}

export interface RosterWordInput {
  title: string;
  season?: string;
  unit: string;
  leader: string;
  leaderPhone: string;
  coach: string;
  assistant: string | null;
  liaison: string;
  liaisonPhone: string;
  jerseyColors: string;
  deadline?: string;
  players: readonly RosterWordPlayer[];
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const packageNs = 'http://schemas.openxmlformats.org/package/2006';
const officeNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const drawingNs = 'http://schemas.openxmlformats.org/drawingml/2006';
const jpegType = 'image/jpeg';
const header = [
  '序号',
  '姓  名',
  '身份证号码',
  '年龄',
  '户籍地',
  '祖籍地',
  '现工作单位\n或现居住地',
  '球衣\n号码',
  '是否\n外聘球员',
  '备注',
];
const rule =
  '外聘球员中，茂名户籍姓名后加“*”，茂名市外户籍加“#”。外聘球员球衣号码范围为 0 至 29 号，本土球员为 30 至 99 号。';
const positions = new Map([
  ['PG', '后卫'],
  ['SG', '后卫'],
  ['SF', '前锋'],
  ['PF', '前锋'],
  ['C', '中锋'],
]);

function markedName(player: RosterWordPlayer) {
  return player.name + (player.foreign ? (player.maoming ? '*' : '#') : '');
}

// User-supplied values only enter w:t text. No user values in OOXML relationships or file names.
function escapeXml(value: string) {
  return value
    .replace(/[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function paragraph(
  value: string,
  pt: number,
  linePt: number,
  options: { bold?: boolean; left?: boolean; newPage?: boolean; breaks?: boolean } = {},
) {
  const { bold, left, newPage, breaks } = options;
  const runs = (breaks ? value.split('\n') : [value])
    .map((text) => `<w:t xml:space="preserve">${escapeXml(text)}</w:t>`)
    .join('<w:br/>');
  return `<w:p><w:pPr>${newPage ? '<w:pageBreakBefore/>' : ''}<w:snapToGrid w:val="0"/>
    <w:spacing w:before="0" w:after="0" w:line="${linePt * 20}" w:lineRule="exact"/>
    <w:jc w:val="${left ? 'left' : 'center'}"/></w:pPr>
    <w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="${bold ? '黑体' : '宋体'}"/>
    ${bold ? '<w:b/>' : ''}<w:sz w:val="${pt * 2}"/></w:rPr>${runs}</w:r></w:p>`;
}

const border = (side: string) => `<w:${side} w:val="single" w:sz="6" w:color="000000"/>`;
const frame = ['top', 'left', 'bottom', 'right'].map(border).join('');

// Word uses twips for table geometry. Keep rows extensible for long address fields.
function table(widths: number[], rows: string[], grid: boolean) {
  const width = widths.reduce((a, b) => a + b, 0);
  const borders = grid
    ? `<w:tblBorders>${frame}${border('insideH')}${border('insideV')}</w:tblBorders>`
    : '';
  const margin = grid ? 34 : 0;
  return `<w:tbl><w:tblPr>
    <w:tblW w:w="${width}" w:type="dxa"/><w:jc w:val="center"/>${borders}
    <w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/>
    <w:left w:w="${margin}" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="${margin}" w:type="dxa"/></w:tblCellMar>
    </w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}

function row(widths: number[], height: number, contents: string[], type?: 'header' | 'portraits') {
  const cells = widths
    .map(
      (w, i) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>
    ${type === 'portraits' && i % 2 === 0 ? `<w:tcBorders>${frame}</w:tcBorders>` : ''}
    <w:vAlign w:val="center"/></w:tcPr>${contents[i] ?? '<w:p/>'}</w:tc>`,
    )
    .join('');
  return `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${height}" w:hRule="atLeast"/>${type === 'header' ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
}

function registrationPage(input: RosterWordInput, players: RosterWordPlayer[], page: number) {
  const widths = [730, 1420, 2870, 750, 1900, 1660, 2350, 780, 1280, 1460];
  const rows = [
    row(
      widths,
      710,
      header.map((v) => paragraph(v, 10.5, 14, { bold: true, breaks: true })),
      'header',
    ),
  ];
  for (let i = 0; i < 12; i++) {
    const p = players[i];
    const values = p
      ? [
          markedName(p),
          p.identityNumber,
          String(p.age),
          p.household,
          p.ancestry,
          p.workplace,
          p.jersey,
          p.foreign ? '是' : '否',
          p.remark ?? '',
        ]
      : Array<string>(9).fill('');
    rows.push(
      row(
        widths,
        520,
        [String(page * 12 + i + 1), ...values].map((v, c) => {
          // Reduce the leading for addresses that need three lines. Longer
          // entries may still flow to another page, never discard part of a value.
          const compact = v.length * 105 > widths[c]!;
          return compact ? paragraph(v, 8, 9.5) : paragraph(v, 10, 12.5);
        }),
      ),
    );
  }
  return (
    paragraph(input.title + '报名表', 17, 26, { bold: true, newPage: page > 0 }) +
    (input.season ? paragraph('（' + input.season + '）', 12, 19) : '') +
    paragraph(
      `参赛单位（盖章）：${input.unit}　　　 领队（村居书记）：${input.leader}　　　联系电话：${input.leaderPhone}　　　教练：${input.coach}`,
      10.5,
      22,
    ) +
    paragraph(
      `助理教练：${input.assistant ?? '　　　　　'}　　　　 联络员：${input.liaison}　　　　 联系电话：${input.liaisonPhone}　　　　 球衣颜色（两套）：${input.jerseyColors}`,
      10.5,
      22,
    ) +
    table(widths, rows, true) +
    paragraph(
      '备注：' +
        (input.deadline ? '报名截止时间为' + input.deadline + '。' : '') +
        '领队为村（社区）书记，联络员为文体协管员。' +
        rule,
      9.5,
      15,
      { left: true },
    )
  );
}

// 3:4 source portrait, 35 mm high. Word inline pictures use English Metric Units.
function portrait(id: number) {
  const geometry = 'cx="945000" cy="1260000"';
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>
    <w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:drawing>
    <wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${geometry}/><wp:docPr id="${id}" name="证件照 ${id}"/>
      <a:graphic><a:graphicData uri="${drawingNs}/picture">
        <pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="photo${id}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr>
          <pic:blipFill><a:blip r:embed="photo${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
          <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${geometry}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
        </pic:pic>
      </a:graphicData></a:graphic>
    </wp:inline></w:drawing></w:r></w:p>`;
}

function albumPage(input: RosterWordInput, players: RosterWordPlayer[], page: number) {
  const widths = [1510, 1050, 1510, 1050, 1510, 1050, 1510];
  const rows: string[] = [];
  for (let start = 0; start < 12; start += 4) {
    const entries = widths.map((_, col) => (col % 2 ? undefined : players[start + col / 2]));
    rows.push(
      row(
        widths,
        2020,
        entries.map((p, c) => (p ? portrait(page * 12 + start + c / 2 + 1) : '<w:p/>')),
        'portraits',
      ),
    );
    rows.push(
      row(
        widths,
        380,
        entries.map((p) =>
          paragraph(p ? markedName(p) : '', p && p.name.length > 5 ? 8.5 : 11, 15),
        ),
      ),
    );
    rows.push(
      row(
        widths,
        370,
        entries.map((p) =>
          paragraph(p ? `${p.jersey}号 / ${positions.get(p.position) ?? p.position}` : '', 10, 15),
        ),
      ),
    );
    rows.push(
      row(
        widths,
        530,
        entries.map((p) => paragraph(p ? `${p.heightCm}cm / ${p.weightKg}kg` : '', 9.5, 14)),
      ),
    );
  }
  return (
    paragraph(input.title, 17, 27, { bold: true, newPage: page > 0 }) +
    paragraph('运动员相册', 15, 24, { bold: true }) +
    paragraph(
      `参赛单位：${input.unit}　　　　领  队：${input.leader}　　　　教  练：${input.coach}`,
      11,
      23,
    ) +
    paragraph(
      `助理教练：${input.assistant ?? '　　　　'}　　　　联络员：${input.liaison}　　　　联系电话：${input.liaisonPhone}`,
      11,
      23,
    ) +
    paragraph('', 3, 6) +
    table(widths, rows, false) +
    paragraph(
      '注：1、请将近期一寸大头相片电子版粘贴到格内，同时在下方对应位置填写运动员姓名、球服号码、场上位置及身高、体重。',
      10,
      15,
      { left: true },
    ) +
    paragraph('2、' + rule, 10, 15, { left: true })
  );
}

function pack(parts: Zippable) {
  return Buffer.from(zipSync(parts, { mtime: new Date(2000, 0, 1) }));
}

function documentBytes(pages: string[], photos?: readonly RosterWordPlayer[]) {
  const size = photos
    ? 'w:w="11906" w:h="16838" w:orient="portrait"'
    : 'w:w="16838" w:h="11906" w:orient="landscape"';
  const margin = photos ? 890 : 670;
  const document = `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="${officeNs}" xmlns:wp="${drawingNs}/wordprocessingDrawing" xmlns:a="${drawingNs}/main" xmlns:pic="${drawingNs}/picture">
    <w:body>${pages.join('')}<w:sectPr><w:pgSz ${size}/>
      <w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/>
    </w:sectPr></w:body></w:document>`;
  const files: Zippable = {
    '[Content_Types].xml': strToU8(`${XML}<Types xmlns="${packageNs}/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      ${photos ? `<Default Extension="jpeg" ContentType="${jpegType}"/>` : ''}
      <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
    </Types>`),
    '_rels/.rels': strToU8(`${XML}<Relationships xmlns="${packageNs}/relationships">
      <Relationship Id="doc" Type="${officeNs}/officeDocument" Target="word/document.xml"/>
    </Relationships>`),
    'word/document.xml': strToU8(document),
  };
  if (photos) {
    const rels = photos.map((p, i) => {
      const name = `photo${i + 1}`;
      files[`word/media/${name}.jpeg`] = [p.avatarJpeg, { level: 0 }];
      return `<Relationship Id="${name}" Type="${officeNs}/image" Target="media/${name}.jpeg"/>`;
    });
    files['word/_rels/document.xml.rels'] = strToU8(
      `${XML}<Relationships xmlns="${packageNs}/relationships">${rels.join('')}</Relationships>`,
    );
  }
  return pack(files);
}

export function renderRosterWords(input: RosterWordInput) {
  const pages = albumPages(input.players);
  const registration = documentBytes(
    pages.map((players, i) => registrationPage(input, players, i)),
  );
  const album = documentBytes(
    pages.map((players, i) => albumPage(input, players, i)),
    input.players,
  );
  const bundle = pack({
    '球队报名表.docx': [registration, { level: 0 }],
    '运动员相册.docx': [album, { level: 0 }],
  });
  return { registration, album, bundle };
}
