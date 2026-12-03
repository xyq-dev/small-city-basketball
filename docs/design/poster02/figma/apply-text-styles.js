const p = await figma.getNodeByIdAsync('25:539');
if (p?.type !== 'PAGE') throw Error('Missing page');
await figma.setCurrentPageAsync(p);
const styles = await figma.getLocalTextStylesAsync();
const map = new Map(
  styles
    .filter((s) => s.name.startsWith('POSTER02/'))
    .map((s) => [s.name.slice('POSTER02/'.length), s.id]),
);
const texts = $fig.query('TEXT', p).values(['id', 'fontSize', 'fontName']);
let applied = 0;
const missing = [];
for (const n of texts) {
  const style = n.fontName?.style ?? 'Regular';
  const id = map.get(n.fontSize + '/' + style);
  if (id) {
    $fig.get(n.id).set({ textStyleId: id });
    applied++;
  } else missing.push({ id: n.id, fontSize: n.fontSize, fontName: n.fontName });
}
await $fig.done();
return { applied, missing: missing.slice(0, 10), styleCount: map.size };
