const p = await figma.getNodeByIdAsync('25:539');
if (p?.type !== 'PAGE') throw Error('Missing page');
await figma.setCurrentPageAsync(p);
$fig.get('26:581').set({ textStyleId: 'S:3c3c51d3b70e6deb43505d67f2d16b75f54e8c98,' });
$fig.get('26:651').set({ textStyleId: 'S:3c3c51d3b70e6deb43505d67f2d16b75f54e8c98,' });
$fig.get('31:1461').set({ textStyleId: 'S:149c6c9bf010b06f62ca01e10a13964632b46cee,' });
$fig.get('31:1482').set({ textStyleId: 'S:149c6c9bf010b06f62ca01e10a13964632b46cee,' });
const f = await figma.getNodeByIdAsync('32:1428');
const vals = f ? $fig.query('TEXT', f).values(['id', 'characters']) : [];
await $fig.done();
const changed = [];
for (const n of vals)
  if (n.characters.includes('不要提供假查询按钮')) {
    $fig.get(n.id).set({ characters: '如需重试，请确认可能再次计费。' });
    changed.push(n.id);
  }
$fig.get('32:1502').set({ characters: '如需重试，请确认可能再次计费。' });
changed.push('32:1502');
await $fig.done();
const q = await figma.getNodeByIdAsync('32:1502');
return { changed, finalCopy: q?.type === 'TEXT' ? q.characters : null };
