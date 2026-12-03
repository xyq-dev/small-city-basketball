const p = await figma.getNodeByIdAsync('25:539');
if (p?.type !== 'PAGE') throw Error('Missing page');
await figma.setCurrentPageAsync(p);
const styles = {};
const specs = [
  [14, 'Regular'],
  [14, 'Medium'],
  [16, 'Regular'],
  [16, 'Medium'],
  [16, 'Bold'],
  [18, 'Medium'],
  [18, 'Bold'],
  [20, 'Bold'],
  [24, 'Bold'],
  [28, 'Bold'],
  [32, 'Bold'],
  [40, 'Bold'],
];
for (const [size, weight] of specs) {
  styles[size + '/' + weight] = $fig.textStyle({
    name: 'POSTER02/' + size + '/' + weight,
    fontName: { family: 'Noto Sans SC', style: weight },
    fontSize: size,
    lineHeight: { unit: 'PIXELS', value: size + 8 },
  });
}
const nodes = $fig.query('TEXT', p).toArray();
let assigned = 0;
for (const n of nodes) {
  if (typeof n.fontSize !== 'number' || typeof n.fontName !== 'object' || !n.fontName) continue;
  const key = n.fontSize + '/' + n.fontName.style;
  if (styles[key]) {
    $fig.get(n.id).set({ textStyle: styles[key] });
    assigned++;
  }
}
await $fig.done();
return {
  styles: Object.entries(styles).map(([name, h]) => ({ name, id: h.id ?? h.node?.id })),
  assigned,
};
