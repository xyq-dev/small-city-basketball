// Generated data only. Keep the private organizer workbook out of source control.
export function stewardCsv() {
  const lines = ['场次,日期,时间,组别,主队,客队'];
  const groups = 'ABCDEFGH';
  for (let i = 0; i < 48; i++) {
    const group = groups[i % 8];
    const [a, b] = ['12', '34', '23', '41', '13', '24'][Math.floor(i / 8)]!;
    const date = new Date(Date.UTC(2027, 0, 3 + Math.floor(i / 2))).toISOString().slice(0, 10);
    lines.push(
      [
        i + 1,
        i < 35 ? date.replace('2027', '2026') : date,
        i % 2 ? '20:25' : i === 14 ? '19:30' : '19:00',
        group,
        '合成' + group + a + '队',
        '合成' + group + b + '队',
      ].join(','),
    );
  }
  for (const [i, g] of [...'ABEFCDGH'].entries()) {
    lines.push(
      [
        49 + i,
        '2027-02-0' + [3, 3, 4, 4, 7, 7, 8, 8][i],
        i % 2 ? '20:25' : '19:00',
        'P0' + (i + 1),
        g + '2',
        'CDGHABEF'[i] + '3',
      ].join(','),
    );
  }
  return lines.join('\n');
}
