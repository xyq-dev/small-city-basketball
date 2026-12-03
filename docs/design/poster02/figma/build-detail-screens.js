const page = await figma.getNodeByIdAsync('25:539');
if (page?.type !== 'PAGE') throw Error('Missing POSTER02 page');
await figma.setCurrentPageAsync(page);
const v = {};
for (const [k, id] of Object.entries({
  ink: 'VariableID:25:541',
  muted: 'VariableID:25:542',
  navy: 'VariableID:25:543',
  orange: 'VariableID:25:544',
  paper: 'VariableID:25:545',
  white: 'VariableID:25:546',
  line: 'VariableID:25:547',
  selected: 'VariableID:25:548',
  success: 'VariableID:25:549',
  successBg: 'VariableID:25:550',
  error: 'VariableID:25:551',
  errorBg: 'VariableID:25:552',
  gap: 'VariableID:25:553',
  s8: 'VariableID:25:554',
  s12: 'VariableID:25:555',
  s24: 'VariableID:25:556',
  r8: 'VariableID:25:557',
  r12: 'VariableID:25:558',
}))
  v[k] = $fig.getVar(id);
const fill = (c) => [{ type: 'SOLID', color: c }];
const t = (s, size = 16, col = v.ink, style = 'Regular', width) =>
  $fig.text({
    characters: s,
    fontName: { family: 'Noto Sans SC', style },
    fontSize: size,
    lineHeight: { unit: 'PIXELS', value: size + 8 },
    fills: fill(col),
    ...(width ? { width, textAutoResize: 'HEIGHT' } : {}),
  });
const col = (name, w, children, opts = {}) =>
  $fig.autoLayout(
    { name, layoutMode: 'VERTICAL', width: w, itemSpacing: v.s12, ...opts },
    children,
  );
const row = (name, w, children, opts = {}) =>
  $fig.autoLayout(
    { name, layoutMode: 'HORIZONTAL', width: w, itemSpacing: v.s12, ...opts },
    children,
  );
const button = (s, kind = 'secondary') =>
  $fig.instance(kind === 'primary' ? '25:561' : kind === 'danger' ? '25:565' : '25:563', {
    props: { Label: s },
  });
const field = (a, b, w) => $fig.instance('25:567', { width: w, props: { Label: a, Value: b } });
const card = (name, w, children) =>
  col(name, w, children, {
    paddingLeft: v.s24,
    paddingRight: v.s24,
    paddingTop: v.s24,
    paddingBottom: v.s24,
    cornerRadius: v.r12,
    fills: fill(v.white),
  });
function screen(key, title, body, mobile = false, index = 0) {
  const w = mobile ? 390 : 1440;
  const inner = mobile ? 358 : 1168;
  const heading = col(
    '页面内容',
    mobile ? 390 : 1216,
    [
      t(title, 24, v.ink, 'Bold'),
      t('设计样例 · 本机宣传与预演，不修改正式赛事', 14, v.muted),
      row(
        '工具导航',
        inner,
        ['海报制作', '赛程预演', '抽签舞台'].map((s, i) =>
          t(
            s,
            16,
            key === 'PS10' || key === 'PS11'
              ? i === 2
                ? v.ink
                : v.muted
              : key === 'PS07' || key === 'PS08' || key === 'PS09'
                ? i === 1
                  ? v.ink
                  : v.muted
                : i === 0
                  ? v.ink
                  : v.muted,
            i === 0 ? 'Medium' : 'Regular',
          ),
        ),
      ),
      ...body,
    ],
    {
      paddingLeft: mobile ? v.gap : v.s24,
      paddingRight: mobile ? v.gap : v.s24,
      paddingTop: v.s24,
      paddingBottom: v.s24,
      itemSpacing: v.gap,
    },
  );
  const content = col(
    '工作区',
    mobile ? 390 : 1216,
    [$fig.instance(mobile ? '28:609' : '28:605'), heading],
    {
      height: mobile ? 844 : 900,
      layoutSizingVertical: 'FIXED',
      fills: fill(v.paper),
      itemSpacing: 0,
    },
  );
  const n = $fig.autoLayout(
    {
      name: key + ' · ' + title + (mobile ? ' / 手机H5' : ' / 桌面'),
      x: mobile ? 1504 : 0,
      y: 1100 + index * 1100,
      width: w,
      height: mobile ? 844 : 900,
      layoutMode: 'HORIZONTAL',
      layoutSizingVertical: 'FIXED',
      itemSpacing: 0,
      clipsContent: true,
      fills: fill(v.paper),
    },
    mobile ? [content] : [$fig.instance('28:592'), content],
  );
  return n;
}

