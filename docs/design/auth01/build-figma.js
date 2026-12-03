// AUTH01 v1. Run with use_figma; $fig is required. This creates only an independent page.
// Font: source CSS uses Inter + platform CJK; Noto Sans SC is the available CJK substitute.
const old = figma.root.children.find((p) => p.name === 'AUTH01 v1 · 首次强制改密');
if (old) return { status: 'already-exists', pageId: old.id };
const page = $fig.page({ name: 'AUTH01 v1 · 首次强制改密' });
const tok = $fig.varCollection({ name: 'AUTH01 / Runtime CSS', modes: ['Default'] });
const C = {};
const colors = {
  host: '#132c49',
  muted: '#64748b',
  label: '#40566c',
  input: '#304960',
  inputLine: '#d9e3ec',
  badgeBg: '#fff0e7',
  badgeText: '#a7512e',
  error: '#b44a3c',
  errorBg: '#fff5ef',
  errorLine: '#efd2c7',
  introMuted: '#b0c3d4',
  introKicker: '#a8bdcf',
  brandAccent: '#ff8a53',
};
for (const [name, value] of Object.entries(colors))
  C[name] = tok.colorVar({
    name: 'color/' + name,
    values: { Default: value },
    scopes: ['FRAME_FILL', 'SHAPE_FILL', 'TEXT_FILL', 'STROKE_COLOR'],
  });
C.paper = $fig.getVar('VariableID:10:546');
C.white = $fig.getVar('VariableID:10:551');
C.action = $fig.getVar('VariableID:10:549');
C.text = $fig.getVar('VariableID:10:547');
const N = {};
for (const v of [5, 6, 7, 8, 9, 10, 12, 16, 18, 20, 24, 28, 30, 44, 48])
  N[v] = tok.numVar({
    name: 'space/' + v,
    values: { Default: v },
    scopes: ['GAP', 'CORNER_RADIUS', 'WIDTH_HEIGHT'],
  });
const paint = (c) => [{ type: 'SOLID', color: c }];
const text = (s, size = 14, color = C.text, bold = false, opts = {}) =>
  $fig.text({
    name: s,
    characters: s,
    fontName: {
      family: /^[A-Z0-9 ·]+$/.test(s) ? 'Inter' : 'Noto Sans SC',
      style: bold ? 'Bold' : 'Regular',
    },
    fontSize: size,
    lineHeight: { unit: 'PIXELS', value: Math.round(size * 1.5) },
    fills: paint(color),
    ...opts,
  });
const col = (name, children, opts = {}) =>
  $fig.autoLayout({ name, layoutMode: 'VERTICAL', itemSpacing: 0, fills: [], ...opts }, children);
const row = (name, children, opts = {}) =>
  $fig.autoLayout(
    {
      name,
      layoutMode: 'HORIZONTAL',
      itemSpacing: N[8],
      counterAxisAlignItems: 'CENTER',
      fills: [],
      ...opts,
    },
    children,
  );
const gap = (h) => $fig.frame({ name: 'Space ' + h, width: 1, height: h, fills: [] });
const svg = (body, color) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' +
  color +
  '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  body +
  '</svg>';
