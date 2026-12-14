const page = await figma.getNodeByIdAsync('25:539');
if (page?.type !== 'PAGE') throw Error('Missing page');
await figma.setCurrentPageAsync(page);
const frames = page.children.filter((n) => n.type === 'FRAME' && n.name.startsWith('PS'));
const refs = frames.map((f) => ({
  f,
  nodes: $fig.query('*', f).values(['id', 'name', 'type', 'width', 'height']),
  text: $fig.query('TEXT', f).values(['id', 'fontName', 'textStyleId', 'absoluteBoundingBox']),
  images: $fig.query('[fills.*.type="IMAGE"]', f).values(['id', 'name', 'type', 'width', 'height']),
  bound: $fig.query('[boundVariables.*]', f).values(['id']),
}));
const comps = $fig.query('COMPONENT', page).values(['id', 'name']);
await $fig.done();
const report = [];
for (const r of refs) {
  const counts = {};
  for (const n of r.nodes) counts[n.type] = (counts[n.type] ?? 0) + 1;
  const b = r.f.absoluteBoundingBox;
  report.push({
    id: r.f.id,
    name: r.f.name,
    width: r.f.width,
    height: r.f.height,
    descendantCounts: counts,
    textNodesInspected: r.text.length,
    imageFilledNodes: r.images,
    wrongFonts: r.text.filter((t) => t.fontName?.family !== 'Noto Sans SC'),
    unstyledTexts: r.text.filter((t) => !t.textStyleId).map((t) => t.id),
    horizontalTextOverflow: r.text
      .filter(
        (t) =>
          t.absoluteBoundingBox &&
          b &&
          (t.absoluteBoundingBox.x < b.x - 1 ||
            t.absoluteBoundingBox.x + t.absoluteBoundingBox.width > b.x + b.width + 1),
      )
      .map((t) => t.id),
    boundVariableNodes: r.bound.length,
  });
}
const styles = await figma.getLocalTextStylesAsync();
return {
  fileKey: 'dQmc6uKRnOLxNp63wR7dil',
  pageId: page.id,
  frames: report,
  components: comps,
  textStyles: styles
    .filter((s) => s.name.startsWith('POSTER02/'))
    .map((s) => ({ id: s.id, name: s.name })),
  preservedPages: figma.root.children
    .filter((p) => ['0:1', '10:553', '18:568'].includes(p.id))
    .map((p) => ({ id: p.id, name: p.name })),
  notVerified: ['Figma prototype player', 'Safari/WeChat/runtime', 'pixel-perfect equality'],
};