const made = [];
const groupRow = $fig.component(
  {
    name: 'POSTER02/GroupTeamRow',
    x: -1500,
    y: 2850,
    width: 310,
    layoutMode: 'HORIZONTAL',
    paddingLeft: v.s12,
    paddingRight: v.s12,
    paddingTop: v.s8,
    paddingBottom: v.s8,
    itemSpacing: v.s12,
    counterAxisAlignItems: 'CENTER',
    cornerRadius: v.r8,
    fills: fill(v.white),
    strokes: fill(v.line),
    strokeWeight: 1,
  },
  [t('球队', 16).textProp('Team'), button('移动')],
);
await $fig.done();
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168,
    fw = mobile ? 310 : 520;
  const groups = [
    ['A组', ['石鼓青锋 · 种子', '合成甲队', '合成丙队', '合成戊队']],
    ['B组', ['沙田青年 · 种子', '合成乙队', '合成丁队', '合成己队']],
  ];
  const cs = groups.map(([name, teams]) =>
    card(name, mobile ? w : 560, [
      t(name, 18, v.ink, 'Medium'),
      ...teams.map((s) => $fig.instance(groupRow, { width: fw, props: { Team: s } })),
      t('拖动 / 点选交换 / 上下顺序均可用', 14, v.muted, 'Regular', fw),
    ]),
  );
  made.push(
    screen(
      'PS07B',
      '球队与分组',
      mobile ? cs : [row('分组区', 1168, cs, { itemSpacing: v.s24 })],
      mobile,
      10,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168,
    fw = mobile ? 310 : 1120;
  made.push(
    screen(
      'PS08B',
      '排名与晋级',
      [
        card('预演排名与对阵', w, [
          t('排名预览 · 赛果尚未完整', 18, v.ink, 'Medium'),
          t('以已录入的预演比分为准；未采集项显示未统计。', 14, v.muted, 'Regular', fw),
          ...[
            'A组：石鼓青锋 / 合成甲队 / 合成丙队 / 合成戊队',
            'B组：沙田青年 / 合成乙队 / 合成丁队 / 合成己队',
          ].map((s) => t(s, 16, v.ink, 'Regular', fw)),
          button('确认排名（当前不可用）'),
          t('晋级对阵', 18, v.ink, 'Medium'),
          $fig.instance('25:573', {
            width: mobile ? 310 : 520,
            props: { Title: '半决赛一', Caption: '小组名次确认后生成' },
          }),
          $fig.instance('25:573', {
            width: mobile ? 310 : 520,
            props: { Title: '半决赛二', Caption: '小组名次确认后生成' },
          }),
          t('不是正式赛果，不发布到赛事中心。', 14, v.muted, 'Regular', fw),
        ]),
      ],
      mobile,
      11,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168,
    fw = mobile ? 310 : 760;
  made.push(
    screen(
      'PS09B',
      '确认导入备份',
      [
        card('覆盖确认', w, [
          t('替换当前本机预演？', 24, v.ink, 'Bold'),
          field('即将导入', '青锋杯-赛事备份.json', fw),
          field('当前预演', '青锋杯 · 示例预演', fw),
          t(
            '当前设备的球队、赛程、比分和排名将被备份内容替换。原正式赛事不会改变。',
            16,
            v.ink,
            'Regular',
            fw,
          ),
          t('确认前可先导出当前JSON备份；校验失败不会覆盖。', 14, v.muted, 'Regular', fw),
          button('保留当前预演'),
          button('确认替换', 'danger'),
        ]),
      ],
      mobile,
      12,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168,
    fw = mobile ? 310 : 760;
  made.push(
    screen(
      'PS06B',
      'AI部分完成与结果未知',
      [
        card('当前批次状态样例', w, [
          t('已完成1 / 3张', 24, v.ink, 'Bold'),
          t('第2张暂未收到结果，其余尚未执行。', 16, v.ink, 'Regular', fw),
          button('下载第1张'),
          t(
            '当前批次使用开始时的表单快照。继续可能再次计费，不会自动重试。',
            16,
            v.muted,
            'Regular',
            fw,
          ),
          button('继续未完成部分', 'primary'),
          button('按最新内容重新生成'),
          t('没有可查询的服务端AI任务；不要提供假查询按钮。', 14, v.muted, 'Regular', fw),
        ]),
      ],
      mobile,
      13,
    ),
  );
}
await $fig.done();
return made.map((n) => ({
  id: n.node.id,
  name: n.node.name,
  width: n.node.width,
  height: n.node.height,
}));
