const p = await figma.getNodeByIdAsync('25:539');
if (p?.type !== 'PAGE') throw Error('Missing page');
await figma.setCurrentPageAsync(p);
const sidebar = $fig.component(
  { name: 'POSTER02/Sidebar', x: -1500, y: 1250, width: 224, height: 900 },
  [$fig.get('26:540').clone({ x: 0, y: 0 })],
);
const header = $fig.component(
  { name: 'POSTER02/Header', x: -1500, y: 2200, width: 1216, height: 72 },
  [$fig.get('26:564').clone({ x: 0, y: 0 })],
);
const mobile = $fig.component(
  { name: 'POSTER02/MobileHeader', x: -1500, y: 2320, width: 390, height: 56 },
  [$fig.get('26:631').clone({ x: 0, y: 0 })],
);
await $fig.done();
$fig.get('26:540').replace($fig.instance(sidebar));
$fig.get('26:564').replace($fig.instance(header));
$fig.get('26:631').replace($fig.instance(mobile));
await $fig.done();
return { sidebar: sidebar.node.id, header: header.node.id, mobileHeader: mobile.node.id };
