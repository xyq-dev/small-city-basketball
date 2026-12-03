const p = await figma.getNodeByIdAsync('25:539');
if (p?.type !== 'PAGE') throw Error('Missing page');
await figma.setCurrentPageAsync(p);
const ink = $fig.getVar('VariableID:25:541'),
  muted = $fig.getVar('VariableID:25:542'),
  line = $fig.getVar('VariableID:25:547'),
  white = $fig.getVar('VariableID:25:546'),
  paper = $fig.getVar('VariableID:25:545'),
  s8 = $fig.getVar('VariableID:25:554'),
  s12 = $fig.getVar('VariableID:25:555'),
  r8 = $fig.getVar('VariableID:25:557');
const fill = (c) => [{ type: 'SOLID', color: c }];
const t = (s, size = 16, col = ink, style = 'Regular') =>
  $fig.text({
    characters: s,
    fontName: { family: 'Noto Sans SC', style },
    fontSize: size,
    lineHeight: { unit: 'PIXELS', value: size + 8 },
    fills: fill(col),
  });
const box = (s, fillWidth = true) =>
  $fig.autoLayout(
    {
      name: s === '周日' ? '由日期派生的只读星期' : '可编辑输入',
      layoutMode: 'HORIZONTAL',
      height: 44,
      layoutSizingVertical: 'FIXED',
      ...(fillWidth ? { layoutSizingHorizontal: 'FILL' } : {}),
      paddingLeft: s12,
      paddingRight: s12,
      counterAxisAlignItems: 'CENTER',
      cornerRadius: r8,
      fills: fill(s === '周日' ? paper : white),
      strokes: fill(line),
      strokeWeight: 1,
    },
    [t(s, 16)],
  );
const date = $fig.component(
  {
    name: 'POSTER02/DateTimeField',
    x: -600,
    y: 1250,
    width: 350,
    layoutMode: 'VERTICAL',
    itemSpacing: 4,
  },
  [
    t('比赛日期与时间', 14, muted),
    $fig.autoLayout(
      {
        name: '日期 / 星期 / 时间',
        layoutMode: 'HORIZONTAL',
        width: 350,
        layoutSizingHorizontal: 'FILL',
        itemSpacing: s8,
      },
      [box('2026-12-20'), box('周日', false), box('19:30')],
    ),
  ],
);
function team(name, label, color) {
  return $fig.component(
    {
      name: 'POSTER02/TeamField/' + name,
      x: -600,
      y: name === 'red' ? 1380 : 1510,
      width: 350,
      layoutMode: 'VERTICAL',
      itemSpacing: 4,
    },
    [
      t(label, 14, muted).textProp('Label'),
      $fig.autoLayout(
        {
          name: '队名与球服色',
          layoutMode: 'HORIZONTAL',
          width: 350,
          layoutSizingHorizontal: 'FILL',
          itemSpacing: s8,
        },
        [
          $fig.autoLayout(
            {
              name: '队名输入',
              layoutMode: 'HORIZONTAL',
              height: 44,
              layoutSizingHorizontal: 'FILL',
              layoutSizingVertical: 'FIXED',
              paddingLeft: s12,
              paddingRight: s12,
              counterAxisAlignItems: 'CENTER',
              cornerRadius: r8,
              fills: fill(white),
              strokes: fill(line),
              strokeWeight: 1,
            },
            [t(name === 'red' ? '石鼓青锋' : '沙田青年').textProp('Value')],
          ),
          $fig.autoLayout(
            {
              name: '球服色选择',
              layoutMode: 'HORIZONTAL',
              width: 44,
              height: 44,
              layoutSizingHorizontal: 'FIXED',
              layoutSizingVertical: 'FIXED',
              primaryAxisAlignItems: 'CENTER',
              counterAxisAlignItems: 'CENTER',
              cornerRadius: r8,
              fills: fill(white),
              strokes: fill(line),
              strokeWeight: 1,
            },
            [
              $fig.rectangle({
                name: '当前球服色',
                width: 22,
                height: 22,
                cornerRadius: 4,
                fills: [figma.util.solidPaint(color)],
              }),
            ],
          ),
        ],
      ),
    ],
  );
}
const home = team('red', '主队 / 球服色', '#EF4444'),
  away = team('blue', '客队 / 球服色', '#3B82F6');
await $fig.done();
for (const [id, w] of [
  ['26:590', 388],
  ['26:660', 326],
])
  $fig.get(id).replace($fig.instance(date, { width: w }));
for (const [id, w] of [
  ['26:595', 188],
  ['26:664', 326],
])
  $fig.get(id).replace($fig.instance(home, { width: w }));
for (const [id, w] of [
  ['26:599', 188],
  ['26:668', 326],
])
  $fig.get(id).replace($fig.instance(away, { width: w }));
for (const id of ['26:620', '26:688'])
  $fig
    .get(id)
    .replace(
      $fig.autoLayout(
        {
          name: '球队色绑定的对阵',
          layoutMode: 'HORIZONTAL',
          itemSpacing: s8,
          counterAxisAlignItems: 'CENTER',
        },
        [
          t('石鼓青锋', 20, figma.util.rgb('#EF4444'), 'Bold'),
          t('VS', 16, white, 'Bold'),
          t('沙田青年', 20, figma.util.rgb('#3B82F6'), 'Bold'),
        ],
      ),
    );
await $fig.done();
return { date: date.node.id, home: home.node.id, away: away.node.id };