// Existing Lucide artwork, copied from the exact installed source used by this application.
const trophy = $fig.svgComponent(
  svg(
    '<path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"/><path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"/><path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"/>',
    '#ff8a53',
  ),
  { name: 'AUTH01/Icon/Trophy', x: 0, y: -450, width: 28, height: 28 },
);
const shield = $fig.svgComponent(
  svg(
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    '#a7512e',
  ),
  { name: 'AUTH01/Icon/ShieldCheck', x: 48, y: -450, width: 16, height: 16 },
);
const logout = $fig.svgComponent(
  svg(
    '<path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    '#64748b',
  ),
  { name: 'AUTH01/Icon/LogOut', x: 88, y: -450, width: 15, height: 15 },
);
const action = $fig.component(
  {
    name: 'AUTH01/VisibilityButton',
    x: 140,
    y: -450,
    width: 64,
    height: 48,
    layoutMode: 'HORIZONTAL',
    layoutSizingHorizontal: 'FIXED',
    layoutSizingVertical: 'FIXED',
    primaryAxisAlignItems: 'CENTER',
    counterAxisAlignItems: 'CENTER',
    cornerRadius: N[6],
    fills: paint(C.white),
    strokes: paint(C.inputLine),
    strokeWeight: 1,
  },
  [text('显示', 14, C.label).textProp('Label')],
);
const field = $fig.component(
  {
    name: 'AUTH01/PasswordField',
    x: 0,
    y: -340,
    width: 420,
    layoutMode: 'VERTICAL',
    layoutSizingHorizontal: 'FIXED',
    itemSpacing: N[9],
    fills: [],
  },
  [
    text('临时密码', 14, C.label).textProp('Label'),
    row(
      'Control',
      [
        row('Input', [text('', 16, C.input).textProp('Value')], {
          layoutSizingHorizontal: 'FILL',
          height: 48,
          layoutSizingVertical: 'FIXED',
          paddingLeft: N[12],
          paddingRight: N[12],
          cornerRadius: N[6],
          fills: paint(C.white),
          strokes: paint(C.inputLine),
          strokeWeight: 1,
        }),
        $fig.instance(action, { props: { Label: '显示' } }),
      ],
      { layoutSizingHorizontal: 'FILL', height: 48, layoutSizingVertical: 'FIXED' },
    ),
  ],
);
const notice = $fig.component(
  {
    name: 'AUTH01/Notice',
    x: 460,
    y: -340,
    width: 420,
    layoutMode: 'VERTICAL',
    layoutSizingHorizontal: 'FIXED',
    paddingTop: N[12],
    paddingBottom: N[12],
    paddingLeft: N[12],
    paddingRight: N[12],
    cornerRadius: N[6],
    fills: paint(C.errorBg),
    strokes: paint(C.errorLine),
    strokeWeight: 1,
  },
  [
    text('临时密码不正确，请重新输入。', 13, C.badgeText, false, {
      layoutSizingHorizontal: 'FILL',
    }).textProp('Message'),
  ],
);
const badge = $fig.component(
  {
    name: 'AUTH01/SecurityBadge',
    x: 0,
    y: -210,
    height: 32,
    layoutSizingVertical: 'FIXED',
    layoutSizingHorizontal: 'HUG',
    layoutMode: 'HORIZONTAL',
    itemSpacing: N[7],
    counterAxisAlignItems: 'CENTER',
    paddingTop: N[7],
    paddingBottom: N[7],
    paddingLeft: N[10],
    paddingRight: N[10],
    cornerRadius: N[5],
    fills: paint(C.badgeBg),
  },
  [$fig.instance(shield), text('首次登录 · 账号安全', 12, C.badgeText).textProp('Label')],
);
page.append(trophy, shield, logout, action, field, notice, badge);
const screens = [];
function brand(mobile) {
  return row(
    'Brand',
    [
      $fig.instance(trophy, { width: 28, height: 28 }),
      text('小城市篮球', mobile ? 21 : 24, C.white, true),
    ],
    { itemSpacing: N[12] },
  );
}
function intro(mobile, success) {
  const story = col('Story', [
    text('YOUR NEXT HOME COURT', 12, C.introKicker),
    gap(18),
    text(
      success ? '让每一场比赛，\n更有组织。' : '先守护账号，\n再走上主场。',
      mobile ? 31 : 44,
      C.white,
      true,
      { lineHeight: { unit: 'PIXELS', value: mobile ? 44 : 66 } },
    ),
    gap(18),
    text(
      success ? '以赛事为纽带，连接你的球队与伙伴。' : '用你自己的密码，开启接下来的每一场比赛。',
      16,
      C.introMuted,
      false,
      { width: 320, textAutoResize: 'HEIGHT', lineHeight: { unit: 'PIXELS', value: 30 } },
    ),
  ]);
  const children = mobile
    ? [brand(true)]
    : [brand(false), story, text('机构赛事工作台 · 账号安全', 12, C.introKicker)];
  const a = col('Brand panel', children, {
    width: mobile ? 390 : 648,
    height: mobile ? 80 : 900,
    layoutSizingHorizontal: 'FIXED',
    layoutSizingVertical: 'FIXED',
    paddingLeft: mobile ? 24 : 78,
    paddingRight: mobile ? 24 : 78,
    paddingTop: mobile ? 24 : 48,
    paddingBottom: mobile ? 24 : 48,
    primaryAxisAlignItems: 'SPACE_BETWEEN',
    fills: paint(C.host),
  });
  if (!mobile)
    $fig.gradient(
      a,
      'RADIAL',
      [
        { pos: 0, color: figma.util.rgba('#294d68') },
        { pos: 1, color: figma.util.rgba('#132c49') },
      ],
      [
        [0.9, 0, 0.3],
        [0, 0.8, -0.2],
      ],
    );
  return a;
}
function primary(label, busy = false) {
  return $fig.instance('11:541', {
    name: 'Primary submit',
    props: { Label: label },
    width: 420,
    height: 48,
    layoutSizingHorizontal: 'FILL',
    opacity: busy ? 0.6 : 1,
  });
}
function input(label, state) {
  return $fig.instance(field, {
    name: label,
    layoutSizingHorizontal: 'FILL',
    opacity: state === 'busy' ? 0.6 : 1,
    props: { Label: label, Value: '' },
  });
}
function passwordCard(mobile, state) {
  const width = mobile ? 342 : 420,
    busy = state === 'busy';
  const header = col(
    'Heading',
    [
      $fig.instance(badge),
      gap(mobile ? 18 : 24),
      text('设置你的新密码', mobile ? 26 : 30, C.host, true, {
        layoutSizingHorizontal: 'FILL',
        lineHeight: { unit: 'PIXELS', value: mobile ? 36 : 42 },
      }),
      gap(10),
      text('临时密码仅用于首次验证，修改后才能进入工作台', 14, C.muted, false, {
        layoutSizingHorizontal: 'FILL',
        textAutoResize: 'HEIGHT',
        lineHeight: { unit: 'PIXELS', value: 25 },
      }),
    ],
    { layoutSizingHorizontal: 'FILL' },
  );
  const form = col(
    'AccountSecurityForm',
    [
      gap(32),
      input('临时密码', state),
      gap(20),
      input('新密码', state),
      gap(20),
      input('确认新密码', state),
      gap(12),
      text('新密码需为12–128个字符，且不能与临时密码相同。', 12, C.muted, false, {
        layoutSizingHorizontal: 'FILL',
        textAutoResize: 'HEIGHT',
        lineHeight: { unit: 'PIXELS', value: 22 },
      }),
      ...(state === 'error'
        ? [gap(19), $fig.instance(notice, { layoutSizingHorizontal: 'FILL' })]
        : []),
      gap(24),
      primary(busy ? '正在修改密码…' : '设置新密码并重新登录', busy),
    ],
    { layoutSizingHorizontal: 'FILL' },
  );
  const foot = col(
    'Security and logout',
    [
      gap(mobile ? 20 : 24),
      $fig.rectangle({
        name: 'Divider',
        height: 1,
        layoutSizingHorizontal: 'FILL',
        fills: paint(C.inputLine),
      }),
      gap(mobile ? 16 : 20),
      row(
        'Session note',
        [
          $fig.instance(shield, { opacity: 0.65 }),
          text('修改成功后，所有设备都需使用新密码重新登录。', 12, C.muted, false, {
            layoutSizingHorizontal: 'FILL',
            textAutoResize: 'HEIGHT',
            lineHeight: { unit: 'PIXELS', value: 22 },
          }),
        ],
        { layoutSizingHorizontal: 'FILL', counterAxisAlignItems: 'MIN' },
      ),
      gap(12),
      row('退出登录', [$fig.instance(logout), text('退出登录', 13, C.muted)], {
        layoutSizingHorizontal: 'FILL',
        height: 44,
        layoutSizingVertical: 'FIXED',
        primaryAxisAlignItems: 'CENTER',
        opacity: busy ? 0.6 : 1,
      }),
    ],
    { layoutSizingHorizontal: 'FILL' },
  );
  return col('Password change card', [header, form, foot], {
    width,
    layoutSizingHorizontal: 'FIXED',
  });
}
function successCard(mobile) {
  const width = mobile ? 344 : 420;
  return col(
    'Login after password change',
    [
      text('登录工作台', mobile ? 25 : 28, C.host, true, { layoutSizingHorizontal: 'FILL' }),
      gap(8),
      text('使用你的账号和新密码继续。', 14, C.muted, false, { layoutSizingHorizontal: 'FILL' }),
      gap(18),
      $fig.instance(notice, {
        name: 'Password changed notice',
        layoutSizingHorizontal: 'FILL',
        props: { Message: '新密码已设置，所有旧会话已退出，请使用新密码重新登录。' },
      }),
      gap(24),
      text('账号 / 邮箱', 14, C.label),
      gap(9),
      row('Account input', [text('', 16, C.input)], {
        height: 46,
        layoutSizingVertical: 'FIXED',
        layoutSizingHorizontal: 'FILL',
        cornerRadius: N[6],
        fills: paint(C.white),
        strokes: paint(C.inputLine),
        strokeWeight: 1,
      }),
      gap(16),
      text('密码', 14, C.label),
      gap(9),
      row('Password input', [text('', 16, C.input)], {
        height: 46,
        layoutSizingVertical: 'FIXED',
        layoutSizingHorizontal: 'FILL',
        cornerRadius: N[6],
        fills: paint(C.white),
        strokes: paint(C.inputLine),
        strokeWeight: 1,
      }),
      gap(25),
      primary('登录工作台'),
      gap(14),
      text('忘记密码？', 13, C.badgeText, false, {
        layoutSizingHorizontal: 'FILL',
        textAlignHorizontal: 'CENTER',
      }),
    ],
    { width, layoutSizingHorizontal: 'FIXED' },
  );
}
for (const [i, state] of ['default', 'error', 'busy', 'success'].entries()) {
  for (const mobile of [false, true]) {
    const width = mobile ? 390 : 1440,
      height = mobile ? 844 : 900;
    const title = {
      default: '默认',
      error: '临时密码错误',
      busy: '提交中',
      success: '成功后重新登录',
    }[state];
    const card = state === 'success' ? successCard(mobile) : passwordCard(mobile, state);
    const main = col('Main', [card], {
      width: mobile ? 390 : 792,
      height: mobile ? 764 : 900,
      layoutSizingHorizontal: 'FIXED',
      layoutSizingVertical: 'FIXED',
      paddingTop: mobile ? 28 : 48,
      paddingBottom: mobile ? 24 : 48,
      paddingLeft: mobile ? 24 : 30,
      paddingRight: mobile ? 24 : 30,
      primaryAxisAlignItems: mobile ? 'MIN' : 'CENTER',
      counterAxisAlignItems: 'CENTER',
      fills: paint(C.paper),
    });
    const screen = $fig.autoLayout(
      {
        name: 'AUTH01 / ' + (mobile ? 'Mobile' : 'Desktop') + ' / ' + title,
        x: mobile ? 1510 : 0,
        y: i * 1060,
        width,
        height,
        layoutMode: mobile ? 'VERTICAL' : 'HORIZONTAL',
        layoutSizingHorizontal: 'FIXED',
        layoutSizingVertical: 'FIXED',
        fills: paint(C.paper),
        clipsContent: true,
      },
      [intro(mobile, state === 'success'), main],
    );
    page.append(screen);
    screens.push(screen);
  }
}
await $fig.done();
// Reused YUWANG01 button is kept as instances; its text override matches Runtime CSS.
const pageNode = page.node;
if (!pageNode || pageNode.type !== 'PAGE') return { status: 'page-not-materialized' };
$fig
  .query('INSTANCE[name="Primary submit"] TEXT', pageNode)
  .set({ fontSize: 14, lineHeight: { unit: 'PIXELS', value: 21 } });
await $fig.done();
return {
  pageId: pageNode.id,
  frames: screens.map((s) => ({
    id: s.id,
    name: s.node.name,
    width: s.node.width,
    height: s.node.height,
  })),
  components: [field, action, notice, badge].map((n) => ({ id: n.id, name: n.node.name })),
};
